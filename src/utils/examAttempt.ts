import type { Course } from '../db/types'
import { mathQuestionKind, mathQuestionLabel, type HistoricalPaper } from '../data/papers.ts'
import { examResponse, responseAnswered, type ExamQuestionSpec, type ExamResponse } from '../data/examResponses.ts'
import { englishPaperQuestionMap } from '../data/englishPaperStructure.ts'

export interface ExamAttempt {
  id: string
  attemptId?: string
  paperId: string
  startedAt: number
  endsAt: number
  answers: Record<string, ExamResponse>
  marks: string[]
  current: number
  submittedAt?: number
  score?: number
  scoreSource?: 'self'
  answerSchema?: 2
  questionMap?: ExamQuestionSpec[]
  updatedAt?: number
  submissionReason?: 'manual' | 'timeout'
  serverExamId?: string
  serverRevision?: number
  serverSavedAt?: number
  draftToken?: string
  confirmedToken?: string
  paperStructureVersion?: string
  legacyChoiceNumbers?: number[]
  // 练习模式：逐题即时核分，不计时、不交卷；核分结果只存本机答卷记录。
  practiceMode?: boolean
  practiceChecks?: Record<string, 'correct' | 'wrong'>
}

export const pendingServerDraft = (a: ExamAttempt) => !a.submittedAt && (a.draftToken
  ? a.draftToken !== a.confirmedToken : (a.updatedAt || 0) > (a.serverSavedAt || 0))

// An old ACK may advance the base for a queued edit, but must not confirm it.
export function draftReceipt(a: ExamAttempt | undefined, id: string, token: string, base: number, revision: number) {
  if (!a || a.submittedAt || a.serverExamId !== id || a.serverRevision !== base || revision <= base) return
  return a.draftToken === token
    ? { serverRevision: revision, confirmedToken: token, serverSavedAt: Date.now() }
    : { serverRevision: revision }
}

// Only PDF-checked mappings belong here. Old navigation-slot metadata must
// never be promoted into a verified paper structure by inference.
export const verifiedQuestionMap = (paper: HistoricalPaper): ExamQuestionSpec[] | undefined => {
  if (paper.subject === 'english') return englishPaperQuestionMap(paper.year)
  // 高数 2020–2025 均已按原卷核对结构：5 选择 + 10 填空 + 8 计算 + 3 综合，共 26 题。
  if (paper.subject !== 'math' || paper.year < 2020 || paper.year > 2025) return undefined
  return Array.from({ length: 26 }, (_, index) => {
    const number = index + 1, kind = mathQuestionKind(number)
    return { number, label: String(number), section: mathQuestionLabel(number), kind, options: optionsForKind(kind), verified: true }
  })
}
export const defaultQuestionMap = (paper: HistoricalPaper): ExamQuestionSpec[] => verifiedQuestionMap(paper) || Array.from({ length: paper.answerSlots }, (_, index) => ({
  number: index + 1, label: String(index + 1), section: '待按原卷确认', kind: 'unverified', verified: false,
}))
type RestorableAttempt = Partial<ExamAttempt>
const oldDefaultMap = (map?: ExamQuestionSpec[]) => !map?.length || (map.length === 60 && map.every((question, index) =>
  question.number === index + 1 && question.label === String(index + 1) && question.kind === 'unverified' && question.verified !== true &&
  question.section === '待按原卷确认' && !question.options?.length))
export const shouldUpgradeLegacyEnglish = (paper: HistoricalPaper, attempt?: RestorableAttempt) => Boolean(attempt && paper.subject === 'english' &&
  !attempt.submittedAt && !attempt.serverExamId && !attempt.paperStructureVersion && englishPaperQuestionMap(paper.year) && oldDefaultMap(attempt.questionMap))
export const legacyChoiceNumbersForAttempt = (paper: HistoricalPaper, attempt?: RestorableAttempt): number[] => {
  const retained = [...(attempt?.legacyChoiceNumbers || [])]
  if (!shouldUpgradeLegacyEnglish(paper, attempt)) return retained
  for (const question of englishPaperQuestionMap(paper.year) || []) {
    const value = attempt?.answers?.[String(question.number)]
    if (!optionsForKind(question.kind) && typeof value === 'string' && /^[A-O]$/.test(value) && !retained.includes(question.number)) retained.push(question.number)
  }
  return retained
}
export const attemptQuestionMap = (paper: HistoricalPaper, attempt?: RestorableAttempt): ExamQuestionSpec[] => {
  const saved = attempt?.questionMap?.filter(question => Number.isInteger(question.number) && question.number > 0 && question.label && question.kind)
  const frozenLegacy = attempt?.submittedAt && !saved?.length && paper.subject === 'english'
  const map = shouldUpgradeLegacyEnglish(paper, attempt) ? defaultQuestionMap(paper) : saved?.length ? [...saved] : frozenLegacy
    ? Array.from({ length: 60 }, (_, index): ExamQuestionSpec => ({ number: index + 1, label: String(index + 1), kind: 'unverified', section: '待按原卷确认', verified: false }))
    : defaultQuestionMap(paper)
  const known = new Set(map.map(question => question.number))
  // An old/custom answer must remain visible even if a future map is shorter.
  for (const key of [...Object.keys(attempt?.answers || {}), ...(attempt?.marks || [])]) {
    const number = Number(key)
    if (Number.isInteger(number) && number > 0 && !known.has(number)) {
      map.push({ number, label: key, section: '保留的历史记录', kind: 'unverified', verified: false })
      known.add(number)
    }
  }
  return map.sort((a, b) => a.number - b.number)
}
export const questionKindsForSubject = (subject: Course) => subject === 'english'
  ? ['unverified', 'choice', 'seven', 'word-bank', 'cloze', 'translation', 'writing', 'short'] as const
  : subject === 'chinese'
    ? ['choice', 'fill', 'reading', 'practical', 'essay'] as const
    : ['unverified', 'choice', 'fill', 'calculation', 'comprehensive'] as const
