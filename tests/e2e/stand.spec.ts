import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

/**
 * Путь нового сотрудника на стенде: пропуск по приглашению → календарь → планёрка →
 * урок с практикой → рабочий день → перезагрузка (сохранение на сервере) → выход.
 */

const INVITE = process.env['INVITE_CODE'] ?? ''

test('регистрация, первый рабочий день, сохранение, CSV и выход', async ({ page }) => {
  test.skip(!INVITE, 'нужен INVITE_CODE из .env стенда')
  const errors: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))

  const login = `e2e${Date.now().toString(36)}`
  const password = randomUUID()
  await page.goto('/')
  await expect(page.locator('.pass')).toBeVisible()

  // Регистрация по коду приглашения.
  await page.getByRole('tab', { name: 'Новый сотрудник' }).click()
  await page.getByLabel('Логин').fill(login)
  await page.getByLabel('Пароль').fill(password)
  await page.getByLabel('Как подписать на доске почёта').fill('Тестовый сотрудник')
  await page.getByLabel('Код приглашения').fill(INVITE)
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click()

  // Календарь кампании: двенадцать дней, первый — текущий.
  await expect(page.locator('.calendar .day-card')).toHaveCount(12)
  await expect(page.locator('.day-card[data-state="current"]')).toContainText('Ценность глазами гражданина')
  await expect(page.locator('.day-card[aria-current="step"]')).toHaveCount(1)
  await expect(page.locator('.day-card[data-state="locked"] button')).toHaveCount(0)
  await page.locator('.today-card button.primary').click()

  // Планёрка: пропускаем — сразу к практике.
  await expect(page.locator('.scene')).toBeVisible()
  await page.keyboard.press('Escape')

  await expect(page.locator('.lesson h1')).toHaveText('Ценность глазами гражданина')
  const answers = [2, 1, 2]
  const questions = page.locator('.practice .q')
  for (let i = 0; i < answers.length; i++) await questions.nth(i).locator('.q-options button').nth(answers[i]!).click()
  await page.getByRole('button', { name: 'Проверить' }).click()
  await expect(page.locator('.result-stamp')).toHaveText('Зачёт')
  await page.getByRole('button', { name: /К заданию/ }).click()
  await expect(page.locator('.assignment .goal-list li')).toHaveCount(3)
  await page.getByRole('button', { name: /К работе/ }).click()

  // Рабочий день: цели в правой панели, окна и очередь работают отдельно.
  await expect(page.locator('.tour-card')).toHaveCount(0)
  await expect(page.locator('.topbar .day-chip')).toContainText('День 1')
  const goals = page.getByRole('region', { name: 'Цели дня' })
  const toggleGoals = goals.getByRole('button')
  await expect(goals.getByRole('listitem')).toHaveCount(3)
  await toggleGoals.click()
  await expect(toggleGoals).toHaveAttribute('aria-expanded', 'false')
  await expect(goals.getByRole('listitem')).toHaveCount(0)
  await toggleGoals.click()
  await expect(goals.getByRole('listitem')).toHaveCount(3)
  await page.locator('.grid tbody tr').first().click()
  await expect(page.locator('[data-tour="doc"], .window .doc-head').first()).toBeVisible()

  // Сохранение на сервере: после перезагрузки — тот же рабочий день, без входа заново.
  await expect.poll(async () => {
    // Запрос из страницы использует те же правила Secure-cookie, что и игра.
    return page.evaluate(async () => {
      const saved = await fetch('/api/save')
      return saved.ok ? (await saved.json()).data.save?.progress.phase : saved.status
    })
  }).toBe('work')
  await page.reload()
  await expect(page.locator('.topbar .day-chip')).toContainText('День 1')
  await page.getByRole('button', { name: 'Пауза' }).click()
  await page.locator('.open-document').first().click()
  const endDay = page.getByRole('button', { name: 'Уйти домой' })
  page.once('dialog', (dialog) => dialog.dismiss())
  await endDay.click()
  await expect(endDay).toBeVisible()
  page.once('dialog', (dialog) => dialog.accept())
  await endDay.click()
  await expect(page.locator('.report-score')).toContainText('/ 3')
  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Выгрузить замеры' }).click(),
  ])
  expect(csv.suggestedFilename()).toBe('berezhlivy-kabinet-metrics.csv')
  const lines = (await readFile((await csv.path())!, 'utf8')).trim().split(/\r?\n/)
  expect(lines).toHaveLength(2)
  expect(lines[0]).toContain(';va;')
  expect(lines[1]!.split(';')).toHaveLength(lines[0]!.split(';').length)

  // На стенде план должен восстановиться с сервера, а не только из памяти вкладки.
  const pick = page.getByRole('radio', { name: /лишние движения/i })
  await pick.check()
  const before = (await pick.locator('..').innerText()).match(/(\d+) мин/)![1]
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Проверить при повторе' }).click()
  await expect.poll(() => page.evaluate(async () => {
    const saved = await fetch('/api/save')
    return saved.ok ? (await saved.json()).data.save?.progress.experiment : saved.status
  })).toMatchObject({ category: 'M6', before: Number(before), previousClosed: 0 })
  await page.reload()
  await expect(page.locator('.experiment-live')).toContainText(`было ${before} мин`)
  page.once('dialog', (dialog) => dialog.accept())
  await endDay.click()
  await expect(page.locator('.experiment-result')).toHaveAttribute('data-outcome', 'output')
  await page.locator('.debrief-foot button.primary').click()
  await expect(page.locator('.day-card[data-state="done"]')).toHaveCount(1)
  await expect(page.locator('.day-card[data-state="current"] .dc-num')).toHaveText('02')
  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.locator('.pass')).toBeVisible()
  expect(await page.evaluate(async () => (await fetch('/api/auth/me')).status)).toBe(401)

  // После выхода проверяем новый вход, не только продление сессии из регистрации.
  await page.getByLabel('Логин').fill(login)
  await page.getByLabel('Пароль').fill(password)
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.locator('.day-card[data-state="current"] .dc-num')).toHaveText('02')
  await expect(page.getByRole('button', { name: 'Журнал наставника' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.locator('.pass')).toBeVisible()

  // 401 до входа — ожидаемый ответ /api/auth/me, браузер пишет его в консоль как ошибку загрузки.
  expect(errors.filter((e) => !/favicon|401 \(Unauthorized\)/i.test(e))).toEqual([])
})

test('наставник входит, обновляет страницу и открывает журнал', async ({ page }) => {
  const login = process.env['E2E_MENTOR_LOGIN']
  const password = process.env['E2E_MENTOR_PASSWORD']
  test.skip(!login || !password, 'нужен наставник из изолированного тестового стенда')
  await page.goto('/')
  await page.getByLabel('Логин').fill(login!)
  await page.getByLabel('Пароль').fill(password!)
  await page.getByRole('button', { name: 'Войти' }).click()
  const journal = page.getByRole('button', { name: 'Журнал наставника' })
  await expect(journal).toBeVisible()
  await page.reload()
  await journal.click()
  await expect(page.locator('.journal thead')).toBeVisible()
  await page.getByRole('dialog').getByRole('button').last().click()
  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.locator('.pass')).toBeVisible()
  expect(await page.evaluate(async () => (await fetch('/api/admin/players')).status)).toBe(401)
})

test('вход с неверными реквизитами не создает сессию', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Логин').fill('nobody-here')
  await page.getByLabel('Пароль').fill('неверный-пароль')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.locator('.auth-error')).toContainText('не подходят')
  expect(await page.evaluate(async () => (await fetch('/api/auth/me')).status)).toBe(401)
})
