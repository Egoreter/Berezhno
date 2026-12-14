import { CONTENT } from '../content-api'
import { withRng } from './rng'
import type { PlayerInput, SimState, Task } from './types'
import { inMyWork } from './wip'
import type { Modifiers } from './kaizen'
import { followStandard, violateStandard } from './order'
import { DRAFT_DEVICES, DRAFT_SLIPS, allowsBasis, canMarkRequest, describeError, errorProbability, pinnedStep, planRoute, sendBlock, slipFields, wip } from './tasks'
import { advance, cost, reorientIfSwitched, splitWork } from './engine'
import { dispatchRoute, findTask, templateAvailableFor, updateTask } from './workflow'

/** Документ, который засекала Нина, ушёл — замер окончен. */
function stopStopwatch(state: SimState, taskId: string): SimState {
  const sw = state.stopwatch
  if (!sw?.active || sw.taskId !== taskId) return state
  return { ...state, stopwatch: { ...sw, active: false, done: true } }
}

type DocumentInput = Extract<PlayerInput, { taskId: string }>

/** Стандарт отдела учитывает и визы. Возобновление работы не занимает нового места. */
function beginWork(s: SimState, task: Task, mods: Modifiers): SimState {
  if (inMyWork(task) || mods.wipLimit === null || !s.kaizen.standards.includes('b8_wiplimit')) return s
  return wip(s) >= mods.wipLimit ? violateStandard(s) : followStandard(s)
}

