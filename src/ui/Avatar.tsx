import { Portrait } from '../art/Portrait'

/**
 * Портрет в колонках и карточках (ТЗ §11.1, §14.5). Рисует src/art/Portrait — ризограф,
 * один и тот же человек всегда одинаков. Настроение — стадия ожидания: спокойное →
 * встревоженное → усталое. Давление создаётся лицами, а не цифрами.
 */
export { looksFemale } from '../art/Portrait'

const MOOD = ['neutral', 'worried', 'tired'] as const

type Props = { id: string; name: string; age: number; mood?: 0 | 1 | 2; size?: number }

export function Avatar({ id, name, age, mood = 0, size = 40 }: Props): JSX.Element {
  return <Portrait id={id} name={name} age={age} mood={MOOD[mood]} size={size} className="portrait-svg avatar" />
}
