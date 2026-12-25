import { db } from '../db/db'
import type { LessonAttempt, LessonProgress, LessonReviewStage, Subject } from '../db/types'
import { getLessonUnit } from '../data/lessonUnits'

export type LessonProgressUpdate = Pick<LessonProgress, 'lessonId' | 'subject'> &
  Partial<Omit<LessonProgress, 'lessonId' | 'subject' | 'updatedAt'>>

export type LessonAttemptInput = Omit<LessonAttempt, 'id' | 'createdAt' | 'contentVersion'> & { subject: Subject; contentVersion?: string }

export const getLessonProgress = (lessonId: string) => db.lessonProgress.get(lessonId)

export const listLessonAttempts = (lessonId: string) =>
  db.lessonAttempts.where('lessonId').equals(lessonId).sortBy('createdAt')

export const saveLessonProgress = async (input: LessonProgressUpdate): Promise<LessonProgress> => {
  if (!input.lessonId) throw new Error('课程编号不能为空')
  return db.transaction('rw', db.lessonProgress, async () => {
    const previous = await db.lessonProgress.get(input.lessonId)
    if (previous && previous.subject !== input.subject) throw new Error('课程科目与已有进度不一致')
    const contentVersion = input.contentVersion ?? previous?.contentVersion ?? 'lesson-content-v1'
    const retained = previous?.contentVersion === contentVersion ? previous : undefined
    const updated: LessonProgress = {
      lessonId: input.lessonId,
      contentVersion,
      subject: input.subject,
      status: input.status ?? retained?.status ?? 'in-progress',
      completedExerciseIds: Array.from(new Set([...(retained?.completedExerciseIds ?? []), ...(input.completedExerciseIds ?? [])])),
      independentRound: input.independentRound ?? retained?.independentRound ?? 1,
      reviewStage: input.reviewStage ?? retained?.reviewStage ?? 0,
      currentSceneId: 'currentSceneId' in input ? input.currentSceneId : retained?.currentSceneId,
      nextReviewAt: 'nextReviewAt' in input ? input.nextReviewAt : retained?.nextReviewAt,
      independentPassedAt: 'independentPassedAt' in input ? input.independentPassedAt : retained?.independentPassedAt,
      completedAt: 'completedAt' in input ? input.completedAt : retained?.completedAt,
      updatedAt: Date.now(),
    }
    await db.lessonProgress.put(updated)
    return updated
  })
}

// An answer and its progress marker commit together; no single answer silently
// promotes a learner to "mastered". Lesson flow owns that decision.
export const recordLessonAttempt = async (input: LessonAttemptInput): Promise<LessonAttempt> => {
  if (!input.lessonId || !input.exerciseId) throw new Error('课程题目编号不能为空')
  const { subject, contentVersion: requestedVersion, ...answer } = input
  const createdAt = Date.now()
  return db.transaction('rw', db.lessonAttempts, db.lessonProgress, async () => {
    const previous = await db.lessonProgress.get(input.lessonId)
    if (previous && previous.subject !== subject) throw new Error('课程科目与已有进度不一致')
    if (input.kind === 'checkpoint' && previous && previous.status !== 'in-progress') throw new Error('回看模式不追加新的检查点作答')
    if (input.kind === 'independent' && previous && (previous.status !== 'in-progress' || previous.currentSceneId !== 'independent' || (input.round !== undefined && input.round !== (previous.independentRound ?? 1)))) throw new Error('课程进度已更新，请返回结果页确认最新状态')
    const contentVersion = requestedVersion ?? previous?.contentVersion ?? 'lesson-content-v1'
    const retained = previous?.contentVersion === contentVersion ? previous : undefined
    const attempt: LessonAttempt = {
      ...answer,
      round: input.round ?? (input.kind === 'independent' ? retained?.independentRound ?? 1 : undefined),
      contentVersion,
      id: crypto.randomUUID(),
      createdAt,
    }
    await db.lessonAttempts.add(attempt)
    await db.lessonProgress.put({
      lessonId: input.lessonId,
      contentVersion,
      subject,
      status: retained?.status ?? 'in-progress',
      currentSceneId: retained?.currentSceneId,
      completedExerciseIds: attempt.isCorrect === true
        ? Array.from(new Set([...(retained?.completedExerciseIds ?? []), attempt.exerciseId]))
        : (retained?.completedExerciseIds ?? []),
      independentRound: retained?.independentRound ?? 1,
      reviewStage: retained?.reviewStage ?? 0,
      nextReviewAt: retained?.nextReviewAt,
      independentPassedAt: retained?.independentPassedAt,
      completedAt: retained?.completedAt,
      updatedAt: createdAt,
    })
    return attempt
  })
}

