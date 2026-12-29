import type { Course, PracticeType, Question, QuestionSource, Subject } from '../db/types.ts'
import { historicalQuestions as rawHistoricalReading } from './generated/historical.ts'
import { english2025ExtendedQuestions } from './practiceEnglish2025.ts'
import { mathHistoricalQuestions } from './practiceMathHistorical.ts'
import { simulationQuestions, thirdPartyQuestions } from './practiceSimulations.ts'
import { CHINESE_PRACTICE_QUESTIONS } from './practiceChinese.ts'
import { monitoredFetch } from '../utils/clientErrorReporter.ts'

export interface PracticeTypeMeta {
  id: PracticeType
  subject: Course
  label: string
  shortLabel: string
  description: string
  officialCount: number
  officialPoints: number
  icon: string
  color: string
}

export const PRACTICE_TYPES: PracticeTypeMeta[] = [
  { id: 'english-reading-choice', subject: 'english', label: '阅读理解（四选一）', shortLabel: '阅读', description: '4 篇文章、每篇 5 题，训练信息定位、推断与主旨判断', officialCount: 20, officialPoints: 40, icon: '阅', color: 'blue' },
  { id: 'english-reading-match', subject: 'english', label: '篇章七选五', shortLabel: '七选五', description: '根据段落中心与逻辑衔接补全主题句', officialCount: 5, officialPoints: 10, icon: '七', color: 'cyan' },
  { id: 'english-banked-cloze', subject: 'english', label: '阅读选词填空', shortLabel: '选词填空', description: '阅读部分 15 选 10，重点判断词性、搭配和语境', officialCount: 10, officialPoints: 10, icon: '词', color: 'violet' },
  { id: 'english-cloze', subject: 'english', label: '完形填空', shortLabel: '完形', description: '20 道四选一，考查语法、搭配与篇章逻辑', officialCount: 20, officialPoints: 20, icon: '完', color: 'indigo' },
  { id: 'english-short-answer', subject: 'english', label: '篇章问答', shortLabel: '问答', description: '答案不超过 10 词，训练信息压缩', officialCount: 5, officialPoints: 10, icon: '答', color: 'emerald' },
  { id: 'english-cn-en', subject: 'english', label: '汉译英', shortLabel: '汉译英', description: '补全句子，检查句型、语法和拼写', officialCount: 5, officialPoints: 15, icon: '中', color: 'amber' },
  { id: 'english-en-cn', subject: 'english', label: '英译汉', shortLabel: '英译汉', description: '准确传达信息并保证中文表达自然', officialCount: 5, officialPoints: 15, icon: '译', color: 'orange' },
  { id: 'english-writing', subject: 'english', label: '应用写作', shortLabel: '写作', description: '约 120 词，训练观点、结构和语言准确性', officialCount: 1, officialPoints: 30, icon: '写', color: 'rose' },
  { id: 'math-choice', subject: 'math', label: '选择题', shortLabel: '选择', description: '5 题，覆盖基本概念、性质与快速判断', officialCount: 5, officialPoints: 20, icon: '选', color: 'blue' },
  { id: 'math-fill', subject: 'math', label: '填空题', shortLabel: '填空', description: '10 题，强调结果准确与计算熟练度', officialCount: 10, officialPoints: 40, icon: '填', color: 'cyan' },
  { id: 'math-calculation', subject: 'math', label: '计算题', shortLabel: '计算', description: '8 题，必须写出必要过程，按步骤得分', officialCount: 8, officialPoints: 60, icon: '算', color: 'violet' },
  { id: 'math-comprehensive', subject: 'math', label: '综合题', shortLabel: '综合', description: '3 题，多知识点串联与完整论证', officialCount: 3, officialPoints: 30, icon: '综', color: 'rose' },
  { id: 'chinese-choice', subject: 'chinese', label: '单项选择题', shortLabel: '单选', description: '20 题覆盖文言词语、文言句式、现代汉语、文学常识、外国文学与公文文体', officialCount: 20, officialPoints: 20, icon: '选', color: 'amber' },
  { id: 'chinese-fill', subject: 'chinese', label: '填空题', shortLabel: '填空', description: '20 题覆盖名句默写、文言基础、文学常识与应用文知识', officialCount: 20, officialPoints: 20, icon: '填', color: 'cyan' },
  { id: 'chinese-reading', subject: 'chinese', label: '阅读分析题', shortLabel: '阅读', description: '古诗词鉴赏、文言文阅读、现代文阅读、公文与语言改错、材料分析', officialCount: 12, officialPoints: 40, icon: '阅', color: 'violet' },
  { id: 'chinese-writing', subject: 'chinese', label: '写作题', shortLabel: '写作', description: '应用文写作 20 分 + 文学写作 50 分，对照评分要点自评', officialCount: 2, officialPoints: 70, icon: '写', color: 'rose' },
]

