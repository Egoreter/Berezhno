import { INK, Ink, type InkName } from './riso'

/**
 * Значки навыков (печатные «медали» дня) и значки интерфейса.
 * Рисованы вручную под ризограф: толстый контур, плоская краска, растр в тени.
 */

export const EMBLEMS = ['eye', 'stopwatch', 'eight', 'redtag', 'standard', 'level', 'kanban', 'map', 'bottle', 'why', 'plug', 'pdca'] as const
export type EmblemId = (typeof EMBLEMS)[number]

const EMBLEM_INK: Record<EmblemId, InkName> = {
  eye: 'blue', stopwatch: 'yellow', eight: 'red', redtag: 'red', standard: 'blue', level: 'green',
  kanban: 'yellow', map: 'green', bottle: 'red', why: 'blue', plug: 'green', pdca: 'yellow',
}

const S = { fill: 'none', stroke: INK.ink, strokeWidth: 4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

function EmblemGlyph({ id }: { id: EmblemId }): JSX.Element {
  switch (id) {
    case 'eye':
      return <><path d="M20,50 C32,32 68,32 80,50 C68,68 32,68 20,50 Z" {...S} fill={INK.paper} /><circle cx={50} cy={50} r={10} fill={INK.ink} /><circle cx={54} cy={46} r={3} fill={INK.paper} /></>
    case 'stopwatch':
      return <><circle cx={50} cy={55} r={24} {...S} fill={INK.paper} /><path d="M50,55 L50,40 M50,55 L60,61 M44,24 L56,24 M50,24 L50,31 M70,34 L74,30" {...S} /></>
    case 'eight':
      return <><text x={50} y={68} textAnchor="middle" fontSize={54} fontWeight={700} fontFamily="Oswald, sans-serif" fill={INK.ink}>8</text><path d="M22,78 L78,78" {...S} strokeWidth={3} /></>
    case 'redtag':
      return <><path d="M30,30 L62,30 L76,50 L62,70 L30,70 Z" {...S} fill={INK.paper} /><circle cx={63} cy={50} r={4} fill={INK.ink} /><path d="M38,42 L54,42 M38,50 L50,50 M38,58 L54,58" {...S} strokeWidth={3} /></>
    case 'standard':
      return <><rect x={28} y={22} width={44} height={56} rx={3} {...S} fill={INK.paper} /><path d="M36,36 L44,36 M50,36 L64,36 M36,48 L44,48 M50,48 L64,48 M36,60 L44,60 M50,60 L64,60" {...S} strokeWidth={3} /><path d="M33,36 l2,2 l4,-5" {...S} strokeWidth={2.4} /></>
    case 'level':
      return <><path d="M22,72 L78,72" {...S} /><rect x={26} y={52} width={10} height={20} fill={INK.ink} /><rect x={40} y={52} width={10} height={20} fill={INK.ink} /><rect x={54} y={52} width={10} height={20} fill={INK.ink} /><rect x={68} y={52} width={6} height={20} fill={INK.ink} /><path d="M22,42 L78,42" {...S} strokeDasharray="5 5" /></>
    case 'kanban':
      return <><rect x={20} y={26} width={60} height={48} rx={3} {...S} fill={INK.paper} /><path d="M40,26 L40,74 M60,26 L60,74" {...S} strokeWidth={3} /><rect x={24} y={34} width={12} height={8} fill={INK.ink} /><rect x={24} y={46} width={12} height={8} fill={INK.ink} /><rect x={44} y={34} width={12} height={8} fill={INK.ink} /><rect x={64} y={34} width={12} height={8} fill={INK.ink} /></>
    case 'map':
      return <><path d="M20,62 L36,40 L52,56 L66,34 L80,50" {...S} /><circle cx={20} cy={62} r={5} fill={INK.ink} /><circle cx={52} cy={56} r={5} fill={INK.ink} /><circle cx={80} cy={50} r={5} fill={INK.ink} /><path d="M36,40 l-4,-4 m4,4 l4,-4 M66,34 l-4,-4 m4,4 l4,-4" {...S} strokeWidth={3} /></>
    case 'bottle':
      return <><path d="M24,28 L76,28 L58,50 L58,72 L42,72 L42,50 Z" {...S} fill={INK.paper} /><circle cx={50} cy={36} r={3} fill={INK.ink} /><circle cx={42} cy={36} r={3} fill={INK.ink} /><circle cx={58} cy={36} r={3} fill={INK.ink} /><circle cx={50} cy={60} r={3} fill={INK.ink} /></>
    case 'why':
      return <><text x={30} y={62} textAnchor="middle" fontSize={30} fontWeight={700} fontFamily="Oswald, sans-serif" fill={INK.ink}>?</text><text x={50} y={66} textAnchor="middle" fontSize={34} fontWeight={700} fontFamily="Oswald, sans-serif" fill={INK.ink}>?</text><text x={70} y={70} textAnchor="middle" fontSize={38} fontWeight={700} fontFamily="Oswald, sans-serif" fill={INK.ink}>?</text></>
    case 'plug':
      return <><rect x={30} y={44} width={40} height={24} rx={4} {...S} fill={INK.paper} /><path d="M40,44 L40,30 M60,44 L60,30 M50,68 L50,80" {...S} /><path d="M42,56 L58,56" {...S} strokeWidth={3} /></>
    case 'pdca':
    default:
      return <><circle cx={50} cy={50} r={26} {...S} fill={INK.paper} /><path d="M50,24 L50,76 M24,50 L76,50" {...S} strokeWidth={3} /><text x={38} y={44} textAnchor="middle" fontSize={13} fontWeight={700} fontFamily="Oswald, sans-serif" fill={INK.ink}>P</text><text x={62} y={44} textAnchor="middle" fontSize={13} fontWeight={700} fontFamily="Oswald, sans-serif" fill={INK.ink}>D</text><text x={62} y={67} textAnchor="middle" fontSize={13} fontWeight={700} fontFamily="Oswald, sans-serif" fill={INK.ink}>C</text><text x={38} y={67} textAnchor="middle" fontSize={13} fontWeight={700} fontFamily="Oswald, sans-serif" fill={INK.ink}>A</text></>
  }
}

/** Печатная медаль навыка: зубчатый край, пятно краски, пиктограмма. Погашенная — для закрытых дней. */
export function Emblem({ id, size = 64, muted = false }: { id: string; size?: number; muted?: boolean }): JSX.Element {
  const known = (EMBLEMS as readonly string[]).includes(id) ? (id as EmblemId) : 'eye'
  const ink = muted ? 'blue' : EMBLEM_INK[known]
  const teeth = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2
    const r = i % 2 === 0 ? 47 : 42
    return `${50 + Math.cos(a) * r},${50 + Math.sin(a) * r}`
  }).join(' ')
  return (
    <svg className="emblem" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" style={{ opacity: muted ? 0.45 : 1 }}>
      <Ink><polygon points={teeth} fill={INK[ink]} /><circle cx={50} cy={50} r={36} fill={`url(#dots-${ink})`} /></Ink>
      <Ink shift><circle cx={50} cy={50} r={33} fill={INK.paper} opacity={0.55} /></Ink>
      <g>{<EmblemGlyph id={known} />}</g>
    </svg>
  )
}

