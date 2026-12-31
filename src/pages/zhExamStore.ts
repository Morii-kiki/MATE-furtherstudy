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
const draftKey = (year: number) => `mate-zh-exam-draft-v2-${year}`
const legacyDraftKey = (year: number) => `mate-zh-exam-attempt-v1-${year}`

const subjectiveByYear = subjectiveData as unknown as Record<string, ExamQuestion[]>
export const papers: ExamPaper[] = [...(examData as unknown as { papers: ExamPaper[] }).papers]
  .map(paper => ({
    ...paper,
    questions: [
      ...paper.questions,
      ...(subjectiveByYear[String(paper.year)] || []),
    ].sort((a, b) => a.number - b.number),
  }))
  .sort((a, b) => b.year - a.year)
export const MISSING_STEM = 'stem-missing-in-source-pdf'
export const isMissingStem = (q: ExamQuestion) => q.verification === MISSING_STEM
export const isEssay = (q: ExamQuestion) => q.type === 'subjective' && q.subType === 'essay'
export const paperOf = (year: number | null) => papers.find(p => p.year === year) || null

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
}
export const defaultNavMemory = (): NavMemory => ({
  level: 'list', year: null, mode: 'practice', scope: 'total', section: 'single',
  index: 0, scrollTop: 0, showPaperPdf: false,
  navPosition: 'right', navCollapsed: false,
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
  }
}
export function saveNavMemory(patch: Partial<NavMemory>) {
  writeJson(NAV_KEY, { ...loadNavMemory(), ...patch })
}

export function emptyDraft(year: number, mode: ExamMode, scope: ExamScope, section: ExamSection): ExamDraft {
  const now = Date.now()
  return {
    year, mode, scope, section, answers: {}, ratings: {},
    stage: 'taking', index: 0, startedAt: now,
    deadlineAt: mode === 'exam' ? now + EXAM_DURATION_MINUTES * 60000 : null,
    submittedAt: null, recorded: false, marks: [], essayMethods: {}, wrongRecorded: [],
  }
}
export function loadDraft(year: number): ExamDraft | null {
  const saved = readJson<ExamDraft>(draftKey(year))
  if (saved && saved.year === year && saved.answers && saved.ratings) return { ...saved, wrongRecorded: Array.isArray(saved.wrongRecorded) ? saved.wrongRecorded : [] }
  const legacy = readJson<{ answers: Record<number, string>; ratings: Record<number, boolean>; stage: 'taking' | 'result'; index: number; startedAt: number; recorded: boolean }>(legacyDraftKey(year))
  if (legacy && legacy.answers && legacy.ratings) {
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
  return null
}
export function saveDraft(draft: ExamDraft) { writeJson(draftKey(draft.year), draft) }
export function clearDraft(year: number) {
  try { localStorage.removeItem(draftKey(year)) } catch { /* storage unavailable */ }
}
export function loadRecords(): ExamRecord[] {
  const saved = readJson<ExamRecord[]>(RECORDS_KEY)
  return Array.isArray(saved) ? saved.sort((a, b) => b.submittedAt - a.submittedAt) : []
}
export function addRecord(record: ExamRecord) {
  writeJson(RECORDS_KEY, [record, ...loadRecords()].slice(0, 100))
}
export function updateRecordScore(year: number, submittedAt: number, score: number) {
  const records = loadRecords()
  const record = records.find(item => item.year === year && item.submittedAt === submittedAt)
  if (!record || record.score === score) return
  record.score = score
  writeJson(RECORDS_KEY, records)
}
/** 仅统计本学科（大学语文）的未结束答卷，按开始时间倒序 */
export function loadUnfinishedDrafts(): ExamDraft[] {
  return papers.map(paper => loadDraft(paper.year))
    .filter((draft): draft is ExamDraft => Boolean(draft && draft.stage === 'taking'))
    .sort((a, b) => b.startedAt - a.startedAt)
}
export function visibleQuestions(year: number, scope: ExamScope, section: ExamSection): ExamQuestion[] {
  const all = paperOf(year)?.questions || []
  if (scope === 'total') return all
  return all.filter(q => q.type === section)
}
export function formatRemain(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
