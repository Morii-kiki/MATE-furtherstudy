import { isRecord, readStore } from './persistentJson.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { DATA_DIR } from './store.mjs'

const SEED_FILE = path.join(import.meta.dirname, 'question-seed.json')
const BANK_FILE = path.join(DATA_DIR, 'question-bank.json')
const ALLOWED_SUBJECTS = new Set(['english', 'math', 'chinese'])
const ALLOWED_TYPES = new Set(['single', 'blank', 'judge'])
const ALLOWED_SOURCES = new Set(['historical', 'simulation', 'third-party', 'generated'])
const ALLOWED_DIFFICULTIES = new Set(['basic', 'medium', 'hard'])
const EDITABLE_STATUSES = new Set(['draft', 'reviewing', 'approved', 'disabled'])
const MAX_RELEASES = 10

const readJson = (file, fallback) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return fallback }
}

const atomicWrite = (file, data) => {
  const temporary = `${file}.tmp`
  fs.writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(temporary, file)
}

const publicQuestion = (value = {}) => ({
  id: String(value.id || '').trim(),
  subject: value.subject,
  type: value.type,
  question: String(value.question || '').trim(),
  ...(Array.isArray(value.options) && value.options.some((item) => String(item).trim())
    ? { options: value.options.map((item) => String(item).trim()).filter(Boolean).slice(0, 20) }
    : {}),
  answer: String(value.answer || '').trim(),
  analysis: String(value.analysis || '').trim(),
  ...(String(value.tag || '').trim() ? { tag: String(value.tag).trim().slice(0, 80) } : {}),
  ...(String(value.section || '').trim() ? { section: String(value.section).trim().slice(0, 80) } : {}),
  ...(value.source ? { source: value.source } : {}),
  ...(String(value.sourceLabel || '').trim() ? { sourceLabel: String(value.sourceLabel).trim().slice(0, 160) } : {}),
  ...(value.practiceType ? { practiceType: String(value.practiceType).trim().slice(0, 80) } : {}),
  ...(value.difficulty ? { difficulty: value.difficulty } : {}),
  ...(value.points !== null && value.points !== undefined && value.points !== '' && Number.isFinite(Number(value.points)) ? { points: Number(value.points) } : {}),
  ...(value.estimatedMinutes !== null && value.estimatedMinutes !== undefined && value.estimatedMinutes !== '' && Number.isFinite(Number(value.estimatedMinutes)) ? { estimatedMinutes: Number(value.estimatedMinutes) } : {}),
  ...(String(value.groupId || '').trim() ? { groupId: String(value.groupId).trim().slice(0, 120) } : {}),
  ...(value.sourceYear !== null && value.sourceYear !== undefined && value.sourceYear !== '' && Number.isInteger(Number(value.sourceYear)) ? { sourceYear: Number(value.sourceYear) } : {}),
  ...(String(value.sourceQuestionNo || '').trim() ? { sourceQuestionNo: String(value.sourceQuestionNo).trim().slice(0, 40) } : {}),
  ...(String(value.sourcePaperUrl || '').trim() ? { sourcePaperUrl: String(value.sourcePaperUrl).trim().slice(0, 500) } : {}),
  ...(String(value.sourceAnswerUrl || '').trim() ? { sourceAnswerUrl: String(value.sourceAnswerUrl).trim().slice(0, 500) } : {}),
  ...(String(value.questionImageUrl || '').trim() ? { questionImageUrl: String(value.questionImageUrl).trim().slice(0, 500) } : {}),
  ...(String(value.answerImageUrl || '').trim() ? { answerImageUrl: String(value.answerImageUrl).trim().slice(0, 500) } : {}),
  ...(String(value.passage || '').trim() ? { passage: String(value.passage).trim().slice(0, 80000) } : {}),
})