export const finalizeIndependentRound = async (input: { lessonId: string; subject: Subject; round: number }): Promise<{ progress: LessonProgress; firstCorrect: number }> => {
  const unit = getLessonUnit(input.lessonId)
  if (!unit || unit.subject !== input.subject) throw new Error('课程与科目不匹配')
  const questions = unit.independent.slice((input.round - 1) * 3, input.round * 3)
  if (questions.length !== 3) throw new Error('本轮独立题尚未准备完整')
  return db.transaction('rw', db.lessonAttempts, db.lessonProgress, async () => {
    const previous = await db.lessonProgress.get(input.lessonId)
    if (!previous || previous.status !== 'in-progress' || previous.currentSceneId !== 'independent' || (previous.independentRound ?? 1) !== input.round || previous.contentVersion !== 'lesson-content-v1') throw new Error('课程状态已更新，请返回结果页确认')
    const all = await db.lessonAttempts.where('lessonId').equals(input.lessonId).toArray()
    const first = questions.map((question) => all.filter((attempt) => attempt.kind === 'independent' && attempt.exerciseId === question.id && attempt.contentVersion === previous.contentVersion && (attempt.round ?? 1) === input.round).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))[0])
    if (first.some((attempt) => !attempt)) throw new Error('还有题目没有作答，暂不能结课')
    const firstCorrect = first.filter((attempt) => attempt.isCorrect === true).length
    const passed = firstCorrect >= 2
    const now = Date.now()
    const progress: LessonProgress = { ...previous, status: passed ? 'awaiting-review' : 'needs-practice', currentSceneId: 'result', independentPassedAt: passed ? now : undefined, nextReviewAt: passed ? now + 24 * 60 * 60 * 1000 : undefined, updatedAt: now }
    await db.lessonProgress.put(progress)
    return { progress, firstCorrect }
  })
}

export const beginNextIndependentRound = async (input: { lessonId: string; subject: Subject; expectedRound: number }): Promise<LessonProgress> => {
  const unit = getLessonUnit(input.lessonId)
  if (!unit || unit.subject !== input.subject || unit.independent.slice(input.expectedRound * 3, (input.expectedRound + 1) * 3).length !== 3) throw new Error('暂时没有新的独立题组')
  return db.transaction('rw', db.lessonProgress, async () => {
    const previous = await db.lessonProgress.get(input.lessonId)
    if (!previous || previous.status !== 'needs-practice' || previous.independentPassedAt || (previous.independentRound ?? 1) !== input.expectedRound) throw new Error('本课状态已更新，请查看最新结果')
    const progress: LessonProgress = { ...previous, status: 'in-progress', currentSceneId: unit.scenes[0].id, independentRound: input.expectedRound + 1, nextReviewAt: undefined, updatedAt: Date.now() }
    await db.lessonProgress.put(progress)
    return progress
  })
}

// A review answer and the resulting spaced-review state must be committed as
// one unit. Otherwise a refresh between two writes can consume the fresh item
// without counting the review, or let an old tab silently rewind mastery.
export const recordLessonReview = async (input: { lessonId: string; subject: Subject; exerciseId: string; response: string; expectedReviewStage: LessonReviewStage }): Promise<{ attempt: LessonAttempt; progress: LessonProgress }> => {
  const unit = getLessonUnit(input.lessonId)
  const question = unit?.review.find((item) => item.id === input.exerciseId)
  if (!unit || unit.subject !== input.subject || !question) throw new Error('复测题与课程不匹配')
  return db.transaction('rw', db.lessonAttempts, db.lessonProgress, async () => {
    const previous = await db.lessonProgress.get(input.lessonId)
    if (!previous || previous.subject !== input.subject || previous.contentVersion !== 'lesson-content-v1' || !previous.independentPassedAt) throw new Error('尚未完成本课独立练习')
    if (previous.reviewStage !== input.expectedReviewStage) throw new Error('另一设备已更新复测阶段，请刷新课程')
    if (previous.status !== 'awaiting-review' && previous.status !== 'needs-practice') throw new Error('当前课程不在复测阶段')
    if (previous.reviewStage >= 3 || !previous.nextReviewAt || previous.nextReviewAt > Date.now()) throw new Error('复测时间尚未到或课程已经掌握')
    const existing = await db.lessonAttempts.where('lessonId').equals(input.lessonId).toArray()
    if (existing.some((item) => item.kind === 'review' && item.exerciseId === input.exerciseId && item.contentVersion === previous.contentVersion)) throw new Error('这道复测题已经作答，请换新题')
    const now = Date.now()
    const correct = input.response === question.answer
    const nextStage = (correct ? Math.min(3, previous.reviewStage + 1) : previous.reviewStage) as LessonReviewStage
    const attempt: LessonAttempt = { id: crypto.randomUUID(), lessonId: input.lessonId, contentVersion: previous.contentVersion, exerciseId: input.exerciseId, kind: 'review', reviewStage: previous.reviewStage, response: input.response, isCorrect: correct, createdAt: now }
    const progress: LessonProgress = {
      ...previous,
      status: correct ? nextStage === 3 ? 'mastered' : 'awaiting-review' : 'needs-practice',
      reviewStage: nextStage,
      nextReviewAt: correct ? nextStage === 3 ? undefined : now + (nextStage === 1 ? 3 : 7) * 24 * 60 * 60 * 1000 : now + 24 * 60 * 60 * 1000,
      completedAt: nextStage === 3 ? now : previous.completedAt,
      completedExerciseIds: correct ? Array.from(new Set([...previous.completedExerciseIds, input.exerciseId])) : previous.completedExerciseIds,
      currentSceneId: 'result',
      updatedAt: now,
    }
    await db.lessonAttempts.add(attempt)
    await db.lessonProgress.put(progress)
    return { attempt, progress }
  })
}
