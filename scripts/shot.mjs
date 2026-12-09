// Скриншот страницы для визуальной проверки: node scripts/shot.mjs <url> <out.png> [w] [h] [шаги через ;;]
// Шаги: wait:300 · click:<селектор> · fill:<селектор>=<текст> · press:<клавиша> · иначе — JS в странице.
import { chromium } from '@playwright/test'

const [url, out, w = '1440', h = '900', steps = ''] = process.argv.slice(2)
if (!url || !out) {
  console.error('usage: node scripts/shot.mjs <url> <out.png> [width] [height] [steps]')
  process.exit(2)
}

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url, { waitUntil: 'networkidle' })
  for (const step of steps.split(';;').map((s) => s.trim()).filter(Boolean)) {
    if (step.startsWith('wait:')) await page.waitForTimeout(Number(step.slice(5)))
    else if (step.startsWith('click:')) await page.click(step.slice(6), { timeout: 5000 })
    else if (step.startsWith('fill:')) {
      const [sel, ...rest] = step.slice(5).split('=')
      await page.fill(sel, rest.join('='))
    } else if (step.startsWith('press:')) await page.keyboard.press(step.slice(6))
    else await page.evaluate(step)
  }
  await page.waitForTimeout(400)
  await page.screenshot({ path: out })
  if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'))
  console.log('ok', out)
} finally {
  await browser.close()
}
