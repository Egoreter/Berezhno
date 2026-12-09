import { INK, Ink } from './riso'

/** Предметы со стола Валентины Игоревны — для 5S-спринта (день 4) и фона кабинета. */

export const SPRITES = ['stamp', 'calendar', 'mugs', 'binder', 'box', 'folder', 'pen', 'papers', 'book', 'stapler', 'forms', 'cable', 'sticky', 'seal'] as const

const K = INK.ink
const s = { stroke: K, strokeWidth: 2.6, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }

const DRAW: Record<string, JSX.Element> = {
  stamp: <><rect x={34} y={18} width={32} height={30} rx={14} fill={INK.red} {...s} /><rect x={44} y={46} width={12} height={14} fill={INK.paper} {...s} /><rect x={22} y={60} width={56} height={16} rx={3} fill="url(#dots-blue)" {...s} /><rect x={20} y={76} width={60} height={6} fill={INK.blue} /></>,
  calendar: <><rect x={18} y={20} width={64} height={66} rx={3} fill={INK.paper} {...s} /><rect x={18} y={20} width={64} height={30} fill="url(#dots-yellow)" /><path d="M36,44 C36,32 48,30 50,36 C52,30 64,32 64,44 C64,48 58,50 50,50 C42,50 36,48 36,44 Z" fill={INK.paper} {...s} strokeWidth={1.8} /><path d="M38,34 L40,28 L44,33 M62,34 L60,28 L56,33" {...s} strokeWidth={1.6} fill="none" /><text x={50} y={78} textAnchor="middle" fontSize={16} fontFamily="Oswald, sans-serif" fill={INK.blue}>2019</text><path d="M30,14 L30,26 M70,14 L70,26" {...s} /></>,
  mugs: <>{[14, 40, 66].map((x) => <g key={x}><rect x={x} y={44} width={22} height={30} rx={3} fill={x === 40 ? INK.red : 'url(#dots-blue)'} {...s} /><path d={`M${x + 22},50 C${x + 30},50 ${x + 30},66 ${x + 22},66`} fill="none" {...s} /></g>)}</>,
  binder: <><rect x={24} y={14} width={46} height={72} rx={2} fill={INK.blue} {...s} /><rect x={30} y={24} width={34} height={14} fill={INK.paper} /><path d="M33,31 L60,31" stroke={INK.red} strokeWidth={3} /><circle cx={47} cy={66} r={6} fill={INK.paper} {...s} /><rect x={70} y={18} width={8} height={64} fill={INK.yellow} {...s} /></>,
  box: <><path d="M14,40 L50,28 L86,40 L86,82 L50,92 L14,82 Z" fill="url(#dots-yellow)" {...s} /><path d="M14,40 L50,52 L86,40 M50,52 L50,92" fill="none" {...s} /><path d="M24,58 L42,64" stroke={INK.red} strokeWidth={3} /></>,
  folder: <><path d="M14,30 L40,30 L46,38 L86,38 L86,80 L14,80 Z" fill="url(#dots-green)" {...s} /><path d="M14,46 L86,46" {...s} /><rect x={30} y={56} width={40} height={12} fill={INK.paper} {...s} strokeWidth={1.6} /></>,
  pen: <><path d="M22,80 L70,20 L80,28 L32,88 Z" fill={INK.blue} {...s} /><path d="M22,80 L18,92 L32,88" fill={INK.paper} {...s} /><path d="M66,25 L76,33" stroke={INK.red} strokeWidth={4} /></>,
  papers: <>{[0, 1, 2, 3].map((i) => <rect key={i} x={18 + i * 4} y={22 + i * 5} width={56} height={60} fill={INK.paper} {...s} transform={`rotate(${-6 + i * 4} 50 50)`} />)}<path d="M34,52 L66,52 M34,60 L60,60" stroke={INK.blue} strokeWidth={2} /></>,
  book: <><rect x={20} y={16} width={56} height={70} rx={2} fill="url(#dots-red)" {...s} /><rect x={20} y={16} width={10} height={70} fill={INK.red} {...s} /><rect x={38} y={30} width={30} height={10} fill={INK.paper} {...s} strokeWidth={1.6} /><text x={53} y={68} textAnchor="middle" fontSize={14} fontFamily="Oswald, sans-serif" fill={K}>2017</text></>,
  stapler: <><path d="M14,70 L86,70 L86,80 L14,80 Z" fill={INK.blue} {...s} /><path d="M16,66 L80,52 C86,52 88,58 84,62 L16,70 Z" fill={INK.red} {...s} /></>,
  forms: <>{[0, 1, 2].map((i) => <rect key={i} x={22 + i * 3} y={20 + i * 4} width={54} height={64} fill={INK.paper} {...s} />)}<path d="M34,40 L70,40 M34,50 L70,50 M34,60 L70,60 M34,70 L56,70" stroke={INK.blue} strokeWidth={2} /><path d="M30,40 L31,40 M30,50 L31,50" stroke={K} strokeWidth={3} /></>,
  cable: <><path d="M20,30 C40,20 60,80 80,60 C90,52 80,40 70,46 C60,52 70,78 50,84 C30,90 20,70 30,60" fill="none" stroke={INK.ink} strokeWidth={3.5} /><rect x={12} y={22} width={16} height={12} rx={2} fill={INK.paper} {...s} /><path d="M14,22 L14,16 M20,22 L20,16" {...s} /></>,
  sticky: <><rect x={22} y={24} width={40} height={40} fill={INK.yellow} {...s} transform="rotate(-8 42 44)" /><rect x={40} y={40} width={40} height={40} fill="url(#dots-red)" {...s} transform="rotate(6 60 60)" /></>,
  seal: <><circle cx={50} cy={54} r={28} fill={INK.paper} {...s} /><circle cx={50} cy={54} r={20} fill="none" stroke={INK.blue} strokeWidth={2} strokeDasharray="3 3" /><path d="M50,40 L54,50 L64,50 L56,57 L59,67 L50,61 L41,67 L44,57 L36,50 L46,50 Z" fill={INK.red} /><rect x={42} y={14} width={16} height={14} rx={3} fill={INK.blue} {...s} /></>,
}

export function Sprite({ id, size = 64 }: { id: string; size?: number }): JSX.Element {
  return (
    <svg className="sprite" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <Ink>{DRAW[id] ?? null}</Ink>
    </svg>
  )
}
