import examData from '../data/chinese/historicalExamQuestions.json'
import subjectiveData from '../data/chinese/subjectiveQuestions.json'

export type ExamMode = 'practice' | 'exam'
export type ExamScope = 'total' | 'split'
export type ExamSection = 'single' | 'blank' | 'subjective'
export type ExamLevel = 'list' | 'overview' | 'taking' | 'result'
/** 题号导航仅保留左 / 右两侧，避免上下布局挤压题目宽度。 */
export type NavPosition = 'left' | 'right'
export type EssayMethod = 'typing' | 'paper'

export type ExamQuestion = {
  id: string
  type: 'single' | 'blank' | 'subjective'
  subType?: 'reading' | 'practical' | 'essay'
  number: number
  /** 无原卷数字题号时的展示标识（如「作文」），默认按 number 显示 */
  label?: string
  section: string
  question: string
  material?: string
  answer: string
  analysis: string
  points?: number
  tag?: string
  sourceYear: number
  sourceQuestionNo: string
  sourcePaperUrl?: string
  sourceAnswerUrl?: string
  options?: string[]
  verification?: string
}
export type ExamPaper = {
  year: number
  paperId: string
  title: string
  durationMinutes: number
  totalScore: number
  paperUrl: string
  answerUrl: string
  objectiveCount: number
  questions: ExamQuestion[]
}

/** 考试模式限时（分钟）。待负责人确认，改这一个常量即可，不改结构。 */
export const EXAM_DURATION_MINUTES = 150

const NAV_KEY = 'mate-zh-exam-nav-v2'
const RECORDS_KEY = 'mate-zh-exam-records-v2'
const draftKey = (year: number, mode: ExamMode) => `mate-zh-exam-draft-v2-${year}-${mode}`
const sharedDraftKey = (year: number) => `mate-zh-exam-draft-v2-${year}`
const legacyDraftKey = (year: number) => `mate-zh-exam-attempt-v1-${year}`
const examModes: ExamMode[] = ['practice', 'exam']

const subjectiveByYear = subjectiveData as unknown as Record<string, ExamQuestion[]>
/** 阅读分析题卷面合计 40 分；个别年份机构整理值有出入，运行时按题数归一化为整数分值，保证总分与卷面 150 分一致且不留小数分值。 */
const READING_TOTAL = 40
const normalizeReadingPoints = (list: ExamQuestion[]): ExamQuestion[] => {
  const reading = list.filter(q => q.subType === 'reading')
  if (!reading.length) return list
  const raw = reading.reduce((sum, q) => sum + (q.points || 0), 0)
  if (raw === READING_TOTAL && reading.every(q => Number.isInteger(q.points || 0))) return list
  // 最大余数法：先向下取整，再把剩余分值按权重余数分配给前若干题，保证全是整数且合计恰为 40。
  const exact = reading.map(q => (q.points || 1) * READING_TOTAL / raw)
  const base = exact.map(value => Math.max(1, Math.floor(value)))
  let diff = READING_TOTAL - base.reduce((sum, value) => sum + value, 0)
  const order = exact.map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index)
  for (let i = 0; diff > 0; i++, diff--) base[order[i % order.length].index] += 1
  for (let i = 0; diff < 0; i++, diff++) {
    const target = order[order.length - 1 - (i % order.length)].index
    if (base[target] > 1) base[target] -= 1
  }
  const scaled = new Map(reading.map((q, i) => [q.number, base[i]]))
  return list.map(q => scaled.has(q.number) ? { ...q, points: scaled.get(q.number) } : q)
}
export const papers: ExamPaper[] = [...(examData as unknown as { papers: ExamPaper[] }).papers]
  .map(paper => ({
    ...paper,
    questions: normalizeReadingPoints([
      ...paper.questions,
      ...(subjectiveByYear[String(paper.year)] || []),
    ].sort((a, b) => a.number - b.number)),
  }))
  .sort((a, b) => b.year - a.year)
