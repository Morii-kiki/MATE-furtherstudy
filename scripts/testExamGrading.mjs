import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-grading-034-unit-'))
process.env.DATA_DIR = temporary
process.env.MATE_AI_CONFIG_MASTER_KEY = 'synthetic-only-034-master-key-not-real'
const store = await import('../server/examStore.mjs')
const core = await import('../server/examGrading.mjs')
const providers = await import('../server/aiProviderStore.mjs')
after(() => { assert.ok(path.resolve(temporary).startsWith(path.resolve(os.tmpdir()) + path.sep)); assert.match(path.basename(temporary), /^mate-grading-034-unit-/); fs.rmSync(temporary, { recursive: true, force: true }) })
const providerId = providers.saveAiProvider({ input: { name: 'synthetic only', baseURL: 'https://example.com/v1', model: 'test-only-no-requests', apiKey: 'fake-key-never-sent', capabilities: ['text', 'vision'], maxOutputTokens: 4000 }, actor: 'test' }).item.id
const configure = overrides => store.saveGradingConfig({ ...store.getGradingConfig(), baseVersion: store.getGradingConfig().version, enabled: true, mathProviderId: providerId, englishProviderId: providerId, reviewProviderId: '', samplePercent: 0, maxCallsPerAttempt: 90, maxCallsPerDay: 10000, ...overrides }, 'test')
const getRecord = subject => store.getExamProfiles().find(p => p.paperId === `${subject}-2025`)
const prepare = (subject, numbers) => {
  const record = getRecord(subject)
  for (const q of record.draft.questions) if (numbers.includes(q.number)) q.criteria = [{ id: 'content', label: '合成测试评分项', maxPoints: q.maxPoints, rule: '仅用于测试流程；正式细则须学科审核' }]
  const saved = store.saveExamProfile(record.paperId, { baseRevision: record.revision, profile: record.draft }, 'test')
  return store.publishExamProfile(saved.paperId, { baseRevision: saved.revision, confirmReviewed: true, reviewNote: '隔离合成测试确认，不作为学科或正式考试审核' }, 'test')
}
const start = (subject = 'english', user = crypto.randomUUID()) => ({ user, attempt: store.startExam(user, { paperId: `${subject}-2025`, profileVersion: getRecord(subject).published.version }) })
const submit = (entry, answers, assets = []) => store.submitExam(entry.user, entry.attempt.id, { baseRevision: entry.attempt.revision, answers, assets })
const fake = (answer, points, { needsReview = false, quote = answer.text, step = false } = {}) => ({ reading: { status: 'readable', text: core.answerText(answer) }, criteria: [{ criterionId: 'content', points, reason: '合成样本中的明确得分证据', evidence: points ? [{ type: step ? 'step' : 'text', ...(step ? { index: 0 } : {}), quote }] : [] }], needsReview, reviewReason: needsReview ? '合成疑点' : '' })
const drain = async fn => store.runExamWorkerOnce({ callAgent: fn })