export const SOURCE_META: Record<Exclude<QuestionSource, 'generated'>, { label: string; shortLabel: string; description: string; badge: string }> = {
  historical: { label: '原卷核验真题', shortLabel: '真题', description: '题干与答案均可回到本地原卷核对', badge: 'bg-amber-100 text-amber-800' },
  simulation: { label: '原创模拟题', shortLabel: '模拟', description: '依据浙江卷面结构原创，不冒充历年真题', badge: 'bg-blue-100 text-blue-800' },
  'third-party': { label: '公开练习', shortLabel: '公开练习', description: '来自公开整理并重编校正；不收录未授权商业题库', badge: 'bg-violet-100 text-violet-800' },
}

const cleanReadingQuestion = (question: Question): Question => ({
  ...question,
  options: question.options?.map((option) => option
    .replace(/\s+Passage\s+(?:Two|Three|Four)\s+Questions[\s\S]*$/i, '')
    .trim()),
  practiceType: 'english-reading-choice',
  sourceLabel: '2025 浙江专升本英语真题',
  points: 2,
  estimatedMinutes: 2,
  difficulty: 'medium',
  groupId: `hist-en-2025-reading-${Math.ceil(Number(question.sourceQuestionNo || 1) / 5)}`,
})

const historicalReading = rawHistoricalReading.map(cleanReadingQuestion)

export const ALL_QUESTIONS: Question[] = [
  ...historicalReading,
  ...english2025ExtendedQuestions,
  ...mathHistoricalQuestions,
  ...simulationQuestions,
  ...thirdPartyQuestions,
  ...CHINESE_PRACTICE_QUESTIONS,
]

const mergeChinesePracticeQuestions = (questions: Question[]): Question[] => {
  const existing = new Set(questions.map((question) => question.id))
  const missing = CHINESE_PRACTICE_QUESTIONS.filter((question) => !existing.has(question.id))
  return missing.length ? [...questions, ...missing] : questions
}

export interface PublishedQuestionBank {
  questions: Question[]
  release: { id: string; sequence: number; createdAt: string } | null
  source: 'server' | 'fallback'
}

const validPublishedQuestion = (value: unknown): value is Question => {
  if (!value || typeof value !== 'object') return false
  const question = value as Partial<Question>
  return typeof question.id === 'string'
    && ['english', 'math', 'chinese'].includes(question.subject || '')
    && ['single', 'blank', 'judge'].includes(question.type || '')
    && typeof question.question === 'string'
    && typeof question.answer === 'string'
    && typeof question.analysis === 'string'
    && typeof question.practiceType === 'string'
    && typeof question.source === 'string'
    && (!question.options || (Array.isArray(question.options) && question.options.every((option) => typeof option === 'string')))
}

