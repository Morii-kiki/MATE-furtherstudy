// Read-only product audit: all mutations target disposable data/browser profiles.
// Does not repair product code or contact an external AI provider.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import vm from 'node:vm'
import ts from 'typescript'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..')
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-audit-20260917-'))
const results = { temporary, findings: {}, routes: [] }
process.env.DATA_DIR = path.join(temporary, 'unit-data')
process.env.MATE_AI_CONFIG_MASTER_KEY = 'audit-only-master-key-never-use-in-production'
const providers = await import('../server/aiProviderStore.mjs')
const originalFetch = globalThis.fetch
let finishFetch
let fetchStarted
const started = new Promise(resolve => { fetchStarted = resolve })
globalThis.fetch = async () => { fetchStarted(); return new Promise(resolve => { finishFetch = resolve }) }
try {
  const saved = providers.saveAiProvider({ input: { name: 'audit-only', baseURL: 'https://1.1.1.1/v1', apiKey: 'audit-dummy-not-a-real-key', model: 'audit', enabled: true }, actor: 'audit' })
  const testing = providers.testAiProvider({ id: saved.item.id })
  await started
  providers.setAiProviderEnabled({ id: saved.item.id, enabled: false, actor: 'audit' })
  const during = providers.listAiProviders()[0].enabled
  finishFetch(new Response('{}', { status: 200 }))
  await testing
  results.findings.providerLostUpdate = { duringTestEnabled: during, afterTestEnabled: providers.listAiProviders()[0].enabled }
} finally { globalThis.fetch = originalFetch }

const { callUserAiGateway } = await import('../server/aiUserGateway.mjs')
const image = 'data:image/png;base64,iVBORw0KGgo='
try {
  await callUserAiGateway({ baseURL: 'https://1.1.1.1/v1', apiKey: 'audit', model: 'audit', messages: [{ role: 'user', text: 'first', images: [image, image] }, { role: 'assistant', text: 'reply' }, { role: 'user', text: 'second', images: [image, image] }] }, { systemPrompt: 'audit', destinationGuard: async () => {}, fetchImpl: async () => { throw new Error('Unexpected upstream request') } })
  results.findings.multiImage = { rejected: false }
} catch (error) { results.findings.multiImage = { rejected: true, code: error.code, status: error.status, message: error.message } }

