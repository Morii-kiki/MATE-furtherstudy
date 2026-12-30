import { db } from '../db/db'
import type { Question, WrongQuestion, WrongReviewRating } from '../db/types'

type ReviewItem = Omit<Question,'subject'> & { subject: WrongQuestion['subject']; origin?: WrongQuestion['origin'] }
const DAY = 24 * 3600 * 1000

/** 错题来源判定：有来源年份或历史真题标识归为真题练习，其余为平常随机练习。 */
export const wrongOriginOf = (question: Pick<WrongQuestion, 'origin' | 'sourceYear' | 'sourceId'> & { source?: string }): 'exam' | 'practice' => {
  if (question.origin === 'exam' || question.origin === 'practice') return question.origin
  const isHistorical = Boolean(question.sourceYear) || question.source === 'historical' || /^(hist-|20\d{2}-)/.test(question.sourceId || '')
  return isHistorical ? 'exam' : 'practice'
}
const GOOD_INTERVALS = [3, 7, 15, 30, 60, 90]
const EASY_INTERVALS = [7, 15, 30, 60, 90, 120]

const clampMastery = (value: number) => Math.max(0, Math.min(100, Math.round(value)))

export const getMasteryScore = (question: WrongQuestion) => {
  if (Number.isFinite(question.mastery)) return clampMastery(question.mastery ?? 0)
  if (!question.reviewCount) return 0
  const accuracy = question.correctCount / Math.max(1, question.reviewCount)
  return clampMastery(accuracy * 70 + Math.min(20, question.reviewCount * 5))
}

export const isStableQuestion = (question: WrongQuestion) =>
  getMasteryScore(question) >= 80 && (question.consecutiveCorrect ?? 0) >= 2

export const masteryLabel = (score: number, stable = false) => {
  if (stable) return '稳定掌握'
  if (score >= 55) return '正在巩固'
  if (score >= 25) return '仍需复习'
  return '待补漏'
}

export const scheduleWrongReview = (question: WrongQuestion, rating: WrongReviewRating) => {
  const masteryBefore = getMasteryScore(question)
  const previousStreak = question.consecutiveCorrect ?? 0
  let intervalDays = 1
  let masteryAfter = masteryBefore
  let consecutiveCorrect = previousStreak
  let lapseCount = question.lapseCount ?? 0

  if (rating === 'again') {
    intervalDays = 1
    masteryAfter = clampMastery(masteryBefore - 30)
    consecutiveCorrect = 0
    lapseCount += 1
  } else if (rating === 'hard') {
    intervalDays = Math.min(3, Math.max(2, previousStreak + 1))
    masteryAfter = clampMastery(Math.max(25, masteryBefore - 10))
    consecutiveCorrect = 0
  } else if (rating === 'good') {
    intervalDays = GOOD_INTERVALS[Math.min(previousStreak, GOOD_INTERVALS.length - 1)]
    masteryAfter = clampMastery(Math.max(60, masteryBefore + 20))
    consecutiveCorrect = previousStreak + 1
  } else {
    intervalDays = EASY_INTERVALS[Math.min(previousStreak, EASY_INTERVALS.length - 1)]
    masteryAfter = clampMastery(Math.max(75, masteryBefore + 28))
    consecutiveCorrect = previousStreak + 1
  }

  return { masteryBefore, masteryAfter, intervalDays, consecutiveCorrect, lapseCount }
}

const sameQuestion = (stored: WrongQuestion, incoming: ReviewItem) =>
  incoming.id ? stored.sourceId === incoming.id || (!stored.sourceId && stored.question === incoming.question) : stored.question === incoming.question

const questionRecord = (question: ReviewItem, wrongCount: number, lastWrongAnswer?: string): Omit<WrongQuestion, 'id'> => {
  const now = Date.now()
  return {
    questionImageUrl: question.questionImageUrl,
    answerImageUrl: question.answerImageUrl,
    subject: question.subject,
    sourceId: question.id,
    questionType: question.type,
    question: question.question,
    options: question.options,
    answer: question.answer,
    analysis: question.analysis,
    tag: question.tag,
    passage: question.passage,
    sourceYear: question.sourceYear,
    sourceQuestionNo: question.sourceQuestionNo,
    origin: question.origin || wrongOriginOf(question),
    lastWrongAnswer,
    // 只有真正答错时才有做错记录；手动加入的错题不记错答
    wrongHistory: wrongCount > 0 ? [{ answer: lastWrongAnswer || '', wrongAt: now }] : undefined,
    wrongCount,
    correctCount: 0,
    reviewCount: 0,
    mastery: 0,
    consecutiveCorrect: 0,
    lapseCount: wrongCount > 0 ? 1 : 0,
    nextReviewAt: now + DAY,
    createdAt: now,
  }
}

export const addToWrongBook = async (question: ReviewItem): Promise<boolean> => {
  const existing = (await db.wrongQuestions.toArray()).find((stored) => sameQuestion(stored, question))
  if (existing) return false
  await db.wrongQuestions.add(questionRecord(question, 0))
  return true
}

export const recordWrongAnswer = async (question: ReviewItem, answer?: string): Promise<{ added: boolean; id: number }> => {
  const existing = (await db.wrongQuestions.toArray()).find((stored) => sameQuestion(stored, question))
  if (!existing?.id) {
    const id = Number(await db.wrongQuestions.add(questionRecord(question, 1, answer)))
    return { added: true, id }
  }

  // 合并到同一条错题，同时保留这一次的错答与时间；旧记录没有逐次历史时先折成一条“较早累计”
  const now = Date.now()
  const history = existing.wrongHistory?.length
    ? existing.wrongHistory
    : existing.wrongCount > 0 ? [{ answer: existing.lastWrongAnswer || '', legacyCount: existing.wrongCount }] : []
  const wrongAnswer = answer?.trim() ? answer : existing.lastWrongAnswer
  await db.wrongQuestions.update(existing.id, {
    questionImageUrl: question.questionImageUrl || existing.questionImageUrl,
    answerImageUrl: question.answerImageUrl || existing.answerImageUrl,
    sourceId: existing.sourceId || question.id,
    questionType: existing.questionType || question.type,
    tag: existing.tag || question.tag,
    passage: existing.passage || question.passage,
    sourceYear: existing.sourceYear || question.sourceYear,
    sourceQuestionNo: existing.sourceQuestionNo || question.sourceQuestionNo,
    origin: existing.origin || wrongOriginOf(question),
    lastWrongAnswer: wrongAnswer,
    wrongHistory: [...history, { answer: answer || '', wrongAt: now }],
    wrongCount: existing.wrongCount + 1,
    mastery: clampMastery(getMasteryScore(existing) - 20),
    consecutiveCorrect: 0,
    lapseCount: (existing.lapseCount ?? 0) + 1,
    nextReviewAt: now + DAY,
  })
  return { added: false, id: existing.id }
}
