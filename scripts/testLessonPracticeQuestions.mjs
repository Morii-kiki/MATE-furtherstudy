import assert from 'node:assert/strict'
import test from 'node:test'
import { LESSON_UNITS } from '../src/data/lessonUnits.ts'
import {
  LESSON_PRACTICE_QUESTIONS,
  buildLessonPracticeQuestions,
  buildPracticeSet,
  lessonPracticePool,
  practiceSetPoolSize,
} from '../src/data/lessonPracticeQuestions.ts'
import { ALL_QUESTIONS } from '../src/data/questions.ts'

const expectedTotal = LESSON_UNITS.reduce((sum, unit) => sum
  + unit.scenes.filter(scene => scene.checkpoint).length
  + unit.independent.length
  + unit.review.length, 0)

test('every lesson checkpoint, independent and review item becomes a practice question', () => {
  assert.equal(LESSON_PRACTICE_QUESTIONS.length, expectedTotal)
  assert.equal(lessonPracticePool({ subject: 'math' }).length, 280)
  assert.equal(lessonPracticePool({ subject: 'english' }).length, 40)
  assert.equal(new Set(LESSON_PRACTICE_QUESTIONS.map(question => question.id)).size, expectedTotal)
  assert.equal(LESSON_PRACTICE_QUESTIONS.filter(question => question.lessonId).length, expectedTotal)
  const lessons = new Map(LESSON_UNITS.map(unit => [unit.id, unit]))
  for (const question of LESSON_PRACTICE_QUESTIONS) {
    const unit = lessons.get(question.lessonId)
    assert.ok(unit, `找不到对应讲课：${question.id}`)
    assert.equal(question.subject, unit.subject)
    assert.equal(question.type, 'single')
    assert.ok(question.options.length >= 2)
    assert.ok(question.options.includes(question.answer), `答案不在选项中：${question.id}`)
    assert.ok(question.analysis.includes('易错提醒'), `缺少易错提醒：${question.id}`)
    assert.equal(question.sourceLabel, `跟着学 · ${unit.title}`)
    assert.equal(question.lessonOrigin && ['checkpoint', 'independent', 'review'].includes(question.lessonOrigin), true)
    assert.ok(!ALL_QUESTIONS.some((item) => item.id === question.id), '讲课题不应与原题库 ID 冲突')
  }
})

test('lesson practice questions can be scoped by module and lesson without repeats', () => {
  const moduleQuestions = buildLessonPracticeQuestions({ subject: 'math', moduleCode: 'M2' }, 12)
  assert.equal(moduleQuestions.length, 12)
  assert.ok(moduleQuestions.every(question => question.moduleCode === 'M2'))
  assert.equal(new Set(moduleQuestions.map(question => question.id)).size, 12)
  const singleLesson = buildLessonPracticeQuestions({ subject: 'math', lessonId: 'math-limit-existence' }, 5)
  assert.equal(singleLesson.length, 5)
  assert.ok(singleLesson.every(question => question.lessonId === 'math-limit-existence'))
  const mixed = buildLessonPracticeQuestions({ subject: 'math' }, 14)
  assert.ok(new Set(mixed.map(question => question.lessonId)).size >= 5, '抽题应覆盖多节课程')
})

test('practice set respects selected sources and keeps lesson questions separate from published bank', () => {
  const config = { subject: 'math', types: ['math-choice'], count: 10 }
  const lessonOnly = buildPracticeSet({ ...config, sources: ['lesson'] }, ALL_QUESTIONS)
  assert.equal(lessonOnly.length, 10)
  assert.ok(lessonOnly.every(question => question.lessonId))
  const historicalOnly = buildPracticeSet({ ...config, sources: ['historical'] }, ALL_QUESTIONS)
  assert.ok(historicalOnly.length > 0)
  assert.ok(historicalOnly.every(question => !question.lessonId && question.source === 'historical'))
  const combined = buildPracticeSet({ ...config, sources: ['lesson', 'historical'], count: 12 }, ALL_QUESTIONS)
  assert.equal(new Set(combined.map(question => question.id)).size, 12)
  assert.ok(combined.some(question => question.lessonId))
  assert.ok(combined.some(question => !question.lessonId && question.source === 'historical'))
  assert.equal(practiceSetPoolSize({ subject: 'math', types: ['math-choice'], sources: ['lesson'] }, ALL_QUESTIONS), 280)
})
