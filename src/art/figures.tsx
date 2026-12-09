import { t } from '../content-api'
import { INK, Ink } from './riso'

/**
 * Схемы уроков — рисунки в блокноте наставника. Каждая объясняет одну мысль страницы.
 * Подписи — content/ui/strings.ru.json → fig.<id>.<ключ>: в коде нет игрового текста.
 */

export const FIGURES = [
  'valueEye', 'valueSplit', 'essence', 'stopwatch', 'cycleVsLead', 'dayBar', 'wastes1', 'wastes2', 'wastes3',
  'fiveS', 'redTag', 'frequency', 'standardWork', 'template', 'naming', 'muraMuri', 'heijunkaWave', 'heijunkaBox',
  'multitask', 'littlesLaw', 'kanbanBoard', 'vsmMap', 'leadVsProcess', 'routeMarks', 'bottleneckFunnel', 'tocSteps',
  'queues', 'fiveWhysChain', 'evidence', 'blameVsSystem', 'pokayokePlug', 'preventDetect', 'pareto', 'pdcaWheel',
  'a3sheet', 'evidenceCards',
] as const

const B = INK.blue
const R = INK.red
const Y = INK.yellow
const K = INK.ink
const P = INK.paper
const line = { fill: 'none', stroke: K, strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

function Label({ x, y, k, id, size = 17, anchor = 'middle', color = K }: { x: number; y: number; k: string; id: string; size?: number; anchor?: 'start' | 'middle' | 'end'; color?: string }): JSX.Element {
  return <text x={x} y={y} textAnchor={anchor} fontSize={size} fontFamily="Caveat, cursive" fontWeight={600} fill={color}>{t(`fig.${id}.${k}`)}</text>
}

function Box({ x, y, w, h, fill = P, stroke = K }: { x: number; y: number; w: number; h: number; fill?: string; stroke?: string }): JSX.Element {
  return <rect x={x} y={y} width={w} height={h} rx={3} fill={fill} stroke={stroke} strokeWidth={2.2} />
}

function Arrow({ d }: { d: string }): JSX.Element {
  return <path d={d} {...line} markerEnd="url(#fig-arrow)" />
}

const DRAW: Record<string, (id: string) => JSX.Element> = {
  valueEye: (id) => <>
    <path d="M20,100 C40,68 92,68 112,100 C92,132 40,132 20,100 Z" {...line} fill={P} /><circle cx={66} cy={100} r={15} fill={B} /><circle cx={71} cy={95} r={4} fill={P} />
    <Arrow d="M124,100 L150,100" />
    {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={160 + i * 30} y={86} width={24} height={28} rx={3} stroke={K} strokeWidth={2} fill={i === 1 || i === 3 ? R : i === 2 ? 'url(#hatch-blue)' : P} strokeDasharray={i === 0 || i === 4 ? '4 3' : undefined} />)}
    <Label id={id} k="eye" x={66} y={150} /><Label id={id} k="value" x={205} y={70} color={R} /><Label id={id} k="waste" x={236} y={140} />
  </>,
  valueSplit: (id) => <>
    <rect x={20} y={80} width={70} height={40} fill={R} /><rect x={90} y={80} width={80} height={40} fill="url(#hatch-blue)" stroke={K} strokeWidth={2} />
    <rect x={170} y={80} width={130} height={40} fill="url(#dots-blue-fine)" stroke={K} strokeWidth={2} strokeDasharray="5 4" />
    <rect x={20} y={80} width={280} height={40} fill="none" stroke={K} strokeWidth={2.4} />
    <Label id={id} k="value" x={55} y={145} color={R} /><Label id={id} k="required" x={130} y={145} color={B} /><Label id={id} k="waste" x={235} y={145} />
    <Label id={id} k="title" x={160} y={60} size={20} />
  </>,
  essence: (id) => <>
    <Box x={60} y={20} w={170} h={165} />
    {[45, 65, 85, 105, 125, 145, 165].map((y, i) => <path key={y} d={`M76,${y} L${i === 3 ? 214 : 200 - (i % 3) * 12},${y}`} stroke={i === 3 ? K : B} strokeWidth={i === 3 ? 2.6 : 2} opacity={i === 3 ? 1 : 0.55} />)}
    <rect x={72} y={96} width={148} height={16} fill={Y} opacity={0.75} style={{ mixBlendMode: 'multiply' }} />
    <path d="M250,60 L236,100" {...line} stroke={R} strokeWidth={3} /><path d="M250,60 l-6,-12 l10,4 z" fill={R} />
    <Label id={id} k="ask" x={262} y={52} anchor="start" color={R} /><Label id={id} k="wrap" x={312} y={196} anchor="end" />
  </>,
  stopwatch: (id) => <>
    <circle cx={160} cy={110} r={64} {...line} fill={P} strokeWidth={3} /><circle cx={160} cy={110} r={54} fill="url(#dots-yellow-fine)" />
    {Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return <path key={i} d={`M${160 + Math.sin(a) * 48},${110 - Math.cos(a) * 48} L${160 + Math.sin(a) * 56},${110 - Math.cos(a) * 56}`} {...line} strokeWidth={i % 3 === 0 ? 3 : 1.6} /> })}
    <path d="M160,110 L160,68 M160,110 L190,124" {...line} stroke={R} strokeWidth={3.2} /><rect x={150} y={30} width={20} height={14} rx={2} fill={K} />
    <Label id={id} k="note" x={250} y={180} anchor="middle" />
  </>,
  cycleVsLead: (id) => <>
    <path d="M20,110 L300,110" {...line} strokeWidth={3} /><path d="M20,100 L20,120 M300,100 L300,120" {...line} />
    <rect x={240} y={102} width={14} height={16} fill={R} />
    <path d="M20,80 C20,70 300,70 300,80" {...line} stroke={B} /><Label id={id} k="lead" x={160} y={62} color={B} />
    <path d="M247,128 L247,150" {...line} stroke={R} /><Label id={id} k="cycle" x={247} y={170} color={R} />
    <Label id={id} k="wait" x={120} y={140} />
  </>,
  dayBar: (id) => <>
    {[[20, 18, R], [38, 40, 'url(#dots-blue)'], [78, 12, R], [90, 50, 'url(#hatch-blue)'], [140, 20, R], [160, 60, 'url(#dots-blue)'], [220, 14, R], [234, 66, 'url(#dots-blue-fine)']].map(([x, w, f], i) =>
      <rect key={i} x={x as number} y={80} width={w as number} height={40} fill={f as string} />)}
    <rect x={20} y={80} width={280} height={40} fill="none" stroke={K} strokeWidth={2.4} />
    <Label id={id} k="start" x={20} y={145} anchor="start" /><Label id={id} k="end" x={300} y={145} anchor="end" />
    <Label id={id} k="value" x={88} y={65} color={R} />
  </>,
  wastes1: (id) => <>
    {[0, 1, 2].map((i) => <rect key={i} x={30 + i * 6} y={60 - i * 6} width={56} height={72} fill={P} stroke={K} strokeWidth={2} />)}
    <path d="M140,140 L200,140 L196,60 L144,60 Z" {...line} fill={P} />{[70, 82, 94, 106, 118, 130].map((y) => <path key={y} d={`M148,${y} L192,${y}`} stroke={B} strokeWidth={6} />)}
    <path d="M240,50 L290,50 L268,95 L290,140 L240,140 L262,95 Z" {...line} fill={P} /><path d="M252,130 L278,130 L265,110 Z" fill={Y} />
    <Label id={id} k="over" x={64} y={170} /><Label id={id} k="stock" x={170} y={170} /><Label id={id} k="wait" x={265} y={170} />
  </>,
  wastes2: (id) => <>
    <Box x={20} y={70} w={44} h={40} /><Box x={100} y={70} w={44} h={40} fill="url(#dots-blue-fine)" /><Arrow d="M66,82 L96,82" /><Arrow d="M98,100 L68,100" />
    <circle cx={190} cy={86} r={20} {...line} fill={P} /><path d="M204,100 L222,118" {...line} strokeWidth={4} />
    <Box x={248} y={60} w={50} h={60} /><Box x={256} y={68} w={50} h={60} fill="url(#hatch-red)" />
    <Label id={id} k="transport" x={82} y={150} size={15} /><Label id={id} k="motion" x={190} y={178} size={15} /><Label id={id} k="process" x={262} y={150} size={15} />
  </>,
  wastes3: (id) => <>
    <Box x={40} y={40} w={90} h={110} />{[60, 76, 92, 108].map((y) => <path key={y} d={`M54,${y} L116,${y}`} stroke={B} strokeWidth={2} opacity={0.6} />)}
    <path d="M60,70 L112,128 M112,70 L60,128" {...line} stroke={R} strokeWidth={5} />
    <circle cx={230} cy={70} r={18} {...line} fill={P} /><path d="M205,140 C205,105 255,105 255,140" {...line} fill={P} />
    <path d="M262,40 C262,24 286,24 286,40 C286,50 278,52 278,60 L270,60 C270,52 262,50 262,40 Z" fill={Y} stroke={K} strokeWidth={2} />
    <path d="M256,28 L292,66" {...line} stroke={R} strokeWidth={3} />
    <Label id={id} k="defect" x={85} y={175} /><Label id={id} k="talent" x={230} y={175} size={15} />
  </>,
  fiveS: (id) => <>
    {[0, 1, 2, 3, 4].map((i) => <g key={i}><rect x={20 + i * 58} y={150 - i * 26} width={56} height={26 + i * 26} fill={i < 3 ? R : 'url(#dots-blue-fine)'} stroke={K} strokeWidth={2} />
      <text x={48 + i * 58} y={170 - i * 26 + i * 0} textAnchor="middle" fontSize={16} fontFamily="Oswald, sans-serif" fontWeight={600} fill={i < 3 ? P : K}>{`S${i + 1}`}</text></g>)}
    <Label id={id} k="today" x={100} y={40} color={R} size={20} />
  </>,
  redTag: (id) => <>
    <path d="M90,50 L200,50 L240,100 L200,150 L90,150 Z" fill={R} stroke={K} strokeWidth={2.4} /><circle cx={205} cy={100} r={8} fill={P} stroke={K} strokeWidth={2} />
    <path d="M213,100 C250,100 270,70 300,60" {...line} strokeDasharray="3 4" />
    <Label id={id} k="tag" x={145} y={92} color={P} size={18} /><Label id={id} k="term" x={145} y={124} color={P} />
  </>,
  frequency: (id) => <>
    <circle cx={140} cy={100} r={88} fill="url(#dots-blue-fine)" stroke={K} strokeWidth={2} /><circle cx={140} cy={100} r={58} fill={P} stroke={K} strokeWidth={2} /><circle cx={140} cy={100} r={28} fill={Y} stroke={K} strokeWidth={2} />
    <Label id={id} k="daily" x={140} y={105} size={15} /><Label id={id} k="weekly" x={140} y={62} size={15} /><Label id={id} k="yearly" x={140} y={26} size={15} />
    <path d="M255,60 L300,60 L310,75 L300,90 L255,90 Z" fill={R} stroke={K} strokeWidth={2} /><Label id={id} k="never" x={280} y={115} color={R} />
  </>,
  standardWork: (id) => <>
    <Box x={30} y={30} w={150} h={140} />{['1', '2', '3', '4'].map((n, i) => <g key={n}><circle cx={52} cy={58 + i * 30} r={10} fill={R} /><text x={52} y={63 + i * 30} textAnchor="middle" fontSize={13} fontFamily="Oswald, sans-serif" fill={P}>{n}</text><path d={`M70,${58 + i * 30} L160,${58 + i * 30}`} stroke={B} strokeWidth={3} /></g>)}
    <path d="M210,70 A50,50 0 1 1 210,140" {...line} stroke={B} strokeWidth={3} markerEnd="url(#fig-arrow)" />
    <Label id={id} k="loop" x={250} y={190} />
  </>,
  template: (id) => <>
    <Box x={30} y={30} w={120} h={150} />{[55, 80, 105, 130].map((y) => <g key={y}><path d={`M44,${y} L80,${y}`} stroke={K} strokeWidth={2} /><rect x={86} y={y - 8} width={52} height={12} fill="url(#dots-yellow)" stroke={B} strokeWidth={1} /></g>)}
    <text x={250} y={80} textAnchor="middle" fontSize={34} fontFamily="Oswald, sans-serif" fill={B} textDecoration="line-through">22</text>
    <text x={250} y={140} textAnchor="middle" fontSize={44} fontFamily="Oswald, sans-serif" fontWeight={600} fill={R}>7</text>
    <Label id={id} k="min" x={250} y={170} />
  </>,
  naming: (id) => <>
    <Box x={20} y={40} w={280} h={44} fill="url(#dots-red-fine)" /><text x={36} y={68} fontSize={16} fontFamily="JetBrains Mono, monospace" fill={K}>Документ1.docx</text><path d="M210,52 L230,72 M230,52 L210,72" {...line} stroke={R} strokeWidth={4} />
    <Box x={20} y={110} w={280} h={44} /><text x={30} y={138} fontSize={12.5} fontFamily="JetBrains Mono, monospace" fill={K}>2026-09-12_4400_Селиверстова.docx</text><path d="M272,132 l6,6 l12,-14" {...line} stroke={INK.green} strokeWidth={4} />
    <Label id={id} k="rule" x={160} y={186} />
  </>,
  muraMuri: (id) => <>
    <path d="M160,30 L270,170 L50,170 Z" {...line} fill="url(#dots-yellow-fine)" />
    <Label id={id} k="mura" x={160} y={22} color={R} size={20} /><Label id={id} k="muri" x={286} y={186} color={B} size={20} /><Label id={id} k="muda" x={34} y={186} size={20} />
    <Arrow d="M190,70 L232,124" /><Arrow d="M220,160 L104,160" />
  </>,
  heijunkaWave: (id) => <>
    {[90, 40, 30, 50, 60].map((h, i) => <rect key={i} x={20 + i * 22} y={160 - h} width={16} height={h} fill={i === 0 ? R : 'url(#dots-blue)'} stroke={K} strokeWidth={1.6} />)}
    <Arrow d="M140,110 L180,110" />
    {[54, 54, 54, 54, 54].map((h, i) => <rect key={i} x={194 + i * 22} y={160 - h} width={16} height={h} fill="url(#dots-blue)" stroke={K} strokeWidth={1.6} />)}
    <path d="M190,106 L310,106" {...line} strokeDasharray="5 4" stroke={R} />
    <Label id={id} k="before" x={70} y={186} /><Label id={id} k="after" x={250} y={186} />
  </>,
  heijunkaBox: (id) => <>
    {[0, 1, 2, 3, 4].map((c) => <g key={c}><rect x={20 + c * 56} y={40} width={52} height={130} fill={P} stroke={K} strokeWidth={2} />
      {[0, 1, 2].map((r) => <rect key={r} x={26 + c * 56} y={50 + r * 38} width={40} height={30} rx={2} fill={[R, 'url(#dots-blue)', Y][(c + r) % 3]} stroke={K} strokeWidth={1.4} />)}</g>)}
    {['Пн', 'Вт', 'Ср', 'Чт', 'Пт'].map((d, c) => <text key={d} x={46 + c * 56} y={190} textAnchor="middle" fontSize={15} fontFamily="Oswald, sans-serif" fill={K}>{d}</text>)}
    <Label id={id} k="rule" x={160} y={28} />
  </>,
  multitask: (id) => <>
    {[60, 100, 140].map((y, i) => <path key={y} d={`M20,${y} L300,${y}`} stroke={B} strokeWidth={1.4} strokeDasharray="3 5" opacity={0.6} key-i={i} />)}
    <path d="M20,60 L70,60 M78,100 L120,100 M128,140 L170,140 M178,60 L220,60 M228,100 L270,100" {...line} strokeWidth={5} stroke={R} />
    {[74, 124, 174, 224].map((x) => <rect key={x} x={x - 4} y={50} width={8} height={100} fill="url(#hatch-blue)" />)}
    <Label id={id} k="switch" x={160} y={185} />
  </>,
  littlesLaw: (id) => <>
    <Label id={id} k="formula" x={160} y={70} size={24} />
    <text x={160} y={140} textAnchor="middle" fontSize={44} fontFamily="Oswald, sans-serif" fontWeight={600} fill={K}>12 ÷ 4 = <tspan fill={R}>3</tspan></text>
    <Label id={id} k="units" x={160} y={178} />
  </>,
  kanbanBoard: (id) => <>
    {[0, 1, 2, 3].map((c) => <rect key={c} x={14 + c * 74} y={40} width={70} height={140} fill={c === 1 ? 'url(#dots-yellow-fine)' : P} stroke={K} strokeWidth={2} />)}
    {[[0, 3], [1, 3], [2, 2], [3, 4]].map(([c, n]) => Array.from({ length: n! }, (_, i) => <rect key={`${c}${i}`} x={22 + c! * 74} y={52 + i * 30} width={54} height={22} rx={2} fill={c === 1 ? R : P} stroke={K} strokeWidth={1.4} />))}
    <Label id={id} k="limit" x={123} y={30} color={R} size={19} />
  </>,
  vsmMap: (id) => <>
    {[0, 1, 2, 3].map((i) => <g key={i}><Box x={14 + i * 78} y={50} w={58} h={40} fill={i === 1 ? R : P} />{i < 3 && <path d={`M${80 + i * 78},96 l8,-16 l8,16 z`} fill={Y} stroke={K} strokeWidth={1.6} />}</g>)}
    <path d="M14,140 L72,140 L72,160 L92,160 L92,140 L150,140 L150,160 L170,160 L170,140 L228,140 L228,160 L248,160 L248,140 L306,140" {...line} strokeWidth={2.2} />
    <Label id={id} k="work" x={43} y={132} size={14} /><Label id={id} k="wait" x={82} y={180} size={14} />
  </>,
  leadVsProcess: (id) => <>
    <rect x={20} y={70} width={280} height={30} fill="url(#dots-blue)" stroke={K} strokeWidth={2} />
    {[20, 90, 170, 240].map((x) => <rect key={x} x={x} y={70} width={6} height={30} fill={R} />)}
    <Label id={id} k="work" x={60} y={130} color={R} size={22} /><Label id={id} k="life" x={220} y={130} color={B} size={22} />
    <text x={160} y={175} textAnchor="middle" fontSize={26} fontFamily="Oswald, sans-serif" fill={K}>≈ 2 %</text>
  </>,
  routeMarks: (id) => <>
    {[[70, R, 'value'], [160, B, 'required'], [250, K, 'waste']].map(([x, c, k]) => <g key={k as string}>
      <circle cx={x as number} cy={90} r={38} fill="none" stroke={c as string} strokeWidth={4} /><circle cx={x as number} cy={90} r={30} fill="none" stroke={c as string} strokeWidth={1.5} />
      <Label id={id} k={k as string} x={x as number} y={96} color={c as string} size={16} /></g>)}
    <path d="M222,62 L278,118" {...line} stroke={R} strokeWidth={4} />
  </>,
  bottleneckFunnel: (id) => <>
    <path d="M20,50 L130,50 L150,85 L150,115 L130,150 L20,150 Z M170,85 L300,60 L300,140 L170,115 Z" {...line} fill="url(#dots-blue-fine)" />
    <rect x={150} y={85} width={20} height={30} fill={R} />
    {[40, 60, 80, 100, 50, 70, 90, 110, 120].map((x, i) => <circle key={i} cx={x} cy={i < 4 ? 80 : 115} r={6} fill={K} />)}
    <Label id={id} k="neck" x={160} y={180} color={R} />
  </>,
  tocSteps: (id) => <>
    {[0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * Math.PI * 2 - Math.PI / 2; const x = 160 + Math.cos(a) * 70; const y = 100 + Math.sin(a) * 70
      return <g key={i}><circle cx={x} cy={y} r={20} fill={i === 0 ? R : P} stroke={K} strokeWidth={2.2} /><text x={x} y={y + 6} textAnchor="middle" fontSize={18} fontFamily="Oswald, sans-serif" fill={i === 0 ? P : K}>{i + 1}</text></g> })}
    <circle cx={160} cy={100} r={70} fill="none" stroke={B} strokeWidth={1.6} strokeDasharray="4 6" />
    <Label id={id} k="find" x={160} y={196} />
  </>,
  queues: (id) => <>
    {[[50, 3], [160, 12], [270, 2]].map(([x, n]) => <g key={x}><rect x={x! - 36} y={150} width={72} height={10} fill={K} />
      {Array.from({ length: n! }, (_, i) => <rect key={i} x={x! - 22} y={140 - i * 9} width={44} height={8} fill={n! > 5 ? R : P} stroke={K} strokeWidth={1.2} />)}</g>)}
    <Label id={id} k="here" x={160} y={185} color={R} />
  </>,
  fiveWhysChain: (id) => <>
    {[0, 1, 2, 3, 4].map((i) => <g key={i}><rect x={30 + i * 28} y={20 + i * 32} width={150} height={24} rx={3} fill={i === 4 ? R : P} stroke={K} strokeWidth={2} />
      <text x={105 + i * 28} y={37 + i * 32} textAnchor="middle" fontSize={15} fontFamily="Caveat, cursive" fontWeight={600} fill={i === 4 ? P : K}>{t(`fig.${id}.why`)}</text></g>)}
    <Label id={id} k="root" x={262} y={176} color={R} />
  </>,
  evidence: (id) => <>
    <path d="M40,60 L120,60 L130,72 L230,72 L230,170 L40,170 Z" {...line} fill="url(#dots-yellow-fine)" />
    <Box x={90} y={40} w={110} h={110} />{[62, 78, 94, 110].map((y) => <path key={y} d={`M104,${y} L186,${y}`} stroke={B} strokeWidth={2} />)}
    <circle cx={240} cy={70} r={26} {...line} fill={P} /><path d="M258,90 L290,124" {...line} strokeWidth={5} />
    <Label id={id} k="fact" x={160} y={194} />
  </>,
  blameVsSystem: (id) => <>
    <circle cx={80} cy={70} r={20} {...line} fill={P} /><path d="M50,150 C50,110 110,110 110,150" {...line} fill={P} /><path d="M30,40 L130,160" {...line} stroke={R} strokeWidth={4} />
    <circle cx={236} cy={96} r={36} {...line} fill="url(#dots-blue-fine)" />{Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return <rect key={i} x={230 + Math.cos(a) * 40} y={90 + Math.sin(a) * 40} width={12} height={12} fill={K} /> })}
    <circle cx={236} cy={96} r={12} fill={P} stroke={K} strokeWidth={2} />
    <Label id={id} k="who" x={80} y={186} /><Label id={id} k="what" x={236} y={186} color={B} />
  </>,
  pokayokePlug: (id) => <>
    <path d="M40,70 L120,70 L120,130 L60,130 L40,110 Z" {...line} fill={R} /><path d="M120,85 L150,85 M120,115 L150,115" {...line} strokeWidth={5} />
    <path d="M190,60 L280,60 L280,140 L210,140 L190,120 Z" {...line} fill="url(#dots-blue-fine)" /><path d="M190,85 L210,85 M190,115 L210,115" {...line} stroke={P} strokeWidth={6} />
    <Label id={id} k="oneway" x={160} y={180} />
  </>,
  preventDetect: (id) => <>
    {[[R, 260, 'prevent'], ['url(#dots-blue)', 160, 'detect'], ['url(#dots-blue-fine)', 14, 'hope']].map(([f, w, k], i) => <g key={k as string}>
      <rect x={20} y={40 + i * 50} width={w as number} height={30} fill={f as string} stroke={K} strokeWidth={2} /><Label id={id} k={k as string} x={(w as number) + 30} y={62 + i * 50} anchor="start" /></g>)}
  </>,
  pareto: (id) => <>
    {[100, 64, 40, 24, 14, 8].map((h, i) => <rect key={i} x={30 + i * 44} y={170 - h} width={34} height={h} fill={i < 2 ? R : 'url(#dots-blue)'} stroke={K} strokeWidth={1.6} />)}
    <path d="M47,70 L91,44 L135,30 L179,22 L223,18 L267,16" {...line} stroke={B} />
    <Label id={id} k="first" x={90} y={190} color={R} />
  </>,
  pdcaWheel: (id) => <>
    <path d="M10,180 L310,90" {...line} strokeWidth={3} />
    <circle cx={160} cy={84} r={56} fill={P} stroke={K} strokeWidth={2.4} /><path d="M160,28 L160,140 M104,84 L216,84" {...line} />
    {[['P', 138, 70], ['D', 182, 70], ['C', 182, 110], ['A', 138, 110]].map(([s, x, y]) => <text key={s as string} x={x as number} y={y as number} textAnchor="middle" fontSize={22} fontFamily="Oswald, sans-serif" fontWeight={600} fill={s === 'A' ? R : K}>{s}</text>)}
    <path d="M118,150 L150,150 L134,128 Z" fill={R} stroke={K} strokeWidth={2} transform="rotate(-17 134 140)" />
    <Label id={id} k="wedge" x={86} y={178} color={R} />
  </>,
  a3sheet: (id) => <>
    <Box x={30} y={20} w={260} h={170} />
    <path d="M160,20 L160,190 M30,62 L160,62 M30,104 L160,104 M30,146 L160,146 M160,76 L290,76 M160,132 L290,132" stroke={K} strokeWidth={1.6} />
    {['s1', 's2', 's3', 's4', 's5', 's6', 's7'].map((k, i) => <Label key={k} id={id} k={k} size={14} anchor="start" x={i < 4 ? 38 : 168} y={i < 4 ? 40 + i * 42 : 40 + (i - 4) * 56} />)}
  </>,
  evidenceCards: (id) => <>
    {[-18, -6, 6, 18].map((a, i) => <g key={a} transform={`rotate(${a} 160 190)`}><rect x={120} y={50} width={80} height={110} rx={4} fill={i === 3 ? R : P} stroke={K} strokeWidth={2.2} />
      <text x={160} y={110} textAnchor="middle" fontSize={26} fontFamily="Oswald, sans-serif" fontWeight={600} fill={i === 3 ? P : B}>{['%', 'дн', '5?', '✓'][i]}</text></g>)}
    <Label id={id} k="ammo" x={160} y={30} />
  </>,
}

export function Figure({ id, className }: { id: string; className?: string }): JSX.Element {
  const draw = DRAW[id]
  return (
    <svg className={className ?? 'figure'} viewBox="0 0 320 200" role="img" aria-label={t(`fig.${id}.alt`)}>
      <defs>
        <marker id="fig-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={K} />
        </marker>
      </defs>
      <Ink>{draw ? draw(id) : null}</Ink>
    </svg>
  )
}
