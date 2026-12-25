import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..')
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-grading-034-api-'))
const port = await new Promise(resolve => { const server = http.createServer(); server.listen(0, '127.0.0.1', () => { const p = server.address().port; server.close(() => resolve(p)) }) })
const origin = `http://127.0.0.1:${port}`
let child, logs = '', cookie = '', csrf = '', alice, bob, frozen, draft
const boot = async () => {
  child = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DATA_DIR: temporary, HOST: '127.0.0.1', PORT: String(port), ADMIN_COOKIE_SECURE: 'false', MATE_ADMIN_BOOTSTRAP_USERNAME: 'gradingtest', MATE_ADMIN_BOOTSTRAP_PASSWORD: 'Synthetic-034-Password-Only', MATE_AI_CONFIG_MASTER_KEY: 'synthetic-only-034-master-key-not-real' } })
  for (const stream of [child.stdout, child.stderr]) stream.on('data', c => { logs = (logs + c).slice(-4000) })
  for (let i = 0; i < 100; i++) { try { if ((await fetch(origin + '/api/admin/auth/status')).ok) return } catch { /* startup */ } await new Promise(r => setTimeout(r, 50)) }
  throw new Error(`Startup failed: ${logs}`)
}
const stop = async () => { if (child && child.exitCode === null) { const exited = new Promise(resolve => child.once('exit', resolve)); child.kill(); await exited } }
after(async () => { await stop(); assert.ok(path.resolve(temporary).startsWith(path.resolve(os.tmpdir()) + path.sep)); assert.match(path.basename(temporary), /^mate-grading-034-api-/); fs.rmSync(temporary, { recursive: true, force: true }) })
const api = async (pathname, { method = 'GET', body, token, admin = false, headers = {} } = {}) => {
  const response = await fetch(origin + pathname, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(admin ? { Cookie: cookie, 'X-CSRF-Token': csrf } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
  const data = await response.json()
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
  if (data.csrfToken) csrf = data.csrfToken
  return { status: response.status, data, cache: response.headers.get('cache-control') }
}

test('isolated service starts, public catalog empty and permissions enforced', async () => {
  await boot()
  const catalog = await api('/api/exams/catalog')
  assert.equal(catalog.status, 200); assert.deepEqual(catalog.data.items, []); assert.equal(catalog.cache, 'no-store')
  assert.equal((await api('/api/exams/attempts')).status, 401)
  assert.equal((await api('/api/admin/exam-grading/profiles')).status, 401)
  await api('/api/admin/auth/login', { method: 'POST', body: { username: 'gradingtest', password: 'Synthetic-034-Password-Only' } })
  alice = (await api('/api/auth/register', { method: 'POST', body: { username: 'grading-alice', password: 'Synthetic-user-034' } })).data
  bob = (await api('/api/auth/register', { method: 'POST', body: { username: 'grading-bob', password: 'Synthetic-user-034' } })).data
  assert.ok(alice.token && bob.token)
})
test('admin publish requires CSRF, review acknowledgement and matching profile version', async () => {
  const records = (await api('/api/admin/exam-grading/profiles', { admin: true })).data.items
  for (const record of records) {
    const path = `/api/admin/exam-grading/profiles/${record.paperId}/publish`, body = { baseRevision: record.revision, confirmReviewed: true, reviewNote: '仅在隔离测试目录核对结构；不是生产学科审核' }
    assert.equal((await api(path, { method: 'POST', body, admin: true, headers: { 'X-CSRF-Token': '' } })).status, 403)
    assert.equal((await api(path, { method: 'POST', body: { ...body, confirmReviewed: false }, admin: true })).status, 400)
    assert.equal((await api(path, { method: 'POST', body, admin: true })).status, 200)
  }
  assert.equal((await api('/api/exams/catalog')).data.items.length, 2)
  assert.equal((await api('/api/exams/start', { method: 'POST', token: alice.token, body: { paperId: 'english-2025', profileVersion: 999 } })).status, 409)
  assert.equal((await api('/api/admin/exam-grading/config', { method: 'PUT', token: alice.token, body: {} })).status, 401)
})
test('auth start and draft no reference leakage; draft CAS protects another tab', async () => {
  const started = await api('/api/exams/start', { method: 'POST', token: alice.token, body: { paperId: 'english-2025', profileVersion: 1 } })
  assert.equal(started.status, 200); draft = started.data.attempt
  assert.equal(draft.report, null); assert.ok(!JSON.stringify(draft).includes('referenceAnswer'))
  const saved = await api(`/api/exams/attempts/${draft.id}`, { method: 'PUT', token: alice.token, body: { baseRevision: draft.revision, answers: { 1: 'C', 56: 'synthetic reply' }, assets: [], current: 56, marks: ['1'] } })
  assert.equal(saved.status, 200); draft = saved.data.attempt
  assert.equal((await api(`/api/exams/attempts/${draft.id}`, { method: 'PUT', token: alice.token, body: { baseRevision: 1, answers: { 1: 'D' }, assets: [] } })).status, 409)
  assert.equal((await api(`/api/exams/attempts/${draft.id}`, { token: bob.token })).status, 404)
  assert.equal((await api('/api/exams/attempts', { token: bob.token })).data.items.length, 0)
})
test('submit returns rule grades, pending null and idempotent frozen original', async () => {
  const body = { baseRevision: draft.revision, answers: draft.answers, assets: [], score: 150 }
  const submitted = await api(`/api/exams/attempts/${draft.id}/submit`, { method: 'POST', token: alice.token, body })
  assert.equal(submitted.status, 200); frozen = submitted.data.attempt
  assert.equal(frozen.report.rows[0].points, 2)
  assert.equal(frozen.report.total, null); assert.equal(frozen.report.rows[55].points, null)
  assert.equal((await api(`/api/exams/attempts/${draft.id}/submit`, { method: 'POST', token: alice.token, body })).data.attempt.submittedAt, frozen.submittedAt)
  assert.equal((await api(`/api/exams/attempts/${draft.id}/submit`, { method: 'POST', token: alice.token, body: { ...body, answers: { 1: 'D' } } })).status, 409)
  assert.equal((await api(`/api/exams/attempts/${draft.id}`, { method: 'PUT', token: alice.token, body })).status, 409)
})
test('cross-origin mutation refused; normal user cannot review score as admin', async () => {
  assert.equal((await api(`/api/exams/attempts/${frozen.id}/review`, { method: 'POST', token: alice.token, body: { number: 1, reason: 'synthetic appeal reason' }, headers: { Origin: 'https://evil.example' } })).status, 403)
  assert.equal((await api(`/api/admin/exam-grading/attempts/${frozen.id}/review`, { method: 'POST', token: alice.token, body: { number: 1, points: 2, reason: 'spoof score' } })).status, 401)
})
test('manual review generates new version; appeal retains valid grade and audit records', async () => {
  let a = (await api(`/api/admin/exam-grading/attempts/${frozen.id}`, { admin: true })).data.attempt
  const body = { number: 56, points: 1, baseReportVersion: a.report.version, reason: '隔离测试复核部分分，保留原答案不修改' }
  const reviewed = await api(`/api/admin/exam-grading/attempts/${frozen.id}/review`, { method: 'POST', admin: true, body })
  assert.equal(reviewed.status, 200); a = reviewed.data.item
  assert.equal(a.report.rows[55].source, 'human'); assert.equal(a.report.rows[55].points, 1)
  assert.equal((await api(`/api/admin/exam-grading/attempts/${frozen.id}/review`, { method: 'POST', admin: true, body })).status, 409)
  const appealed = await api(`/api/exams/attempts/${frozen.id}/review`, { method: 'POST', token: alice.token, body: { number: 56, reason: '隔离合成样本请求核对扣分原因' } })
  assert.equal(appealed.data.attempt.report.rows[55].points, 1)
  assert.equal(appealed.data.attempt.answers[56].text, 'synthetic reply')
  const audit = (await api('/api/admin/audit?limit=100', { admin: true })).data.items
  assert.ok(audit.some(e => e.action === 'exam.attempt.review'))
  assert.ok(audit.some(e => e.action === 'exam.profile.publish'))
})
test('same DATA_DIR restart and fresh API client preserve authority/report/cross-account isolation', async () => {
  const before = (await api(`/api/exams/attempts/${frozen.id}`, { token: alice.token })).data.attempt
  await stop(); await boot()
  const after = (await api(`/api/exams/attempts/${frozen.id}`, { token: alice.token })).data.attempt
  assert.deepEqual(after.answers, before.answers); assert.deepEqual(after.report, before.report)
  assert.equal((await api(`/api/exams/attempts/${frozen.id}`, { token: bob.token })).status, 404)
  assert.equal((await api('/api/exams/attempts', { token: alice.token })).data.items[0].id, frozen.id)
})
