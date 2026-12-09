import { CONTENT } from '../content-api'
import { dateOf, hourOfDay } from './time'

/**
 * ТЗ §7.2. Мура — неравномерность.
 * λ(t) = λ_base × k_day(d) × k_hour(h) × k_deadline(t) × k_event
 * Неоднородный пуассоновский процесс; за одну минуту — не более одного прихода.
 */

export type FlowShaping = {
  /** Произведение множителей узлов «Единая точка входа», «Интеграция с порталом». */
  lambdaScale: number
  /** 0 — без выравнивания, 1 — полностью ровный поток по дням недели. */
  kDayFlatten: number
  /** То же по часам: «Часы приёма». */
  kHourFlatten: number
  /** Сюжетный множитель: 1.0 обычно, 3.5 в кризис. */
  eventScale: number
}

export const NEUTRAL_SHAPING: FlowShaping = {
  lambdaScale: 1,
  kDayFlatten: 0,
  kHourFlatten: 0,
  eventScale: 1,
}

const flatten = (k: number, amount: number): number => k + (1 - k) * Math.min(1, Math.max(0, amount))

export function kDay(weekday: number, shaping: FlowShaping): number {
  const raw = CONTENT.balance.flow.kDay[String(weekday)] ?? 1
  return flatten(raw, shaping.kDayFlatten)
}

export function kHour(tick: number, shaping: FlowShaping): number {
  const raw = CONTENT.balance.flow.kHour[String(hourOfDay(tick))] ?? 1
  return flatten(raw, shaping.kHourFlatten)
}

/** Все вспоминают одновременно: пик за N дней до отчётной даты. */
export function kDeadline(dayIndex: number): number {
  const { kDeadline: kd, deadlineDayOfMonth } = CONTENT.balance.flow
  const { day } = dateOf(dayIndex)
  const distance = deadlineDayOfMonth - day
  return distance >= 0 && distance <= kd.daysBefore ? kd.peak : kd.normal
}

export function lambda(
  dayIndex: number,
  weekday: number,
  tick: number,
  shaping: FlowShaping,
  difficultyScale: number,
): number {
  return (
    CONTENT.balance.flow.lambdaBase *
    kDay(weekday, shaping) *
    kHour(tick, shaping) *
    kDeadline(dayIndex) *
    shaping.eventScale *
    shaping.lambdaScale *
    difficultyScale
  )
}

/** Ожидаемое число документов за день — для тестов баланса и для телеметрии. */
export function expectedArrivals(
  dayIndex: number,
  weekday: number,
  shaping: FlowShaping,
  difficultyScale: number,
): number {
  let sum = 0
  for (let tick = 0; tick < CONTENT.balance.time.minutesPerDay; tick++) {
    sum += lambda(dayIndex, weekday, tick, shaping, difficultyScale)
  }
  return sum
}

/**
 * λ описывает поток всего управления. До игрока доходит доля — сначала своя,
 * с каждой главой больше: ТЗ §16.5 задаёт, сколько документов в день у него на столе.
 * Нормируется по среднему дню (вторник, без предотчётного пика), чтобы понедельник
 * по-прежнему был понедельником.
 */
let referenceDay: number | null = null

function referenceExpected(): number {
  if (referenceDay !== null) return referenceDay
  // Средний день недели, дата вдали от отчётной: «документов в день» из §16.5 — это среднее.
  const days = Object.values(CONTENT.balance.flow.kDay)
  const avgKDay = days.reduce((a, b) => a + b, 0) / Math.max(1, days.length)
  let sum = 0
  for (let tick = 0; tick < CONTENT.balance.time.minutesPerDay; tick++) {
    sum += CONTENT.balance.flow.lambdaBase * avgKDay *
      (CONTENT.balance.flow.kHour[String(Math.floor((CONTENT.balance.time.dayStartMinute + tick) / 60))] ?? 1)
  }
  referenceDay = sum
  return sum
}

export function chapterArrivalScale(chapterId: string): number {
  const target = CONTENT.balance.targets.byChapter.find((c) => c.chapter === chapterId)
  if (!target) return 1
  return target.docsPerDay / referenceExpected()
}
