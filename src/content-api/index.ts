import balanceRaw from '../../content/balance.json'
import kaizenRaw from '../../content/kaizen-tree.json'
import documentsRaw from '../../content/documents/kinds.json'
import templatesRaw from '../../content/documents/templates.json'
import regulationsRaw from '../../content/regulations/regulations.json'
import authoredRaw from '../../content/citizens/authored.json'
import generatorRaw from '../../content/citizens/generator.json'
import colleaguesRaw from '../../content/colleagues/colleagues.json'
import filesystemRaw from '../../content/filesystem/initial.json'
import campaignRaw from '../../content/scenarios/campaign.json'
import dialogueRaw from '../../content/dialogue/prologue-ch1.json'
import stringsRaw from '../../content/ui/strings.ru.json'
import shift from '../../content/ui/shift.ru.json'
import minigamesRaw from '../../content/minigames.json'
import progressionRaw from '../../content/progression.json'
import {
  DaySchema, MinigamesSchema, ProgressionSchema,
  type DayDef, type MinigamesDef, type ProgressionDef,
} from './days-schema'

/** Дни кампании — по файлу на день, чтобы сценарист правил один день, не трогая остальные. */
const dayFiles = import.meta.glob('../../content/days/day*.json', { eager: true, import: 'default' })

import {
  BalanceSchema, KaizenTreeSchema, DocumentsSchema, TemplatesSchema,
  RegulationsSchema, AuthoredCitizensSchema, GeneratorSchema, ColleaguesSchema,
  FileSystemSchema, CampaignSchema, DialogueSchema, StringsSchema,
  type Balance, type KaizenNodeDef, type DocumentKindDef, type TemplateDef,
  type RegulationDef, type CitizenDef, type AppealDef, type GeneratorDef,
  type ColleagueDef, type FileSystemDef, type CampaignDef, type DialogueDef,
} from './schema'

/**
 * ТЗ §17.2 — жёсткое правило: ни одной строки текста, ни одного числа баланса
 * внутри src/. Всё приходит отсюда и валидируется на загрузке.
 */

function parse<T>(schema: { parse: (v: unknown) => T }, raw: unknown, where: string): T {
  try {
    return schema.parse(raw)
  } catch (e) {
    throw new Error(`content/${where}: ${(e as Error).message}`)
  }
}

const balance = parse(BalanceSchema, balanceRaw, 'balance.json')
const kaizenTree = parse(KaizenTreeSchema, kaizenRaw, 'kaizen-tree.json')
const documents = parse(DocumentsSchema, documentsRaw, 'documents/kinds.json')
const templates = parse(TemplatesSchema, templatesRaw, 'documents/templates.json')
const regulations = parse(RegulationsSchema, regulationsRaw, 'regulations/regulations.json')
const authored = parse(AuthoredCitizensSchema, authoredRaw, 'citizens/authored.json')
const generator = parse(GeneratorSchema, generatorRaw, 'citizens/generator.json')
const colleagues = parse(ColleaguesSchema, colleaguesRaw, 'colleagues/colleagues.json')
const filesystem = parse(FileSystemSchema, filesystemRaw, 'filesystem/initial.json')
const campaign = parse(CampaignSchema, campaignRaw, 'scenarios/campaign.json')
const dialogue = parse(DialogueSchema, dialogueRaw, 'dialogue/prologue-ch1.json')
const strings = parse(StringsSchema, { ...stringsRaw, shift }, 'ui/strings.ru.json')
const minigames = parse(MinigamesSchema, minigamesRaw, 'minigames.json')
const progression = parse(ProgressionSchema, progressionRaw, 'progression.json')
const days: DayDef[] = Object.entries(dayFiles)
  .map(([path, raw]) => parse(DaySchema, raw, path.replace('../../content/', '')))
  .sort((a, b) => a.number - b.number)

function byId<T extends { id: string }>(list: readonly T[]): ReadonlyMap<string, T> {
  return new Map(list.map((x) => [x.id, x]))
}