export const validateQuestion = (value) => {
  const question = publicQuestion(value)
  const issues = []
  const error = (code, message) => issues.push({ level: 'error', code, message })
  const warning = (code, message) => issues.push({ level: 'warning', code, message })
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{2,119}$/.test(question.id)) error('INVALID_ID', '题目 ID 需为 3-120 位字母、数字或 . _ : -')
  if (!ALLOWED_SUBJECTS.has(question.subject)) error('INVALID_SUBJECT', '请选择有效科目')
  if (!ALLOWED_TYPES.has(question.type)) error('INVALID_TYPE', '请选择有效题目交互类型')
  if (question.question.length < 2) error('MISSING_STEM', '题干至少需要 2 个字符')
  if (!question.answer) error('MISSING_ANSWER', '必须填写标准答案')
  if (!question.analysis) warning('MISSING_ANALYSIS', '建议补充题目解析')
  if (!question.practiceType) error('MISSING_PRACTICE_TYPE', '必须关联正式练习题型')
  if (!ALLOWED_SOURCES.has(question.source)) error('INVALID_SOURCE', '必须选择有效来源类型')
  if (question.source === 'generated') error('GENERATED_SOURCE_NOT_PUBLISHABLE', '生成内容必须人工核验并改为明确来源后才能提交审核')
  if (question.difficulty && !ALLOWED_DIFFICULTIES.has(question.difficulty)) error('INVALID_DIFFICULTY', '难度字段无效')
  if (question.type === 'single') {
    if (!question.options || question.options.length < 2) error('MISSING_OPTIONS', '选择题至少需要 2 个选项')
    const answer = question.answer.toUpperCase()
    if (question.options && /^[A-Z]$/.test(answer) && answer.charCodeAt(0) - 65 >= question.options.length) error('ANSWER_OUT_OF_RANGE', '答案超出选项范围')
  }
  if (question.source === 'historical') {
    if (!question.sourceYear || !question.sourceQuestionNo) error('MISSING_PROVENANCE', '真题必须填写年份和原卷题号')
    if (!question.sourcePaperUrl || !question.sourceAnswerUrl) error('MISSING_PAPER_LINK', '真题必须关联原卷和答案卷')
  }
  if (/\uFFFD|锟斤拷/.test(`${question.question}${question.answer}${question.analysis}`)) error('SUSPECT_ENCODING', '题目可能包含乱码字符')
  if (/[\uE000-\uF8FF]/.test(`${question.question}${(question.options || []).join(' ')}`) && !question.questionImageUrl) error('SUSPECT_FORMULA_GLYPH', '数学公式包含不可移植字形且未关联原题图')
  return { question, issues, qualityScore: Math.max(0, 100 - issues.filter((item) => item.level === 'error').length * 25 - issues.filter((item) => item.level === 'warning').length * 8) }
}

const initialState = () => {
  const seed = readJson(SEED_FILE, null)
  if (!seed?.questions?.length) throw new Error('题库种子不存在，请先执行 npm run build:question-seed')
  const now = seed.generatedAt || new Date().toISOString()
  const releaseId = 'baseline-static-191'
  const questions = {}
  for (const raw of seed.questions) {
    const { question, issues, qualityScore } = validateQuestion(raw)
    questions[question.id] = {
      ...question,
      status: 'published',
      version: 1,
      qualityIssues: issues,
      qualityScore,
      createdAt: now,
      updatedAt: now,
      createdBy: 'system',
      updatedBy: 'system',
      reviewedBy: 'system',
      reviewedAt: now,
      publishedReleaseId: releaseId,
      versions: [{ version: 1, createdAt: now, createdBy: 'system', reason: '静态题库基线迁移', snapshot: question }],
    }
  }
  return {
    schemaVersion: 1,
    seededFrom: { generatedAt: seed.generatedAt, count: seed.questions.length },
    activeReleaseId: releaseId,
    releaseSequence: 1,
    questions,
    releases: [{ id: releaseId, sequence: 1, label: '静态题库基线', createdAt: now, createdBy: 'system', reason: '迁移现有静态题库', itemCount: seed.questions.length, questions: seed.questions.map(publicQuestion) }],
  }
}

const ensure = () => {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (!fs.existsSync(BANK_FILE)) atomicWrite(BANK_FILE, initialState())
}
ensure()

const getState = () => readStore(BANK_FILE, state => state.schemaVersion === 1
  && isRecord(state.questions) && Number.isSafeInteger(state.releaseSequence)
  && Array.isArray(state.releases) && state.releases.some(r => r.id === state.activeReleaseId && Array.isArray(r.questions)))
