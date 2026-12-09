import { INK, Ink, type InkName } from './riso'
import type { MoodId } from '../content-api'

/**
 * Портреты в технике ризографа. Девять героев и два ключевых гражданина собраны вручную
 * из деталей (лицо, причёска, очки, одежда, аксессуар); остальные граждане — из тех же
 * деталей по хэшу имени: один и тот же человек всегда выглядит одинаково.
 * Краски: синяя — контур, волосы, одежда; красная (со сдвигом) — кожа растром, акценты;
 * жёлтая и зелёная — редкие акценты и фон.
 */

type Face = 'oval' | 'round' | 'long' | 'square'
type Hair = 'short' | 'side' | 'messy' | 'bald' | 'bob' | 'sleek' | 'long' | 'bun' | 'ponytail' | 'perm' | 'kerchief' | 'crop'
type HairTone = 'dark' | 'grey' | 'red' | 'blond'
type Top = 'turtleneck' | 'cardigan' | 'suit' | 'blazer' | 'hoodie' | 'blouse' | 'dress' | 'jacket'
type Accent = 'scarf' | 'tie' | 'headphones' | 'badge' | 'beads' | 'pencil' | 'phone' | 'chain' | 'stopwatch' | 'shawl'

export type PortraitSpec = {
  face: Face
  hair: Hair
  hairTone: HairTone
  glasses: 'round' | 'rect' | 'half' | null
  top: Top
  topInk: InkName
  accents: readonly Accent[]
  facial: 'mustache' | 'stubble' | 'beard' | null
  age: number
  bg: InkName
  freckles?: boolean
  heavyBrows?: boolean
}

const CAST: Record<string, PortraitSpec> = {
  nina: { face: 'oval', hair: 'bob', hairTone: 'grey', glasses: 'round', top: 'turtleneck', topInk: 'blue', accents: ['scarf'], facial: null, age: 52, bg: 'yellow' },
  lyuba: { face: 'round', hair: 'bun', hairTone: 'red', glasses: null, top: 'cardigan', topInk: 'green', accents: ['pencil'], facial: null, age: 26, bg: 'blue', freckles: true },
  plotnikov: { face: 'long', hair: 'bald', hairTone: 'grey', glasses: 'half', top: 'suit', topInk: 'blue', accents: ['tie'], facial: 'mustache', age: 58, bg: 'red' },
  shumskaya: { face: 'oval', hair: 'sleek', hairTone: 'dark', glasses: null, top: 'blazer', topInk: 'red', accents: ['phone'], facial: null, age: 47, bg: 'blue' },
  gai: { face: 'square', hair: 'messy', hairTone: 'dark', glasses: null, top: 'hoodie', topInk: 'blue', accents: ['headphones'], facial: 'stubble', age: 34, bg: 'green' },
  elvira: { face: 'oval', hair: 'ponytail', hairTone: 'dark', glasses: null, top: 'blouse', topInk: 'red', accents: ['badge'], facial: null, age: 23, bg: 'green' },
  ratnikov: { face: 'square', hair: 'short', hairTone: 'grey', glasses: null, top: 'suit', topInk: 'blue', accents: ['tie'], facial: null, age: 55, bg: 'yellow', heavyBrows: true },
  sekretar: { face: 'round', hair: 'perm', hairTone: 'red', glasses: 'rect', top: 'blouse', topInk: 'blue', accents: ['beads', 'chain'], facial: null, age: 61, bg: 'green' },
  arkhiv: { face: 'long', hair: 'bun', hairTone: 'grey', glasses: 'round', top: 'dress', topInk: 'blue', accents: ['shawl', 'chain'], facial: null, age: 59, bg: 'yellow' },
  cit_kovalyov: { face: 'square', hair: 'short', hairTone: 'dark', glasses: null, top: 'jacket', topInk: 'green', accents: [], facial: null, age: 31, bg: 'blue' },
  cit_selivestrova: { face: 'round', hair: 'kerchief', hairTone: 'grey', glasses: 'round', top: 'cardigan', topInk: 'blue', accents: [], facial: null, age: 67, bg: 'yellow' },
}

export function isCast(id: string): boolean {
  return id in CAST
}

/* ─── Процедурные граждане ────────────────────────────────────────── */