/** Перекрёстные ссылки между файлами контента — ловятся на загрузке, а не в рантайме. */
function checkReferences(): void {
  const problems: string[] = []
  const regIds = new Set(regulations.regulations.map((r) => r.id))
  const tplIds = new Set(templates.templates.map((t) => t.id))
  const kindIds = new Set(documents.kinds.map((k) => k.id))
  const citizenIds = new Set(authored.citizens.map((c) => c.id))
  for (const id of progression.storyCitizens) {
    if (!citizenIds.has(id)) problems.push(`progression/storyCitizens → ${id}`)
  }
  for (const n of progression.decisionDays) {
    if (days[n - 1]?.kind !== 'work') problems.push(`progression/decisionDays → ${n}`)
  }
  const colleagueIds = new Set<string>(colleagues.colleagues.map((c) => c.id))
  const nodeIds = new Set(kaizenTree.nodes.map((n) => n.id))

  const approverIds = new Set([...colleagueIds, ...documents.externals.map((e) => e.id)])
  for (const k of documents.kinds) {
    const actors = k.route.map((s) => s.actor)
    for (const a of actors) if (!approverIds.has(a)) problems.push(`documents/kinds: ${k.id} → неизвестный согласующий ${a}`)
    if (new Set(actors).size !== actors.length) problems.push(`documents/kinds: ${k.id} → согласующий повторяется в маршруте`)
    if (k.legalBasis && !regIds.has(k.legalBasis)) problems.push(`documents/kinds: ${k.id} → неизвестный регламент ${k.legalBasis}`)
    if (k.templateId && !tplIds.has(k.templateId)) problems.push(`documents/kinds: ${k.id} → неизвестный шаблон ${k.templateId}`)
    const clauses = new Set(regulations.regulations.find((r) => r.id === k.legalBasis)?.clauses.map((c) => c.num))
    for (const c of k.basisClauses) if (!clauses.has(c)) problems.push(`documents/kinds: ${k.id} → в ${k.legalBasis} нет пункта ${c}`)
  }
  for (const a of authored.appeals) {
    if (!citizenIds.has(a.citizenId)) problems.push(`citizens/authored: обращение ${a.id} → неизвестный гражданин ${a.citizenId}`)
    if (!kindIds.has(a.docKindId)) problems.push(`citizens/authored: обращение ${a.id} → неизвестный вид документа ${a.docKindId}`)
    for (const k of a.keyPhrases) if (!a.body.includes(k)) problems.push(`citizens/authored: обращение ${a.id} → в тексте нет фразы «${k}»`)
  }
  for (const p of generator.problems) {
    if (!kindIds.has(p.docKindId)) problems.push(`citizens/generator: ${p.id} → неизвестный вид документа ${p.docKindId}`)
  }
  for (const n of kaizenTree.nodes) {
    for (const r of n.requires) if (!nodeIds.has(r)) problems.push(`kaizen-tree: ${n.id} → неизвестное требование ${r}`)
    if (n.requiresTrust && !colleagueIds.has(n.requiresTrust.colleagueId)) {
      problems.push(`kaizen-tree: ${n.id} → неизвестный коллега ${n.requiresTrust.colleagueId}`)
    }
  }
  const folderIds = new Set(filesystem.folders.map((f) => f.id))
  for (const f of filesystem.files) {
    if (!folderIds.has(f.folder)) problems.push(`filesystem: ${f.name} → неизвестная папка ${f.folder}`)
    if (f.regulationId && !regIds.has(f.regulationId)) problems.push(`filesystem: ${f.name} → неизвестный регламент ${f.regulationId}`)
  }
  problems.push(...checkDays(colleagueIds, citizenIds, nodeIds))
  if (problems.length) throw new Error('Битые ссылки в content/:\n  ' + problems.join('\n  '))
}