const saveState = (state) => atomicWrite(BANK_FILE, state)
const hasErrors = (record) => record.qualityIssues?.some((issue) => issue.level === 'error')
const summary = (record) => ({
  id: record.id,
  subject: record.subject,
  type: record.type,
  practiceType: record.practiceType || null,
  question: record.question,
  source: record.source || null,
  sourceLabel: record.sourceLabel || null,
  sourceYear: record.sourceYear || null,
  difficulty: record.difficulty || null,
  status: record.status,
  version: record.version,
  qualityScore: record.qualityScore,
  errorCount: record.qualityIssues?.filter((issue) => issue.level === 'error').length || 0,
  warningCount: record.qualityIssues?.filter((issue) => issue.level === 'warning').length || 0,
  qualityIssues: (record.qualityIssues || []).slice(0, 3),
  updatedAt: record.updatedAt,
  updatedBy: record.updatedBy,
})

const countBy = (records, field) => Object.entries(records.reduce((counts, record) => {
  const value = String(record[field] || 'unassigned')
  counts[value] = (counts[value] || 0) + 1
  return counts
}, {})).map(([value, count]) => ({ value, count }))

const questionFacets = (records) => ({
  subjects: countBy(records, 'subject'),
  interactionTypes: countBy(records, 'type'),
  sources: countBy(records, 'source'),
  statuses: countBy(records, 'status'),
  practiceTypes: Object.values(records.reduce((items, record) => {
    const value = String(record.practiceType || 'unassigned')
    if (!items[value]) items[value] = { value, subject: record.subject, interactionType: record.type, count: 0 }
    items[value].count += 1
    return items
  }, {})).sort((left, right) => left.subject.localeCompare(right.subject) || right.count - left.count || left.value.localeCompare(right.value)),
})

export const questionBankStats = () => {
  const state = getState()
  const records = Object.values(state.questions)
  const active = state.releases.find((release) => release.id === state.activeReleaseId)
  return {
    total: records.length,
    published: active?.itemCount || 0,
    draft: records.filter((item) => item.status === 'draft').length,
    reviewing: records.filter((item) => item.status === 'reviewing').length,
    approved: records.filter((item) => item.status === 'approved').length,
    issues: records.filter(hasErrors).length,
    activeRelease: active ? { id: active.id, sequence: active.sequence, label: active.label, createdAt: active.createdAt, itemCount: active.itemCount } : null,
  }
}

export const listQuestions = ({ query = '', subject = 'all', source = 'all', status = 'all', type = 'all', practiceType = 'all', issues = 'all', sort = 'updated', page = 1, pageSize = 20 } = {}) => {
  const normalizedQuery = String(query).trim().toLowerCase()
  const normalizedPage = Math.max(1, Number(page) || 1)
  const normalizedSize = Math.min(100, Math.max(1, Number(pageSize) || 20))
  const records = Object.values(getState().questions)
  const items = records.filter((record) => {
    const errorCount = record.qualityIssues?.filter((issue) => issue.level === 'error').length || 0
    const warningCount = record.qualityIssues?.filter((issue) => issue.level === 'warning').length || 0
    const issueMatch = issues === 'all'
      || (issues === 'any' && errorCount + warningCount > 0)
      || (issues === 'errors' && errorCount > 0)
      || (issues === 'warnings' && warningCount > 0)
      || (issues === 'none' && errorCount + warningCount === 0)
    return (!normalizedQuery || `${record.id} ${record.question} ${record.answer || ''} ${record.sourceLabel || ''} ${record.sourceQuestionNo || ''} ${record.tag || ''} ${record.practiceType || ''}`.toLowerCase().includes(normalizedQuery))
    && (subject === 'all' || record.subject === subject)
    && (source === 'all' || record.source === source)
    && (status === 'all' || record.status === status)
    && (type === 'all' || record.type === type)
    && (practiceType === 'all' || record.practiceType === practiceType)
    && issueMatch
  }).sort((a, b) => {
    if (sort === 'issues') {
      const aErrors = a.qualityIssues?.filter((issue) => issue.level === 'error').length || 0
      const bErrors = b.qualityIssues?.filter((issue) => issue.level === 'error').length || 0
      const aWarnings = a.qualityIssues?.filter((issue) => issue.level === 'warning').length || 0
      const bWarnings = b.qualityIssues?.filter((issue) => issue.level === 'warning').length || 0
      if (aErrors !== bErrors) return bErrors - aErrors
      if (aWarnings !== bWarnings) return bWarnings - aWarnings
    }
    return String(b.updatedAt).localeCompare(String(a.updatedAt))
  })
  const total = items.length
  const pages = Math.max(1, Math.ceil(total / normalizedSize))
  const currentPage = Math.min(normalizedPage, pages)
  return { items: items.slice((currentPage - 1) * normalizedSize, currentPage * normalizedSize).map(summary), total, page: currentPage, pageSize: normalizedSize, pages, facets: questionFacets(records) }
}