/** FNV-1a: детерминированно и без Math.random. */
function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/** Пол по ФИО: отчество на «-вна» или фамилия на «-а/-я» без «-вич». Портрету не нужна точность паспорта. */
export function looksFemale(name: string): boolean {
  if (/вич\b/.test(name)) return false
  if (/вна\b/.test(name)) return true
  return /[ая]$/.test(name.split(' ')[0] ?? '')
}

const INKS: readonly InkName[] = ['blue', 'red', 'green', 'yellow']

export function specFor(id: string, name: string, age: number): PortraitSpec {
  const cast = CAST[id]
  if (cast) return cast
  const h = hash(id)
  const pick = <T,>(list: readonly T[], salt: number): T => list[(h >>> salt) % list.length]!
  const female = looksFemale(name)
  const grey = age >= 60 || (age >= 48 && (h & 1) === 1)
  const hair: Hair = female
    ? pick(age >= 60 ? ['perm', 'bun', 'kerchief', 'bob'] as const : ['long', 'bob', 'ponytail', 'crop', 'bun'] as const, 5)
    : pick(age >= 50 ? ['bald', 'short', 'side'] as const : ['short', 'side', 'messy'] as const, 5)
  const topInk = pick(INKS.filter((i) => i !== 'yellow'), 9)
  return {
    face: pick(['oval', 'round', 'long', 'square'] as const, 3),
    hair,
    hairTone: grey ? 'grey' : pick(['dark', 'dark', 'red', 'blond'] as const, 7),
    glasses: ((h >>> 13) % 100) < (age > 50 ? 55 : 18) ? pick(['round', 'rect'] as const, 15) : null,
    top: pick(female ? ['cardigan', 'blouse', 'dress', 'jacket'] as const : ['jacket', 'suit', 'hoodie', 'cardigan'] as const, 11),
    topInk,
    accents: [],
    facial: female ? null : ((h >>> 17) % 100) < 25 ? pick(['mustache', 'beard', 'stubble'] as const, 19) : null,
    age,
    bg: pick(INKS.filter((i) => i !== topInk), 21),
  }
}

/* ─── Геометрия ───────────────────────────────────────────────────── */

const HEAD: Record<Face, string> = {
  oval: 'M60,27 C73,27 81,38 81,52 C81,66 72,77 60,77 C48,77 39,66 39,52 C39,38 47,27 60,27 Z',
  round: 'M60,28 C74,28 83,38 83,53 C83,67 73,76 60,76 C47,76 37,67 37,53 C37,38 46,28 60,28 Z',
  long: 'M60,25 C72,25 79,36 79,52 C79,68 71,80 60,80 C49,80 41,68 41,52 C41,36 48,25 60,25 Z',
  square: 'M60,27 C74,27 82,35 82,50 C82,62 80,72 72,76 C67,78 53,78 48,76 C40,72 38,62 38,50 C38,35 46,27 60,27 Z',
}

const BODY = 'M8,122 C12,99 28,88 46,85 L74,85 C92,88 108,99 112,122 Z'

const HAIR_BACK: Partial<Record<Hair, string>> = {
  long: 'M35,96 C28,62 32,24 60,23 C88,24 92,62 85,96 L76,96 L77,52 C71,41 49,41 43,52 L44,96 Z',
  bob: 'M35,68 C31,40 41,23 60,23 C79,23 89,40 85,68 C82,71 78,70 77,66 L77,50 L43,50 L43,66 C42,70 38,71 35,68 Z',
  sleek: 'M37,72 C33,42 42,23 60,23 C78,23 87,42 83,72 L77,72 L77,48 L43,48 L43,72 Z',
  ponytail: 'M76,38 C93,44 97,70 88,92 C85,74 82,58 75,48 Z',
  perm: 'M40,64 C28,58 30,44 36,40 C32,28 44,18 54,22 C58,14 72,16 74,24 C84,22 92,34 86,42 C94,50 90,62 80,64 Z',
}

