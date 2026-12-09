/**
 * Ризограф: печать в две-три краски на кремовой бумаге. Краски ложатся с наложением
 * (mix-blend-mode: multiply) и с небольшим сдвигом слоя — как у настоящего дупликатора.
 * Здесь — краски и общие SVG-определения: полутоновый растр и бумажное зерно.
 */

export const INK = {
  blue: '#50697d',
  red: '#9c6257',
  yellow: '#beab7f',
  green: '#687e70',
  paper: '#f2eee5',
  ink: '#343d42',
} as const

export type InkName = 'blue' | 'red' | 'yellow' | 'green'

/** Монтируется один раз в корне: портреты и схемы ссылаются на эти id. */
export function RisoDefs(): JSX.Element {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        {(['blue', 'red', 'yellow', 'green'] as const).map((ink) => (
          <g key={ink}>
            <pattern id={`dots-${ink}`} width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
              <circle cx="1.6" cy="1.6" r="0.95" fill={INK[ink]} />
            </pattern>
            <pattern id={`dots-${ink}-fine`} width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
              <circle cx="1.1" cy="1.1" r="0.55" fill={INK[ink]} />
            </pattern>
            <pattern id={`hatch-${ink}`} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="1.1" height="3" fill={INK[ink]} />
            </pattern>
          </g>
        ))}
        {/* Неровный край краски: валик ризографа прокатывает её не идеально. */}
        <filter id="riso-rough" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.4" />
        </filter>
        <filter id="riso-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="3" result="g" />
          <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.2 0.9" result="a" />
          <feComposite in="SourceGraphic" in2="a" operator="in" />
        </filter>
      </defs>
    </svg>
  )
}

/** Слой одной краски: умножается на нижние, как краска на бумаге. */
export function Ink({ children, shift = false }: { children: React.ReactNode; shift?: boolean }): JSX.Element {
  return (
    <g style={{ mixBlendMode: 'multiply' }} transform={shift ? 'translate(1.1 0.7)' : undefined} filter="url(#riso-rough)">
      {children}
    </g>
  )
}
