import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

/**
 * Сборка в один dist/index.html: скрипт и стили вшиваются внутрь, файл открывается
 * двойным щелчком (file://) без сервера и без Node. Браузер не грузит модули с file://,
 * поэтому внешний <script src> не подходит.
 * ponytail: рассчитано на один JS-чанк без динамических import(); появятся чанки — падаем явно.
 */
function singleFile(): Plugin {
  return {
    name: 'single-file',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html']
      const chunks = Object.values(bundle).filter((c) => c.type === 'chunk')
      const styles = Object.values(bundle).filter((c) => c.type === 'asset' && c.fileName.endsWith('.css'))
      if (html?.type !== 'asset' || chunks.length !== 1 || styles.length > 1) {
        throw new Error('single-file: ожидался один JS-чанк и не больше одного CSS')
      }
      const js = chunks[0]!.type === 'chunk' ? chunks[0]!.code.replace(/<\/script/gi, '<\\/script') : ''
      const css = styles[0]?.type === 'asset' ? String(styles[0].source) : ''
      html.source = String(html.source)
        .replace(/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/, () => `<script type="module">${js}</script>`)
        .replace(/<link\b[^>]*rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`)
      for (const c of [...chunks, ...styles]) delete bundle[c.fileName]
    },
  }
}

// content/ лежит рядом с src/ и намеренно вне его (см. ТЗ §17.2).
// Загружается через import.meta.glob('/content/**') — путь от корня проекта.
// Две сборки: по умолчанию — один файл для exe и двойного щелчка (шрифты вшиты),
// --mode web — обычная сборка для стенда: отдельные файлы, строгий CSP без inline-скриптов.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'web' ? [react()] : [react(), singleFile()],
  base: './',
  resolve: {
    alias: {
      '@sim': fileURLToPath(new URL('./src/sim', import.meta.url)),
      '@ui': fileURLToPath(new URL('./src/ui', import.meta.url)),
      '@state': fileURLToPath(new URL('./src/state', import.meta.url)),
      '@content-api': fileURLToPath(new URL('./src/content-api', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
    outDir: mode === 'web' ? 'dist-web' : 'dist',
    // В один файл шрифты попадают как data: — сервера рядом нет.
    assetsInlineLimit: mode === 'web' ? 4096 : 100_000_000,
  },
  // Сервер стенда для разработки: npm run stand, затем npm run dev.
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:8787' } },
}))