const HAIR_FRONT: Record<Hair, string> = {
  short: 'M39,50 C37,32 48,24 60,24 C73,24 83,32 81,50 C78,41 72,36 60,36 C48,36 42,41 39,50 Z',
  side: 'M39,53 C36,31 49,22 62,23 C77,24 84,34 81,52 C78,41 70,34 54,38 C48,40 43,45 39,53 Z',
  messy: 'M38,52 C36,30 44,22 52,24 L55,18 L59,24 L64,17 L67,24 L74,20 L73,27 C81,30 84,40 82,52 C79,42 73,36 60,37 C49,37 42,43 38,52 Z',
  bald: 'M39,58 C37,48 39,41 43,38 L46,50 C44,52 42,55 39,58 Z M81,58 C83,48 81,41 77,38 L74,50 C76,52 78,55 81,58 Z',
  bob: 'M41,47 C45,33 56,29 66,31 C74,33 79,40 79,47 C70,40 57,39 41,49 Z',
  sleek: 'M40,50 C42,34 52,27 62,28 C72,29 79,36 80,48 C72,38 64,36 58,37 L52,46 C48,44 44,46 40,50 Z',
  long: 'M41,48 C44,33 54,27 62,28 C73,30 79,38 79,48 C71,40 60,39 50,42 C46,43 43,45 41,48 Z',
  bun: 'M40,50 C38,33 48,26 60,26 C73,26 82,33 80,50 C77,40 70,35 60,35 C50,35 43,40 40,50 Z M52,20 C52,13 68,13 68,20 C68,27 52,27 52,20 Z',
  ponytail: 'M40,50 C38,33 48,26 60,26 C73,26 82,33 80,50 C77,40 70,35 60,35 C50,35 43,40 40,50 Z',
  perm: 'M40,48 C38,38 44,30 50,30 C52,25 58,24 62,27 C66,24 74,26 75,31 C80,32 83,40 80,48 C74,40 66,37 58,38 C50,39 44,43 40,48 Z',
  kerchief: 'M33,58 C32,31 45,19 60,19 C75,19 88,31 87,58 C81,48 72,41 60,41 C48,41 39,48 33,58 Z M51,78 L60,85 L69,78 L66,93 L54,93 Z',
  crop: 'M39,52 C37,31 49,23 61,24 C76,25 84,35 81,50 C76,43 68,39 60,40 C54,40 49,43 46,47 L44,55 C42,53 40,53 39,52 Z',
}

const TONE: Record<HairTone, { ink: InkName; fill: string }> = {
  dark: { ink: 'blue', fill: INK.blue },
  grey: { ink: 'blue', fill: 'url(#dots-blue)' },
  red: { ink: 'red', fill: INK.red },
  blond: { ink: 'yellow', fill: INK.yellow },
}

type FaceGeom = { brows: [string, string]; eyes: JSX.Element; mouth: JSX.Element }

function faceFor(mood: MoodId, stroke: string): FaceGeom {
  const eye = (cx: number, r = 1.9, ry = 2.3): JSX.Element => <ellipse cx={cx} cy={54} rx={r} ry={ry} fill={stroke} />
  const dots = <>{eye(52)}{eye(68)}</>
  const line = (d: string): JSX.Element => <path d={d} fill="none" stroke={stroke} strokeWidth={1.7} strokeLinecap="round" />
  switch (mood) {
    case 'smile':
      return {
        brows: ['M47,46 Q51,44 56,46', 'M64,46 Q69,44 73,46'],
        eyes: <>{line('M49,55 Q52,52 55,55')}{line('M65,55 Q68,52 71,55')}</>,
        mouth: line('M53,66 Q60,73 67,66'),
      }
    case 'worried':
      return { brows: ['M47,48 L56,44.5', 'M64,44.5 L73,48'], eyes: dots, mouth: line('M54,69 Q57,66.5 60,68 Q63,69.5 66,67.5') }
    case 'stern':
      return {
        brows: ['M46,44.5 L56,48', 'M64,48 L74,44.5'],
        eyes: <>{eye(52, 2, 1.5)}{eye(68, 2, 1.5)}</>,
        mouth: line('M54,68.5 L66,68.5'),
      }
    case 'tired':
      return {
        brows: ['M47,48.5 L56,46.5', 'M64,46.5 L73,48.5'],
        eyes: <>{line('M49,54.5 L55,54.5')}{line('M65,54.5 L71,54.5')}{line('M50,58 Q52,59 54,58')}{line('M66,58 Q68,59 70,58')}</>,
        mouth: line('M55,69.5 Q60,67 65,69.5'),
      }
    case 'surprised':
      return {
        brows: ['M47,43 Q51,40 56,43', 'M64,43 Q69,40 73,43'],
        eyes: <>{eye(52, 2.6, 2.9)}{eye(68, 2.6, 2.9)}</>,
        mouth: <ellipse cx={60} cy={68.5} rx={2.6} ry={3.2} fill={stroke} />,
      }
    default:
      return { brows: ['M47,47 L56,46.5', 'M64,46.5 L73,47'], eyes: dots, mouth: line('M55,68 Q60,69.5 65,68') }
  }
}

