/**
 * Шрифты лежат в сборке, а не грузятся из сети: игра работает офлайн (exe, двойной щелчок)
 * и за туннелем со строгим CSP. Только кириллица и латиница — остальные начертания не тянем.
 *
 * Golos Text — заголовки и интерфейс: шрифт госуслуг, родной для мира игры.
 * Oswald — надписи внутри иллюстраций.
 * Caveat — рука Нины: блокнот, стикеры, подписи на схемах.
 * PT Serif — письма граждан и документы.
 * JetBrains Mono — часы, номера, цифры.
 */
import '@fontsource/golos-text/cyrillic-400.css'
import '@fontsource/golos-text/latin-400.css'
import '@fontsource/golos-text/cyrillic-500.css'
import '@fontsource/golos-text/latin-500.css'
import '@fontsource/golos-text/cyrillic-600.css'
import '@fontsource/golos-text/latin-600.css'
import '@fontsource/golos-text/cyrillic-700.css'
import '@fontsource/golos-text/latin-700.css'
import '@fontsource/oswald/cyrillic-500.css'
import '@fontsource/oswald/latin-500.css'
import '@fontsource/oswald/cyrillic-600.css'
import '@fontsource/oswald/latin-600.css'
import '@fontsource/caveat/cyrillic-600.css'
import '@fontsource/caveat/latin-600.css'
import '@fontsource/pt-serif/cyrillic-400.css'
import '@fontsource/pt-serif/latin-400.css'
import '@fontsource/pt-serif/cyrillic-400-italic.css'
import '@fontsource/pt-serif/latin-400-italic.css'
import '@fontsource/pt-serif/cyrillic-700.css'
import '@fontsource/pt-serif/latin-700.css'
import '@fontsource/jetbrains-mono/cyrillic-500.css'
import '@fontsource/jetbrains-mono/latin-500.css'
