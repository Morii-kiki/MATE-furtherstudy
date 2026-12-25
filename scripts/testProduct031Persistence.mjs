import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { DATA_TABLES } from '../src/db/snapshot.ts'

const root = path.resolve(import.meta.dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-product031-sync-'))
const port = await new Promise(resolve => { const probe = http.createServer(); probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) }) })
const origin = `http://127.0.0.1:${port}`
const child = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp } })
let logs = '', token = ''
for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-8000) })
const request = async (url, method = 'GET', body, headers = {}) => {
  const response = await fetch(origin + url, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  return { status: response.status, data: await response.json() }
}
try {
  let ready = false
  for (let attempt = 0; attempt < 60; attempt++) {
    try { if ((await request('/api/auth/me')).status === 401) { ready = true; break } } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(ready, `isolated server failed: ${logs}`)
  const publishResponse = await fetch(origin + '/release-info.json')
  assert.equal(publishResponse.status, 200)
  assert.match(publishResponse.headers.get('content-type'), /application\/json/)
  assert.equal(publishResponse.headers.get('cache-control'), 'no-store')
  const publishInfo = await publishResponse.json()
  assert.deepEqual(publishInfo, JSON.parse(fs.readFileSync(path.join(root, 'dist', 'release-info.json'), 'utf8')))
  assert.match(publishInfo.release, /^MATE-\d{8}-\d{3}$/)
  assert.equal(publishInfo.snapshotSchema, 7)
  const registration = await request('/api/auth/register', 'POST', { username: 'product031-sync', password: 'Product031-Isolated-123' })
  assert.equal(registration.status, 200)
  token = registration.data.token
  assert.ok(token)
  const state = (await request('/api/sync/state')).data.state
  const data = Object.fromEntries(DATA_TABLES.map(table => [table, []]))
  const now = Date.now()
  data.settings = [
    { key: 'taskRecurrenceRules:v1', value: JSON.stringify([{ id: 'repeat-one', title: '每日阅读', subject: 'english', type: 'reading', duration: 20,
      startDate: '2026-10-09', frequency: 'daily', weekdays: [1, 2, 3, 4, 5, 6, 0], excludedDates: ['2026-10-10'], state: 'active', createdAt: now, updatedAt: now }]) },
    { key: 'uiMotionPreference', value: 'full' },
  ]
  data.tasks = [{ id: 1, date: '2026-10-09', title: '每日阅读', subject: 'english', type: 'reading', duration: 20,
    status: 'done', createdAt: now, completedAt: now, recurrenceId: 'repeat-one', occurrenceDate: '2026-10-09' }]
  data.examAttempts = [
    { id: 'eng-workspace', attemptId: 'eng-workspace', paperId: 'english-2025', startedAt: now, endsAt: now + 9_000_000, answerSchema: 2,
      paperStructureVersion: 'english-2025-036-v1', legacyChoiceNumbers: [56],
      answers: { 21: 'G', 26: 'O', 61: 'helps you know yourself', 71: 'Typed essay saved to the account, not tied to this browser.' }, marks: ['61'], current: 71,
      questionMap: [{ number: 21, label: '21', section: '七选五', kind: 'seven', options: ['A','B','C','D','E','F','G'], verified: true }, { number: 71, label: '作文', section: '写作', kind: 'writing', verified: true }] },
    { id: 'math-workspace', attemptId: 'math-workspace', paperId: 'math-2025', startedAt: now, endsAt: now + 9_000_000, answerSchema: 2,
      answers: { 16: { text: '连续条件\nf(0-) = f(0+)\n可导条件\nf′(0-) = f′(0+)', hasDrawing: false, hasPhoto: false } }, marks: [], current: 16,
      questionMap: [{ number: 16, label: '16', section: '计算题', kind: 'calculation', verified: true }] },
  ]
  data.examResults = [{ id: 1, attemptId: 'eng-workspace', subject: 'english', title: '2025 英语', score: 100, total: 150,
    durationMinutes: 150, date: '2026-10-09', createdAt: now, scoreSource: 'self' }]
  const put = await request('/api/sync/snapshot', 'PUT', { schemaVersion: 7, baseRevision: state.revision, deviceId: 'product031-device1',
    clientMutationId: 'product031-save', data }, { 'If-Match': state.etag || '*' })
  assert.equal(put.status, 201)
  const saved = (await request('/api/sync/snapshot')).data.snapshot
  assert.equal(saved.schemaVersion, 7)
  assert.deepEqual(saved.data, data, 'new settings, task metadata, full answers and self-score source must survive unchanged')
  const login = await request('/api/auth/login', 'POST', { username: 'product031-sync', password: 'Product031-Isolated-123' })
  assert.equal(login.status, 200)
  token = login.data.token
  assert.deepEqual((await request('/api/sync/snapshot')).data.snapshot.data, data, 'fresh session must restore the same server data')
  const stale = await request('/api/sync/snapshot', 'PUT', { schemaVersion: 7, baseRevision: state.revision, deviceId: 'stale-device',
    clientMutationId: 'product031-stale', data: Object.fromEntries(DATA_TABLES.map(table => [table, []])) }, { 'If-Match': state.etag || '*' })
  assert.equal(stale.status, 412)
  assert.deepEqual((await request('/api/sync/snapshot')).data.snapshot.data, data)
  console.log(JSON.stringify({ ok: true, schema: 7, newRowsPreserved: true, freshSessionRestored: true, staleWriteProtected: true, isolatedData: true }))
} finally {
  child.kill()
  await Promise.race([new Promise(resolve => child.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 3000))])
  const target = path.resolve(temp)
  assert.ok(target.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(target).startsWith('mate-product031-sync-'), 'unsafe cleanup target')
  fs.rmSync(target, { recursive: true, force: true })
}