export const MISSING_STEM = 'stem-missing-in-source-pdf'
/** 题干缺失的题（含公开文本仅留「题面见原卷 PDF」兜底的题）不计入自动判分与错题本。 */
export const isMissingStem = (q: ExamQuestion) => q.verification === MISSING_STEM || /题面见原卷\s*PDF/.test(q.question || '')
export const isEssay = (q: ExamQuestion) => q.type === 'subjective' && q.subType === 'essay'
/** 已核实参考答案，空串表示「参考答案待补」,不自动判对错。 */
export const hasVerifiedAnswer = (q: ExamQuestion) => Boolean(q.answer && q.answer.trim())
/** 选项已入库；空数组时前端只提示看原卷，不渲染空按钮。 */
export const hasOptions = (q: ExamQuestion) => Array.isArray(q.options) && q.options.length > 0
export const answerOrPending = (q: ExamQuestion) => hasVerifiedAnswer(q) ? q.answer : '参考答案待补'
export const paperOf = (year: number | null) => papers.find(p => p.year === year) || null

/** 单题分值：客观题每题 1 分，主观题取归一化后的卷面分值。 */
export const questionPoints = (q: ExamQuestion) => q.points ?? (q.type === 'single' || q.type === 'blank' ? 1 : 0)
/** 卷面满分（按题面分值合计，精确对齐 150 分），仅用于 150 分制标识与旧记录兼容。 */
export const paperFullScore = (year: number) => paperQuestions(year).reduce((sum, q) => sum + questionPoints(q), 0)
/** 客观题满分（选择 + 填空），前端自动得分的分母，避免把待 AI 判分的主观题混进分母。 */
export const objectiveMaxOf = (year: number) =>
  paperQuestions(year).filter(q => q.type !== 'subjective' && !isMissingStem(q))
    .reduce((sum, q) => sum + questionPoints(q), 0)

/** 高级「调整答题卡」：按原卷覆盖题号 / 题型 / 分值，仅存本机，不改写题库源文件。 */
const mapKey = (year: number) => `mate-zh-exam-map-v1-${year}`
export function loadQuestionMap(year: number): ExamQuestion[] | null {
  const saved = readJson<ExamQuestion[]>(mapKey(year))
  return Array.isArray(saved) && saved.length ? saved : null
}
export function saveQuestionMap(year: number, list: ExamQuestion[] | null) {
  if (!list) { try { localStorage.removeItem(mapKey(year)) } catch { /* storage unavailable */ }; return }
  writeJson(mapKey(year), list)
}
/** 读取某年实际生效的答题卡（含高级覆盖）。 */
export function paperQuestions(year: number): ExamQuestion[] {
  return loadQuestionMap(year) || paperOf(year)?.questions || []
}

export type ExamDraft = {
  year: number
  mode: ExamMode
  scope: ExamScope
  section: ExamSection
  answers: Record<number, string>
  ratings: Record<number, boolean>
  stage: 'taking' | 'result'
  index: number
  startedAt: number
  deadlineAt: number | null
  submittedAt: number | null
  recorded: boolean
  /** 已标记复查的题号 */
  marks?: number[]
  /** 作文作答方式：打字 / 自备纸张拍照或上传 */
  essayMethods?: Record<number, EssayMethod>
  /** 已即时写入语文错题本的题号，避免练习模式即时判错与交卷重复入库 */
  wrongRecorded: number[]
  /** 练习模式对答案方式：即时对答案 / 自主对答案（随时可点开答案） */
  answerMode?: 'instant' | 'manual'
  /** 自主对答案模式下已主动查看过答案的题号 */
  revealed?: number[]
}
export type ExamRecord = {
  id: string
  year: number
  mode: ExamMode
  scope: ExamScope
  section: ExamSection
  score: number
  total: number
  minutes: number
  submittedAt: number
}
export type NavMemory = {
  level: ExamLevel
  year: number | null
  mode: ExamMode
  scope: ExamScope
  section: ExamSection
  index: number
  scrollTop: number
  showPaperPdf: boolean
  /** 题号导航位置，仅左 / 右；记忆在 mate-zh-exam-nav-v2 */
  navPosition: NavPosition
  navCollapsed: boolean
  /** 题号导航显隐：隐藏后题号区不占位，答题区更宽 */
  navHidden: boolean
  /** 整个答题工作台收起：原卷 PDF 撑满全屏，右上角保留展开入口 */
  panelCollapsed: boolean
  /** 题目铺满全屏：默认左右各半，开启后隐藏原卷、答题区占满 100% */
  fullWidth: boolean
  /** 练习模式默认对答案方式，随时可调 */
  answerMode: 'instant' | 'manual'
  /** 进入作答页的来源：列表 → 退回真题库；试卷总览 → 退回该套试卷总览 */
  returnTo?: 'list' | 'overview'
}
export const defaultNavMemory = (): NavMemory => ({
  level: 'list', year: null, mode: 'practice', scope: 'total', section: 'single',
  index: 0, scrollTop: 0, showPaperPdf: false,
  navPosition: 'right', navCollapsed: false, navHidden: false,
  panelCollapsed: false, fullWidth: false, answerMode: 'instant', returnTo: 'list',
})

