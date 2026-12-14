import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

const offline = pathToFileURL(resolve('dist/index.html')).href

async function openDay(page: Page): Promise<void> {
  await page.goto(offline)
  await expect(page.getByRole('table', { name: 'Дни кампании' }).locator('tbody tr')).toHaveCount(12)
  await page.getByRole('button', { name: 'Начать день 1' }).click()
  await expect(page.locator('.scene')).toBeVisible()
}

async function openWorkspace(page: Page): Promise<void> {
  await openDay(page)
  await page.keyboard.press('Escape')
  const questions = page.locator('.practice .q')
  await expect(questions).toHaveCount(3)
  for (const [i, choice] of [2, 1, 2].entries()) await questions.nth(i).locator('.q-options button').nth(choice).click()
  await page.getByRole('button', { name: 'Проверить' }).click()
  await page.getByRole('button', { name: /К заданию/ }).click()
  await page.getByRole('button', { name: /К работе/ }).click()
  await expect(page.locator('.tour-card')).toHaveCount(0)
  await page.getByRole('button', { name: 'Как играть — пройти обучение' }).click()
  await expect(page.locator('.tour-card')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.topbar')).toBeVisible()
}

// Запуск: сначала npm run build, затем npm run e2e.
test('офлайн: на следующей планёрке — незакрытое обращение из итогов', async ({ page }) => {
  await openWorkspace(page)
  page.once('dialog', (dialog) => dialog.accept())
  await page.locator('[data-tour="endDay"]').click()
  const first = page.locator('.case-tracker p').first()
  await expect(first).toContainText('№')
  const number = (await first.innerText()).match(/№ \d+/)![0]
  await page.locator('.debrief-foot button.primary').click()
  await page.locator('.today-card button.primary').click()
  await expect(page.locator('.scene .stage-dir')).toHaveText('С прошлой смены')
  await expect(page.locator('.scene .caption')).toContainText(number)
})

test('офлайн: проверка потери на повторе сохраняет замер и не засчитывает уход без ответов', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openWorkspace(page)
  page.on('dialog', (dialog) => dialog.accept())
  const pause = () => page.getByRole('button', { name: 'Пауза' }).click()
  await pause()
  await page.locator('.open-document').first().click()
  await page.locator('[data-tour="endDay"]').click()
  await expect(page.locator('.report-head')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.debrief-foot button.primary')).toBeInViewport({ ratio: 1 })
  const pick = page.getByRole('radio', { name: /лишние движения/i })
  await expect(pick).toBeVisible()
  await pick.check()
  const baseline = (await pick.locator('..').innerText()).match(/(\d+) мин/)![1]
  await expect(page.getByRole('radio', { name: /создание ценности/i })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Проверить при повторе' })).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: test.info().outputPath('experiment-plan.png') })
  await page.getByRole('button', { name: 'Проверить при повторе' }).click()
  const plan = page.locator('.day-goals .experiment-live')
  await expect(plan).toContainText('Первый замер')
  await page.reload()
  await pause()
  await expect(plan).toContainText('лишние движения')
  await expect(plan).toContainText(`было ${baseline} мин`)
  await expect(plan).not.toContainText('меньше')
  await expect(plan).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: test.info().outputPath('experiment-live.png') })
  await page.locator('[data-tour="endDay"]').click()
  const report = page.locator('.experiment-result')
  await expect(report).toContainText(`${baseline} → 0 мин`)
  await expect(report).toHaveAttribute('data-outcome', 'output')
  await expect(report).not.toContainText('Все потери на дело')
  await expect(page.locator('.report-score')).toContainText('0 / 3')
  await report.scrollIntoViewIfNeeded()
  await page.screenshot({ path: test.info().outputPath('experiment.png') })
  await page.getByRole('button', { name: 'Переиграть день', exact: true }).click()
  await expect(page.locator('.day-goals')).toBeVisible()
  await expect(plan).toHaveCount(0)
})