export const loadPublishedQuestionBank = async (): Promise<PublishedQuestionBank> => {
  const fallback: PublishedQuestionBank = { questions: ALL_QUESTIONS, release: null, source: 'fallback' }
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 4000)
  try {
    const response = await monitoredFetch('/api/question-bank', { signal: controller.signal, cache: 'no-cache' }, { feature: 'published-question-bank' })
    if (!response.ok) return fallback
    const data = await response.json() as { questions?: unknown[]; release?: { id?: unknown; sequence?: unknown; createdAt?: unknown } }
    if (!Array.isArray(data.questions) || (!data.questions.length && !data.release?.id) || data.questions.length > 10000 || !data.questions.every(validPublishedQuestion)) return fallback
    const serverQuestions = data.questions as Question[]
    if (new Set(serverQuestions.map((question) => question.id)).size !== serverQuestions.length) return fallback
    const questions = mergeChinesePracticeQuestions(serverQuestions)
    return {
      questions,
      release: data.release && typeof data.release.id === 'string' && typeof data.release.sequence === 'number' && typeof data.release.createdAt === 'string'
        ? { id: data.release.id, sequence: data.release.sequence, createdAt: data.release.createdAt }
        : null,
      source: 'server',
    }
  } catch {
    return fallback
  } finally {
    window.clearTimeout(timer)
  }
}

export const questionsBySubject = (subject: Course, questions: readonly Question[] = ALL_QUESTIONS) => questions.filter((question) => question.subject === subject)

export const shuffle = <T,>(items: readonly T[]): T[] => {
  const output = [...items]
  for (let index = output.length - 1; index > 0; index--) {
    const randomIndex = Math.floor(Math.random() * (index + 1))
    ;[output[index], output[randomIndex]] = [output[randomIndex], output[index]]
  }
  return output
}

export const pickRandom = (subject: Course, count: number, excludeTags: string[] = []): Question[] => shuffle(
  questionsBySubject(subject).filter((question) => !excludeTags.includes(question.tag || '')),
).slice(0, count)

export interface PracticeBuildConfig {
  subject: Course
  types: PracticeType[]
  sources: Array<Exclude<QuestionSource, 'generated'>>
  count: number
}

export const practicePool = ({ subject, types, sources }: Omit<PracticeBuildConfig, 'count'>, questions: readonly Question[] = ALL_QUESTIONS) => questions.filter((question) => (
  question.subject === subject
  && Boolean(question.practiceType && types.includes(question.practiceType))
  && Boolean(question.source && sources.includes(question.source as Exclude<QuestionSource, 'generated'>))
  && Boolean(question.answer.trim())
))

export const buildPracticeQuestions = (config: PracticeBuildConfig, questions: readonly Question[] = ALL_QUESTIONS): Question[] => {
  const queues = config.types
    .map((type) => shuffle(practicePool({ ...config, types: [type] }, questions)))
    .filter((queue) => queue.length > 0)
  const result: Question[] = []
  let cursor = 0
  while (result.length < config.count && queues.some((queue) => queue.length > 0)) {
    const queue = queues[cursor % queues.length]
    const next = queue.shift()
    if (next) result.push(next)
    cursor += 1
  }
  return result
}

export const availabilityFor = (subject: Course, type: PracticeType, sources: Array<Exclude<QuestionSource, 'generated'>>, questions: readonly Question[] = ALL_QUESTIONS) => practicePool({ subject, types: [type], sources }, questions).length

export const EXAM_STRUCTURE: Record<Subject, { name: string; types: PracticeType[] }> = {
  english: { name: '《英语》模拟卷', types: PRACTICE_TYPES.filter((item) => item.subject === 'english').map((item) => item.id) },
  math: { name: '《高等数学》模拟卷', types: PRACTICE_TYPES.filter((item) => item.subject === 'math').map((item) => item.id) },
}

export const buildExamQuestions = (subject: Subject, count: number): Question[] => buildPracticeQuestions({
  subject,
  types: EXAM_STRUCTURE[subject].types,
  sources: ['historical', 'simulation', 'third-party'],
  count,
})

export const QUESTION_STATS = {
  english: ALL_QUESTIONS.filter((question) => question.subject === 'english').length,
  math: ALL_QUESTIONS.filter((question) => question.subject === 'math').length,
  chinese: ALL_QUESTIONS.filter((question) => question.subject === 'chinese').length,
  historical: ALL_QUESTIONS.filter((question) => question.source === 'historical').length,
  simulation: ALL_QUESTIONS.filter((question) => question.source === 'simulation').length,
  thirdParty: ALL_QUESTIONS.filter((question) => question.source === 'third-party').length,
}