/** Дни и мини-игры: говорящие существуют, награды открывают настоящие узлы, ответы практики в пределах. */
function checkDays(colleagueIds: Set<string>, citizenIds: Set<string>, nodeIds: Set<string>): string[] {
  const problems: string[] = []
  const chapterIds = new Set(campaign.chapters.map((c) => c.id))
  const speakers = new Set([...colleagueIds, ...citizenIds, 'player', 'none'])
  const checkLines = (where: string, lines: readonly { speaker: string }[]): void => {
    for (const l of lines) if (!speakers.has(l.speaker)) problems.push(`${where} → неизвестный говорящий ${l.speaker}`)
  }
  days.forEach((d, i) => {
    const where = `days/${d.id}`
    if (d.number !== i + 1) problems.push(`${where} → номер ${d.number}, ожидался ${i + 1}`)
    if (!chapterIds.has(d.chapter)) problems.push(`${where} → неизвестная глава ${d.chapter}`)
    if (!colleagueIds.has(d.mentor)) problems.push(`${where} → неизвестный наставник ${d.mentor}`)
    checkLines(where, [...d.briefing, ...d.debrief.high, ...d.debrief.mid, ...d.debrief.low, ...(d.epilogue ?? [])])
    for (const e of d.events) checkLines(`${where}/${e.id}`, e.lines)
    for (const r of d.rewards) if (r.grant && !nodeIds.has(r.grant)) problems.push(`${where} → награда открывает неизвестный узел ${r.grant}`)
    for (const g of d.grants) if (!nodeIds.has(g)) problems.push(`${where} → утром внедряется неизвестный узел ${g}`)
    const p = d.lesson.practice
    if (p.type === 'choose') {
      p.items.forEach((it, k) => { if (it.answer >= it.options.length) problems.push(`${where} → практика ${k}: ответ вне вариантов`) })
    }
    if (p.type === 'sort') {
      const buckets = new Set(p.buckets.map((b) => b.id))
      for (const it of p.items) if (!buckets.has(it.bucket)) problems.push(`${where} → практика: неизвестная корзина ${it.bucket}`)
    }
    for (const g of d.goals) {
      if (g.type === 'minigame' && ![d.mechanics.morning, d.mechanics.evening].includes(g.params['id'] as never)) {
        problems.push(`${where} → цель ${g.id} ссылается на мини-игру, которой нет в дне`)
      }
    }
  })
  if (!citizenIds.has(minigames.vsm.citizenId)) problems.push(`minigames/vsm → неизвестный гражданин ${minigames.vsm.citizenId}`)
  if (!colleagueIds.has(minigames.defense.opponent)) problems.push(`minigames/defense → неизвестный оппонент`)
  const errorIds = new Set(minigames.pokayoke.errors.map((e) => e.id))
  for (const dev of minigames.pokayoke.devices) {
    for (const f of dev.fixes) if (!errorIds.has(f)) problems.push(`minigames/pokayoke → ${dev.id} чинит неизвестную ошибку ${f}`)
  }
  const evidenceIds = new Set(minigames.fivewhys.evidence.map((e) => e.id))
  for (const step of minigames.fivewhys.chain) {
    for (const o of step.options) if (o.evidence && !evidenceIds.has(o.evidence)) problems.push(`minigames/fivewhys → неизвестная улика ${o.evidence}`)
    if (step.options.filter((o) => o.correct).length !== 1) problems.push(`minigames/fivewhys → «${step.question}»: верный ответ должен быть один`)
  }
  const heijunkaTypes = new Set(minigames.heijunka.types.map((x) => x.id))
  for (const c of minigames.heijunka.cards) {
    if (!heijunkaTypes.has(c.type)) problems.push(`minigames/heijunka → ${c.id}: неизвестный тип ${c.type}`)
    if (c.deadline >= minigames.heijunka.days.length) problems.push(`minigames/heijunka → ${c.id}: срок за пределами недели`)
  }
  return problems
}

checkReferences()

/** Все, кто может стоять в маршруте согласования: коллеги и подразделения вне управления. */
export type Approver = { id: string; name: string; role: string; approvalMinutes: number; colleague: boolean; age: number }
const approvers: Approver[] = [
  ...colleagues.colleagues.map((c) => ({
    id: c.id, name: c.name, role: c.role, approvalMinutes: c.approvalMinutes ?? 0, colleague: true, age: c.age,
  })),
  ...documents.externals.map((e) => ({ ...e, colleague: false, age: 0 })),
]

export const CONTENT = Object.freeze({
  balance: balance as Balance,
  kaizenNodes: kaizenTree.nodes as readonly KaizenNodeDef[],
  kaizenById: byId(kaizenTree.nodes),
  propLabels: documents.props as Readonly<Record<string, string>>,
  docKinds: documents.kinds as readonly DocumentKindDef[],
  docKindById: byId(documents.kinds),
  approverById: byId(approvers),
  templates: templates.templates as readonly TemplateDef[],
  templateById: byId(templates.templates),
  regulations: regulations.regulations as readonly RegulationDef[],
  regulationById: byId(regulations.regulations),
  citizens: authored.citizens as readonly CitizenDef[],
  citizenById: byId(authored.citizens),
  appeals: authored.appeals as readonly AppealDef[],
  appealById: byId(authored.appeals),
  generator: generator as GeneratorDef,
  colleagues: colleagues.colleagues as readonly ColleagueDef[],
  colleagueById: byId(colleagues.colleagues),
  filesystem: filesystem as FileSystemDef,
  campaign: campaign as CampaignDef,
  dialogue: dialogue as DialogueDef,
  strings: strings as Record<string, unknown>,
  days: days as readonly DayDef[],
  minigames: minigames as MinigamesDef,
  progression: progression as ProgressionDef,
})

export type Content = typeof CONTENT

/** День кампании по абсолютному индексу дня симуляции (0 → день 1). После последнего — null. */
export function dayAt(dayIndex: number): DayDef | null {
  return days[dayIndex] ?? null
}

/** Глава баланса по плану дней. null — план кончился, глава остаётся прежней. */
export function chapterIndexForDay(dayIndex: number): number | null {
  const day = dayAt(dayIndex)
  if (!day) return null
  const i = campaign.chapters.findIndex((c) => c.id === day.chapter)
  return i >= 0 ? i : null
}

/** Доступ к строке интерфейса по пути «sed.card.title». Нет строки — виден путь, а не пустота. */
export function t(path: string): string {
  let cur: unknown = CONTENT.strings
  for (const part of path.split('.')) {
    if (typeof cur !== 'object' || cur === null) return path
    cur = (cur as Record<string, unknown>)[part]
  }
  return typeof cur === 'string' ? cur : path
}

export * from './schema'
export * from './days-schema'