/* ─── Значки интерфейса ───────────────────────────────────────────── */

const ICONS: Record<string, JSX.Element> = {
  sed: <><rect x={3} y={4} width={18} height={13} rx={1.5} /><path d="M8,21 L16,21 M12,17 L12,21 M6,8 L18,8 M6,11 L15,11 M6,14 L12,14" /></>,
  files: <path d="M3,7 L3,19 L21,19 L21,9 L11,9 L9,6 L3,6 Z" />,
  notebook: <><rect x={5} y={3} width={14} height={18} rx={1.5} /><path d="M9,3 L9,21 M12,8 L16,8 M12,12 L16,12" /></>,
  kanban: <><rect x={3} y={4} width={18} height={16} rx={1.5} /><path d="M9,4 L9,20 M15,4 L15,20" /><path d="M4.5,7 L7.5,7 M4.5,10 L7.5,10 M10.5,7 L13.5,7 M16.5,7 L19.5,7" /></>,
  dept: <><circle cx={8} cy={8} r={3} /><circle cx={16} cy={8} r={3} /><path d="M3,20 C3,15 13,15 13,20 M11,20 C11,15 21,15 21,20" /></>,
  star: <path d="M12,3 L14.6,9 L21,9.5 L16,13.6 L17.6,20 L12,16.5 L6.4,20 L8,13.6 L3,9.5 L9.4,9 Z" />,
  lock: <><rect x={5} y={11} width={14} height={10} rx={1.5} /><path d="M8,11 L8,7 C8,3 16,3 16,7 L16,11" /></>,
  check: <path d="M4,12 L10,18 L20,6" />,
  cross: <path d="M6,6 L18,18 M18,6 L6,18" />,
  clock: <><circle cx={12} cy={12} r={9} /><path d="M12,7 L12,12 L16,14" /></>,
  phone: <path d="M6,3 L10,3 L11,8 L8.5,9.5 C9.5,12 12,14.5 14.5,15.5 L16,13 L21,14 L21,18 C21,20 19,21 17,21 C9,20 4,15 3,7 C3,5 4,3 6,3 Z" />,
  mail: <><rect x={3} y={5} width={18} height={14} rx={1.5} /><path d="M3,7 L12,13 L21,7" /></>,
  chat: <path d="M4,5 L20,5 L20,16 L10,16 L5,20 L6,16 L4,16 Z" />,
  colleague: <><circle cx={12} cy={7} r={3.5} /><path d="M5,21 C5,14 19,14 19,21" /></>,
  urgentTask: <><path d="M12,3 L22,20 L2,20 Z" /><path d="M12,9 L12,14 M12,17 L12,17.5" /></>,
  meeting: <><circle cx={7} cy={9} r={2.5} /><circle cx={17} cy={9} r={2.5} /><circle cx={12} cy={7} r={2.5} /><path d="M3,19 L21,19 M5,15 L19,15" /></>,
  door: <><path d="M5,21 L5,3 L15,3 L15,21" /><path d="M15,21 L19,21 M11,12 L11,12.5" /></>,
  pause: <path d="M8,5 L8,19 M16,5 L16,19" />,
  play: <path d="M7,4 L19,12 L7,20 Z" />,
  help: <><circle cx={12} cy={12} r={9} /><path d="M9.5,9.5 C9.5,6 15,6 15,9.5 C15,12 12,12 12,14.5 M12,17.5 L12,18" /></>,
  flag: <path d="M5,21 L5,4 L17,4 L14,8.5 L17,13 L5,13" />,
  pin: <><circle cx={12} cy={9} r={4} /><path d="M12,13 L12,21" /></>,
  calendar: <><rect x={3} y={5} width={18} height={16} rx={1.5} /><path d="M3,10 L21,10 M8,3 L8,7 M16,3 L16,7" /></>,
  arrowRight: <path d="M4,12 L19,12 M13,6 L19,12 L13,18" />,
  arrowLeft: <path d="M20,12 L5,12 M11,6 L5,12 L11,18" />,
  restart: <><path d="M4,12 A8,8 0 1 0 7,6" /><path d="M7,2 L7,6 L11,6" /></>,
  logout: <><path d="M14,4 L5,4 L5,20 L14,20" /><path d="M10,12 L21,12 M17,8 L21,12 L17,16" /></>,
  trophy: <><path d="M7,4 L17,4 L17,9 C17,13 7,13 7,9 Z" /><path d="M12,13 L12,17 M8,20 L16,20 M7,6 L4,6 C4,9 6,10 7,10 M17,6 L20,6 C20,9 18,10 17,10" /></>,
  eye: <><path d="M2,12 C6,5 18,5 22,12 C18,19 6,19 2,12 Z" /><circle cx={12} cy={12} r={3} /></>,
  sound: <><path d="M4,9 L8,9 L13,5 L13,19 L8,15 L4,15 Z" /><path d="M16,9 C17.5,10.5 17.5,13.5 16,15 M18.5,7 C21.5,10 21.5,14 18.5,17" /></>,
}

export function Icon({ name, size = 20, title }: { name: string; size?: number; title?: string }): JSX.Element {
  const glyph = ICONS[name] ?? ICONS['help']!
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}
      fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      {glyph}
    </svg>
  )
}

/** Оценка дня: заполненная звезда или нейтральный контур. */
export function Star({ on, size = 22 }: { on: boolean; size?: number }): JSX.Element {
  return (
    <svg className="star" data-on={on} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12,2.5 L14.8,8.8 L21.5,9.3 L16.3,13.7 L18,20.5 L12,16.8 L6,20.5 L7.7,13.7 L2.5,9.3 L9.2,8.8 Z"
        fill={on ? 'var(--blue)' : 'none'} stroke={on ? 'var(--blue)' : 'var(--ink-faint)'} strokeWidth={on ? 1 : 1.4} strokeLinejoin="round" />
    </svg>
  )
}
