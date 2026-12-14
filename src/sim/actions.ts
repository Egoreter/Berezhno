import { CONTENT } from '../content-api'
import type { FileEntry, FolderEntry, MinuteCategory, PlayerInput, SimState, Task } from './types'
import { entropyFromSave, followStandard, violateStandard } from './order'
import { applyInterruption } from './focus'
import { modifiersOf, buy as buyNode, grant as grantNode, type Modifiers } from './kaizen'
import { CATEGORY_OF_ACTION, currentApprovers } from './tasks'
import { absoluteMinute } from './time'
import { endDay, startNextDay } from './day'
import { advance, cost } from './engine'
import { applyDocumentInput } from './documents'
import { installDevices, planWeek, sortDesk } from './morning'

function categoryFor(action: string): MinuteCategory {
  return CATEGORY_OF_ACTION[action] ?? 'M6'
}

/** Наведение порядка руками. Числа — из content/balance.json → order.tidy. */
function tidyAction(
  state: SimState,
  mods: Modifiers,
  key: 's1' | 's2' | 's3',
  delta: number,
): SimState {
  const next = advance(state, mods, {
    minutes: CONTENT.balance.order.tidy.minutesPerTidyAction,
    category: 'value',
    detail: 'tidy',
  })
  return { ...next, order: { ...next.order, [key]: Math.min(1, next.order[key] + delta) } }
}

export function applyInput(state: SimState, input: PlayerInput): SimState {
  const mods = modifiersOf(state)
  let s = state

  switch (input.t) {
    case 'sortDesk':
      return sortDesk(s, input.score)

    case 'planWeek':
      return planWeek(s, input.placement)

    case 'installDevices':
      return installDevices(s, input.ids)

    case 'wait': {
      const backlog = s.tasks.some((t) => t.status !== 'closed')
      return advance(s, mods, {
        minutes: input.minutes,
        category: backlog ? 'M5' : 'M2',
        detail: backlog ? 'idle' : 'waitIncoming',
      })
    }

    case 'scanFeed': {
      const per = cost(s, mods, 'scanFeed')
      return advance(s, mods, {
        minutes: per * Math.max(1, input.pages),
        category: categoryFor('scanFeed'),
        detail: 'scanFeed',
      })
    }

    case 'openFile': {
      const file = s.files.find((f) => f.id === input.fileId)
      const minutes = cost(s, mods, 'findDocument', 'findDocument')
      const wrong = file?.stale === true
      s = advance(s, mods, {
        minutes,
        category: 'M6',
        detail: wrong ? 'openWrongFile' : 'openFile',
      })
      // Открыли мёртвый файл — S3 честно об этом узнаёт.
      return wrong ? { ...s, order: { ...s.order, s3: Math.max(0, s.order.s3 - CONTENT.balance.order.entropy.staleFilePenaltyS3) } } : s
    }

    case 'search': {
      const minutes = cost(s, mods, 'findDocument', 'search')
      return advance(s, mods, {
        minutes,
        category: 'M6',
        detail: input.hits === 0 ? 'searchNoHits' : 'search',
      })
    }

    case 'saveFile': {
      const standardNaming = s.kaizen.standards.includes('a3_naming')
      const looksDefault = /^Документ\d*(\s|\.|$)/i.test(input.name.trim())
      const matchesStandard = /^\d{4}-\d{2}-\d{2}_/.test(input.name.trim())

      if (standardNaming) s = matchesStandard ? followStandard(s) : violateStandard(s)

      const intoStructure = input.folderId !== 'f_desktop' && input.folderId !== 'f_new' && input.folderId !== 'f_new2'
      s = { ...s, order: entropyFromSave(s.order, { defaultName: looksDefault, intoStructure }) }

      const file: FileEntry = {
        id: `f${s.nextFileSeq}`,
        name: input.name,
        folderId: input.folderId,
        kind: input.kind,
        modifiedDay: s.dayIndex,
        stale: false,
        isLatest: true,
        tags: input.taskId ? [input.taskId] : [],
        templateId: null,
        regulationId: null,
        redTagged: false,
        redTagDay: null,
        discarded: false,
        createdByPlayer: true,
        namedByStandard: matchesStandard,
      }
      return { ...s, files: [...s.files, file], nextFileSeq: s.nextFileSeq + 1 }
    }

    case 'renameFile': {
      const tidy = CONTENT.balance.order.tidy
      const matchesStandard = /^\d{4}-\d{2}-\d{2}_/.test(input.name.trim())
      s = tidyAction(s, mods, 's2', matchesStandard ? tidy.renameToStandardS2 : tidy.renameFreeformS2)
      if (s.kaizen.standards.includes('a3_naming')) s = matchesStandard ? followStandard(s) : violateStandard(s)
      return {
        ...s,
        files: s.files.map((f) =>
          f.id === input.fileId ? { ...f, name: input.name, namedByStandard: matchesStandard } : f,
        ),
      }
    }

    case 'moveFile': {
      s = tidyAction(s, mods, 's1', CONTENT.balance.order.tidy.moveIntoStructureS1)
      return {
        ...s,
        files: s.files.map((f) => (f.id === input.fileId ? { ...f, folderId: input.folderId } : f)),
      }
    }

    case 'createFolder': {
      s = tidyAction(s, mods, 's1', CONTENT.balance.order.tidy.createFolderS1)
      const folder: FolderEntry = {
        id: `pf${s.folders.length}`,
        parent: input.parentId,
        root: input.root,
        name: input.name,
        createdByPlayer: true,
      }
      return { ...s, folders: [...s.folders, folder] }
    }

    case 'redTag': {
      s = tidyAction(s, mods, 's1', CONTENT.balance.order.tidy.redTagS1)
      return {
        ...s,
        files: s.files.map((f) =>
          f.id === input.fileId ? { ...f, redTagged: true, redTagDay: s.dayIndex } : f,
        ),
      }
    }

    case 'discardTagged': {
      const file = s.files.find((f) => f.id === input.fileId)
      if (!file?.redTagged) return s
      s = tidyAction(s, mods, 's3', CONTENT.balance.order.tidy.discardTaggedS3)
      return {
        ...s,
        files: s.files.map((f) => (f.id === input.fileId ? { ...f, discarded: true } : f)),
        kaizen: { ...s.kaizen, kp: s.kaizen.kp + CONTENT.balance.kaizenPoints.perRedTagClosed },
      }
    }

    case 'restoreTagged':
      return {
        ...s,
        files: s.files.map((f) =>
          f.id === input.fileId ? { ...f, redTagged: false, redTagDay: null } : f,
        ),
      }

    case 'answerInterruption': {
      const int = s.interruptions.find((i) => i.id === input.id)
      if (!int) return s
      const f = CONTENT.balance.focus
      const help = input.help === true && f.helpMinutes[int.kind] !== undefined
      s = { ...s, focus: applyInterruption(s.focus, int.kind, s.stamina) }
      const minutes = (help ? f.helpMinutes[int.kind] : f.answerMinutes[int.kind]) ?? 1
      s = advance(s, mods, { minutes, category: 'M2', detail: 'interruption' })
      s = { ...s, interruptions: s.interruptions.filter((i) => i.id !== input.id) }
      if (!help) return s
      // Помог коллеге — он запомнит: Влияние (ТЗ §9.1). Нашёл дело звонившему — он не станет писать повторно.
      if (int.fromColleagueId) {
        s = {
          ...s,
          kaizen: { ...s.kaizen, influence: s.kaizen.influence + f.helpInfluence },
          colleagues: s.colleagues.map((c) => (c.id === int.fromColleagueId ? { ...c, trust: Math.min(100, c.trust + f.helpTrust) } : c)),
        }
      }
      if (int.citizenId) {
        s = { ...s, tasks: s.tasks.map((t) => (t.citizenId === int.citizenId && t.status !== 'closed' ? { ...t, repeatSent: true } : t)) }
      }
      return s
    }

    case 'ignoreInterruption': {
      const int = s.interruptions.find((i) => i.id === input.id)
      if (!int || !int.ignorable) return s
      // Игнор не бесплатен: копится (ТЗ §7.5).
      s = {
        ...s,
        pileUp: Math.min(
          CONTENT.balance.focus.pileUpMax,
          s.pileUp + CONTENT.balance.focus.ignoredInterruptionPileUp,
        ),
        ignoredToday: s.ignoredToday + 1,
        interruptions: s.interruptions.filter((i) => i.id !== input.id),
      }
      return s
    }

    case 'buyKaizen':
      return buyNode(s, input.nodeId)

    case 'grant':
      return grantNode(s, input.nodeId)

    case 'bonusKp':
      return { ...s, kaizen: { ...s.kaizen, kp: s.kaizen.kp + Math.max(0, Math.round(input.amount)) } }

    case 'startStopwatch':
      return s.stopwatch?.active ? s : { ...s, stopwatch: { active: true, taskId: null, total: 0, search: 0, done: false } }

    case 'relieve':
      return relieve(s, mods, input.actor)

    case 'endDay':
      return endDay(s)

    case 'startNextDay':
      return startNextDay(s)

    default:
      return applyDocumentInput(s, mods, input)
  }
}