function TopShape({ spec }: { spec: PortraitSpec }): JSX.Element {
  const c = INK[spec.topInk]
  const dots = `url(#dots-${spec.topInk})`
  const outline = { fill: 'none', stroke: INK.blue, strokeWidth: 1.5, strokeLinejoin: 'round' as const }
  switch (spec.top) {
    case 'turtleneck':
      return <><path d={BODY} fill={c} /><rect x={50} y={77} width={20} height={10} rx={3} fill={c} /><path d="M50,82 L70,82" {...outline} stroke={INK.paper} strokeWidth={1} /></>
    case 'cardigan':
      return <><path d={BODY} fill={dots} /><path d="M50,85 L60,108 L70,85 Z" fill={INK.paper} /><path d={BODY} {...outline} /><circle cx={60} cy={112} r={1.4} fill={INK.blue} /><circle cx={60} cy={118} r={1.4} fill={INK.blue} /></>
    case 'suit':
      return <><path d={BODY} fill={c} /><path d="M49,85 L60,104 L71,85 Z" fill={INK.paper} /><path d="M46,86 L56,104 L50,108 Z M74,86 L64,104 L70,108 Z" fill={INK.ink} opacity={0.5} /></>
    case 'blazer':
      return <><path d={BODY} fill={c} /><path d="M50,85 L60,100 L70,85 Z" fill={INK.paper} /><path d="M47,86 L57,100 L52,106 Z M73,86 L63,100 L68,106 Z" fill={INK.ink} opacity={0.35} /></>
    case 'hoodie':
      return <><path d={BODY} fill={c} /><path d="M40,90 C44,80 76,80 80,90 C72,86 48,86 40,90 Z" fill={INK.ink} opacity={0.4} /><path d="M55,90 L54,104 M65,90 L66,104" stroke={INK.paper} strokeWidth={1.4} /></>
    case 'blouse':
      return <><path d={BODY} fill={dots} /><path d="M49,85 L56,93 L60,87 L64,93 L71,85 Z" fill={INK.paper} stroke={INK.blue} strokeWidth={1.2} /><path d={BODY} {...outline} /></>
    case 'dress':
      return <><path d={BODY} fill={c} /><path d="M50,85 Q60,95 70,85" fill={INK.paper} /></>
    case 'jacket':
    default:
      return <><path d={BODY} fill={c} /><path d="M60,88 L60,122" stroke={INK.ink} strokeWidth={1.2} opacity={0.6} /><path d="M50,85 L56,96 L60,88 L64,96 L70,85" fill="none" stroke={INK.paper} strokeWidth={1.6} /></>
  }
}