export const getQuestion = (id) => {
  const record = getState().questions[id]
  if (!record) return null
  return { ...record, versions: record.versions.map((version) => ({ ...version, snapshot: undefined })) }
}

export const saveQuestionDraft = ({ id, input, actor, reason, create = false }) => {
  const state = getState()
  const existing = state.questions[id]
  if (create && existing) return { ok: false, code: 'QUESTION_EXISTS', error: '题目 ID 已存在' }
  if (!create && !existing) return { ok: false, code: 'QUESTION_NOT_FOUND', error: '题目不存在' }
  if (existing && Number(input.version) !== existing.version) return { ok: false, code: 'QUESTION_VERSION_CONFLICT', error: '题目已被修改，请重新打开最新版本后编辑，当前内容未覆盖' }
  if (existing && !EDITABLE_STATUSES.has(existing.status)) return { ok: false, code: 'QUESTION_NOT_EDITABLE', error: '已发布或归档题目需先紧急下线后再编辑' }
  const { question, issues, qualityScore } = validateQuestion({ ...input, id })
  const now = new Date().toISOString()
  const version = (existing?.version || 0) + 1
  const snapshot = { ...question }
  const record = {
    ...question,
    status: 'draft',
    version,
    qualityIssues: issues,
    qualityScore,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    createdBy: existing?.createdBy || actor,
    updatedBy: actor,
    reviewedBy: null,
    reviewedAt: null,
    publishedReleaseId: existing?.publishedReleaseId || null,
    versions: [...(existing?.versions || []), { version, createdAt: now, createdBy: actor, reason: String(reason || '').trim().slice(0, 200), snapshot }].slice(-30),
  }
  state.questions[id] = record
  saveState(state)
  return { ok: true, item: summary(record), issues }
}

export const transitionQuestion = ({ id, action, actor, reason = '' }) => {
  const state = getState()
  const record = state.questions[id]
  if (!record) return { ok: false, code: 'QUESTION_NOT_FOUND', error: '题目不存在' }
  const transitions = {
    submit: ['draft', 'reviewing'],
    approve: ['reviewing', 'approved'],
    reject: ['reviewing', 'draft'],
    disable: ['published', 'disabled'],
    archive: ['disabled', 'archived'],
  }
  const transition = transitions[action]
  if (!transition || record.status !== transition[0]) return { ok: false, code: 'INVALID_TRANSITION', error: `当前状态不能执行 ${action}` }
  if (['submit', 'approve'].includes(action) && hasErrors(record)) return { ok: false, code: 'QUALITY_BLOCKED', error: '题目仍有阻断发布的质量错误' }
  const now = new Date().toISOString()
  record.status = transition[1]
  record.updatedAt = now
  record.updatedBy = actor
  if (action === 'approve') { record.reviewedBy = actor; record.reviewedAt = now }
  if (action === 'reject') { record.reviewedBy = actor; record.reviewedAt = now }
  if (action === 'disable') record.disabledReason = String(reason).trim().slice(0, 200)
  saveState(state)
  return { ok: true, item: summary(record) }
}

const createRelease = ({ state, questions, actor, label, reason, withdrawalOnly = false }) => {
  const sequence = (state.releaseSequence || 0) + 1
  const id = `release-${sequence}-${crypto.randomBytes(4).toString('hex')}`
  const now = new Date().toISOString()
  const release = { id, sequence, label: String(label || `题库发布 #${sequence}`).trim().slice(0, 100), createdAt: now, createdBy: actor, reason: String(reason || '').trim().slice(0, 240), itemCount: questions.length, questions: questions.map(publicQuestion) }
  state.releaseSequence = sequence
  state.activeReleaseId = id
  state.releases.push(release)
  state.releases = state.releases.slice(-MAX_RELEASES)
  const publishedIds = new Set(release.questions.map((question) => question.id))
  for (const record of Object.values(state.questions)) {
    // A live snapshot may still contain the previous version of an edited question.
    if (record.status !== 'published' && (withdrawalOnly || record.status !== 'approved')) continue
    if (publishedIds.has(record.id)) {
      record.status = 'published'
      record.publishedReleaseId = id
    } else if (record.status === 'published') {
      record.status = 'approved'
    }
  }
  return release
}

