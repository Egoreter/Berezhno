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
})