function AccentShape({ accent, spec }: { accent: Accent; spec: PortraitSpec }): JSX.Element | null {
  switch (accent) {
    case 'scarf':
      return <path d="M46,84 C52,90 68,90 74,84 L76,90 C68,96 52,96 44,90 Z M64,92 L70,112 L62,114 L60,94 Z" fill={INK.red} />
    case 'tie':
      return <path d="M58,86 L62,86 L63.5,92 L60,110 L56.5,92 Z" fill={INK.red} />
    case 'headphones':
      return <><path d="M42,92 C42,80 78,80 78,92" fill="none" stroke={INK.red} strokeWidth={3} /><rect x={36} y={88} width={9} height={12} rx={3} fill={INK.red} /><rect x={75} y={88} width={9} height={12} rx={3} fill={INK.red} /></>
    case 'badge':
      return <><rect x={74} y={97} width={16} height={11} rx={1.5} fill={INK.yellow} /><path d="M77,101 L87,101 M77,104 L84,104" stroke={INK.blue} strokeWidth={1.2} /><path d="M82,97 L78,86" stroke={INK.blue} strokeWidth={1} /></>
    case 'beads':
      return <g fill={INK.yellow} stroke={INK.blue} strokeWidth={0.6}>{[48, 52, 56, 60, 64, 68, 72].map((x, i) => <circle key={x} cx={x} cy={88 + Math.abs(3 - i) * -0.9 + 3} r={2.1} />)}</g>
    case 'pencil':
      return <path d="M47,12 L71,26 L69.5,28.5 L45.5,14.5 Z" fill={INK.yellow} stroke={INK.blue} strokeWidth={0.8} />
    case 'phone':
      return <><rect x={78} y={42} width={9} height={22} rx={2} fill={INK.ink} /><path d="M80,74 C86,72 90,66 88,60" fill="none" stroke={INK.red} strokeWidth={3} strokeLinecap="round" /></>
    case 'chain':
      return spec.glasses ? <path d="M43,55 C40,70 44,82 52,86 M77,55 C80,70 76,82 68,86" fill="none" stroke={INK.yellow} strokeWidth={1.3} strokeDasharray="1.5 1.5" /> : null
    case 'stopwatch':
      return <><path d="M66,86 L72,100" stroke={INK.blue} strokeWidth={1} /><circle cx={73} cy={106} r={7} fill={INK.yellow} stroke={INK.blue} strokeWidth={1.4} /><path d="M73,106 L73,101.5 M73,98 L73,96" stroke={INK.blue} strokeWidth={1.4} /></>
    case 'shawl':
      return <path d="M14,112 C24,92 40,86 60,96 C80,86 96,92 106,112 C92,104 76,104 60,114 C44,104 28,104 14,112 Z" fill="url(#dots-red)" stroke={INK.red} strokeWidth={1} />
    default:
      return null
  }
}

function Glasses({ kind }: { kind: NonNullable<PortraitSpec['glasses']> }): JSX.Element {
  const s = { fill: 'none', stroke: INK.ink, strokeWidth: 1.5 }
  if (kind === 'round') return <g {...s}><circle cx={52} cy={54} r={6} /><circle cx={68} cy={54} r={6} /><path d="M58,54 Q60,52 62,54 M46,53 L40,51 M74,53 L80,51" /></g>
  if (kind === 'rect') return <g {...s}><rect x={45} y={49.5} width={13} height={9} rx={2} /><rect x={62} y={49.5} width={13} height={9} rx={2} /><path d="M58,53 L62,53 M45,52 L40,51 M75,52 L80,51" /></g>
  return <g {...s}><path d="M45,56 L57,56 L56,61 L46,61 Z M63,56 L75,56 L74,61 L64,61 Z M57,57 L63,57" /></g>
}

/* ─── Компонент ───────────────────────────────────────────────────── */

type Props = {
  id: string
  name: string
  age: number
  mood?: MoodId
  size?: number
  /** Портрет без фона — для сцен, где персонаж стоит на фоне кабинета. */
  bare?: boolean
  className?: string
}