export const optionsForKind = (kind: ExamQuestionSpec['kind']) => {
  if (kind === 'seven') return Array.from({ length: 7 }, (_, i) => String.fromCharCode(65 + i))
  if (kind === 'word-bank') return Array.from({ length: 15 }, (_, i) => String.fromCharCode(65 + i))
  if (kind === 'choice' || kind === 'cloze') return ['A', 'B', 'C', 'D']
  return undefined
}
// Stale options on a custom/old subjective item must never hide its text editor.
export const optionsForQuestion = (question: ExamQuestionSpec) => optionsForKind(question.kind)
  ? question.options?.length ? question.options : optionsForKind(question.kind) : undefined
export const questionResponseAnswered = (question: ExamQuestionSpec, value?: ExamResponse, hasFormalAsset = false, legacyChoiceOnly = false) => {
  if (question.kind === 'unverified') return responseAnswered(value) || hasFormalAsset
  const response = examResponse(value, question.kind), options = optionsForQuestion(question)
  if (options) return Boolean(response.choice && options.includes(response.choice))
  return hasFormalAsset || (!legacyChoiceOnly && Boolean(response.text?.trim() || response.steps?.some(step => step.trim())))
}
export const unansweredQuestions = (map: ExamQuestionSpec[], answers: Record<string, ExamResponse>, formalAssetNumbers: number[] = [], legacyChoiceNumbers: number[] = []) => map.filter(question =>
  !questionResponseAnswered(question, answers[String(question.number)], formalAssetNumbers.includes(question.number), legacyChoiceNumbers.includes(question.number)))
export const remainingSeconds = (endsAt: number, now = Date.now()) => Math.max(0, Math.ceil((endsAt - now) / 1000))
export const elapsedExamMinutes = (startedAt: number, endsAt: number, submittedAt?: number, now = Date.now()) => startedAt
  ? Math.max(0, Math.round((Math.min(submittedAt || now, endsAt) - startedAt) / 6000) / 10) : 0

// Submitted choice/text/steps remain immutable even if another tab still holds
// a pre-submission draft. Only optional post-exam feedback metadata is merged.
export const mergeSubmittedFeedback = (oldAnswers: Record<string, ExamResponse>, nextAnswers: Record<string, ExamResponse>, map: ExamQuestionSpec[] = []) => {
  const merged = { ...oldAnswers }
  for (const [key, original] of Object.entries(oldAnswers)) {
    const incoming = nextAnswers[key]
    if (!incoming || typeof incoming === 'string') continue
    if (incoming.grade !== undefined || incoming.hasQuestionImage !== undefined) {
      merged[key] = { ...examResponse(original, map.find(question => String(question.number) === key)?.kind),
        ...(incoming.grade !== undefined ? { grade: incoming.grade } : {}),
        ...(incoming.hasQuestionImage !== undefined ? { hasQuestionImage: incoming.hasQuestionImage } : {}),
      }
    }
  }
  return merged
}

export const resizeQuestionMap = (map: ExamQuestionSpec[], count: number, answers: Record<string, ExamResponse> = {}, marks: string[] = [], protectedNumbers: number[] = []) => {
  if (!Number.isInteger(count) || count < 1 || count > 200) throw new Error('答题记录数应为 1—200 的整数')
  const byNumber = new Map(map.map(question => [question.number, question]))
  const resized: ExamQuestionSpec[] = Array.from({ length: count }, (_, index) => byNumber.has(index + 1) ? { ...byNumber.get(index + 1)!, verified: false } : {
    number: index + 1, label: String(index + 1), kind: 'unverified', section: '待按原卷确认', verified: false,
  })
  const protectedExtra = map.filter(question => question.number > count && (responseAnswered(answers[String(question.number)]) || marks.includes(String(question.number)) || protectedNumbers.includes(question.number)))
  return [...resized, ...protectedExtra.map(question => ({ ...question, verified: false }))].sort((a, b) => a.number - b.number)
}
export const ensureAssetQuestions = (map: ExamQuestionSpec[], assetNumbers: number[]) => {
  const known = new Set(map.map(question => question.number))
  const extra = [...new Set(assetNumbers)].filter(number => Number.isInteger(number) && number > 0 && !known.has(number))
  if (!extra.length) return map
  return [...map, ...extra.map(number => ({ number, label: String(number), kind: 'unverified' as const, section: '保留的附件记录', verified: false }))].sort((a,b) => a.number-b.number)
}
export const configureQuestionRange = (map: ExamQuestionSpec[], from: number, to: number, kind: ExamQuestionSpec['kind'], section: string) => {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to > 200 || !map.some(question => question.number >= from && question.number <= to)) throw new Error('请选择现有记录内有效的起止范围')
  return map.map(question => question.number >= from && question.number <= to ? {
    ...question, kind, section: section.trim() || '自定义题型', options: optionsForKind(kind), verified: false, maxWords: undefined, suggestedWords: undefined, note: undefined,
    label: kind === 'writing' || kind === 'essay' ? from === to ? '作文' : `作文 ${question.number - from + 1}` : question.label,
  } : question)
}