const readJson = <T>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as T : null
  } catch { return null }
}
const writeJson = (key: string, value: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage unavailable */ }
}

export function loadNavMemory(): NavMemory {
  const saved = readJson<Partial<NavMemory> & { navPosition?: string }>(NAV_KEY)
  const base = defaultNavMemory()
  if (!saved) return base
  const level = saved.level === 'overview' || saved.level === 'taking' || saved.level === 'result' ? saved.level : 'list'
  const year = paperOf(saved.year ?? null) ? saved.year! : null
  const section = saved.section === 'blank' || saved.section === 'subjective' ? saved.section : 'single'
  return {
    ...base, ...saved,
    level: year === null ? 'list' : level,
    year,
    mode: saved.mode === 'exam' ? 'exam' : 'practice',
    scope: saved.scope === 'split' ? 'split' : 'total',
    section,
    index: Math.max(0, Number(saved.index) || 0),
    scrollTop: Math.max(0, Number(saved.scrollTop) || 0),
    showPaperPdf: Boolean(saved.showPaperPdf),
    navPosition: saved.navPosition === 'left' ? 'left' : 'right',
    navCollapsed: Boolean(saved.navCollapsed),
    navHidden: Boolean(saved.navHidden),
    panelCollapsed: Boolean(saved.panelCollapsed),
    fullWidth: Boolean(saved.fullWidth),
    answerMode: saved.answerMode === 'manual' ? 'manual' : 'instant',
    returnTo: saved.returnTo === 'overview' ? 'overview' : 'list',
  }
}
export function saveNavMemory(patch: Partial<NavMemory>) {
  writeJson(NAV_KEY, { ...loadNavMemory(), ...patch })
}

const LAST_CHOICE_KEY = 'mate-zh-exam-last-choice-v1'
export type LastPaperChoice = { year: number; mode: ExamMode; at: number }
/** 上次进入过的试卷与模式，用于真题首页的「继续上次选择」入口。 */
export function loadLastChoice(): LastPaperChoice | null {
  const saved = readJson<Partial<LastPaperChoice>>(LAST_CHOICE_KEY)
  if (!saved || !paperOf(saved.year ?? null)) return null
  return { year: saved.year!, mode: saved.mode === 'exam' ? 'exam' : 'practice', at: Math.max(0, Number(saved.at) || 0) }
}
export function saveLastChoice(year: number, mode: ExamMode) {
  writeJson(LAST_CHOICE_KEY, { year, mode, at: Date.now() } satisfies LastPaperChoice)
}

export function emptyDraft(year: number, mode: ExamMode, scope: ExamScope, section: ExamSection, answerMode: 'instant' | 'manual' = 'instant'): ExamDraft {
  const now = Date.now()
  return {
    year, mode, scope, section, answers: {}, ratings: {},
    stage: 'taking', index: 0, startedAt: now,
    deadlineAt: mode === 'exam' ? now + EXAM_DURATION_MINUTES * 60000 : null,
    submittedAt: null, recorded: false, marks: [], essayMethods: {}, wrongRecorded: [],
    answerMode, revealed: [],
  }
}
/** 旧版按年份单份草稿迁移到「年份 + 模式」双槽位，保留原进度不丢。 */
function migrateSharedDraft(year: number, mode?: ExamMode): ExamDraft | null {
  const shared = readJson<ExamDraft>(sharedDraftKey(year))
  if (!shared || shared.year !== year || !shared.answers || !shared.ratings) return null
  const sharedMode: ExamMode = shared.mode === 'exam' ? 'exam' : 'practice'
  if (mode && sharedMode !== mode) return null
  const normalized: ExamDraft = { ...shared, mode: sharedMode, wrongRecorded: Array.isArray(shared.wrongRecorded) ? shared.wrongRecorded : [] }
  if (!readJson<ExamDraft>(draftKey(year, sharedMode))) writeJson(draftKey(year, sharedMode), normalized)
  try { localStorage.removeItem(sharedDraftKey(year)) } catch { /* storage unavailable */ }
  return normalized
}
const normalizeDraft = (draft: ExamDraft | null): ExamDraft | null =>
  draft && draft.answers && draft.ratings
    ? { ...draft, wrongRecorded: Array.isArray(draft.wrongRecorded) ? draft.wrongRecorded : [] }
    : null
