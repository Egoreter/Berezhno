import { CONTENT, t } from '../content-api'
import type { SimState, TaskStatus, MinuteCategory } from '@sim/index'

/** Разрешение идентификаторов ядра в тексты из content/. В src/ строк нет (ТЗ §17.2). */

export function citizenName(sim: SimState, id: string): string {
  return CONTENT.citizenById.get(id)?.name
    ?? sim.generatedCitizens.find((c) => c.id === id)?.name
    ?? id
}

export function citizenAge(sim: SimState, id: string): number {
  return CONTENT.citizenById.get(id)?.age ?? sim.generatedCitizens.find((c) => c.id === id)?.age ?? 0
}

export function statusLabel(status: TaskStatus): string {
  return t(`sed.status.${status}`)
}

export function categoryLabel(c: MinuteCategory): string {
  return t(`summary.categories.${c}`)
}

export function detailLabel(key: string): string {
  return t(`details.${key}`)
}

export function errorLabel(kind: string): string {
  return t(`errors.${kind}`)
}

/** Три стадии ожидания за 30 дней. Различия микроскопические (ТЗ §11.1). */
export function portraitStage(waitedDays: number): 0 | 1 | 2 {
  const [, s1 = 10, s2 = 20] = CONTENT.balance.citizens.portraitStageDays
  if (waitedDays >= s2) return 2
  if (waitedDays >= s1) return 1
  return 0
}

/** «67 лет», «21 год», «43 года». Формы — из content/ui/strings.ru.json. */
export function yearsLabel(n: number): string {
  const d = n % 10
  const dd = n % 100
  const form = d === 1 && dd !== 11 ? 'years1' : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'years2' : 'years5'
  return `${n} ${t(`sed.card.${form}`)}`
}

/** «Селиверстова М. Т.» — как пишут в реквизитах. */
export function shortName(full: string): string {
  const [surname, ...rest] = full.split(' ')
  if (rest.length === 0 || !rest.every((w) => /^[А-ЯЁ]/.test(w))) return full
  return `${surname} ${rest.map((w) => `${w[0]}.`).join(' ')}`
}

export function formatDate(d: { day: number; month: number }): string {
  return `${String(d.day).padStart(2, '0')}.${String(d.month).padStart(2, '0')}`
}

/** Рабочие минуты по-человечески: «4,5 ч» или «1,5 раб. дн.». */
export function workTime(min: number): string {
  const num = (x: number): string => String(x).replace('.', ',')
  if (min < 480) return `${num(Math.round(min / 30) / 2)} ${t('sed.route.hours')}`
  return `${num(Math.round(min / 48) / 10)} ${t('sed.route.workDays')}`
}