const buildNextPublishedQuestions = (state) => {
  const active = state.releases.find((release) => release.id === state.activeReleaseId)
  const byId = new Map((active?.questions || []).map((question) => [question.id, question]))
  for (const record of Object.values(state.questions)) {
    if (record.status === 'approved') byId.set(record.id, publicQuestion(record))
    if (['disabled', 'archived'].includes(record.status)) byId.delete(record.id)
  }
  return [...byId.values()]
}

const synchronizeRecordsToRelease = (state, release) => {
  const releasedById = new Map(release.questions.map((question) => [question.id, question]))
  const now = release.createdAt
  for (const [id, record] of Object.entries(state.questions)) {
    if (releasedById.has(id)) {
      const restored = releasedById.get(id)
      const changed = JSON.stringify(publicQuestion(record)) !== JSON.stringify(restored)
      if (changed) {
        record.versions = [...(record.versions || []), { version: record.version + 1, createdAt: now, createdBy: release.createdBy, reason: `发布快照 #${release.sequence} 恢复`, snapshot: restored }].slice(-30)
        record.version += 1
      }
      Object.assign(record, restored)
      const validation = validateQuestion(restored)
      record.qualityIssues = validation.issues
      record.qualityScore = validation.qualityScore
      record.status = 'published'
      record.publishedReleaseId = release.id
      record.updatedAt = now
      record.updatedBy = release.createdBy
    } else if (record.status === 'published' || record.publishedReleaseId) {
      record.status = 'disabled'
      record.disabledReason = `未包含在发布快照 #${release.sequence}`
      record.updatedAt = now
      record.updatedBy = release.createdBy
    }
  }
  for (const [id, restored] of releasedById) {
    if (state.questions[id]) continue
    const validation = validateQuestion(restored)
    state.questions[id] = {
      ...restored, status: 'published', version: 1, qualityIssues: validation.issues, qualityScore: validation.qualityScore,
      createdAt: now, updatedAt: now, createdBy: release.createdBy, updatedBy: release.createdBy, reviewedBy: release.createdBy, reviewedAt: now, publishedReleaseId: release.id,
      versions: [{ version: 1, createdAt: now, createdBy: release.createdBy, reason: `从发布快照 #${release.sequence} 恢复`, snapshot: restored }],
    }
  }
}

export const publishApprovedQuestions = ({ actor, label, reason }) => {
  const state = getState()
  const approved = Object.values(state.questions).filter((record) => record.status === 'approved')
  const live = new Set(state.releases.find(r => r.id === state.activeReleaseId).questions.map(q => q.id))
  const withdrawn = Object.values(state.questions).filter((record) => ['disabled', 'archived'].includes(record.status) && live.has(record.id))
  if (!approved.length && !withdrawn.length) return { ok: false, code: 'NO_RELEASE_CHANGES', error: '没有已批准题目或待移除的下线题目' }
  if (approved.some(hasErrors)) return { ok: false, code: 'QUALITY_BLOCKED', error: '已批准题目中仍有质量错误' }
  const release = createRelease({ state, questions: buildNextPublishedQuestions(state), actor, label, reason })
  saveState(state)
  return { ok: true, release: { ...release, questions: undefined } }
}

export const publishEmergencyWithdrawal = ({ id, actor, reason }) => {
  const state = getState()
  const record = state.questions[id]
  if (!record) return { ok: false, code: 'QUESTION_NOT_FOUND', error: '题目不存在' }
  if (record.status !== 'published') return { ok: false, code: 'INVALID_TRANSITION', error: '只有已发布题目可以紧急下线' }
  record.status = 'disabled'
  record.disabledReason = String(reason).trim().slice(0, 200)
  record.updatedAt = new Date().toISOString()
  record.updatedBy = actor
  const live = state.releases.find(r => r.id === state.activeReleaseId).questions
  const release = createRelease({ state, questions: live.filter(q => q.id !== id), withdrawalOnly: true, actor, label: `紧急下线 ${id}`, reason })
  saveState(state)
  return { ok: true, item: summary(record), release: { ...release, questions: undefined } }
}

export const listReleases = () => {
  const state = getState()
  return [...state.releases].reverse().map(({ questions, ...release }) => ({ ...release, active: release.id === state.activeReleaseId, itemCount: questions.length }))
}