export function Portrait({ id, name, age, mood = 'neutral', size = 64, bare = false, className }: Props): JSX.Element {
  // Анонимное письмо — без лица: только силуэт и вопрос.
  if (age <= 0 && !isCast(id)) {
    return (
      <svg className={className ?? 'portrait-svg'} width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={name}>
        {!bare && <rect width="120" height="120" fill={INK.paper} />}
        <Ink><circle cx="60" cy="64" r="50" fill="url(#dots-blue-fine)" /></Ink>
        <Ink shift><path d={BODY} fill={INK.blue} opacity={0.75} /><path d={HEAD.oval} fill={INK.blue} opacity={0.75} /></Ink>
        <text x="60" y="62" textAnchor="middle" fontSize="28" fontWeight="700" fill={INK.paper} fontFamily="Oswald, sans-serif">?</text>
      </svg>
    )
  }

  const spec = specFor(id, name, age)
  const tone = TONE[spec.hairTone]
  const stroke = INK.ink
  const f = faceFor(mood, stroke)
  const head = HEAD[spec.face]
  const back = HAIR_BACK[spec.hair]
  const old = spec.age >= 55
  const browW = spec.heavyBrows ? 3.4 : 2

  return (
    <svg className={className ?? 'portrait-svg'} width={size} height={size} viewBox="8 6 104 104" role="img" aria-label={name}>
      {!bare && <rect width="120" height="120" fill={INK.paper} />}
      {/* Фон — пятно краски, а не заливка: бумага видна по краям. */}
      {!bare && <Ink><circle cx="62" cy="62" r="52" fill={`url(#dots-${spec.bg})`} /><circle cx="62" cy="62" r="52" fill={INK[spec.bg]} opacity={0.22} /></Ink>}

      {/* Волосы за головой — до подложки, иначе лягут на лоб. */}
      {back && <Ink><path d={back} fill={tone.fill} stroke={spec.hairTone === 'grey' ? INK.blue : 'none'} strokeWidth={1.2} /></Ink>}

      {/* Бумажная подложка под фигурой: растр фона не должен просвечивать сквозь лицо. */}
      <path d={head} fill={INK.paper} />
      <rect x={51} y={68} width={18} height={20} fill={INK.paper} />
      <path d={BODY} fill={INK.paper} />

      {/* Синий слой: одежда. */}
      <Ink><TopShape spec={spec} /></Ink>

      {/* Красный слой со сдвигом: кожа растром, щёки, акценты. */}
      <Ink shift>
        <rect x={51} y={68} width={18} height={18} fill="url(#dots-red-fine)" />
        <path d={head} fill={INK.paper} />
        <path d={head} fill="url(#dots-red-fine)" />
        <ellipse cx={39} cy={55} rx={3.2} ry={5} fill="url(#dots-red)" />
        <ellipse cx={81} cy={55} rx={3.2} ry={5} fill="url(#dots-red)" />
        {(mood === 'smile' || spec.age < 30) && <><circle cx={47} cy={62} r={4} fill={INK.red} opacity={0.35} /><circle cx={73} cy={62} r={4} fill={INK.red} opacity={0.35} /></>}
        {spec.freckles && <g fill={INK.red}>{[[46, 59], [49, 61], [44, 62], [74, 59], [71, 61], [76, 62]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={0.7} />)}</g>}
      </Ink>

      <Ink>
        <path d={head} fill="none" stroke={INK.blue} strokeWidth={1.6} />
        <path d={HAIR_FRONT[spec.hair]} fill={spec.hair === 'kerchief' ? INK.red : tone.fill} stroke={spec.hairTone === 'grey' ? INK.blue : 'none'} strokeWidth={1.2} />
        {spec.hair === 'kerchief' && <path d="M42,52 C44,46 48,44 52,45 M78,52 C76,46 72,44 68,45" fill="none" stroke={INK.blue} strokeWidth={1.2} />}
        {spec.facial === 'mustache' && <path d="M51,64.5 Q55.5,60.5 60,63 Q64.5,60.5 69,64.5 Q64.5,66.5 60,65 Q55.5,66.5 51,64.5 Z" fill={tone.fill} />}
        {spec.facial === 'beard' && <path d="M41,60 C43,76 52,81 60,81 C68,81 77,76 79,60 C75,70 68,73 60,73 C52,73 45,70 41,60 Z" fill={tone.fill} />}
        {spec.facial === 'stubble' && <path d="M42,62 C44,74 52,79 60,79 C68,79 76,74 78,62 C74,70 68,73 60,73 C52,73 46,70 42,62 Z" fill="url(#dots-blue-fine)" />}
        {/* Лицо */}
        <path d={f.brows[0]} fill="none" stroke={tone.ink === 'yellow' ? INK.ink : INK.blue} strokeWidth={browW} strokeLinecap="round" />
        <path d={f.brows[1]} fill="none" stroke={tone.ink === 'yellow' ? INK.ink : INK.blue} strokeWidth={browW} strokeLinecap="round" />
        {f.eyes}
        <path d="M60,55 Q57.5,62 61,63" fill="none" stroke={stroke} strokeWidth={1.3} strokeLinecap="round" />
        {f.mouth}
        {old && <path d="M53,61.5 Q51,65.5 53.5,70 M67,61.5 Q69,65.5 66.5,70 M44,52 L41.5,50.5 M76,52 L78.5,50.5" fill="none" stroke={INK.blue} strokeWidth={0.9} opacity={0.8} />}
        {spec.glasses && <Glasses kind={spec.glasses} />}
      </Ink>

      {/* Акценты — третья краска поверх, без наложения: шарф должен остаться красным. */}
      <g transform="translate(1.1 0.7)" filter="url(#riso-rough)">
        {spec.accents.map((a) => <AccentShape key={a} accent={a} spec={spec} />)}
      </g>
    </svg>
  )
}