/** 同一年份的练习与考试各自独立保存，互不覆盖；不传 mode 时取进行中优先的一份。 */
export function loadDraft(year: number, mode?: ExamMode): ExamDraft | null {
  migrateSharedDraft(year, mode)
  if (mode) {
    const target = normalizeDraft(readJson<ExamDraft>(draftKey(year, mode)))
    if (target) return target
    if (mode === 'exam') return null
    const legacy = readJson<{ answers: Record<number, string>; ratings: Record<number, boolean>; stage: 'taking' | 'result'; index: number; startedAt: number; recorded: boolean }>(legacyDraftKey(year))
    if (!legacy || !legacy.answers || !legacy.ratings) return null
    const migrated: ExamDraft = {
      year, mode: 'practice', scope: 'total', section: 'single',
      answers: legacy.answers, ratings: legacy.ratings,
      stage: legacy.stage === 'result' ? 'result' : 'taking',
      index: Math.max(0, Number(legacy.index) || 0),
      startedAt: legacy.startedAt || Date.now(),
      deadlineAt: null, submittedAt: legacy.stage === 'result' ? Date.now() : null,
      recorded: Boolean(legacy.recorded),
      marks: [], essayMethods: {}, wrongRecorded: [],
    }
    saveDraft(migrated)
    return migrated
  }
  const answeredCount = (draft: ExamDraft) => Object.values(draft.answers).filter(value => value?.trim()).length
  const drafts = examModes.map(item => normalizeDraft(readJson<ExamDraft>(draftKey(year, item)))).filter((draft): draft is ExamDraft => Boolean(draft))
  return drafts.sort((a, b) =>
    answeredCount(b) - answeredCount(a)
    || Number(b.stage === 'taking') - Number(a.stage === 'taking')
    || b.startedAt - a.startedAt)[0] || null
}
export function saveDraft(draft: ExamDraft) {
  writeJson(draftKey(draft.year, draft.mode), draft)
  const shared = readJson<ExamDraft>(sharedDraftKey(draft.year))
  if (shared && shared.mode === draft.mode && shared.startedAt === draft.startedAt) {
    try { localStorage.removeItem(sharedDraftKey(draft.year)) } catch { /* storage unavailable */ }
  }
}
export function clearDraft(year: number, mode?: ExamMode) {
  try {
    for (const item of mode ? [mode] : examModes) localStorage.removeItem(draftKey(year, item))
    const shared = readJson<ExamDraft>(sharedDraftKey(year))
    if (shared && (!mode || shared.mode === mode)) localStorage.removeItem(sharedDraftKey(year))
  } catch { /* storage unavailable */ }
}
/** 旧 40 分制记录（总分为 40 而当前卷面为 150）不再展示，首次读取时从本机清理。 */
const isLegacy40Record = (item: ExamRecord) =>
  item.total <= 40 && paperFullScore(item.year) > 40
export function loadRecords(): ExamRecord[] {
  const saved = readJson<ExamRecord[]>(RECORDS_KEY)
  if (!Array.isArray(saved)) return []
  const cleaned = saved.filter(item => !isLegacy40Record(item)).sort((a, b) => b.submittedAt - a.submittedAt)
  if (cleaned.length !== saved.length) writeJson(RECORDS_KEY, cleaned)
  return cleaned
}
export function addRecord(record: ExamRecord) {
  writeJson(RECORDS_KEY, [record, ...loadRecords()].slice(0, 100))
}
/** 仅统计本学科（大学语文）的未结束答卷，按开始时间倒序 */
export function loadUnfinishedDrafts(): ExamDraft[] {
  return papers.flatMap(paper => examModes.map(mode => loadDraft(paper.year, mode)))
    .filter((draft): draft is ExamDraft => Boolean(draft && draft.stage === 'taking'))
    .sort((a, b) => b.startedAt - a.startedAt)
}
export function visibleQuestions(year: number, scope: ExamScope, section: ExamSection): ExamQuestion[] {
  const all = paperQuestions(year)
  if (scope === 'total') return all
  return all.filter(q => q.type === section)
}
export function formatRemain(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