export const rollbackRelease = ({ id, actor, reason }) => {
  const state = getState()
  const target = state.releases.find((release) => release.id === id)
  if (!target) return { ok: false, code: 'RELEASE_NOT_FOUND', error: '发布版本不存在或已超过保留期限' }
  if (target.id === state.activeReleaseId) return { ok: false, code: 'RELEASE_ALREADY_ACTIVE', error: '该版本已经是当前版本' }
  const release = createRelease({ state, questions: target.questions, actor, label: `回退至 #${target.sequence}`, reason })
  synchronizeRecordsToRelease(state, release)
  saveState(state)
  return { ok: true, release: { ...release, questions: undefined } }
}

export const getActiveRelease = () => {
  const state = getState()
  const release = state.releases.find((item) => item.id === state.activeReleaseId)
  return release ? { id: release.id, sequence: release.sequence, createdAt: release.createdAt, questions: release.questions } : null
}

// 只修正指定 30 道阅读分值和 20 道选词填空章节；旧发布快照保持可回退。
const ENGLISH_BANKED_SECTION = '篇章词汇理解·选词填空'
const ENGLISH_READING_SCORE_TARGETS = [
  ...Array.from({ length: 20 }, (_, index) => ({
    id: `hist-en-2025-q${String(index + 1).padStart(2, '0')}`,
    source: 'historical',
    sourceYear: 2025,
    sourceQuestionNo: index + 1,
  })),
  ...['sleep', 'repair'].flatMap((passage) => Array.from({ length: 5 }, (_, index) => ({
    id: `sim-en-reading-${passage}-${index + 1}`,
    source: 'simulation',
  }))),
]
const ENGLISH_BANKED_SECTION_TARGETS = [
  ...Array.from({ length: 10 }, (_, index) => ({
    id: `hist-en-2025-q${26 + index}`,
    source: 'historical',
    sourceYear: 2025,
    sourceQuestionNo: 26 + index,
  })),
  ...Array.from({ length: 10 }, (_, index) => ({
    id: `sim-en-banked-${index + 1}`,
    source: 'simulation',
  })),
]