/** Документы игрока, которые сейчас лежат у согласующего. */
export function relieveDue(state: SimState, actor: string): Task[] {
  const now = absoluteMinute(state.dayIndex, state.tick)
  return state.tasks.filter((t) => t.status === 'waiting' && currentApprovers(t, now).includes(actor))
}

/**
 * Разгрузить согласующего (день 9, узкое место): игрок сам готовит за него типовую часть —
 * тратит свои минуты, а у каждого документа в его очереди этот и все следующие этапы
 * сдвигаются раньше. Нечего разгружать — минуты не тратятся.
 */
function relieve(state: SimState, mods: Modifiers, actor: string): SimState {
  if (relieveDue(state, actor).length === 0) return state
  const d = CONTENT.balance.dept
  let s = advance(state, mods, { minutes: d.relieveMinutes, category: 'value', detail: 'relieve' })
  const now = absoluteMinute(s.dayIndex, s.tick)
  const due = new Set(relieveDue(s, actor).map((t) => t.id))
  s = {
    ...s,
    tasks: s.tasks.map((t) => {
      if (!due.has(t.id) || !t.routeStages || t.waitUntilMinute === null) return t
      const shift = (until: number): number => Math.max(now, until - d.relieveShiftMinutes)
      return {
        ...t,
        routeStages: t.routeStages.map((st) => (st.until > now ? { ...st, until: shift(st.until) } : st)),
        waitUntilMinute: shift(t.waitUntilMinute),
      }
    }),
    relievedToday: { ...s.relievedToday, [actor]: (s.relievedToday[actor] ?? 0) + 1 },
  }
  return s
}
