import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { activeWindow, useGame, type WindowId } from '@state/store'
import { t } from '../content-api'

/**
 * Видно одно окно. При переключении остальные остаются в DOM: не теряем ввод,
 * прокрутку и вкладки. Заголовок доступен для перемещения и с клавиатуры.
 */
export function Window({
  id,
  title,
  children,
  footer,
}: {
  id: WindowId
  title: string
  children: ReactNode
  footer?: ReactNode
}): JSX.Element | null {
  const win = useGame((s) => s.windows[id])
  const active = useGame(activeWindow) === id
  const focusWindow = useGame((s) => s.focusWindow)
  const closeWindow = useGame((s) => s.closeWindow)
  const toggleMinimize = useGame((s) => s.toggleMinimize)
  const moveWindow = useGame((s) => s.moveWindow)
  const resizeWindow = useGame((s) => s.resizeWindow)
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ mode: 'move' | 'size'; dx: number; dy: number } | null>(null)

  useLayoutEffect(() => {
    if (!active) { drag.current = null; return }
    if (useGame.getState().tourStep === null) {
      ref.current?.querySelector<HTMLElement>('.window-title')?.focus({ preventScroll: true })
    }
  }, [active, win.z])

  const onPointerMove = useCallback(
    (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      if (d.mode === 'move') {
        moveWindow(id, Math.max(0, e.clientX - d.dx), Math.max(46, e.clientY - d.dy))
      } else {
        resizeWindow(id, Math.max(360, e.clientX - d.dx), Math.max(200, e.clientY - d.dy))
      }
    },
    [id, moveWindow, resizeWindow],
  )

  useEffect(() => {
    if (!active) return
    const up = (): void => { drag.current = null }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('blur', up)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('blur', up)
    }
  }, [active, onPointerMove])

  if (!win.open) return null

  const startMove = (e: React.PointerEvent): void => {
    if (e.button !== 0 || (e.target instanceof Element && e.target.closest('button'))) return
    const node = ref.current
    if (node) drag.current = { mode: 'move', dx: e.clientX - node.offsetLeft, dy: e.clientY - node.offsetTop }
  }
  const startSize = (e: React.PointerEvent): void => {
    const node = ref.current
    if (node) drag.current = { mode: 'size', dx: e.clientX - node.offsetWidth, dy: e.clientY - node.offsetHeight }
  }

  /** Клавиатурное перемещение и размер: стрелки и Shift+стрелки на заголовке. */
  const onTitleKey = (e: React.KeyboardEvent): void => {
    const step = e.shiftKey ? 24 : 8
    const map: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    }
    const d = map[e.key]
    if (d) {
      e.preventDefault()
      const node = ref.current
      const rect = node?.offsetWidth ? { x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight } : win
      if (e.altKey) resizeWindow(id, Math.max(360, rect.w + d[0]), Math.max(200, rect.h + d[1]))
      else moveWindow(id, Math.max(0, rect.x + d[0]), Math.max(46, rect.y + d[1]))
    }
    if (e.key === 'Escape') closeWindow(id)
  }

  const left = `clamp(var(--desk-left), ${win.x}px, 100% - var(--desk-right) - 420px)`
  const top = `clamp(var(--desk-top), ${win.y}px, 100% - 340px)`
  return (
    <div
      ref={ref}
      className="window"
      data-tour={id}
      role="dialog"
      aria-label={title}
      aria-hidden={!active}
      data-minimized={win.minimized}
      style={{ left, top, width: win.w, height: win.h,
        maxWidth: `calc(100% - ${left} - var(--desk-right))`, maxHeight: `calc(100% - ${top} - 12px)` }}
      onPointerDown={() => focusWindow(id)}
    >
      <div
        className="window-title"
        role="toolbar"
        aria-label={title}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown Escape"
        tabIndex={0}
        onPointerDown={startMove}
        onKeyDown={onTitleKey}
        onDoubleClick={() => toggleMinimize(id)}
      >
        <span className="grow">{title}</span>
        <button type="button" title={t('windows.minimize')} aria-label={t('windows.minimize')}
          onClick={(e) => { e.stopPropagation(); toggleMinimize(id) }}>–</button>
        <button type="button" title={t('windows.close')} aria-label={t('windows.close')}
          onClick={(e) => { e.stopPropagation(); closeWindow(id) }}>×</button>
      </div>
      <div className="window-body">{children}</div>
      {footer}
      <div className="window-resize" onPointerDown={startSize} />
    </div>
  )
}
