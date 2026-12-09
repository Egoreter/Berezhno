import { defineConfig } from '@playwright/test'

/**
 * Сквозные тесты против живого стенда (npm run stand:up). Адрес и код приглашения —
 * из окружения: BASE_URL (по умолчанию http://127.0.0.1:8787) и INVITE_CODE (из .env).
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env['BASE_URL'] ?? 'http://127.0.0.1:8787',
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
  },
})