// Exercise the real TypeScript mapping with an in-memory table, without user IndexedDB.
let capturedWrongQuestion
const wrongExports = {}
const wrongSource = ts.transpileModule(fs.readFileSync(path.join(root, 'src/utils/wrongbook.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
vm.runInNewContext(wrongSource, { exports: wrongExports, require: () => ({ db: { wrongQuestions: { toArray: async () => [], add: async row => { capturedWrongQuestion = row; return 1 } } } }) })
await wrongExports.recordWrongAnswer({ id: 'audit-image-question', subject: 'math', type: 'single', question: 'Image-backed formula', answer: 'A', questionImageUrl: '/question-assets/audit.webp', answerImageUrl: '/question-assets/audit-answer.webp' }, 'B')
results.findings.wrongBookImage = { sourceHadQuestionAndAnswerImage: true, storedQuestionImage: Boolean(capturedWrongQuestion.questionImageUrl), storedAnswerImage: Boolean(capturedWrongQuestion.answerImageUrl) }
const questions = await import('../server/questionBankStore.mjs')
const draftInput = { id: 'audit-draft', subject: 'english', type: 'single', question: 'Audit draft question', options: ['A', 'B'], answer: 'A', analysis: 'Audit only', source: 'simulation' }
questions.saveQuestionDraft({ id: draftInput.id, input: draftInput, actor: 'audit', create: true })
const staleDraft = questions.getQuestion(draftInput.id)
questions.saveQuestionDraft({ id: draftInput.id, input: { ...staleDraft, answer: 'B' }, actor: 'editor-one' })
const staleSave = questions.saveQuestionDraft({ id: draftInput.id, input: { ...staleDraft, analysis: 'editor-two explanation' }, actor: 'editor-two' })
results.findings.staleQuestionEdit = { accepted: staleSave.ok, expectedLatestAnswer: 'B', actualAnswer: questions.getQuestion(draftInput.id).answer }

const port = await new Promise(resolve => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)) }) })
const origin = `http://127.0.0.1:${port}`
const child = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DATA_DIR: path.join(temporary, 'http-data'), HOST: '127.0.0.1', PORT: String(port), MATE_ADMIN_BOOTSTRAP_USERNAME: 'auditadmin', MATE_ADMIN_BOOTSTRAP_PASSWORD: 'Audit-Only-Password-123', ADMIN_COOKIE_SECURE: 'false' } })
let stderr = ''
child.stderr.on('data', data => { stderr += data })
const exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })))
let browser
const api = async (url, method = 'GET', body, token, extra = {}) => {
  const response = await fetch(origin + url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) })
  return { status: response.status, body: await response.json() }
}
const dbRows = async (page, table, rows) => page.evaluate(({ table, rows }) => new Promise((resolve, reject) => {
  const opening = indexedDB.open('mate-lec')
  opening.onerror = () => reject(opening.error.message)
  opening.onsuccess = () => {
    const db = opening.result
    const tx = db.transaction(table, rows ? 'readwrite' : 'readonly')
    let result
    if (rows) { for (const row of rows) tx.objectStore(table).put(row) }
    else { const request = tx.objectStore(table).getAll(); request.onsuccess = () => { result = request.result } }
    tx.oncomplete = () => { db.close(); resolve(result || true) }
    tx.onerror = () => { db.close(); reject(tx.error.message) }
  }
}), { table, rows })
try {
  let ready = false
  for (let i = 0; i < 70; i++) { try { await api('/api/admin/auth/status'); ready = true; break } catch { await new Promise(resolve => setTimeout(resolve, 100)) } }
  if (!ready) throw new Error('Isolated server failed: ' + stderr.slice(0, 300))
  const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync)
  browser = await chromium.launch({ executablePath: edge, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
  // Prevent any real AI requests, even if a developer config exists on disk.
  await context.route('**/api/ai/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, official: { ready: false, providers: 0 }, text: 'Audit mock only' }) }))
  await context.route('**/api/grade', route => route.abort())
  const page = await context.newPage()
  let pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  const routes = ['/', '/planner', '/volunteer-goal', '/learning-path', '/practice', '/dictation', '/vocabulary', '/exam', '/ai-teacher', '/wrongbook', '/stats', '/achievements', '/settings', '/login', '/tutorial', '/admin']
  for (const route of routes) {
    pageErrors = []
    await page.goto(origin + route, { waitUntil: 'networkidle' })
    results.routes.push({ route, heading: await page.locator('h1').allTextContents(), errors: [...pageErrors] })
  }
  for (const route of ['/vocabulary', '/ai-teacher', '/login']) {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(origin + route, { waitUntil: 'networkidle' })
    const dimensions = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, main: document.querySelector('main')?.getBoundingClientRect().width, sidebar: document.querySelector('aside')?.getBoundingClientRect().width, newConversationVisible: [...document.querySelectorAll('button')].filter(b => b.textContent.includes('新建对话') && b.getClientRects().length).length }))
    const name = route.slice(1)
    await page.screenshot({ path: path.join(temporary, `${name}-mobile.png`) })
    results.findings[`${name}Mobile`] = dimensions
  }
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto(origin + '/vocabulary', { waitUntil: 'networkidle' })
  await page.getByPlaceholder('搜索英文、中文释义、音标或例句').fill('ability')
  results.findings.vocabularySelection = { search: 'ability', headings: await page.locator('h2').allTextContents() }

  const accountA = (await api('/api/auth/register', 'POST', { username: 'audit-user-a', password: 'Audit-Password-123' })).body
  const accountB = (await api('/api/auth/register', 'POST', { username: 'audit-user-b', password: 'Audit-Password-123' })).body
  await page.evaluate(account => { localStorage.setItem('mate_cloud_token', account.token); localStorage.setItem('mate_cloud_user', account.username); localStorage.setItem('mate_user_ai_key_persistent', 'audit-personal-secret-sentinel') }, accountA)
  await dbRows(page, 'settings', [{ key: 'auditOwnerSentinel', value: 'private-data-of-A' }])
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '退出', exact: true }).click()
  results.findings.logout = { localRowsRetained: (await dbRows(page, 'settings')).some(row => row.key === 'auditOwnerSentinel'), personalKeyRetained: await page.evaluate(() => localStorage.getItem('mate_user_ai_key_persistent') === 'audit-personal-secret-sentinel') }
  await page.goto(origin + '/login', { waitUntil: 'networkidle' })
  await page.locator('#login-username').fill(accountB.username)
  await page.locator('#login-password').fill('Audit-Password-123')
  await page.getByRole('button', { name: '登录', exact: true }).last().click()
  await page.getByRole('button', { name: '退出', exact: true }).waitFor()
  await page.goto(origin + '/vocabulary', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '学习中', exact: true }).click()
  let savedB
  for (let i = 0; i < 25; i++) { savedB = (await api('/api/sync/snapshot', 'GET', undefined, accountB.token)).body.snapshot; if (savedB) break; await new Promise(resolve => setTimeout(resolve, 100)) }
  results.findings.crossAccountUpload = { cloudAccount: accountB.username, containsAccountASentinel: Boolean(savedB?.data.settings?.some(row => row.key === 'auditOwnerSentinel')) }

  const fresh = await context.newPage()
  // Same origin browser storage, deliberately remove only synchronization metadata to model a new-device local copy.
  await fresh.goto(origin + '/vocabulary', { waitUntil: 'networkidle' })
  await fresh.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith('mate_cloud_sync_meta:')) localStorage.removeItem(key) })
  await dbRows(fresh, 'settings', [{ key: 'newDeviceLocalEdit', value: 'not-in-cloud' }])
  await fresh.reload({ waitUntil: 'networkidle' })
  await fresh.getByRole('button', { name: /上传/ }).click()
  await fresh.getByText('请先处理版本冲突', { exact: false }).waitFor()
  results.findings.conflictUpload = await fresh.locator('body').innerText().then(text => text.match(/检测到本机与云端[^\n]+/)?.[0])
  await fresh.getByRole('button', { name: /下载/ }).click()
  await fresh.getByText('本机存在尚未确认的变化', { exact: false }).waitFor()
  results.findings.conflictDownload = await fresh.locator('body').innerText().then(text => text.match(/本机存在尚未确认[^\n]+/)?.[0])
  await fresh.close()

  await page.goto(origin + '/settings', { waitUntil: 'networkidle' })
  const oldQuestion = { id: 7001, subject: 'english', question: 'Existing question A', answer: 'A', wrongCount: 1, reviewCount: 1, correctCount: 1, createdAt: 1, nextReviewAt: 1 }
  await dbRows(page, 'wrongQuestions', [oldQuestion])
  await dbRows(page, 'wrongReviews', [{ id: 7001, wrongQuestionId: 7001, subject: 'english', rating: 'good', reviewedAt: 1 }])
  await page.locator('input[type=file][accept=".json"]').setInputFiles({ name: 'audit-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ schemaVersion: 5, data: { wrongQuestions: [{ ...oldQuestion, question: 'Imported unrelated question B' }] } })) })
  await page.getByText('导入成功，正在刷新…').waitFor()
  results.findings.backupCollision = { question: (await dbRows(page, 'wrongQuestions')).find(row => row.id === 7001).question, oldReviewStillAttached: (await dbRows(page, 'wrongReviews')).some(row => row.wrongQuestionId === 7001) }

  await context.route('**/api/auth/me', route => route.abort())
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('link', { name: /登录云存档/ }).waitFor()
  results.findings.transientOfflineLogout = { tokenCleared: await page.evaluate(() => localStorage.getItem('mate_cloud_token') === null) }
  const sameIpFailures = []
  for (let i = 0; i < 6; i++) sameIpFailures.push((await api('/api/admin/auth/login', 'POST', { username: 'auditadmin', password: 'incorrect-audit-password' }, undefined, { 'X-Forwarded-For': '203.0.113.91, 198.51.100.8', 'X-Forwarded-Proto': 'https' })).status)
  const changedForwardedIp = (await api('/api/admin/auth/login', 'POST', { username: 'auditadmin', password: 'incorrect-audit-password' }, undefined, { 'X-Forwarded-For': '203.0.113.92, 198.51.100.8', 'X-Forwarded-Proto': 'https' })).status
  results.findings.adminRateLimitBypass = { sameIpFailures, changedForwardedIp }

  // Every simulated proxy request uses a different forwarded IP; TCP peer remains the proxy.
  const statuses = []
  for (let i = 0; i < 21; i++) statuses.push((await api('/api/auth/login', 'POST', { username: 'nonexistent-audit-user', password: 'wrong' }, undefined, { 'X-Forwarded-For': `203.0.113.${i + 1}` })).status)
  results.findings.proxyRateLimit = { distinctForwardedIps: 21, statuses }
  await browser.close(); browser = null
  // Last probe: malformed Host must never kill a server. Only disposable process is targeted.
  await new Promise(resolve => { const request = http.request({ host: '127.0.0.1', port, path: '/', headers: { Host: '[' }, timeout: 2000 }, response => { response.resume(); response.on('end', resolve) }); request.on('error', resolve); request.on('timeout', () => { request.destroy(); resolve() }); request.end() })
  results.findings.malformedHost = await Promise.race([exited, new Promise(resolve => setTimeout(() => resolve({ stillRunning: true }), 500))])
} catch (error) { results.error = { message: error.message, stack: error.stack }; process.exitCode = 1 }
finally {
  if (browser) await browser.close()
  if (child.exitCode === null && child.signalCode === null) child.kill()
  await exited
  results.serverErrorExcerpt = stderr.slice(-1200)
  fs.writeFileSync(path.join(temporary, 'results.json'), JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results, null, 2))
}
