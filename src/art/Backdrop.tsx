/**
 * Кабинет за окнами «Вектора» (ТЗ §2.4, §14.4): побелка сверху, казённая зелёная краска снизу,
 * жалюзи, которые не закрываются до конца, старый настенный календарь, коробка «на списание».
 * Кабинет — индикатор прогресса: после 5S коробка и календарь исчезают, с канбаном на стене
 * появляется доска, после защиты — грамота.
 */

type Props = {
  /** Стол разобран (5S-спринт пройден). */
  tidy: boolean
  /** На стене висит канбан-доска. */
  board: boolean
  /** Проект защищён — на стене грамота. */
  diploma: boolean
  /** Положение стрелок часов: минут от 09:00. */
  minute: number
}

const K = '#646862'
const BINDERS = ['#566774', '#74615d', '#677267', '#8b8071']

export function Backdrop({ tidy, board, diploma, minute }: Props): JSX.Element {
  const hourA = ((9 + minute / 60) % 12) * 30
  const minA = (minute % 60) * 6
  return (
    <svg className="backdrop" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {/* Побелка и краска */}
      <defs>
        <linearGradient id="office-plaster" x2="1" y2="0.34">
          <stop stopColor="#c7c7bf" /><stop offset="1" stopColor="#e5e5dd" />
        </linearGradient>
        <linearGradient id="office-glass" x2="0" y2="1">
          <stop stopColor="#b7c8ce" /><stop offset="1" stopColor="#e0e5e3" />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#office-plaster)" />
      <rect y="567" width="1600" height="333" fill="#9da79c" />
      <path d="M0 567H1600 M0 823H1600" stroke="#858d82" strokeWidth={3} />

      {/* Окно с жалюзи */}
      <g transform="translate(1060 90)">
        <rect x="-10" y="-10" width="380" height="350" fill="#b4b6ae" />
        <rect width="360" height="330" fill="#e9e9e1" stroke={K} strokeWidth={2} />
        <rect x="12" y="12" width="336" height="306" fill="url(#office-glass)" />
        <path d="M180 12V318" stroke="#e9e9e1" strokeWidth={10} />
        {Array.from({ length: 13 }, (_, i) => (
          <g key={i} transform={`translate(14 ${16 + i * 21})`}>
            <rect width="332" height="13" fill="#d3d5d0" />
            <path d={i === 9 ? 'M0 13H218L332 10' : 'M0 13H332'} stroke="#929c99" strokeWidth={1} />
          </g>
        ))}
        <path d="M39 10V294 M313 10V324" stroke="#a4a8a0" />
        <path d="M-15 330H375V346H-15Z" fill="#e1e0d8" stroke="#969a90" strokeWidth={2} />
        {/* Цветок на подоконнике */}
        <g transform="translate(296 241)">
          <path d="M10 60H45L40 88H16Z" fill="#8e7263" stroke="#6e6156" strokeWidth={2} />
          <path d="M28 60C11 37 2 38 1 17C15 21 24 31 28 51C29 27 37 15 50 12C49 35 40 48 28 60Z" fill="#697d68" />
          <path d="M28 61Q25 37 12 26M29 54Q40 35 45 21" fill="none" stroke="#8e9b86" />
        </g>
      </g>

      {/* Часы */}
      <g transform="translate(900 150)">
        <circle cx="3" cy="4" r="53" fill="#b8b9af" />
        <circle r="51" fill="#ecece3" stroke={K} strokeWidth={4} />
        {Array.from({ length: 12 }, (_, i) => <rect key={i} x={-1} y={-45} width={2} height={i % 3 === 0 ? 8 : 5} fill={K} transform={`rotate(${i * 30})`} />)}
        <rect x={-3} y={-30} width={6} height={32} fill={K} transform={`rotate(${hourA})`} />
        <rect x={-1.5} y={-42} width={3} height={44} fill="#4f544f" transform={`rotate(${minA})`} />
        <circle r="5" fill={K} />
      </g>

      {/* Шкаф с папками */}
      <g transform="translate(120 130)">
        <path d="M0 0H292L310 12V430H0Z" fill="#9f9586" stroke="#756d61" strokeWidth={2} />
        <path d="M292 1V430H310V12Z" fill="#8a8174" />
        {[0, 1, 2].map((r) => <g key={r}>
          <rect x={14} y={18 + r * 135} width={266} height={118} fill="#797269" />
          <path d={`M14 ${130 + r * 135}H280`} stroke="#b6ab98" strokeWidth={6} />
          {Array.from({ length: tidy ? 9 : 7 }, (_, i) => {
            const tilt = tidy ? 0 : ((i * 7 + r * 3) % 5) - 2
            return <g key={i} transform={`translate(${22 + i * (tidy ? 28 : 36)} ${32 + r * 135}) rotate(${tilt * 2} 12 94)`}>
              <rect width={tidy ? 24 : 29} height={94} fill={BINDERS[(i + r) % BINDERS.length]} stroke="#5d5e59" />
              <rect x={5} y={16} width={14} height={31} fill="#dedbd0" />
              <path d="M8 23H16M8 28H16M8 33H16" stroke="#96998e" />
              <circle cx={12} cy={76} r={3} fill="#494e4c" />
            </g>
          })}
          {tidy && <rect x={24} y={20 + r * 135} width={90} height={12} fill="#f6f1e6" stroke={K} strokeWidth={2} />}
        </g>)}
        {/* Регламент на скотче */}
        <g transform="translate(200 -90) rotate(3)"><rect width="110" height="140" fill="#fffdf7" stroke={K} strokeWidth={3} />
          {[24, 40, 56, 72, 88, 104].map((y) => <rect key={y} x={14} y={y} width={y === 56 ? 80 : 70} height={3} fill="#9b9d92" />)}
          <rect x={30} y={-8} width={50} height={16} fill="#e9dcae" opacity={0.85} /></g>
      </g>

      {/* Старый табель-календарь — пока стол не разобран */}
      {!tidy && <g transform="translate(560 120)">
        <rect x="3" y="5" width="151" height="184" fill="#bfc0b6" />
        <rect width="150" height="184" fill="#f0eee3" stroke="#a6a69a" />
        <text x="16" y="39" fontFamily="Golos Text, sans-serif" fontSize="21" fill="#515d62">2019</text>
        <path d="M16 49H134 M16 90H134 M16 131H134" stroke="#a6a69a" />
        {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${16 + (i % 4) * 31} ${61 + Math.floor(i / 4) * 41}h24m-24 7h24m-24 7h24m-24 7h24`} stroke="#97998e" />)}
      </g>}

      {/* Канбан-доска Гая */}
      {board && <g transform="translate(540 110)">
        <rect width="300" height="200" fill="#fbfbf7" stroke={K} strokeWidth={6} />
        {[75, 150, 225].map((x) => <path key={x} d={`M${x},10 L${x},190`} stroke={K} strokeWidth={2} />)}
        <path d="M78,26 L146,26" stroke="#98716a" strokeWidth={3} />
        {[[16, 40], [16, 74], [92, 40], [168, 40], [168, 74], [244, 40], [244, 74], [244, 108]].map(([x, y], i) =>
          <rect key={i} x={x} y={y} width={44} height={26} fill={['#daceac', '#d8c6c0', '#c5cfd2'][i % 3]} stroke="#a8a99e" />)}
      </g>}

      {/* Грамота после защиты */}
      {diploma && <g transform="translate(880 250) rotate(1.5)">
        <rect width="150" height="110" fill="#fffdf7" stroke={K} strokeWidth={4} />
        <rect x={10} y={10} width={130} height={90} fill="none" stroke="#98716a" strokeWidth={2} />
        <circle cx={75} cy={44} r={16} fill="#daceac" stroke={K} />
        <rect x={34} y={72} width={82} height={6} fill="#9aa3b8" />
      </g>}

      {/* Коробка «на списание» с 2021 года */}
      {!tidy && <g transform="translate(470 610)">
        <path d="M0,40 L70,10 L170,30 L170,150 L100,180 L0,150 Z" fill="#b49e80" stroke="#897966" strokeWidth={2} />
        <path d="M100,60 L170,30 L170,150 L100,180Z" fill="#a08c74" />
        <path d="M0,40 L100,60 L170,30 M100,60 L100,180" fill="none" stroke="#897966" strokeWidth={2} />
        <g transform="translate(10 86) skewY(12)"><rect width="80" height="27" fill="#d8d0bc" /><text x="7" y="18" fontFamily="Caveat, cursive" fontSize="17" fill="#5d574d">на списание</text></g>
      </g>}

      {/* Край стола */}
      <path d="M0 853L161 818H1465L1600 842V900H0Z" fill="#8d7e6a" />
      <path d="M0 883H1600V900H0Z" fill="#6e6356" />
      <path d="M0 881H1600" stroke="#a2937f" strokeWidth={2} />
    </svg>
  )
}
