import { MOODS } from '../content-api'
import { Portrait } from './Portrait'
import { RisoDefs } from './riso'
import { EMBLEMS, Emblem } from './icons'
import { FIGURES, Figure } from './figures'
import { SPRITES, Sprite } from './sprites'

/**
 * Доска художника (только в dev, адрес ?artboard): все портреты во всех настроениях,
 * значки навыков, схемы уроков и предметы стола — чтобы видеть арт целиком, а не по экранам.
 */
const CAST: [string, string, number][] = [
  ['nina', 'Кольцова Нина Аркадьевна', 52],
  ['lyuba', 'Чекмарёва Люба', 26],
  ['plotnikov', 'Плотников Иван Сергеевич', 58],
  ['shumskaya', 'Шумская Валентина Игоревна', 47],
  ['gai', 'Гай Роман Дмитриевич', 34],
  ['elvira', 'Ханова Эльвира', 23],
  ['ratnikov', 'Ратников Сергей Павлович', 55],
  ['sekretar', 'Дубровина Тамара Ильинична', 61],
  ['arkhiv', 'Бортко Зинаида Марковна', 59],
  ['cit_kovalyov', 'Ковалёв Артём Игоревич', 31],
  ['cit_selivestrova', 'Селиверстова Мария Тихоновна', 67],
]
const CROWD: [string, string, number][] = [
  ['g1', 'Горбунова Лидия Павловна', 74], ['g2', 'Назаров Виктор Степанович', 58], ['g3', 'Штерн Алла Борисовна', 43],
  ['g4', 'Белуга Тарас Николаевич', 29], ['g5', 'Ким Наталья Енсуновна', 39], ['g6', 'Игнатьев Семён Семёнович', 81],
  ['g7', 'Арсланова Дина Маратовна', 27], ['g8', 'Демченко Павел Аркадьевич', 47], ['anon', 'Отправитель не указан', 0],
]

export function ArtBoard(): JSX.Element {
  return (
    <div className="artboard">
      <RisoDefs />
      <h1>Доска художника</h1>
      <h2>Герои</h2>
      {CAST.map(([id, name, age]) => (
        <div key={id} className="row">
          <b style={{ width: 160 }}>{name.split(' ').slice(0, 2).join(' ')}</b>
          {MOODS.map((m) => <Portrait key={m} id={id} name={name} age={age} mood={m} size={96} />)}
        </div>
      ))}
      <h2>Граждане</h2>
      <div className="row">{CROWD.map(([id, name, age]) => <Portrait key={id} id={id} name={name} age={age} size={96} />)}</div>
      <h2>Значки навыков</h2>
      <div className="row">{EMBLEMS.map((e) => <span key={e} className="cell"><Emblem id={e} size={72} /><small>{e}</small></span>)}</div>
      <h2>Схемы уроков</h2>
      <div className="grid-fig">{FIGURES.map((f) => <span key={f} className="cell"><Figure id={f} /><small>{f}</small></span>)}</div>
      <h2>Предметы стола</h2>
      <div className="row">{SPRITES.map((s) => <span key={s} className="cell"><Sprite id={s} size={80} /><small>{s}</small></span>)}</div>
    </div>
  )
}