test('two initial profiles are unpublished; 2025 mappings and true totals', () => {
  assert.equal(store.getExamCatalog().length, 0)
  for (const subject of ['english', 'math']) {
    const p = getRecord(subject).draft
    core.validateProfile(p)
    assert.equal(p.questions.length, subject === 'english' ? 71 : 26)
    assert.equal(p.questions.reduce((sum, q) => sum + q.maxPoints, 0), 150)
    assert.equal(p.questions.filter(q => core.CHOICE_KINDS.has(q.kind)).reduce((sum, q) => sum + q.maxPoints, 0), subject === 'english' ? 80 : 20)
  }
  assert.match(getRecord('english').draft.questions[70].id, /writing$/)
  assert.equal(getRecord('english').draft.questions[70].number, 71)
})
test('publishing needs explicit reviewed acknowledgement; no inferred rubric', () => {
  const p = getRecord('english')
  assert.throws(() => store.publishExamProfile(p.paperId, { baseRevision: p.revision, reviewNote: '这是合成测试审核说明十字以上' }, 'test'), { code: 'EXAM_REVIEW_REQUIRED' })
  prepare('english', [56, 61, 71]); prepare('math', [6, 16])
  assert.equal(store.getExamCatalog().length, 2)
  assert.ok(getRecord('english').published.questions[55].criteria.length)
})
test('catalog and unsubmitted attempt never include private key/rubric/reference', () => {
  const text = JSON.stringify(store.getExamCatalog())
  for (const name of ['correctOption', 'referenceAnswer', 'criteria', 'reviewNote', 'fake-key']) assert.ok(!text.includes(name))
  const e = start()
  assert.equal(e.attempt.report, null)
  assert.ok(!JSON.stringify(e.attempt).includes('referenceAnswer'))
})
test('server objective scoring ignores client scores, blank choice is real zero; pending no whole total', () => {
  const e = start(), answer = getRecord('english').published.questions[0].correctOption
  const result = store.submitExam(e.user, e.attempt.id, { baseRevision: 1, answers: { 1: answer }, assets: [], score: 150, scoreSource: 'human', rows: [{ points: 150 }] })
  assert.equal(result.report.rows[0].points, 2)
  assert.equal(result.report.rows[1].points, 0)
  assert.equal(result.report.rows[56].points, null)
  assert.equal(result.report.total, null)
  assert.ok(result.report.pendingMax > 0)
  assert.equal(result.report.rows[56].code, 'RUBRIC_MISSING')
})
test('account ownership, traversal IDs and illegal option/unknown question rejected', () => {
  const e = start()
  assert.throws(() => store.getExamAttempt('another-student', e.attempt.id), { code: 'EXAM_NOT_FOUND' })
  assert.throws(() => store.getExamAttempt(e.user, '../profiles'), { code: 'EXAM_NOT_FOUND' })
  assert.throws(() => submit(e, { 1: 'Z' }), { code: 'EXAM_OPTION_INVALID' })
  assert.throws(() => submit(e, { 100: 'C' }), { code: 'EXAM_QUESTION_UNKNOWN' })
})
test('draft CAS, idempotent submit and immutable original answers', () => {
  const e = start()
  const draft = store.saveExamDraft(e.user, e.attempt.id, { baseRevision: 1, answers: { 1: 'A' }, assets: [] })
  assert.throws(() => store.saveExamDraft(e.user, draft.id, { baseRevision: 1, answers: { 1: 'B' }, assets: [] }), { code: 'EXAM_DRAFT_CONFLICT' })
  const frozen = store.submitExam(e.user, draft.id, { baseRevision: draft.revision, answers: { 1: 'A' }, assets: [] })
  assert.equal(store.submitExam(e.user, draft.id, { baseRevision: draft.revision, answers: { 1: 'A' }, assets: [] }).submittedAt, frozen.submittedAt)
  assert.throws(() => store.submitExam(e.user, draft.id, { baseRevision: draft.revision, answers: { 1: 'B' }, assets: [] }), { code: 'EXAM_FROZEN' })
  assert.throws(() => store.saveExamDraft(e.user, draft.id, { baseRevision: frozen.revision, answers: {} }), { code: 'EXAM_FROZEN' })
})
test('missing formal attachment is not silently scored as blank; scratch excluded', () => {
  const e = start()
  assert.throws(() => submit(e, { 56: { text: '', hasPhoto: true } }), { code: 'EXAM_ATTACHMENT_MISSING' })
  assert.throws(() => submit(e, {}, [{ questionNo: 56, role: 'scratch', dataUrl: 'data:image/png;base64,AAAA' }]), { code: 'EXAM_ATTACHMENT_INVALID' })
  assert.throws(() => submit(e, {}, [{ questionNo: 56, role: 'answer-photo', dataUrl: 'https://evil.example/steal' }]), { code: 'EXAM_ATTACHMENT_INVALID' })
})
test('paused configuration preserves non-empty subjective answer and choices still score', () => {
  configure({ enabled: false })
  const e = start(), report = submit(e, { 56: 'Synthetic answer' }).report
  assert.equal(report.rows[55].status, 'waiting_config')
  assert.equal(report.rows[55].points, null)
  assert.equal(report.rows[0].source, 'rule')
  assert.equal(store.getExamAttempt(e.user, e.attempt.id).answers[56].text, 'Synthetic answer')
})

