import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { useGame, type WindowId } from '@state/store'
import { t } from '../content-api'

/**
 * ТЗ §13.1: окна настоящие — перетаскиваются, перекрываются, сворачиваются.
 * Переключение окон стоит внимания буквально, потому что игрок физически ищет нужное.
 * Требование §19.1: всё проходится с клавиатуры, включая оконный менеджер.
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
  const focusWindow = useGame((s) => s.focusWindow)
  const closeWindow = useGame((s) => s.closeWindow)
  const toggleMinimize = useGame((s) => s.toggleMinimize)
  const moveWindow = useGame((s) => s.moveWindow)
  const resizeWindow = useGame((s) => s.resizeWindow)
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ mode: 'move' | 'size'; dx: number; dy: number } | null>(null)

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
    const up = (): void => { drag.current = null }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', up)
    }
  }, [onPointerMove])

  if (!win.open) return null

  const startMove = (e: React.PointerEvent): void => {
    focusWindow(id)
    const y = ref.current?.getBoundingClientRect().top ?? win.y
    drag.current = { mode: 'move', dx: e.clientX - win.x, dy: e.clientY - y }
  }
  const startSize = (e: React.PointerEvent): void => {
    focusWindow(id)
    const h = ref.current?.offsetHeight ?? win.h
    drag.current = { mode: 'size', dx: e.clientX - win.w, dy: e.clientY - h }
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
      if (e.altKey) resizeWindow(id, Math.max(320, win.w + d[0]), Math.max(180, win.h + d[1]))
      else moveWindow(id, Math.max(0, win.x + d[0]), Math.max(46, win.y + d[1]))
    }
    if (e.key === 'Escape') closeWindow(id)
  }

  const top = `max(${win.y}px, var(--topbar-h))`
  return (
    <div
      ref={ref}
      className="window"
      data-tour={id}
      role="dialog"
      aria-label={title}
      data-minimized={win.minimized}
      style={{ left: win.x, top, width: win.w, height: win.h, maxHeight: `calc(100% - ${top} - 8px)`, zIndex: win.z }}
      onPointerDown={() => focusWindow(id)}
    >
      <div
        className="window-title"
        role="toolbar"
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
