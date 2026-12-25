import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { draftReceipt, pendingServerDraft } from '../src/utils/examAttempt.ts'
import { reviewMatch, reviewRate, reviewRating } from '../src/utils/reviewEvidence.ts'
import { nextLessonFor, passedReview, guideLessons } from '../src/utils/studyGuide.ts'
import { mergeExamEvidence } from '../src/utils/examEvidence.ts'
import { mathTopics } from '../src/utils/practiceTopics.ts'
import { LESSON_UNITS } from '../src/data/lessonUnits.ts'
import { LEARNING_PATH_NODES } from '../src/utils/learningPath.ts'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-quality052-'))
process.env.DATA_DIR = tmp
after(() => {
  assert.equal(path.dirname(path.resolve(tmp)), path.resolve(os.tmpdir()))
  assert.match(path.basename(tmp), /^mate-quality052-/)
  fs.rmSync(tmp, { recursive: true, force: true })
})
const bank = await import('../server/questionBankStore.mjs')
const accounts = await import('../server/store.mjs')
const admin = await import('../server/adminStore.mjs')
const ai = await import('../server/aiProviderStore.mjs')
const reports = await import('../server/clientErrorStore.mjs')
const seed = bank.getActiveRelease().questions

test('draft acknowledgements confirm only a matching edit, not later changes or a submitted exam', () => {
  const a = { serverExamId: 'x', draftToken: 'B', serverRevision: 1, updatedAt: 1, serverSavedAt: 2 }
  const receipt = draftReceipt(a, 'x', 'A', 1, 2)
  assert.deepEqual(receipt, { serverRevision: 2 })
  const b = { ...a, ...receipt }
  assert.equal(pendingServerDraft(b), true)
  assert.equal(draftReceipt(b, 'x', 'B', 1, 2), undefined)
  assert.equal(draftReceipt({ ...b, submittedAt: 8 }, 'x', 'B', 2, 3), undefined)
  assert.equal(draftReceipt(b, 'other', 'B', 2, 3), undefined)
  assert.equal(pendingServerDraft({ ...b, ...draftReceipt(b, 'x', 'B', 2, 3) }), false)
  assert.equal(pendingServerDraft({ updatedAt: 3, serverSavedAt: 2 }), true)
})

test('wrong choices cannot get a successful rating; open answers are not part of objective accuracy', () => {
  const q = { options: ['true', 'false'], answer: ' b ' }
  assert.equal(reviewMatch(q, 'B'), true)
  assert.equal(reviewRating(reviewMatch(q, 'A'), 'easy'), 'again')
  assert.equal(reviewMatch({ answer: 'A' }, 'A'), undefined)
  assert.equal(reviewMatch({ ...q, answer: 'C' }, 'C'), undefined)
  assert.deepEqual(reviewRate([{}, { responseMatched: false }, { responseMatched: true }]), { right: 1, total: 2, label: '50%' })
  assert.equal(reviewRate([{}]).label, '—')
})

test('an emergency withdrawal must not publish another approved change or disable a second live question', () => {
  const first = seed[0].id, other = seed[1].id
  const id = 'qa-052-only', actor = 'synthetic', reason = '专用临时数据验收'
  const q = seed.find(q => q.id === 'sim-math-choice-1')
  assert.ok(bank.saveQuestionDraft({ id, actor, input: { ...q, id }, create: true, reason }).ok)
  for (const action of ['submit', 'approve']) assert.ok(bank.transitionQuestion({ id, actor, action, reason }).ok)
  assert.ok(bank.transitionQuestion({ id: other, actor, action: 'disable', reason }).ok)
  assert.ok(bank.publishEmergencyWithdrawal({ id: first, actor, reason }).ok)
  assert.deepEqual(bank.getActiveRelease().questions, seed.filter(q => q.id !== first))
  assert.equal(bank.getQuestion(id).status, 'approved')
  assert.equal(bank.getQuestion(other).status, 'disabled')
  assert.ok(bank.publishApprovedQuestions({ actor, reason }).ok)
  assert.ok(bank.getActiveRelease().questions.some(q => q.id === id))
  assert.equal(bank.publishApprovedQuestions({ actor, reason }).code, 'NO_RELEASE_CHANGES')
})

test('reading damaged JSON fails closed without replacing any index with defaults', () => {
  const cases = [
    ['users.json', () => accounts.createUser('qatest', 'qaTempOnly123')],
    ['sessions.json', () => accounts.createSession('qatest')],
    ['admins.json', () => admin.isAdminConfigured()],
    ['admin-sessions.json', () => admin.createAdminSession({ username: 'qa' })],
    ['question-bank.json', () => bank.publishApprovedQuestions({ actor: 'qa' })],
    ['ai-providers.json', () => ai.listAiProviders()],
    ['client-errors.json', () => reports.clientErrorStats()],
  ]
  for (const [name, read] of cases) {
    const file = path.join(tmp, name)
    const before = fs.readFileSync(file)
    for (const corrupt of ['{"broken":', '[]', '{"invalid":true}']) {
      fs.writeFileSync(file, corrupt)
      assert.throws(read, { code: 'STORAGE_READ_FAILED' }, name)
      assert.equal(fs.readFileSync(file, 'utf8'), corrupt)
    }
    fs.writeFileSync(file, before)
  }
})

test('all reviewed math items are assigned once, and all path links have real inventory', () => {
  const ids = Object.values(mathTopics).flatMap(set => [...set])
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(ids.sort(), seed.filter(q => q.subject === 'math').map(q => q.id).sort())
  for (const node of LEARNING_PATH_NODES.math) {
    const url = new URL(node.route, 'http://localhost')
    assert.equal(url.searchParams.get('subject'), 'math')
    if (node.taskType !== 'exam') assert.ok(mathTopics[url.searchParams.get('topic')]?.size)
  }
})
test('next step respects the track, content version, independent work and all three reviews', () => {
  for (const lesson of guideLessons) {
    assert.equal(LESSON_UNITS.find(u => u.id === lesson.id).estimatedMinutes, lesson.minutes)
    assert.ok(LEARNING_PATH_NODES[lesson.subject].some(n => n.id === lesson.node))
  }
  const row = { lessonId: 'math-derivative-meaning', contentVersion: 'lesson-content-v1', status: 'awaiting-review', nextReviewAt: 4, independentPassedAt: 3 }
  assert.equal(nextLessonFor([row], true, 6).action, '复测')
  assert.equal(nextLessonFor([row], false, 6).lesson.subject, 'english')
  assert.equal(passedReview({ ...row, status: 'mastered' }), false)
  assert.equal(passedReview({ ...row, status: 'mastered', completedAt: 12, reviewStage: 3 }), true)
})
test('a server report replaces duplicate self scores, excludes pending, and includes zero', () => {
  const rows = [{ attemptId: 'pending', total: 150, score: 120 }, { attemptId: 'scored', total: 150, score: 75 }]
  const remote = [
    { id: 'pending', submittedAt: 12, paperId: 'english-2025', report: { complete: false, total: null } },
    { id: 'scored', submittedAt: 13, paperId: 'math-2025', report: { complete: true, total: 0 } },
  ]
  const result = mergeExamEvidence(rows, remote, () => '2026-12-12')
  assert.equal(result.pending, 1)
  assert.equal(result.examResults.length, 1)
  assert.equal(result.examResults[0].subject, 'math')
  assert.equal(result.examResults[0].score, 0)
})