export const correct2025EnglishReadingPoints = ({ actor = '', reason = '', expectedReleaseId = '', dryRun = true } = {}) => {
  const state = readJson(BANK_FILE, null)
  if (!state || !Array.isArray(state.releases) || !state.questions || typeof state.questions !== 'object') {
    return { ok: false, code: 'BANK_STATE_INVALID', error: '现有题库数据缺失或损坏，禁止用种子数据代替修复' }
  }
  if (state.maintenanceEvents !== undefined && !Array.isArray(state.maintenanceEvents)) {
    return { ok: false, code: 'BANK_AUDIT_INVALID', error: '题库维护审计数据格式异常，禁止覆盖' }
  }
  const active = state.releases.find((release) => release.id === state.activeReleaseId)
  if (!active || !Array.isArray(active.questions)) return { ok: false, code: 'ACTIVE_RELEASE_MISSING', error: '活动题库发布快照不存在' }
  if (active.itemCount !== active.questions.length) return { ok: false, code: 'RELEASE_COUNT_MISMATCH', error: '活动发布的题目总数与快照不一致' }
  if (state.releases.at(-1)?.id !== active.id || state.releaseSequence !== active.sequence) {
    return { ok: false, code: 'RELEASE_ORDER_INVALID', error: '活动发布不是最新版本或版本序号不一致，禁止批量更正' }
  }
  if (expectedReleaseId && active.id !== expectedReleaseId) return { ok: false, code: 'RELEASE_CONFLICT', error: '活动发布版本已变化，重新预检后再操作' }

  const scoreSpecs = new Map(ENGLISH_READING_SCORE_TARGETS.map((target) => [target.id, target]))
  const sectionSpecs = new Map(ENGLISH_BANKED_SECTION_TARGETS.map((target) => [target.id, target]))
  const targetSpecs = new Map([...scoreSpecs, ...sectionSpecs])
  const targetIds = new Set(targetSpecs.keys())
  const released = active.questions.filter((question) => targetIds.has(question.id))
  if (released.length !== targetIds.size || new Set(released.map((question) => question.id)).size !== targetIds.size) {
    return { ok: false, code: 'TARGET_SET_MISMATCH', error: '活动发布快照中未找到唯一的 50 道目标英语题' }
  }

  const scoreCorrectionIds = []
  const sectionCorrectionIds = []
  for (const question of released) {
    const target = targetSpecs.get(question.id)
    const record = state.questions?.[question.id]
    const matchingSource = (item) => item?.id === question.id
      && item.subject === 'english'
      && item.source === target.source
      && item.practiceType === (scoreSpecs.has(question.id) ? 'english-reading-choice' : 'english-banked-cloze')
      && (target.source === 'historical'
        ? Number(item.sourceYear) === target.sourceYear && Number(item.sourceQuestionNo) === target.sourceQuestionNo
        : (item.sourceYear === undefined || item.sourceYear === null) && (item.sourceQuestionNo === undefined || item.sourceQuestionNo === null))
    if (!matchingSource(question) || !matchingSource(record)
      || record.status !== 'published' || record.publishedReleaseId !== active.id
      || !Number.isInteger(record.version) || !Array.isArray(record.versions)) {
      return { ok: false, code: 'TARGET_PRECONDITION_FAILED', error: `题目 ${question.id} 的来源、题型、状态或版本与发布快照不一致` }
    }
    if (scoreSpecs.has(question.id)) {
      if (![2, 2.5].includes(question.points) || record.points !== question.points) {
        return { ok: false, code: 'SCORE_PRECONDITION_FAILED', error: `题目 ${question.id} 的旧分值与发布记录不一致` }
      }
      if (question.points === 2.5) scoreCorrectionIds.push(question.id)
    } else {
      if (!['词库完形', ENGLISH_BANKED_SECTION].includes(question.section) || record.section !== question.section) {
        return { ok: false, code: 'SECTION_PRECONDITION_FAILED', error: `题目 ${question.id} 的旧章节标签与发布记录不一致` }
      }
      if (question.section === '词库完形') sectionCorrectionIds.push(question.id)
    }
  }

  const correctionIds = [...new Set([...scoreCorrectionIds, ...sectionCorrectionIds])]
  if (correctionIds.length && !active.questions.every((question) => isDeepStrictEqual(publicQuestion(question), question))) {
    return { ok: false, code: 'RELEASE_PROJECTION_MISMATCH', error: '旧发布数据含有额外字段或不同格式，拒绝可能改变非目标字段的批量发布' }
  }

  const summary = {
    ok: true,
    changed: correctionIds.length > 0,
    dryRun: Boolean(dryRun),
    baseReleaseId: active.id,
    baseSequence: active.sequence,
    targetCount: targetIds.size,
    scoreTargetCount: scoreSpecs.size,
    sectionTargetCount: sectionSpecs.size,
    scoreCorrectionIds,
    sectionCorrectionIds,
    correctionIds,
    unchangedCount: active.questions.length - correctionIds.length,
  }
  if (!correctionIds.length || dryRun) return summary

  const normalizedActor = String(actor).trim().slice(0, 80)
  const normalizedReason = String(reason).trim().slice(0, 200)
  if (!normalizedActor || !normalizedReason || !expectedReleaseId) {
    return { ok: false, code: 'APPLY_REQUIRES_APPROVAL', error: '正式操作需指定操作者、原因和预检时的活动发布 ID' }
  }

  const correctingScores = new Set(scoreCorrectionIds)
  const correctingSections = new Set(sectionCorrectionIds)
  const nextQuestions = active.questions.map((question) => {
    if (!correctingScores.has(question.id) && !correctingSections.has(question.id)) return question
    return {
      ...question,
      ...(correctingScores.has(question.id) ? { points: 2 } : {}),
      ...(correctingSections.has(question.id) ? { section: ENGLISH_BANKED_SECTION } : {}),
    }
  })
  const now = new Date().toISOString()
  for (const id of correctionIds) {
    const record = state.questions[id]
    if (correctingScores.has(id)) record.points = 2
    if (correctingSections.has(id)) record.section = ENGLISH_BANKED_SECTION
    record.version += 1
    record.updatedAt = now
    record.updatedBy = normalizedActor
    record.versions = [...record.versions, {
      version: record.version,
      createdAt: now,
      createdBy: normalizedActor,
      reason: normalizedReason,
      snapshot: publicQuestion(record),
    }].slice(-30)
  }

  const release = createRelease({
    state,
    questions: nextQuestions,
    actor: normalizedActor,
    label: '英语阅读分值与选词填空分类更正',
    reason: normalizedReason,
  })
  if (!state.releases.some((item) => item.id === active.id)) {
    return { ok: false, code: 'OLD_RELEASE_NOT_RETAINED', error: '旧发布快照未能保留，已停止写入' }
  }
  state.maintenanceEvents = [...(Array.isArray(state.maintenanceEvents) ? state.maintenanceEvents : []), {
    id: crypto.randomUUID(),
    createdAt: now,
    action: 'english-exam-classification-correction',
    actor: normalizedActor,
    reason: normalizedReason,
    baseReleaseId: active.id,
    releaseId: release.id,
    scoreCorrectionIds,
    sectionCorrectionIds,
    scoreChange: { from: 2.5, to: 2 },
    sectionChange: { from: '词库完形', to: ENGLISH_BANKED_SECTION },
  }].slice(-100)
  saveState(state)
  return { ...summary, dryRun: false, releaseId: release.id, releaseSequence: release.sequence }
}