test('formal choice image without a selected button is pending, not an invented blank zero', () => {
  const e = start()
  const image = { questionNo: 1, role: 'answer-photo', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6D6sAAAAASUVORK5CYII=' }
  const a = submit(e, {}, [image])
  assert.equal(a.report.rows[0].points, null); assert.equal(a.report.rows[0].code, 'CHOICE_NOT_SELECTED')
  assert.equal(a.assets[0].dataUrl, image.dataUrl)
})
test('strict output rejects invented criterion, points, evidence and rewritten typed answer', () => {
  const q = getRecord('english').published.questions[55], a = { choice: '', text: 'Original answer', steps: [] }
  const valid = fake(a, 1)
  assert.equal(core.validateAgentResult(q, a, [], valid).points, 1)
  for (const mutate of [v => { v.criteria[0].criterionId = 'invented' }, v => { v.criteria[0].points = 99 }, v => { v.criteria[0].points = .3 }, v => { v.criteria[0].evidence[0].quote = 'invented evidence' }, v => { v.reading.text = 'Corrected answer' }]) {
    const value = structuredClone(valid); mutate(value)
    assert.throws(() => core.validateAgentResult(q, a, [], value), error => error instanceof core.ExamError)
  }
})
test('configured Agent receives only current frozen answer/rubric, no account or tutor context', async () => {
  configure()
  // The paused sample above is now first in the queue.
  let captured
  await drain(async (_, messages) => { captured = JSON.parse(messages[1].content[0].text); return fake({ text: captured.suppliedText, steps: [] }, 1) })
  assert.equal(captured.suppliedText, 'Synthetic answer')
  assert.equal(captured.kind, 'short')
  assert.equal(captured.rubric[0].id, 'content')
  assert.equal(captured.username, undefined)
  assert.equal(captured.score, undefined)
  assert.equal(captured.tutorMessages, undefined)
})
test('valid subjective points are AI provisional; no manual button required per question', async () => {
  const e = start(), initial = submit(e, { 56: 'New answer' })
  await drain(async () => fake({ text: 'New answer', steps: [] }, 1.5))
  const report = store.getExamAttempt(e.user, e.attempt.id).report
  assert.equal(initial.report.rows[55].points, null)
  assert.equal(report.rows[55].points, 1.5)
  assert.equal(report.rows[55].source, 'ai')
  assert.equal(report.aiPoints, 1.5)
  assert.ok(report.version > initial.report.version)
})
test('invalid JSON-shaped model score enters pending, not zero; no automatic retry', async () => {
  const e = start(); submit(e, { 56: 'Do not trust my score' })
  let calls = 0
  await drain(async () => { calls++; return { points: 100 } })
  await drain(async () => { calls++; throw new Error('must not happen') })
  const row = store.getExamAttempt(e.user, e.attempt.id).report.rows[55]
  assert.equal(row.points, null); assert.equal(row.status, 'needs_review'); assert.equal(calls, 1)
})
test('uncertain reading is pending without invented zero or automatic completion', async () => {
  const e = start(); submit(e, { 56: 'uncertain text' })
  await drain(async () => ({ reading: { status: 'uncertain', text: '' }, needsReview: true, reviewReason: 'cannot reliably judge' }))
  const row = store.getExamAttempt(e.user, e.attempt.id).report.rows[55]
  assert.equal(row.points, null); assert.equal(row.code, 'ANSWER_UNCERTAIN')
})
test('blind review excludes first scores, disagreement is not averaged', async () => {
  configure({ reviewProviderId: providerId })
  const e = start(); submit(e, { 56: 'Review answer' })
  await drain(async () => fake({ text: 'Review answer', steps: [] }, 2, { needsReview: true }))
  let seen
  await drain(async (_, messages) => { seen = JSON.parse(messages[1].content[0].text); return fake({ text: 'Review answer', steps: [] }, 1) })
  const row = store.getExamAttempt(e.user, e.attempt.id).report.rows[55]
  assert.equal(seen.independentReview, true); assert.equal(seen.firstResult, undefined)
  assert.equal(row.points, null); assert.equal(row.code, 'AGENT_REVIEW_DISAGREEMENT'); assert.equal(row.calls, 2)
})
test('a missing review provider resumes blind review rather than running a second first pass', async () => {
  configure({ reviewProviderId: providerId })
  const e = start(); submit(e, { 56: 'Resume answer' })
  await drain(async () => fake({ text: 'Resume answer', steps: [] }, 2, { needsReview: true }))
  configure({ reviewProviderId: '' })
  await drain(async () => assert.fail('No first-pass fallback'))
  const current = () => store.getExamAttempt(e.user, e.attempt.id).report.rows[55]
  assert.equal(current().status, 'waiting_config')
  assert.equal(current().calls, 1)
  configure({ reviewProviderId: providerId })
  let review
  for (let i = 0; i < 8 && current().calls === 1; i++) {
    await drain(async (_, messages) => {
      review = JSON.parse(messages[1].content[0].text)
      return fake({ text: 'Resume answer', steps: [] }, 2)
    })
  }
  assert.equal(review.independentReview, true)
  assert.equal(review.firstResult, undefined)
  assert.equal(current().calls, 2)
  assert.equal(current().points, 2)
})
test('matching blind review remains AI, not human confirmation', async () => {
  const e = start(); submit(e, { 56: 'matching review' })
  await drain(async () => fake({ text: 'matching review', steps: [] }, 2, { needsReview: true }))
  await drain(async () => fake({ text: 'matching review', steps: [] }, 2))
  const row = store.getExamAttempt(e.user, e.attempt.id).report.rows[55]
  assert.equal(row.points, 2); assert.equal(row.source, 'ai'); assert.equal(row.calls, 2)
})
test('human review revision protects against stale result and preserves original', async () => {
  configure({ reviewProviderId: '' })
  const e = start(); submit(e, { 56: 'Original human case' })
  await drain(async () => {
    const a = store.getAdminExamAttempt(e.attempt.id)
    store.manuallyReviewExam(a.id, { number: 56, points: 1, reason: '合成测试授权复核理由，保留原始答案', baseReportVersion: a.report.version }, 'test-reviewer')
    return fake({ text: 'Original human case', steps: [] }, 2)
  })
  const a = store.getExamAttempt(e.user, e.attempt.id), row = a.report.rows[55]
  assert.equal(row.source, 'human'); assert.equal(row.points, 1)
  assert.equal(a.answers[56].text, 'Original human case')
  assert.throws(() => store.manuallyReviewExam(a.id, { number: 56, points: 2, reason: '合成测试旧版本复核裁分理由', baseReportVersion: a.report.version - 1 }, 'test'), { code: 'EXAM_REPORT_CONFLICT' })
  assert.throws(() => store.manuallyReviewExam(a.id, { number: 56, action: 'retry', reason: '合成测试不能覆盖人工已确认结果', baseReportVersion: a.report.version }, 'test'), { code: 'EXAM_RETRY_NOT_ALLOWED' })
})
test('appeal preserves an already valid score and returns same pending request', async () => {
  const e = start(); submit(e, { 56: 'appeal answer' })
  await drain(async () => fake({ text: 'appeal answer', steps: [] }, 1))
  const a = store.requestExamReview(e.user, e.attempt.id, { number: 56, reason: '合成样本申请核对分项' })
  assert.equal(a.report.rows[55].points, 1)
  assert.equal(a.report.rows[55].appealPending, true)
  assert.equal(store.requestExamReview(e.user, e.attempt.id, { number: 56, reason: '同一待处理申请重复操作' }).report.version, a.report.version)
})
test('math step evidence supports partial process points and alternative written methods', async () => {
  const e = start('math'); submit(e, { 16: { text: '2', steps: ['Use an alternative valid method'] } })
  await drain(async () => fake({ text: '2', steps: ['Use an alternative valid method'] }, 3, { quote: 'alternative valid method', step: true }))
  const row = store.getExamAttempt(e.user, e.attempt.id).report.rows[15]
  assert.equal(row.points, 3); assert.equal(row.criteria[0].evidence[0].index, 0)
})
test('provider failure consumes finite budget; retry cannot exceed two calls', async () => {
  const e = start(); submit(e, { 56: 'failure' })
  await drain(async () => { throw new Error('simulated timeout') })
  let a = store.getAdminExamAttempt(e.attempt.id)
  a = store.manuallyReviewExam(a.id, { number: 56, action: 'retry', reason: '合成测试超时后的授权有限重试', baseReportVersion: a.report.version }, 'test')
  await drain(async () => { throw new Error('again') })
  a = store.getAdminExamAttempt(a.id)
  assert.equal(a.report.rows[55].calls, 2)
  assert.throws(() => store.manuallyReviewExam(a.id, { number: 56, action: 'retry', reason: '合成测试不得无限重复收费调用', baseReportVersion: a.report.version }, 'test'), { code: 'EXAM_RETRY_NOT_ALLOWED' })
})
test('single-paper and global daily request cap stops calls without pretending score', async () => {
  configure({ maxCallsPerAttempt: 1 })
  const e = start(); submit(e, { 56: 'budget answer', 61: 'second answer' })
  let calls = 0
  await drain(async () => { calls++; return fake({ text: 'budget answer', steps: [] }, 1) })
  await drain(async () => { calls++; throw new Error('must not call') })
  assert.equal(calls, 1)
  assert.equal(store.getExamAttempt(e.user, e.attempt.id).report.rows[60].code, 'GRADING_BUDGET_LIMIT')
  configure({ maxCallsPerDay: 1 })
  const other = start(); submit(other, { 56: 'daily cap' })
  await drain(async () => { throw new Error('must not call') })
  assert.equal(store.getExamAttempt(other.user, other.attempt.id).report.rows[55].code, 'GRADING_BUDGET_LIMIT')
})
test('corrupt storage fails closed instead of overwriting with empty state', () => {
  const file = path.join(temporary, 'exams', 'grading-config.json'), before = fs.readFileSync(file)
  fs.writeFileSync(file, 'broken-json') // Test fixture only, not a workspace edit.
  assert.throws(() => store.getGradingConfig(), { code: 'EXAM_STORAGE_DAMAGED' })
  assert.equal(fs.readFileSync(file, 'utf8'), 'broken-json')
  fs.writeFileSync(file, before)
})

test('formal image requires vision opt-in; bounded evidence refers to frozen image', async () => {
  configure({ maxCallsPerDay: 10000, maxCallsPerAttempt: 90, visionEnabled: false })
  const e = start(), image = { questionNo: 56, role: 'answer-photo', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6D6sAAAAASUVORK5CYII=' }
  submit(e, {}, [image])
  let calls = 0
  await drain(async () => { calls++; throw new Error('must not send unsupported image') })
  assert.equal(calls, 0)
  assert.equal(store.getExamAttempt(e.user, e.attempt.id).report.rows[55].code, 'VISION_NOT_CONFIGURED')
  configure({ visionEnabled: true })
  let messages
  await drain(async (_, value) => { messages = value; return { reading: { status: 'readable', text: 'Synthetic photo answer' }, needsReview: false, reviewReason: '', criteria: [{ criterionId: 'content', points: 1, reason: '合成图像协议测试，非真实OCR准确率', evidence: [{ type: 'image', assetId: '56:answer-photo', quote: 'photo answer', box: [.1, .1, .9, .9] }] }] } })
  assert.equal(messages[1].content[1].image_url.url, image.dataUrl)
  assert.equal(JSON.parse(messages[1].content[0].text).assets[0].id, '56:answer-photo')
  const a = store.getExamAttempt(e.user, e.attempt.id)
  assert.equal(a.report.rows[55].points, 1)
  assert.equal(a.assets[0].dataUrl, image.dataUrl)
  const invalid = { reading: { status: 'readable', text: 'photo' }, needsReview: false, criteria: [{ criterionId: 'content', points: 1, reason: '合成样本', evidence: [{ type: 'image', assetId: '56:answer-photo', quote: 'photo', box: [0, 0, 2, 2] }] }] }
  assert.throws(() => core.validateAgentResult(getRecord('english').published.questions[55], { text: '', steps: [] }, a.assets, invalid), { code: 'AGENT_EVIDENCE_INVALID' })
})
test('complete report sums real question points only after all supported questions scored', async () => {
  configure({ visionEnabled: false })
  const p = getRecord('math')
  for (const q of p.draft.questions.filter(q => !core.CHOICE_KINDS.has(q.kind))) q.criteria = [{ id: 'content', label: '合成题分检查', maxPoints: q.maxPoints, rule: '合成流程验证，不能作为学科细则' }]
  const saved = store.saveExamProfile(p.paperId, { baseRevision: p.revision, profile: p.draft }, 'test')
  store.publishExamProfile(saved.paperId, { baseRevision: saved.revision, confirmReviewed: true, reviewNote: '仅隔离目录合成流程测试，尚无实际学科标定' }, 'test')
  const e = start('math'), answers = { 6: 'synthetic fill' }
  for (const q of getRecord('math').published.questions.filter(q => core.CHOICE_KINDS.has(q.kind))) answers[q.number] = q.correctOption
  submit(e, answers)
  await drain(async () => fake({ text: 'synthetic fill', steps: [] }, 4))
  const report = store.getExamAttempt(e.user, e.attempt.id).report
  assert.equal(report.complete, true); assert.equal(report.pendingMax, 0); assert.equal(report.total, 24)
  assert.equal(report.confirmedMax + report.aiMax, 150)
  assert.equal(report.confirmedPoints, 20); assert.equal(report.aiPoints, 4)
})
test('interrupted running request is recovered to pending without automatic repeat billing', () => {
  const e = start(); submit(e, { 56: 'interrupted sample' })
  const account = fs.readdirSync(path.join(temporary, 'exams', 'accounts')).find(dir => fs.existsSync(path.join(temporary, 'exams', 'accounts', dir, `${e.attempt.id}.json`)))
  const file = path.join(temporary, 'exams', 'accounts', account, `${e.attempt.id}.json`)
  const a = JSON.parse(fs.readFileSync(file, 'utf8'))
  Object.assign(a.rows[55], { status: 'running', lease: 'synthetic-interrupted', calls: 1 })
  fs.writeFileSync(file, JSON.stringify(a))
  const stop = store.startExamWorker(); stop()
  const row = store.getExamAttempt(e.user, e.attempt.id).report.rows[55]
  assert.equal(row.points, null); assert.equal(row.status, 'needs_review'); assert.equal(row.code, 'GRADING_INTERRUPTED'); assert.equal(row.calls, 1)
})

test('one corrupt answer does not crash worker startup or overwrite that original file', () => {
  const e = start(); submit(e, { 56: 'corruption isolation sample' })
  const account = fs.readdirSync(path.join(temporary, 'exams', 'accounts')).find(dir => fs.existsSync(path.join(temporary, 'exams', 'accounts', dir, `${e.attempt.id}.json`)))
  const file = path.join(temporary, 'exams', 'accounts', account, `${e.attempt.id}.json`), original = fs.readFileSync(file)
  fs.writeFileSync(file, 'synthetic-broken-json')
  assert.doesNotThrow(() => { const stop = store.startExamWorker(); stop() })
  assert.equal(fs.readFileSync(file, 'utf8'), 'synthetic-broken-json')
  assert.throws(() => store.getExamAttempt(e.user, e.attempt.id), { code: 'EXAM_STORAGE_DAMAGED' })
  fs.writeFileSync(file, original)
})
