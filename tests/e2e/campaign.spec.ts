import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import games from '../../content/minigames.json' with { type: 'json' }

/** Проходим интерфейс с чистого листа. Не правим сохранение и не подменяем часы. */
async function practice(page: Page): Promise<void> {
  await page.locator('.today-card button.primary').click()
  await expect(page.locator('.scene')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.practice')).toBeVisible()
  for (const row of await page.locator('.practice .q-options').all()) await row.locator('button').first().click()
  for (const field of await page.locator('.practice input[type=number]').all()) await field.fill('2')
  await page.getByRole('button', { name: 'Проверить', exact: true }).click()
  await page.getByRole('button', { name: /К заданию/ }).click()
  await page.locator('.lesson-foot button.primary').click()
}

async function gameLayout(page: Page, id: string): Promise<void> {
  await expect(page.locator('.mg-body')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const layout = await page.locator('.mg').evaluate((main) => {
    const body = main.querySelector<HTMLElement>('.mg-body')!
    const foot = main.querySelector('.mg-foot')!.getBoundingClientRect()
    return {
      overlap: Math.max(0, Math.round(body.getBoundingClientRect().top + body.scrollHeight - foot.top)),
      overflow: main.scrollWidth - main.clientWidth,
    }
  })
  expect.soft(layout, id).toEqual({ overlap: 0, overflow: 0 })
}

test('офлайн: 12 дней, карта из реального дела, мастерская и повтор защиты до свободной игры', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('dialog', (dialog) => dialog.accept())
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  const next = () => page.locator('.mg-foot button.primary').click()
  const shot = async (name: string) => {
    const path = test.info().outputPath(`${name}.png`)
    await page.screenshot({ path })
    await test.info().attach(name, { path, contentType: 'image/png' })
  }
  let number = ''
  for (let day = 1; day <= 12; day++) {
    await test.step(`День ${day}`, async () => {
      await expect(page.locator('.today-card button.primary')).toHaveText(`Начать день ${day}`)
      await practice(page)
      if (day === 4) {
        await gameLayout(page, '5S')
        await next()
        for (const item of games.sort5s.items) {
          const zone = games.sort5s.zones.findIndex((z) => z.id === item.zone)
          await page.locator('.desk-item').filter({ hasText: item.label }).first().press(String(zone + 1))
        }
        await next()
        await next()
      } else if (day === 6) {
        await gameLayout(page, 'Хейдзунка')
        for (const item of games.heijunka.cards) await page.locator('.hj-pile .hj-card').first().press(String(item.deadline + 1))
        await next()
        await next()
      } else if (day === 11) {
        await gameLayout(page, 'Мастерская')
        for (const name of ['Основание — из списка', 'Дата — сегодняшняя', 'Обязательные — закреплены', 'Просьба подсвечена']) {
          await page.locator('.device').filter({ hasText: name }).click()
        }
        await next()
        await next()
      } else if (day === 12) return

      await page.getByRole('button', { name: 'Пауза' }).click()
      if (day === 7) {
        await page.keyboard.press('4')
        await page.locator('.trial-limit select').selectOption('1')
        await page.locator('.kb-take').first().click()
        await expect(page.locator('[data-col="doing"] header')).toContainText('1/1')
        await expect(page.locator('.kb-take').first()).toBeDisabled()
        await expect(page.locator('.kb-open .deadline').first()).toBeVisible()
        await shot('kanban')
        await page.locator('[data-col="todo"] .kb-open').last().scrollIntoViewIfNeeded()
        await expect(page.locator('.trial-limit select')).toBeInViewport({ ratio: 1 })
        await expect(page.locator('[data-col="doing"] .kb-open').first()).toBeInViewport({ ratio: 1 })
      }
      if (day === 8) await expect(page.locator('[data-tour="shortcut-kanban"]')).toBeVisible()
      if (day === 3 || day === 11) await page.locator('.open-document').first().click()
      if (day === 11) {
        await expect(page.locator('.form-guards')).toContainText('Дата — сегодняшняя')
        await page.locator('.document-card [data-step="compose"]').click()
        await expect(page.locator('.draft-review')).toBeVisible()
        await expect(page.locator('.draft .slip').nth(1)).toBeDisabled()
        await expect(page.getByRole('button', { name: 'Подписать самому, без маршрута' })).toBeDisabled()
        await expect(page.locator('.topbar')).toBeInViewport({ ratio: 1 })
        await expect(page.locator('.draft-review')).toBeInViewport({ ratio: 1 })
        await shot('workshop-form')
      }
      await page.locator('[data-tour="endDay"]').click()
      if (day === 3) {
        await gameLayout(page, 'Наблюдение')
        for (const row of await page.locator('.episodes li').all()) await row.locator('button').first().click()
        await next()
        await expect(page.locator('.mg-foot')).toContainText('цель 60 %')
        await next()
      } else if (day === 8) {
        await gameLayout(page, 'Карта')
        number = (await page.locator('.vsm-case').innerText()).match(/№ \d+/)![0]
        for (const row of await page.locator('.vsm-steps li').all()) await row.locator('[data-mark="required"]').click()
        await page.locator('.mg-foot').scrollIntoViewIfNeeded()
        await shot('vsm')
        await next()
        await page.locator('.vsm-plan input').check()
        await next()
      } else if (day === 10) {
        // Ничего не отправляли: нет возвратов, используется учебное расследование.
        await gameLayout(page, 'Расследование')
        const def = games.fivewhys
        for (const step of def.chain) {
          const choice = step.options.find((x) => x.correct)!
          await page.locator('.why-current button').filter({ hasText: choice.text }).click()
          await page.locator('.evidence-card').nth(def.evidence.findIndex((e) => e.id === choice.evidence)).click()
          await next()
          await next()
        }
        for (const measure of def.countermeasures.filter((m) => m.systemic).slice(0, 2)) {
          await page.locator('.root-cause button').filter({ hasText: measure.text }).click()
        }
        await next()
        await next()
      }
      await page.locator('.debrief-foot button.primary').click()
      if (day > 1) await page.locator('.kaizen-screen button.primary.big').click()
    })
  }
  await expect(page.locator('.def-hand')).toContainText(number)
  await page.reload()
  await expect(page.locator('.def-hand')).toContainText(number)
  await expect(page.locator('.arg-card').filter({ hasText: 'Доля ценности' })).toContainText('две смены с закрытыми делами')
  await shot('defense')
  for (let attempt = 0; attempt < 2; attempt++) {
    for (let i = 0; i < games.defense.trust; i++) await page.getByRole('button', { name: 'Промолчать' }).click()
    await expect(page.locator('.def-review li')).toHaveCount(games.defense.trust)
    if (!attempt) await page.getByRole('button', { name: 'Повторить защиту' }).click()
  }
  await shot('defense-review')
  await page.locator('.def-actions button.primary').click()
  await expect(page.locator('.scene')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('.debrief-foot button.primary').click()
  await expect(page.locator('.scene')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('.today-card button.primary').click()
  await expect(page.locator('.day-goals')).toContainText('Испытание смены')
  await page.keyboard.press('4')
  await expect(page.locator('.kanban')).toBeVisible()
  await expect(page.locator('[data-col="todo"] .kb-open')).toHaveCount(Number(await page.locator('[data-col="todo"] header .mono').innerText()))
  await page.locator('[data-tour="shortcut-notebook"]').click()
  await page.getByRole('button', { name: 'Настройки' }).click()
  await page.getByRole('slider', { name: /Масштаб/ }).press('End')
  await page.locator('[data-tour="shortcut-kanban"]').click()
  const scaled = await page.locator('.kb-open').first().evaluate((btn) => parseFloat(getComputedStyle(btn).fontSize))
  expect(scaled).toBeGreaterThanOrEqual(24)
  expect(await page.locator('[data-tour="kanban"] .window-body').evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0)
  await shot('kanban-200')
  await page.keyboard.press('5')
  await expect(page.locator('.dept')).toBeVisible()
  expect(errors).toEqual([])
})
