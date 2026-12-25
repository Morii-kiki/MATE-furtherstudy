import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..')
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-admin-test-'))
const getPort = () => new Promise((resolve, reject) => {
  const server = http.createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const address = server.address()
    server.close(() => resolve(address.port))
  })
})

const port = await getPort()
const origin = `http://127.0.0.1:${port}`
const child = spawn(process.execPath, ['server/server.mjs'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
  env: {
    ...process.env,
    DATA_DIR: tempRoot,
    PORT: String(port),
    HOST: '127.0.0.1',
    MATE_ADMIN_BOOTSTRAP_USERNAME: 'testadmin',
    MATE_ADMIN_BOOTSTRAP_PASSWORD: 'TestAdminPassword-123',
    ADMIN_COOKIE_SECURE: 'false',
    MATE_AI_CONFIG_MASTER_KEY: 'test-only-master-key-1234567890-abcdef',
  },
})

let serverError = ''
child.stderr.on('data', (chunk) => { serverError += chunk.toString() })

const waitForServer = async () => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`${origin}/api/admin/auth/status`)
      if (response.ok) return
    } catch { /* server still starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`隔离测试服务启动失败：${serverError.slice(0, 500)}`)
}

let cookie = ''
let csrfToken = ''
const request = async (pathname, { method = 'GET', body, mutation = false } = {}) => {
  const headers = {}
  if (cookie) headers.Cookie = cookie
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (mutation) headers['X-CSRF-Token'] = csrfToken
  const response = await fetch(`${origin}${pathname}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const setCookie = response.headers.get('set-cookie')
  if (setCookie) cookie = setCookie.split(';')[0]
  const data = await response.json().catch(() => null)
  if (data?.csrfToken) csrfToken = data.csrfToken
  if (!response.ok) throw new Error(`${method} ${pathname} -> ${response.status}: ${data?.message || 'unknown'}`)
  return data
}

try {
  await waitForServer()
  const login = await request('/api/admin/auth/login', { method: 'POST', body: { username: 'testadmin', password: 'TestAdminPassword-123' } })
  assert.equal(login.ok, true)

  const overview = await request('/api/admin/overview')
  const initial = await request('/api/admin/questions?pageSize=5')
  assert.equal(initial.stats.total, 191)
  assert.equal(initial.stats.published, 191)
  assert.equal(overview.questionBank.published, 191)
  assert.equal(overview.clientErrors.open, 0)
  assert.ok(initial.facets.practiceTypes.some((item) => item.value === 'english-reading-choice'))

  const mathChoice = await request('/api/admin/questions?subject=math&practiceType=math-choice&type=single&pageSize=100')
  assert.ok(mathChoice.items.length > 0)
  assert.ok(mathChoice.items.every((item) => item.subject === 'math' && item.practiceType === 'math-choice' && item.type === 'single'))

  const newQuestion = {
    id: 'test-en-001', subject: 'english', type: 'single', practiceType: 'english-reading-choice',
    question: 'Which option is correct?', options: ['Alpha', 'Beta', 'Gamma', 'Delta'], answer: 'B',
    analysis: 'Beta is the expected answer.', source: 'simulation', sourceLabel: 'isolated test', difficulty: 'basic', points: 2,
  }
  const created = await request('/api/admin/questions', { method: 'POST', mutation: true, body: { id: newQuestion.id, reason: '隔离接口验收新建', question: newQuestion } })
  assert.equal(created.item.status, 'draft')
  const updated = await request('/api/admin/questions/test-en-001', { method: 'PATCH', mutation: true, body: { reason: '快捷编辑流程验收', question: { ...newQuestion, version: created.item.version, analysis: 'Updated explanation for the expected answer.' } } })
  assert.equal(updated.item.version, 2)
  const cleanQuestions = await request('/api/admin/questions?issues=none&pageSize=100')
  assert.ok(cleanQuestions.items.every((item) => item.errorCount === 0 && item.warningCount === 0))
  await request('/api/admin/questions/test-en-001/submit', { method: 'POST', mutation: true, body: {} })
  await request('/api/admin/questions/test-en-001/approve', { method: 'POST', mutation: true, body: {} })
  const published = await request('/api/admin/releases', { method: 'POST', mutation: true, body: { label: 'isolated release', reason: '隔离环境发布流程验收' } })
  const publicBank = await request('/api/question-bank')
  assert.equal(published.release.sequence, 2)
  assert.equal(publicBank.questions.length, 192)
  assert.ok(publicBank.questions.some((question) => question.id === newQuestion.id))
  const bankResponse = await fetch(`${origin}/api/question-bank`)
  const etag = bankResponse.headers.get('etag')
  assert.ok(etag)
  const notModified = await fetch(`${origin}/api/question-bank`, { headers: { 'If-None-Match': etag } })
  assert.equal(notModified.status, 304)

  const provider = await request('/api/admin/ai/providers', {
    method: 'POST', mutation: true,
    body: { name: 'isolated provider', baseURL: 'https://api.example.com/v1', model: 'test-model', apiKey: 'sk-test-secret-value', priority: 10, timeoutMs: 10000, maxOutputTokens: 500, capabilities: ['text'], enabled: true },
  })
  assert.equal(provider.item.secretMask, '••••••••alue')
  assert.equal(JSON.stringify(provider).includes('sk-test-secret-value'), false)
  assert.equal(fs.readFileSync(path.join(tempRoot, 'ai-providers.json'), 'utf8').includes('sk-test-secret-value'), false)
  const blockedPrivateProvider = await fetch(`${origin}/api/admin/ai/providers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ name: 'blocked private provider', baseURL: 'https://[::1]/v1', model: 'test-model', apiKey: 'sk-blocked-test-value' }),
  })
  assert.equal(blockedPrivateProvider.status, 400)
  const missingProviderUpdate = await fetch(`${origin}/api/admin/ai/providers/provider-does-not-exist`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ name: 'must not be created', baseURL: 'https://api.example.com/v1', model: 'test-model', apiKey: 'sk-blocked-test-value' }),
  })
  assert.equal(missingProviderUpdate.status, 404)
  const providersAfterBlockedWrites = await request('/api/admin/ai/providers')
  assert.equal(providersAfterBlockedWrites.items.length, 1)

  const reportPayload = {
    source: 'api', severity: 'error', feature: 'isolated-test', code: 'HTTP_503', message: 'Request failed with apiKey=sk-test-secret-value',
    path: '/ai-teacher?private=1', method: 'POST', httpStatus: 503, stack: 'Bearer secret-session-token', release: 'test-build',
  }
  const reportResponse = await fetch(`${origin}/api/client-errors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reportPayload) })
  const report = await reportResponse.json()
  assert.equal(reportResponse.status, 202)
  assert.equal(report.ok, true)
  const duplicateResponse = await fetch(`${origin}/api/client-errors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reportPayload) })
  const duplicate = await duplicateResponse.json()
  assert.equal(duplicate.reportId, report.reportId)
  assert.equal(duplicate.deduplicated, true)
  const clientErrors = await request('/api/admin/client-errors?status=open')
  assert.equal(clientErrors.items.length, 1)
  assert.equal(clientErrors.items[0].occurrences, 2)
  assert.equal(clientErrors.items[0].path, '/ai-teacher')
  assert.equal(JSON.stringify(clientErrors).includes('sk-test-secret-value'), false)
  assert.equal(JSON.stringify(clientErrors).includes('secret-session-token'), false)
  await request(`/api/admin/client-errors/${encodeURIComponent(report.reportId)}`, { method: 'PATCH', mutation: true, body: { status: 'resolved', note: '隔离测试确认已解决' } })
  const reopenedResponse = await fetch(`${origin}/api/client-errors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reportPayload) })
  assert.equal(reopenedResponse.status, 202)
  const reopened = await request(`/api/admin/client-errors/${encodeURIComponent(report.reportId)}`)
  assert.equal(reopened.item.status, 'open')
  assert.equal(reopened.item.occurrences, 3)
  assert.equal(reopened.item.reopenedCount, 1)

  const feedbackResponse = await fetch(`${origin}/api/client-errors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: 'feedback', severity: 'warning', feature: 'question-content', code: 'QUESTION_WRONG-ANSWER', message: '用户报告题目内容问题',
      path: '/practice', questionId: 'test-en-001', category: 'wrong-answer', userComment: '答案疑似错误，apiKey=sk-test-feedback-secret', release: 'test-build',
    }),
  })
  assert.equal(feedbackResponse.status, 202)
  const feedback = await request('/api/admin/client-errors?source=feedback&q=test-en-001')
  assert.equal(feedback.items.length, 1)
  assert.equal(feedback.items[0].questionId, 'test-en-001')
  assert.equal(feedback.items[0].category, 'wrong-answer')
  assert.equal(feedback.items[0].userComment.includes('[REDACTED]'), true)
  assert.equal(JSON.stringify(feedback).includes('sk-test-feedback-secret'), false)

  const rolledBack = await request('/api/admin/releases/baseline-static-191/rollback', { method: 'POST', mutation: true, body: { reason: '隔离环境回退流程验收' } })
  const restoredBank = await request('/api/question-bank')
  const restoredQuestion = await request('/api/admin/questions/test-en-001')
  assert.equal(rolledBack.release.sequence, 3)
  assert.equal(restoredBank.questions.length, 191)
  assert.equal(restoredBank.questions.some((question) => question.id === newQuestion.id), false)
  assert.equal(restoredQuestion.item.status, 'disabled')

  const audit = await request('/api/admin/audit?limit=50')
  assert.ok(audit.items.some((event) => event.action === 'question.release.rollback'))
  assert.ok(audit.items.some((event) => event.action === 'ai.provider.create'))
  assert.ok(audit.items.some((event) => event.action === 'client-error.resolved'))
  assert.equal(JSON.stringify(audit).includes('sk-test-secret-value'), false)

  console.log(JSON.stringify({
    ok: true,
    baselineQuestions: initial.stats.total,
    publishedAfterCreate: publicBank.questions.length,
    publishedAfterRollback: restoredBank.questions.length,
    apiSecretMasked: provider.item.secretMask,
    auditEvents: audit.items.length,
    clientErrorOccurrences: reopened.item.occurrences,
  }, null, 2))
} finally {
  child.kill()
  await new Promise((resolve) => child.once('exit', resolve))
  const resolvedTemp = path.resolve(tempRoot)
  const resolvedOsTemp = `${path.resolve(os.tmpdir())}${path.sep}`
  if (resolvedTemp.startsWith(resolvedOsTemp) && path.basename(resolvedTemp).startsWith('mate-admin-test-')) {
    fs.rmSync(resolvedTemp, { recursive: true, force: true })
  }
}
