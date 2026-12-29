/**
 * 把「跟着学」讲课里的课中检查、独立题与延时复测题转换为随机练习可用的题目。
 * 这样练习与讲课内容一一对应，学完哪节课就能立刻练哪节课。
 */
import { LESSON_UNITS, type LessonQuestion, type LessonUnit } from './lessonUnits.ts'
import { shuffle } from './questions.ts'
import type { PracticeSource, PracticeType, Question, QuestionSource, Course } from '../db/types'

export type { PracticeSource }

export const isLessonQuestion = (question: Question) => Boolean(question.lessonId) || question.id.startsWith('lesson-')

export const lessonPracticeType = (subject: Course): PracticeType => subject === 'math' ? 'math-choice' : subject === 'chinese' ? 'chinese-choice' : 'english-reading-choice'

const toPracticeQuestion = (
  unit: LessonUnit,
  item: LessonQuestion,
  origin: NonNullable<Question['lessonOrigin']>,
): Question => {
  if (!item.options.includes(item.answer)) throw new Error(`讲课题答案不在选项中：${item.id}`)
  return {
    id: `lesson-${item.id}`,
    subject: unit.subject,
    type: 'single',
    question: item.prompt,
    options: [...item.options],
    answer: item.answer,
    analysis: `${item.explanation}\n易错提醒：${item.misconception}`,
    tag: unit.moduleCode || unit.id,
    section: unit.title,
    source: 'simulation',
    sourceLabel: `跟着学 · ${unit.title}`,
    practiceType: lessonPracticeType(unit.subject),
    difficulty: origin === 'review' ? 'medium' : 'basic',
    points: 2,
    estimatedMinutes: 1.5,
    lessonId: unit.id,
    moduleCode: unit.moduleCode,
    lessonOrigin: origin,
  }
}

export const LESSON_PRACTICE_QUESTIONS: Question[] = LESSON_UNITS.flatMap((unit) => [
  ...unit.scenes.filter((scene) => scene.checkpoint).map((scene) => toPracticeQuestion(unit, scene.checkpoint!, 'checkpoint')),
  ...unit.independent.map((item) => toPracticeQuestion(unit, item, 'independent')),
  ...unit.review.map((item) => toPracticeQuestion(unit, item, 'review')),
])

if (new Set(LESSON_PRACTICE_QUESTIONS.map((question) => question.id)).size !== LESSON_PRACTICE_QUESTIONS.length) {
  throw new Error('讲课配套练习题存在重复 ID')
}

export interface LessonPracticeScope {
  subject: Course
  moduleCode?: string
  lessonId?: string
  types?: PracticeType[]
}

export const lessonPracticePool = ({ subject, moduleCode, lessonId, types }: LessonPracticeScope): Question[] =>
  LESSON_PRACTICE_QUESTIONS.filter((question) => (
    question.subject === subject
    && (!moduleCode || question.moduleCode === moduleCode)
    && (!lessonId || question.lessonId === lessonId)
    && (!types?.length || Boolean(question.practiceType && types.includes(question.practiceType)))
  ))

export const lessonModules = (subject: Course) => [...new Set(
  LESSON_UNITS.filter((unit) => unit.subject === subject && unit.moduleCode).map((unit) => unit.moduleCode!),
)]

/** 按课程轮转随机抽题，避免一组练习全部落在同一节课。 */
export const buildLessonPracticeQuestions = (scope: LessonPracticeScope, count: number): Question[] => {
  const byLesson = new Map<string, Question[]>()
  for (const question of lessonPracticePool(scope)) {
    const key = question.lessonId || question.section || question.id
    if (!byLesson.has(key)) byLesson.set(key, [])
    byLesson.get(key)!.push(question)
  }
  const queues = shuffle([...byLesson.values()].map((queue) => shuffle(queue)))
  const result: Question[] = []
  let cursor = 0
  while (result.length < count && queues.some((queue) => queue.length > 0)) {
    const queue = queues[cursor % queues.length]
    const next = queue.shift()
    if (next) result.push(next)
    cursor += 1
  }
  return result
}

export interface PracticeSetConfig {
  subject: Course
  types: PracticeType[]
  sources: PracticeSource[]
  count: number
  moduleCode?: string
  lessonId?: string
}

const balancedShuffle = (pool: readonly Question[], types: readonly PracticeType[]): Question[] => {
  const queues = types.map((type) => shuffle(pool.filter((question) => question.practiceType === type))).filter((queue) => queue.length > 0)
  const output: Question[] = []
  let cursor = 0
  while (queues.some((queue) => queue.length > 0)) {
    const queue = queues[cursor % queues.length]
    const next = queue.shift()
    if (next) output.push(next)
    cursor += 1
  }
  return output
}

const sourceQueues = (config: PracticeSetConfig, bank: readonly Question[]): Question[][] => config.sources.map((source) => {
  const pool = source === 'lesson'
    ? lessonPracticePool(config)
    : bank.filter((question) => (
      !isLessonQuestion(question)
      && question.subject === config.subject
      && question.source === source
      && Boolean(question.practiceType && config.types.includes(question.practiceType))
      && Boolean(question.answer.trim())
    ))
  return balancedShuffle(pool, config.types)
})

export const practiceSetPoolSize = (config: Omit<PracticeSetConfig, 'count'>, bank: readonly Question[]): number =>
  sourceQueues({ ...config, count: 0 }, bank).reduce((sum, queue) => sum + queue.length, 0)

export const practiceSetTypeAvailability = (
  config: Omit<PracticeSetConfig, 'types' | 'count'>,
  type: PracticeType,
  bank: readonly Question[],
): number => practiceSetPoolSize({ ...config, types: [type] }, bank)

/** 按所选来源轮转抽题：只选「跟着学讲课」时全部来自讲课内容，多选时各来源均衡出现。 */
export const buildPracticeSet = (config: PracticeSetConfig, bank: readonly Question[]): Question[] => {
  const queues = sourceQueues(config, bank).filter((queue) => queue.length > 0)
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

export const LESSON_SOURCE_LABEL = {
  label: '跟着学讲课',
  shortLabel: '讲课',
  description: '按「跟着学」课程的课中检查、独立题与复测题生成，学完即练',
} as const

export const PUBLISHED_SOURCE_LABELS: Record<Exclude<QuestionSource, 'generated'>, { label: string; shortLabel: string }> = {
  historical: { label: '原卷核验真题', shortLabel: '真题' },
  simulation: { label: '原创模拟题', shortLabel: '模拟' },
  'third-party': { label: '公开练习', shortLabel: '公开练习' },
}