export function applyDocumentInput(state: SimState, mods: Modifiers, input: DocumentInput): SimState {
  const task = findTask(state, input.taskId)
  if (!task) return state
  let s = state
  switch (input.t) {
    case 'openTask': {
      // Нина засекает «следующий документ» — тот, который игрок откроет первым.
      if (s.stopwatch?.active && s.stopwatch.taskId === null) s = { ...s, stopwatch: { ...s.stopwatch, taskId: task.id } }
      s = reorientIfSwitched(s, mods, input.taskId)
      // Перечитывать уже прочитанное — это не чтение, это лишнее движение.
      if (task.hasRead) {
        const minutes = cost(s, mods, 'readAppeal')
        s = advance(s, mods, { minutes, category: 'M6', detail: 'navigate', taskId: task.id, focused: true })
        return updateTask(s, task.id, { spentMinutes: task.spentMinutes + minutes })
      }
      const split = splitWork(s, mods, { base: 'readAppeal' })
      s = advance(s, mods, {
        minutes: split.work,
        category: 'value',
        detail: 'readAppeal',
        taskId: task.id,
        focused: true,
        waste: split.waste,
      })
      return updateTask(s, task.id, {
        hasRead: true,
        status: task.status === 'new' ? 'read' : task.status,
        spentMinutes: task.spentMinutes + split.total,
      })
    }

    case 'takeToWork': {
      if (task.status === 'waiting' || task.status === 'closed') return s
      return updateTask(beginWork(s, task, mods), task.id, { status: 'inWork' })
    }

    case 'findBasis': {
      if (!allowsBasis(s, task, input.regulationId, input.clause)) return s
      s = reorientIfSwitched(s, mods, input.taskId)
      // Первый раз регламент ищется восемь минут. Второй раз — уже знаешь, где он.
      const known = s.knownRegulations.includes(input.regulationId)
      const minutes = cost(s, mods, known ? 'findKnownRegulation' : 'findRegulation', 'findRegulation')
      s = advance(s, mods, {
        minutes, category: 'M6', detail: 'findRegulation', taskId: task.id, focused: true,
      })
      const ref = `${input.regulationId}#${input.clause}`
      return updateTask(
        {
          ...s,
          knownRegulations: known ? s.knownRegulations : [...s.knownRegulations, input.regulationId],
        },
        task.id,
        { basisRef: ref, spentMinutes: task.spentMinutes + minutes },
      )
    }

    case 'compose': {
      if (task.composed || task.status === 'waiting' || task.status === 'closed') return s
      s = reorientIfSwitched(beginWork(s, task, mods), mods, input.taskId)

      const kind = CONTENT.docKindById.get(task.docKindId)
      const requested = input.templateId ? CONTENT.templateById.get(input.templateId) : null
      // Бланк работает, только если он открыт и годится для этого вида документа.
      const tpl = requested && templateAvailableFor(s, requested.id, task.docKindId) ? requested : null
      const hasTemplate = tpl != null && tpl.id !== 'tpl_blank'
      const kindScale = (kind?.baseMinutes ?? 22) / CONTENT.balance.baseMinutes['composeWithoutTemplate']!
      const scale = kindScale * (hasTemplate ? tpl.minutesMultiplier / 0.32 : 1)

      const base = hasTemplate ? 'composeWithTemplate' : 'composeWithoutTemplate'

      // Батчирование: пачка однотипных идёт быстрее, но растит время протекания (ТЗ §7.2, ловушка).
      const sameKindInWork = s.tasks.filter(
        (t) => t.docKindId === task.docKindId && t.composed && t.closedOnDay === null,
      ).length
      const batch = mods.batchDiscount !== null && sameKindInWork > 0 ? mods.batchDiscount : 1

      // Шаблон в руках есть, а набирают с нуля — разница ложится в M4.
      const templateAvailable = kind?.templateId
        ? templateAvailableFor(s, kind.templateId, task.docKindId)
        : false
      const methodWaste = !hasTemplate && templateAvailable
        ? (CONTENT.balance.baseMinutes['composeWithoutTemplate']! - CONTENT.balance.baseMinutes['composeWithTemplate']!) * kindScale
        : 0

      const split = splitWork(s, mods, {
        base, target: 'compose', scale: scale * batch, methodWasteMinutes: methodWaste,
      })

      s = advance(s, mods, {
        minutes: split.work,
        category: 'value',
        detail: hasTemplate ? 'compose' : 'composeNoTemplate',
        taskId: task.id,
        focused: true,
        waste: split.waste,
      })

      const errors = [...task.errors]
      if (tpl?.stale) errors.push(describeError('staleTemplate'))

      // Описка в проекте — по p_ошибки (ТЗ §16.3). Она видна на листе, если сверить с карточкой.
      const [slip, afterSlip] = withRng(s, 'errors', (rng) =>
        rng.chance(errorProbability(s, mods)) ? rng.pick(slipFields(task)) : null)
      s = afterSlip
      // Бросок остаётся тем же: автополе не переносит свою описку на соседнее.
      if (slip && !s.devices?.includes(DRAFT_DEVICES[slip])) errors.push(describeError(DRAFT_SLIPS[slip]))

      const read = s.devices?.includes('d_double') ? CONTENT.balance.baseMinutes['secondRead']! : 0
      if (read) s = advance(s, mods, { minutes: read, category: 'M4', detail: 'secondRead', taskId: task.id })

      return updateTask(s, task.id, {
        composed: true,
        templateUsedId: input.templateId,
        status: 'inWork',
        errors,
        // Новый проект — новая проверка.
        propsChecked: false,
        fixedSlips: [],
        spentMinutes: task.spentMinutes + split.total + read,
      })
    }

    case 'checkProps': {
      if (task.status === 'waiting' || task.status === 'closed') return s
      s = reorientIfSwitched(s, mods, input.taskId)
      const split = splitWork(s, mods, { base: 'checkProps' })
      s = advance(s, mods, {
        minutes: split.work, category: 'value', detail: 'checkProps',
        taskId: task.id, focused: true, waste: split.waste,
      })
      if (s.kaizen.standards.includes('a7_checklist')) s = followStandard(s)
      // Проверка по списку ловит все описки в готовом проекте. До проекта ловить нечего.
      const slips = new Set(Object.values(DRAFT_SLIPS))
      const caught = task.composed ? task.errors.filter((e) => slips.has(e.kind)).map((e) => e.kind) : []
      return updateTask(s, task.id, {
        propsChecked: true,
        errors: task.errors.filter((e) => !caught.includes(e.kind)),
        fixedSlips: [...task.fixedSlips, ...caught],
        spentMinutes: task.spentMinutes + split.total,
      })
    }

    case 'markRequest': {
      if (!canMarkRequest(s, task) || task.answerSentence === input.sentence) return s
      if (task.composed) {
        const minutes = cost(s, mods, 'fixDraftField')
        s = advance(s, mods, { minutes, category: 'M7', detail: 'reviseRequest', taskId: task.id })
        return updateTask(s, task.id, { answerSentence: input.sentence, spentMinutes: task.spentMinutes + minutes })
      }
      // Отметить суть — значит прочитать письмо. Само касание минут не стоит.
      if (!task.hasRead) s = applyDocumentInput(s, mods, { t: 'openTask', taskId: task.id })
      return updateTask(s, task.id, { answerSentence: input.sentence })
    }

    case 'fixDraft': {
      if (!task.composed || task.status === 'waiting' || task.status === 'closed') return s
      const kind = DRAFT_SLIPS[input.field]
      const hit = task.errors.some((e) => e.kind === kind)
      const split = splitWork(s, mods, { base: 'fixDraftField', target: 'checkProps' })
      // Поймал описку — это проверка. Правил то, что было верно, — лишнее движение.
      s = advance(s, mods, {
        minutes: split.work,
        category: hit ? 'value' : 'M6',
        detail: hit ? 'fixDraft' : 'fixDraftMiss',
        taskId: task.id,
        focused: true,
        waste: split.waste,
      })
      return updateTask(s, task.id, {
        errors: task.errors.filter((e) => e.kind !== kind),
        fixedSlips: hit ? [...task.fixedSlips, kind] : task.fixedSlips,
        spentMinutes: task.spentMinutes + split.total,
      })
    }

    case 'register': {
      const split = splitWork(s, mods, { base: 'registerInSed', target: 'register' })
      s = advance(s, mods, {
        minutes: split.work, category: 'value', detail: 'register',
        taskId: task.id, focused: true, waste: split.waste,
      })
      return updateTask(s, task.id, { registered: true, spentMinutes: task.spentMinutes + split.total })
    }

    case 'markRoute': {
      if (task.status === 'waiting' || task.status === 'closed') return s
      if (input.mark === 'waste' && pinnedStep(s, task, input.actor)) return s
      const rest = Object.fromEntries(Object.entries(task.routeMarks).filter(([a]) => a !== input.actor))
      return updateTask(s, task.id, { routeMarks: input.mark ? { ...rest, [input.actor]: input.mark } : rest })
    }

    case 'sendToVisa':
    case 'signAndSend': {
      if (!task.composed || task.status === 'waiting' || task.status === 'closed') return s
      const direct = input.t === 'signAndSend'
      if (sendBlock(s, task, mods, direct)) return s
      const target = direct ? 'sign' : 'sendVisa'
      const split = splitWork(s, mods, { base: 'approveOwn', target })
      // Каждый лишний согласующий — экземпляр, строка в листе и звонок «подпишите»: излишняя обработка.
      const extra = direct ? 0 : planRoute(s, task, mods).kept.filter((st) => st.value === 'waste').length
      s = advance(s, mods, {
        minutes: split.work, category: 'value', detail: target, taskId: task.id, focused: true,
        waste: [...split.waste, { minutes: extra * CONTENT.balance.route.extraVisaMinutes, category: 'M4', detail: 'extraVisa' }],
      })
      if (!direct) s = updateTask(s, task.id, { spentMinutes: task.spentMinutes + split.total })
      return dispatchRoute(stopStopwatch(s, task.id), mods, task.id, direct)
    }

    case 'defer': {
      if (task.status === 'waiting' || task.status === 'closed' || task.status === 'deferred') return s
      // «Правило двух минут» — тоже стандарт: откладывать мелочь нельзя.
      if (s.kaizen.standards.includes('a12_twominutes') && task.baselineMinutes <= 2) s = violateStandard(s)
      return updateTask(s, task.id, { status: 'deferred', deferredInWork: inMyWork(task) })
    }
  }
}
