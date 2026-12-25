import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { DATA_DIR } from './store.mjs'
import { getActiveRelease } from './questionBankStore.mjs'
import { assertAiProviderDestination, getManagedGradingProvider } from './aiProviderStore.mjs'
import { GRADING_ENGINE_VERSION, CHOICE_KINDS, ExamError, fail, boundedText, validateProfile, publicProfile, normalizeAnswers, initialRows, reportSummary, answerText, gradingPrompt, validateAgentResult } from './examGrading.mjs'

const ROOT = path.join(DATA_DIR, 'exams')
const ACCOUNTS = path.join(ROOT, 'accounts')
const PROFILES = path.join(ROOT, 'profiles.json')
const CONFIG = path.join(ROOT, 'grading-config.json')
const BUDGET = path.join(ROOT, 'call-budget.json')
const pendingFiles = new Set()
const waitingFiles = new Set()
const recheckFiles = new Set()
const trackWaiting = (file, a) => {
  if (a.rows.some(row => row.status === 'waiting_config')) waitingFiles.add(file)
  else waitingFiles.delete(file)
}
export const resumeStage = row => row.firstResult ? 'review_queued' : 'queued'
const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const read = (file, fallback) => {
  if (!fs.existsSync(file)) return fallback
  // Corruption must fail closed. Never replace existing scores with a fallback.
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) }
  catch { throw new ExamError(503, 'EXAM_STORAGE_DAMAGED', '阅卷存储无法读取，请管理员核验备份；原答卷不会被覆盖') }
}
const write = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.${crypto.randomUUID()}.tmp`
  const fd = fs.openSync(temporary, 'wx', 0o600)
  try { fs.writeFileSync(fd, `${JSON.stringify(value)}\n`); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  fs.renameSync(temporary, file)
}
const initialConfig = { version: 1, enabled: false, visionEnabled: false, mathProviderId: '', englishProviderId: '', reviewProviderId: '', samplePercent: 10, maxCallsPerAttempt: 90, maxCallsPerDay: 200 }
fs.mkdirSync(ACCOUNTS, { recursive: true })
if (!fs.existsSync(CONFIG)) write(CONFIG, initialConfig)

const kindFor = q => ({ 'english-reading-choice': 'choice', 'english-seven-select': 'seven', 'english-banked-cloze': 'word-bank', 'english-cloze': 'cloze', 'english-short-answer': 'short', 'english-translation': 'translation', 'english-writing': 'writing', 'math-choice': 'choice', 'math-blank': 'fill', 'math-calculation': 'calculation', 'math-comprehensive': 'comprehensive' })[q.practiceType]
const candidate = subject => {
  const release = getActiveRelease()
  const questions = (release?.questions || []).filter(q => q.subject === subject && q.sourceYear === 2025 && q.source === 'historical')
    .map(q => {
      const number = q.sourceQuestionNo === 'writing' ? 71 : Number(q.sourceQuestionNo)
      const kind = kindFor(q) || (subject === 'english' ? number <= 20 ? 'choice' : number <= 25 ? 'seven' : number <= 35 ? 'word-bank' : number <= 55 ? 'cloze' : number <= 60 ? 'short' : number <= 70 ? 'translation' : 'writing' : number <= 5 ? 'choice' : number <= 15 ? 'fill' : number <= 23 ? 'calculation' : 'comprehensive')
      const optionIds = CHOICE_KINDS.has(kind) ? (q.options || []).map((_, i) => String.fromCharCode(65 + i)) : undefined
      return { id: q.id, number, label: number === 71 ? '作文' : String(number), kind, section: q.section || '',
        maxPoints: q.points, question: q.question, passage: q.passage || '', referenceAnswer: q.answer || '', analysis: q.analysis || '',
        optionIds, correctOption: CHOICE_KINDS.has(kind) ? q.answer : undefined, criteria: [], reviewAlways: kind === 'comprehensive', blankIsZero: true }
    }).sort((a, b) => a.number - b.number)
  return { paperId: `${subject}-2025`, subject, year: 2025, title: `2025 年浙江专升本${subject === 'english' ? '英语' : '高等数学'}真题`, durationMinutes: 150, totalScore: 150, version: 1,
    sourceReleaseId: release?.id || null, questions }
}
if (!fs.existsSync(PROFILES)) write(PROFILES, { schemaVersion: 1, profiles: ['english', 'math'].map(subject => ({ paperId: `${subject}-2025`, revision: 1, active: false, draft: candidate(subject), published: null })) })
const profiles = () => read(PROFILES, { profiles: [] })
export const getExamProfiles = () => profiles().profiles
export const getExamCatalog = () => getExamProfiles().filter(p => p.active && p.published).map(p => publicProfile(p.published))
export const getGradingConfig = () => read(CONFIG, initialConfig)
export const saveGradingConfig = (input, actor) => {
  const old = getGradingConfig()
  if (input.baseVersion !== old.version) fail('EXAM_CONFIG_CONFLICT', '阅卷配置已变化，请刷新后重试', 409)
  const next = { ...initialConfig, version: old.version + 1, enabled: input.enabled === true, visionEnabled: input.visionEnabled === true,
    mathProviderId: boundedText(input.mathProviderId, 100), englishProviderId: boundedText(input.englishProviderId, 100), reviewProviderId: boundedText(input.reviewProviderId, 100), updatedBy: actor, updatedAt: Date.now() }
  for (const [key, min, max] of [['samplePercent', 0, 100], ['maxCallsPerAttempt', 1, 150], ['maxCallsPerDay', 1, 10000]]) {
    if (!Number.isInteger(input[key]) || input[key] < min || input[key] > max) fail('EXAM_CONFIG_INVALID', '抽检比例或调用上限无效')
    next[key] = input[key]
  }
  // Saving does not call a model. Enabling is an explicit admin operation.
  for (const id of [next.mathProviderId, next.englishProviderId, next.reviewProviderId].filter(Boolean)) if (!getManagedGradingProvider(id)) fail('EXAM_PROVIDER_UNAVAILABLE', '请绑定已启用且可解密的后台服务商')
  if (next.enabled && !next.mathProviderId && !next.englishProviderId) fail('EXAM_PROVIDER_UNAVAILABLE', '启用阅卷前至少绑定一个学科模型')
  write(CONFIG, next)
  // Config writes never rewrite historical reports. Recheck one pending file per tick.
  if (next.enabled) for (const file of waitingFiles) recheckFiles.add(file)
  return next
}

export const saveExamProfile = (paperId, input, actor) => {
  const state = profiles(), record = state.profiles.find(p => p.paperId === paperId)
  if (!record) fail('EXAM_PROFILE_NOT_FOUND', '评分档案不存在', 404)
  if (input.baseRevision !== record.revision) fail('EXAM_PROFILE_CONFLICT', '评分档案已变化，请刷新后编辑', 409)
  const value = structuredClone(input.profile)
  if (value?.paperId !== paperId || value.subject !== record.draft.subject) fail('EXAM_PROFILE_INVALID', '不能更改档案所属试卷')
  validateProfile(value)
  record.revision++; record.draft = { ...value, version: record.revision, updatedBy: actor, updatedAt: Date.now() }
  write(PROFILES, state)
  return record
}
export const publishExamProfile = (paperId, input, actor) => {
  const state = profiles(), record = state.profiles.find(p => p.paperId === paperId)
  if (!record) fail('EXAM_PROFILE_NOT_FOUND', '评分档案不存在', 404)
  if (input.baseRevision !== record.revision) fail('EXAM_PROFILE_CONFLICT', '评分档案已变化，请刷新后发布', 409)
  const note = boundedText(input.reviewNote, 1000).trim()
  if (input.confirmReviewed !== true || note.length < 10) fail('EXAM_REVIEW_REQUIRED', '须确认原卷映射、分值、选项和已填写细则已审核，并写明审核依据')
  validateProfile(record.draft)
  record.published = { ...structuredClone(record.draft), reviewNote: note, reviewedBy: actor, publishedAt: Date.now() }
  record.active = true
  write(PROFILES, state)
  return record
}
export const disableExamProfile = (paperId, input) => {
  const state = profiles(), record = state.profiles.find(p => p.paperId === paperId)
  if (!record) fail('EXAM_PROFILE_NOT_FOUND', '评分档案不存在', 404)
  if (input.baseRevision !== record.revision) fail('EXAM_PROFILE_CONFLICT', '评分档案已变化，请刷新', 409)
  record.active = false; record.revision++; record.draft.version = record.revision
  write(PROFILES, state)
  return record
}

const validId = id => { if (!/^[0-9a-f-]{36}$/.test(id)) fail('EXAM_NOT_FOUND', '答卷不存在', 404); return id }
const accountDir = user => path.join(ACCOUNTS, hash(user))
const attemptFile = (user, id) => path.join(accountDir(user), `${validId(id)}.json`)
const ownAttempt = (user, id) => {
  const value = read(attemptFile(user, id), null)
  if (!value || value.user !== user) fail('EXAM_NOT_FOUND', '答卷不存在', 404)
  return value
}
const allAttemptFiles = () => fs.readdirSync(ACCOUNTS, { withFileTypes: true }).filter(d => d.isDirectory() && /^[a-f0-9]{64}$/.test(d.name)).flatMap(d => fs.readdirSync(path.join(ACCOUNTS, d.name)).filter(n => /^[0-9a-f-]{36}\.json$/.test(n)).map(n => path.join(ACCOUNTS, d.name, n)))
export const listExamAttempts = user => {
  const dir = accountDir(user)
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter(n => /^[0-9a-f-]{36}\.json$/.test(n)).map(n => read(path.join(dir, n))).filter(a => a.user === user).sort((a, b) => b.startedAt - a.startedAt).slice(0, 50).map(a => ({ id: a.id, paperId: a.profile.paperId, subject: a.profile.subject, totalScore: a.profile.totalScore, title: a.profile.title, startedAt: a.startedAt, endsAt: a.endsAt, submittedAt: a.submittedAt, report: a.submittedAt ? reportSummary(a.rows) : null }))
}
const publicRow = row => {
  const { lease, firstResult, ...safe } = row
  void lease; void firstResult
  return safe
}
const userView = a => ({ id: a.id, profile: publicProfile(a.profile), revision: a.revision, startedAt: a.startedAt, endsAt: a.endsAt, submittedAt: a.submittedAt,
  answers: a.answers, assets: a.assets, current: a.current, marks: a.marks, lateSubmission: a.lateSubmission,
  report: a.submittedAt ? { version: a.reportVersion, engineVersion: GRADING_ENGINE_VERSION, ...reportSummary(a.rows), rows: a.rows.map(publicRow),
    references: a.profile.questions.map(q => ({ number: q.number, referenceAnswer: q.referenceAnswer, analysis: q.analysis })) } : null })
export const getExamAttempt = (user, id) => userView(ownAttempt(user, id))

export const startExam = (user, input) => {
  const record = getExamProfiles().find(p => p.paperId === input.paperId && p.active && p.published)
  if (!record) fail('EXAM_NOT_PUBLISHED', '这套试卷尚未发布审核评分档案，可继续自主核分', 409)
  if (record.published.version !== input.profileVersion) fail('EXAM_PROFILE_CONFLICT', '试卷评分版本已更新，请刷新考前说明', 409)
  const existing = listExamAttempts(user)
  if (existing.filter(a => a.startedAt > Date.now() - 3600000).length >= 6) fail('EXAM_START_RATE_LIMIT', '一小时内创建考试次数过多，请继续已有答卷', 429)
  const dir = accountDir(user)
  if (fs.existsSync(dir) && fs.readdirSync(dir).filter(n => n.endsWith('.json')).length >= 200) fail('EXAM_STORAGE_QUOTA', '已达到当前账号考试存储上限，请联系管理员，不会删除旧答卷', 409)
  const now = Date.now(), id = crypto.randomUUID(), profile = structuredClone(record.published)
  const normalized = normalizeAnswers(profile)
  const value = { id, user, profile, revision: 1, startedAt: now, endsAt: now + profile.durationMinutes * 60000, submittedAt: null, ...normalized, current: profile.questions[0].number, marks: [], rows: [], reportVersion: 0, reportHistory: [] }
  write(attemptFile(user, id), value)
  return userView(value)
}
const updatePosition = (a, input) => {
  if (a.profile.questions.some(q => q.number === input.current)) a.current = input.current
  if (Array.isArray(input.marks)) a.marks = [...new Set(input.marks.filter(n => a.profile.questions.some(q => String(q.number) === n)))].slice(0, 200)
}
export const saveExamDraft = (user, id, input) => {
  const a = ownAttempt(user, id)
  if (a.submittedAt) fail('EXAM_FROZEN', '原答卷已交卷冻结，不能修改', 409)
  if (input.baseRevision !== a.revision) fail('EXAM_DRAFT_CONFLICT', '服务器答卷已有较新修改，当前本机答案保留，请重新打开服务器答卷后核对', 409)
  // Client timer locks answers at expiry. Server permits explicitly labelled
  // learning-mode late upload, never pretends to provide proctoring.
  Object.assign(a, normalizeAnswers(a.profile, input.answers, input.assets))
  updatePosition(a, input)
  a.revision++; a.updatedAt = Date.now()
  write(attemptFile(user, id), a)
  return userView(a)
}
export const submitExam = (user, id, input) => {
  const a = ownAttempt(user, id), normalized = normalizeAnswers(a.profile, input.answers, input.assets)
  const payloadHash = hash(JSON.stringify(normalized))
  if (a.submittedAt) {
    if (a.payloadHash !== payloadHash) fail('EXAM_FROZEN', '此答卷已冻结，重复提交的答案与原答卷不同', 409)
    return userView(a)
  }
  if (input.baseRevision !== a.revision) fail('EXAM_DRAFT_CONFLICT', '交卷版本已冲突，原答案保留，请重新打开服务器答卷核对', 409)
  Object.assign(a, normalized)
  updatePosition(a, input)
  a.payloadHash = payloadHash; a.submittedAt = Date.now(); a.lateSubmission = a.submittedAt > a.endsAt; a.revision++
  a.rows = initialRows(a); a.reportVersion = 1
  if (!getGradingConfig().enabled) for (const row of a.rows) if (row.status === 'queued') Object.assign(row, { status: 'waiting_config', code: 'GRADING_NOT_CONFIGURED', reason: '主观阅卷已暂停或尚未配置模型，原答案保留' })
  a.reportHistory = [{ version: 1, at: a.submittedAt, rows: a.rows.map(publicRow) }]
  write(attemptFile(user, id), a)
  trackWaiting(attemptFile(user, id), a)
  if (a.rows.some(row => row.status === 'queued')) pendingFiles.add(attemptFile(user, id))
  return userView(a)
}
const commitReport = (file, a) => {
  a.reportVersion++; a.updatedAt = Date.now()
  // Initial, AI and manual scoring history is private and never submitted by a client.
  a.reportHistory.push({ version: a.reportVersion, at: a.updatedAt, rows: a.rows.map(publicRow) })
  write(file, a)
  trackWaiting(file, a)
  if (a.rows.some(row => ['queued', 'review_queued'].includes(row.status))) pendingFiles.add(file)
  else pendingFiles.delete(file)
}
export const requestExamReview = (user, id, input) => {
  const a = ownAttempt(user, id), row = a.rows.find(r => r.number === input.number)
  if (!a.submittedAt || !row) fail('EXAM_REVIEW_INVALID', '只能对已交卷的本卷小题申请复核')
  const reason = boundedText(input.reason, 1000).trim()
  if (reason.length < 5) fail('EXAM_REVIEW_INVALID', '请描述至少 5 个字的复核原因')
  if (!row.appealPending) { row.appealPending = true; row.appealReason = reason; row.appealAt = Date.now(); commitReport(attemptFile(user, id), a) }
  return userView(a)
}
const locateAdminAttempt = id => {
  validId(id)
  const file = allAttemptFiles().find(f => path.basename(f) === `${id}.json`)
  if (!file) fail('EXAM_NOT_FOUND', '答卷不存在', 404)
  return { file, a: read(file) }
}
export const listExamReviews = () => allAttemptFiles().map(file => read(file)).filter(a => a.submittedAt).sort((a, b) => b.submittedAt - a.submittedAt).slice(0, 100).map(a => ({ id: a.id, username: a.user, title: a.profile.title, submittedAt: a.submittedAt, reportVersion: a.reportVersion, ...reportSummary(a.rows),
  pending: a.rows.filter(r => r.points === null || r.appealPending).map(r => ({ number: r.number, status: r.status, reason: r.appealReason || r.reason, code: r.code })) }))
export const getAdminExamAttempt = id => { const { a } = locateAdminAttempt(id); return { ...userView(a), username: a.user, gradingProfile: a.profile, history: a.reportHistory } }
export const manuallyReviewExam = (id, input, actor) => {
  const { file, a } = locateAdminAttempt(id), row = a.rows.find(r => r.number === input.number)
  if (!a.submittedAt || !row) fail('EXAM_REVIEW_INVALID', '答卷或题号无效')
  if (input.baseReportVersion !== a.reportVersion) fail('EXAM_REPORT_CONFLICT', '评分报告已变化，请刷新核对后重试', 409)
  const reason = boundedText(input.reason, 1000).trim()
  if (reason.length < 10) fail('EXAM_REVIEW_INVALID', '请写明至少 10 个字的裁分或重试依据')
  if (input.action === 'retry') {
    if (row.source === 'human' || row.calls >= 2 || !a.profile.questions.find(q => q.number === row.number)?.criteria.length) fail('EXAM_RETRY_NOT_ALLOWED', '人工确认、缺细则或已达每题两次调用上限，不允许 AI 重试', 409)
    row.status = resumeStage(row); row.points = null; row.source = null; row.criteria = []; row.reason = reason; row.lease = null
  } else {
    if (typeof input.points !== 'number' || !Number.isFinite(input.points) || input.points < 0 || input.points > row.maxPoints || !Number.isInteger(input.points * 2)) fail('EXAM_POINTS_INVALID', '人工分数须在题分范围内，以 0.5 为步长')
    Object.assign(row, { points: input.points, source: 'human', status: 'scored', reason, reviewedBy: actor, reviewedAt: Date.now(), criteria: [], appealPending: false, lease: null })
  }
  commitReport(file, a)
  return { ...userView(a), username: a.user, gradingProfile: a.profile, history: a.reportHistory }
}

const parseProviderBody = async response => {
  let size = 0, chunks = []
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > 1024 * 1024) fail('AGENT_RESPONSE_TOO_LARGE', '评分服务响应过大', 422)
    chunks.push(Buffer.from(chunk))
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
const realAgentCall = async (provider, messages) => {
  await assertAiProviderDestination(provider.baseURL)
  const signal = AbortSignal.timeout(Math.min(provider.timeoutMs || 45000, 45000))
  const response = await fetch(`${provider.baseURL}/chat/completions`, { method: 'POST', signal, redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.apiKey}` },
    body: JSON.stringify({ model: provider.model, temperature: 0, max_tokens: Math.min(provider.maxOutputTokens || 4000, 6000), messages }) })
  if (!response.ok) { await response.body?.cancel(); throw new ExamError(502, 'AGENT_PROVIDER_FAILED', '评分服务请求失败，原答案保留待核验') }
  const data = await parseProviderBody(response), content = data.choices?.[0]?.message?.content
  if (data.choices?.[0]?.finish_reason === 'length' || typeof content !== 'string' || content.length > 60000) fail('AGENT_RESULT_INVALID', '评分服务输出不完整', 422)
  return JSON.parse(content)
}
let workerBusy = false
export const runExamWorkerOnce = async ({ callAgent = realAgentCall, providerFor = getManagedGradingProvider } = {}) => {
  if (workerBusy) return
  workerBusy = true
  try {
    const config = getGradingConfig()
    if (!config.enabled) return
    const candidate = recheckFiles.values().next().value
    if (candidate) {
      recheckFiles.delete(candidate)
      const a = read(candidate)
      let changed = false
      for (const row of a.rows) {
        if (row.status !== 'waiting_config') continue
        const stage = resumeStage(row)
        const id = stage === 'review_queued' ? config.reviewProviderId : config[`${a.profile.subject}ProviderId`]
        const provider = id && providerFor(id)
        if (!provider || (a.assets.some(image => image.questionNo === row.number)
          && (!config.visionEnabled || !provider.capabilities?.includes('vision')))) continue
        Object.assign(row, { status: stage, reason: '', code: null })
        changed = true
      }
      if (changed) commitReport(candidate, a)
    }
    for (const file of pendingFiles) {
      let a
      try { a = read(file) }
      catch {
        pendingFiles.delete(file)
        console.error('Exam worker: unreadable answer preserved for administrator recovery')
        continue
      }
      if (!a.submittedAt) continue
      const row = a.rows.find(r => r.status === 'queued' || r.status === 'review_queued')
      if (!row) { pendingFiles.delete(file); continue }
      const q = a.profile.questions.find(q => q.number === row.number), review = row.status === 'review_queued'
      const providerId = review ? config.reviewProviderId : config[`${a.profile.subject}ProviderId`]
      const provider = config.enabled && providerId ? providerFor(providerId) : null
      const assets = a.assets.filter(image => image.questionNo === row.number)
      if (!provider || assets.length && (!config.visionEnabled || !provider.capabilities?.includes('vision'))) {
        row.status = 'waiting_config'; row.code = assets.length && provider ? 'VISION_NOT_CONFIGURED' : 'GRADING_NOT_CONFIGURED'; row.reason = assets.length && provider ? '本题含正式图片，视觉评分尚未启用/配置' : '阅卷已暂停或本题评分模型未配置'; commitReport(file, a); continue
      }
      const budget = read(BUDGET, { day: '', calls: 0 }), day = new Date().toISOString().slice(0, 10)
      if (budget.day !== day) { budget.day = day; budget.calls = 0 }
      if (row.calls >= 2 || a.rows.reduce((sum, r) => sum + r.calls, 0) >= config.maxCallsPerAttempt || budget.calls >= config.maxCallsPerDay) {
        row.status = 'needs_review'; row.code = 'GRADING_BUDGET_LIMIT'; row.reason = '已达到本题、单卷或当日调用上限，未判部分待核验'; commitReport(file, a); continue
      }
      budget.calls++; write(BUDGET, budget)
      const lease = crypto.randomUUID()
      Object.assign(row, { status: 'running', lease, calls: row.calls + 1, code: null, reason: review ? '独立复核中' : '按发布细则参考评分中', engineVersion: GRADING_ENGINE_VERSION,
        providerId, model: provider.model, configVersion: config.version, gradingStartedAt: Date.now() })
      commitReport(file, a)
      const answer = a.answers[row.number], suppliedText = answerText(answer)
      const payload = { subject: a.profile.subject, kind: q.kind, question: q.question, passage: q.passage, maxPoints: q.maxPoints, referenceAnswer: q.referenceAnswer, rubric: q.criteria,
        suppliedText, steps: answer.steps, assets: assets.map(image => ({ id: image.id, role: image.role })), independentReview: review }
      const content = [{ type: 'text', text: JSON.stringify(payload) }, ...assets.map(image => ({ type: 'image_url', image_url: { url: image.dataUrl } }))]
      try {
        const raw = await callAgent(provider, [{ role: 'system', content: gradingPrompt(a.profile.subject) }, { role: 'user', content: content }])
        const result = validateAgentResult(q, answer, assets, raw)
        const fresh = read(file), target = fresh.rows.find(r => r.number === row.number)
        if (target.lease !== lease || target.source === 'human') return
        target.lease = null
        if (result.uncertain) Object.assign(target, { points: null, source: null, status: 'needs_review', code: 'ANSWER_UNCERTAIN', reason: result.reason })
        else if (review) {
          const first = target.firstResult
          const agrees = first && !result.needsReview && result.criteria.every(c => first.criteria.find(old => old.criterionId === c.criterionId)?.points === c.points)
          Object.assign(target, agrees ? { points: result.points, source: 'ai', status: 'scored', criteria: result.criteria, reading: result.reading, reason: 'AI 独立复核分项一致，仍为参考评分', reviewResult: result, code: null }
            : { points: null, source: null, status: 'needs_review', reviewResult: result, reason: '独立复核存在分项分歧或疑点，不取平均分，待授权核验', code: 'AGENT_REVIEW_DISAGREEMENT' })
        } else {
          const sample = parseInt(hash(`${a.id}:${q.id}`).slice(0, 8), 16) % 100 < config.samplePercent
          const needsReview = q.reviewAlways === true || result.needsReview || sample
          Object.assign(target, needsReview ? { points: null, source: null, status: config.reviewProviderId ? 'review_queued' : 'needs_review', firstResult: result, reading: result.reading,
            reason: result.reason || (sample ? '本题进入分层抽检，待独立复核' : '复杂题/评分疑点待独立复核'), code: config.reviewProviderId ? null : 'REVIEW_MODEL_MISSING' }
            : { points: result.points, source: 'ai', status: 'scored', criteria: result.criteria, reading: result.reading, reason: 'AI 按发布细则暂评，非官方成绩', code: null })
        }
        commitReport(file, fresh)
      } catch (error) {
        const fresh = read(file), target = fresh.rows.find(r => r.number === row.number)
        if (target.lease !== lease || target.source === 'human') return
        Object.assign(target, { lease: null, status: 'needs_review', points: null, source: null, code: error instanceof ExamError ? error.code : 'AGENT_REQUEST_FAILED', reason: '评分请求失败或结果未通过校验，原答案保留待核验；不会自动重复收费' })
        commitReport(file, fresh)
      }
      return // Low-load first release: one provider request at a time.
    }
  } finally { workerBusy = false }
}
export const startExamWorker = () => {
  // A request in flight at process death has unknown billing/outcome. Do not
  // blindly send it again. Queued jobs remain durable; interrupted jobs await review.
  for (const file of allAttemptFiles()) {
    let a
    try { a = read(file) }
    catch {
      console.error('Exam worker: unreadable answer preserved; other website functions remain available')
      continue
    }
    let changed = false
    for (const row of a.rows) if (row.status === 'running') { Object.assign(row, { lease: null, status: 'needs_review', code: 'GRADING_INTERRUPTED', reason: '服务重启时评分请求尚未确认，待核验，未自动重复调用' }); changed = true }
    if (changed) commitReport(file, a)
    trackWaiting(file, a)
    if (waitingFiles.has(file)) recheckFiles.add(file)
    if (a.rows.some(row => ['queued', 'review_queued'].includes(row.status))) pendingFiles.add(file)
  }
  const timer = setInterval(() => { void runExamWorkerOnce().catch(() => console.error('Exam worker: storage or internal error; no raw answers logged')) }, 2000)
  timer.unref()
  return () => clearInterval(timer)
}