test('офлайн: лишняя копия убрана на повторе, справка дошла до человека оба раза', async ({ page }) => {
  await page.clock.install()
  await openWorkspace(page)
  page.on('dialog', (dialog) => dialog.accept())
  const number = await page.locator('.grid tbody tr').first().locator('td').first().innerText()
  for (const repeat of [false, true]) {
    await page.getByRole('button', { name: 'Пауза' }).click()
    if (repeat) {
      const open = page.locator('.experiment-live').getByRole('button', { name: `Открыть № ${number}` })
      await open.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('button', { name: 'Пауза' })).toHaveAttribute('aria-pressed', 'true')
    } else await page.locator('.open-document').first().click()
    await page.locator('button.phrase').filter({ hasText: 'Мне нужна справка' }).click()
    await page.locator('button.clause').filter({ hasText: 'п. 2.11' }).click()
    await page.locator('.document-card [data-step="compose"]').click()
    await page.getByRole('button', { name: 'Проверить реквизиты' }).click()
    const cut = (text: string) => page.locator('.route-step').filter({ hasText: text }).locator('button[data-mark="waste"]').click()
    await cut('ни слова')
    if (repeat) await cut('квартального отчёта')
    await page.getByRole('button', { name: 'Отправить по маршруту' }).click()
    await expect(page.locator('.actions [role="status"]')).toHaveText('на согласовании')
    // Ускоряем только часы браузера. Все минуты виз проходят через обычный таймер игры.
    if (await page.locator('.scene').isVisible()) await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '4×' }).click()
    for (let i = 0; i < 5; i++) {
      await page.clock.runFor(28000)
      if (await page.locator('.scene').isVisible()) await page.keyboard.press('Escape')
      if (await page.locator('.actions [role="status"]').innerText() === 'исполнено') break
    }
    await expect(page.locator('.actions [role="status"]')).toHaveText('исполнено')
    await page.locator('[data-tour="endDay"]').click()
    if (!repeat) {
      await page.getByRole('radio', { name: /излишняя обработка/ }).check()
      await expect(page.locator('.experiment-plan')).toContainText(`№ ${number}`)
      await page.getByRole('button', { name: 'Проверить при повторе' }).click()
      await expect(page.locator('.experiment-live')).toContainText('меньше 2 мин')
    }
  }
  const verdict = page.locator('.experiment-result')
  await expect(verdict).toHaveAttribute('data-outcome', 'improved')
  await expect(verdict).toContainText('2 → 0 мин')
  await expect(verdict).toContainText('Закрыто: 1/1')
  await expect(verdict).toContainText('Все потери на дело')
  await expect(verdict).toContainText(`№ ${number}`)
  await expect(verdict).toContainText('Ответ отправлен в срок')
  const result = await verdict.innerText()
  await page.reload()
  await expect(verdict).toHaveText(result, { useInnerText: true })
  const wait = page.locator('.replay-table tr').filter({ hasText: 'Плановое ожидание виз' })
  await expect(wait.locator('td')).toHaveText(['300', '240'])
  await page.screenshot({ path: test.info().outputPath('experiment-success.png') })
})

test('офлайн: автосейв обновляется на второй смене фазы', async ({ page }) => {
  await openDay(page)
  await page.keyboard.press('Escape')
  await expect(page.locator('.lesson h1')).toBeVisible()
  await page.reload()
  await expect(page.locator('.lesson h1')).toHaveText('Ценность глазами гражданина', { timeout: 3500 })
})

test('офлайн: пробел открывает инструмент на кнопке и ставит паузу вне кнопки', async ({ page }) => {
  await openWorkspace(page)
  const files = page.locator('[data-tour="shortcut-files"]')
  await files.focus()
  await page.keyboard.press('Space')
  await expect(page.locator('[data-tour="files"]')).toBeVisible({ timeout: 3500 })
  await expect(page.getByRole('button', { name: 'Пауза' })).toHaveAttribute('aria-pressed', 'false')
  await page.locator('[data-tour="files"] .window-title').focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Пауза' })).toHaveAttribute('aria-pressed', 'true')
})

test('офлайн: при 200 % на 1280×720 панель времени и выхода видна целиком', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openWorkspace(page)
  await page.locator('[data-tour="shortcut-notebook"]').click()
  await page.getByRole('button', { name: 'Настройки' }).click()
  const size = page.getByRole('slider', { name: /Масштаб/ })
  await size.focus()
  await page.keyboard.press('End')
  await expect(size).toHaveValue('2')
  const controls = await page.locator('.topbar').evaluate(el => {
    const toolbar = el.getBoundingClientRect()
    return [...el.querySelectorAll('button')].map(btn => {
      const rect = btn.getBoundingClientRect()
      return { label: btn.getAttribute('aria-label') ?? btn.textContent?.trim(), fits: rect.right <= toolbar.right && rect.top >= toolbar.top && rect.bottom <= toolbar.bottom }
    })
  })
  expect(controls.filter(control => !control.fits)).toEqual([])
  const desk = await page.locator('[data-tour="sed"]').boundingBox()
  const bar = await page.locator('.topbar').boundingBox()
  expect(desk!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height)
  await test.info().attach('toolbar-200-percent', {
    body: await page.locator('.topbar').screenshot(), contentType: 'image/png',
  })
  await page.locator('[data-tour="shortcut-sed"]').click()
  await page.locator('.open-document').first().click()
  await page.locator('button.phrase').first().click()
  await expect(page.locator('.basis')).toBeFocused()
  await expect(page.locator('.topbar')).toBeInViewport({ ratio: 1 })
  await page.locator('.steps button').nth(4).click()
  await expect(page.locator('.route')).toBeFocused()
  await expect(page.locator('.steps')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.topbar')).toBeInViewport({ ratio: 1 })
  page.once('dialog', (dialog) => dialog.accept())
  await page.locator('[data-tour="endDay"]').click()
  await expect(page.locator('.report-head')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.debrief-foot button.primary')).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: 'Проверить при повторе' }).scrollIntoViewIfNeeded()
  expect(await page.locator('.report').evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0)
  await page.screenshot({ path: test.info().outputPath('review-200.png') })
})