export const importQuestionDrafts = ({ questions, actor, reason }) => {
  if (!Array.isArray(questions) || !questions.length || questions.length > 500) return { ok: false, code: 'INVALID_IMPORT', error: 'JSON 必须包含 1-500 道题目' }
  const state = getState()
  const staged = []
  const ids = new Set()
  for (const raw of questions) {
    const { question, issues, qualityScore } = validateQuestion(raw)
    if (!question.id || state.questions[question.id] || ids.has(question.id)) return { ok: false, code: 'DUPLICATE_ID', error: `题目 ID 已存在或批次重复：${question.id || 'unknown'}` }
    ids.add(question.id)
    staged.push({ question, issues, qualityScore })
  }
  const now = new Date().toISOString()
  for (const item of staged) {
    state.questions[item.question.id] = {
      ...item.question, status: 'draft', version: 1, qualityIssues: item.issues, qualityScore: item.qualityScore,
      createdAt: now, updatedAt: now, createdBy: actor, updatedBy: actor, reviewedBy: null, reviewedAt: null, publishedReleaseId: null,
      versions: [{ version: 1, createdAt: now, createdBy: actor, reason: String(reason || 'JSON 批量导入').trim().slice(0, 200), snapshot: item.question }],
    }
  }
  saveState(state)
  return { ok: true, imported: staged.length, errors: staged.reduce((sum, item) => sum + item.issues.filter((issue) => issue.level === 'error').length, 0), warnings: staged.reduce((sum, item) => sum + item.issues.filter((issue) => issue.level === 'warning').length, 0) }
}

export const importApprovedQuestions = ({ questions, actor, reason }) => {
  if (!Array.isArray(questions) || !questions.length || questions.length > 2000) {
    return { ok: false, code: 'INVALID_IMPORT', error: '已审核题库包必须包含 1-2000 道题目' }
  }
  const state = getState()
  const staged = []
  const ids = new Set()
  for (const raw of questions) {
    const { question, issues, qualityScore } = validateQuestion(raw)
    if (!question.id || state.questions[question.id] || ids.has(question.id)) {
      return { ok: false, code: 'DUPLICATE_ID', error: `题目 ID 已存在或批次重复：${question.id || 'unknown'}` }
    }
    const errors = issues.filter((issue) => issue.level === 'error')
    if (errors.length) {
      return { ok: false, code: 'QUALITY_BLOCKED', error: `题目 ${question.id} 未通过发布校验：${errors.map((issue) => issue.code).join(', ')}` }
    }
    ids.add(question.id)
    staged.push({ question, issues, qualityScore })
  }
  const now = new Date().toISOString()
  const normalizedActor = String(actor || 'reviewed-import').trim().slice(0, 80)
  const normalizedReason = String(reason || '已审核题库批量导入').trim().slice(0, 200)
  for (const item of staged) {
    state.questions[item.question.id] = {
      ...item.question,
      status: 'approved',
      version: 1,
      qualityIssues: item.issues,
      qualityScore: item.qualityScore,
      createdAt: now,
      updatedAt: now,
      createdBy: normalizedActor,
      updatedBy: normalizedActor,
      reviewedBy: normalizedActor,
      reviewedAt: now,
      publishedReleaseId: null,
      versions: [{ version: 1, createdAt: now, createdBy: normalizedActor, reason: normalizedReason, snapshot: item.question }],
    }
  }
  saveState(state)
  return {
    ok: true,
    imported: staged.length,
    errors: 0,
    warnings: staged.reduce((sum, item) => sum + item.issues.filter((issue) => issue.level === 'warning').length, 0),
  }
}
