import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts'
import './ui/theme.css'
import App from './App'
import { ArtBoard } from './art/ArtBoard'

// Отладка в разработке: доступ к сторам из консоли и из e2e-тестов.
if (import.meta.env.DEV) {
  void Promise.all([import('./state/store'), import('./state/campaign')]).then(([g, c]) => {
    ;(window as unknown as { __bk: unknown }).__bk = { game: g.useGame, campaign: c.useCampaign }
  })
}

const root = document.getElementById('root')
if (!root) throw new Error('#root not found')

// Доска художника — только в разработке: весь арт на одной странице.
const artboard = import.meta.env.DEV && new URLSearchParams(window.location.search).has('artboard')

createRoot(root).render(
  <StrictMode>
    {artboard ? <ArtBoard /> : <App />}
  </StrictMode>,
)
