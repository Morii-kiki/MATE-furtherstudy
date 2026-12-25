import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import vm from 'node:vm'
import ts from 'typescript'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-fixes-test-'))
process.env.DATA_DIR = path.join(temp, 'unit')
process.env.MATE_AI_CONFIG_MASTER_KEY = 'isolated-test-master-key-never-use-in-production'
const providers = await import('../server/aiProviderStore.mjs')
let finish, started
const pending = new Promise(resolve => { started = resolve })
const originalFetch = globalThis.fetch
globalThis.fetch = async () => { started(); return new Promise(resolve => { finish = resolve }) }
try {
  const provider = providers.saveAiProvider({ input: { name: 'test', baseURL: 'https://1.1.1.1/v1', apiKey: 'test-key', model: 'test' }, actor: 'test' })
  const testing = providers.testAiProvider({ id: provider.item.id })
  await pending
  providers.setAiProviderEnabled({ id: provider.item.id, enabled: false, actor: 'test' })
  finish(new Response('{}', { status: 200 }))
  await testing
  assert.equal(providers.listAiProviders()[0].enabled, false)
} finally { globalThis.fetch = originalFetch }
const bank = await import('../server/questionBankStore.mjs')
bank.saveQuestionDraft({ id: 'test-draft', input: { subject: 'english', type: 'single', question: 'test', options: ['a', 'b'], answer: 'A' }, actor: 'test', create: true })
const original = bank.getQuestion('test-draft')
assert.equal(bank.saveQuestionDraft({ id: original.id, input: { ...original, answer: 'B' }, actor: 'one' }).ok, true)
assert.equal(bank.saveQuestionDraft({ id: original.id, input: { ...original, analysis: 'stale' }, actor: 'two' }).code, 'QUESTION_VERSION_CONFLICT')
assert.equal(bank.getQuestion(original.id).answer, 'B')
const compile = file => ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
let stored
const wrong = {}
vm.runInNewContext(compile('src/utils/wrongbook.ts'), { exports: wrong, require: () => ({ db: { wrongQuestions: { toArray: async () => [], add: async row => { stored = row; return 1 } } } }) })
await wrong.recordWrongAnswer({ id: 'q', subject: 'math', question: 'q', answer: 'A', questionImageUrl: '/q.webp', answerImageUrl: '/a.webp' }, 'B')
assert.equal(stored.questionImageUrl, '/q.webp'); assert.equal(stored.answerImageUrl, '/a.webp')

const port = await new Promise(resolve => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)) }) })
const origin = `http://127.0.0.1:${port}`
const child = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DATA_DIR: path.join(temp, 'http'), HOST: '127.0.0.1', PORT: String(port), MATE_ADMIN_BOOTSTRAP_USERNAME: 'testadmin', MATE_ADMIN_BOOTSTRAP_PASSWORD: 'Test-Admin-12345', ADMIN_COOKIE_SECURE: 'false' } })
const exited = new Promise(resolve => child.once('exit', resolve))
let stderr = ''; child.stderr.on('data', data => { stderr += data })
let browser
const api = async (url, token, body, headers = {}, method) => {
  const res = await fetch(origin + url, { method: method || (body ? 'POST' : 'GET'), headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, data: await res.json() }
}
const waitFor = async (fn, label) => { for (let i = 0; i < 80; i++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 100)) } throw new Error(`Timed out: ${label}`) }
const rows = (page, table, values) => page.evaluate(({ table, values }) => new Promise((resolve, reject) => {
  const username = localStorage.getItem('mate_cloud_user')
  const open = indexedDB.open(username ? `mate-account:${encodeURIComponent(username)}` : 'mate-guest-v2')
  open.onerror = () => reject(open.error)
  open.onsuccess = () => {
    const database = open.result; const tx = database.transaction(table, values ? 'readwrite' : 'readonly'); let result
    if (values) values.forEach(value => tx.objectStore(table).put(value))
    else { const get = tx.objectStore(table).getAll(); get.onsuccess = () => { result = get.result } }
    tx.oncomplete = () => { database.close(); resolve(result || true) }; tx.onerror = () => reject(tx.error)
  }
}), { table, values })
try {
  await waitFor(async () => { try { return (await api('/api/admin/auth/status')).status === 200 } catch { return false } }, 'server')
  const a = (await api('/api/auth/register', null, { username: 'fix-user-a', password: 'Test-Password-123' })).data
  const b = (await api('/api/auth/register', null, { username: 'fix-user-b', password: 'Test-Password-123' })).data
  const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync)
  browser = await chromium.launch({ executablePath: edge, headless: true })
  const errors = []
  const device = async account => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
    await context.route('**/api/ai/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, officialAvailable: false, userGatewayAvailable: true, text: 'mock reply' }) }))
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => dialog.accept())
    await page.goto(origin + '/login'); await page.locator('#login-username').waitFor()
    if (account) {
      const session = (await api('/api/auth/login', null, { username: account.username, password: 'Test-Password-123' })).data
      await page.evaluate(value => { localStorage.setItem('mate_cloud_token', value.token); localStorage.setItem('mate_cloud_user', value.username) }, session)
      await page.goto(origin + '/vocabulary'); await page.getByRole('heading', { name: '单词表', exact: true }).waitFor()
    }
    return { context, page }
  }
  const first = await device(a)
  await first.page.getByRole('button', { name: '学习中', exact: true }).click()
  await waitFor(async () => (await api('/api/sync/snapshot', a.token)).data.snapshot?.data.settings.some(r => r.key === 'vocabularyLibraryProgress'), 'automatic save')
  const second = await device(a)
  assert.ok((await rows(second.page, 'settings')).some(r => r.key === 'vocabularyLibraryProgress'))
  // A different browser receives complete account data, not a browser-local identity.
  await rows(first.page, 'settings', [{ key: 'owner-a', value: 'private-a' }])
  await first.page.goto(origin + '/settings'); await first.page.getByRole('button', { name: '检查保存状态' }).click()
  await waitFor(async () => (await api('/api/sync/snapshot', a.token)).data.snapshot.data.settings.some(r => r.key === 'owner-a'), 'A sentinel')
  await first.page.getByRole('button', { name: '退出', exact: true }).click()
  await first.page.locator('#login-username').waitFor()
  await first.page.locator('#login-username').fill(b.username); await first.page.locator('#login-password').fill('Test-Password-123')
  await first.page.getByRole('button', { name: '登录', exact: true }).last().click()
  await first.page.getByRole('button', { name: '退出', exact: true }).waitFor()
  assert.equal((await rows(first.page, 'settings')).some(r => r.key === 'owner-a'), false)
  assert.equal((await api('/api/sync/snapshot', b.token)).data.snapshot.data.settings.some(r => r.key === 'owner-a'), false)

  // Two independently changed devices must not silently overwrite each other.
  await second.page.goto(origin + '/settings')
  await rows(second.page, 'settings', [{ key: 'local-branch', value: 'keep-me' }])
  const remote = (await api('/api/sync/snapshot', a.token)).data.snapshot
  remote.data.settings.push({ key: 'remote-branch', value: 'keep-me-too' })
  assert.equal((await api('/api/sync/snapshot', a.token, { schemaVersion: 7, baseRevision: remote.revision, clientMutationId: 'external-change-123', data: remote.data }, { 'If-Match': remote.etag }, 'PUT')).status, 201)
  await second.page.getByRole('button', { name: '检查保存状态' }).click()
  await second.page.locator('#cloud [role=status]').filter({ hasText: '两个设备有不同修改' }).waitFor()
  await second.page.getByRole('button', { name: '比较与恢复存档' }).click()
  await second.page.getByRole('button', { name: '使用服务器版本', exact: true }).click()
  await waitFor(async () => !(await rows(second.page, 'settings')).some(r => r.key === 'local-branch'), 'resolve remote')
  assert.ok((await api('/api/sync/recovery', a.token)).data.item.length >= 2)

  // Offline is not logout, and queued local changes save after reconnect.
  await second.context.route('**/api/auth/me', route => route.abort())
  await second.context.route('**/api/sync/**', route => route.abort())
  await second.page.reload(); await second.page.getByRole('heading', { name: '设置', exact: true }).waitFor()
  assert.ok(await second.page.evaluate(() => localStorage.getItem('mate_cloud_token')))
  await rows(second.page, 'settings', [{ key: 'offline-work', value: 'recover' }])
  await second.context.unroute('**/api/sync/**'); await second.context.unroute('**/api/auth/me')
  await second.page.getByRole('button', { name: '检查保存状态' }).click()
  await waitFor(async () => (await api('/api/sync/snapshot', a.token)).data.snapshot.data.settings.some(r => r.key === 'offline-work'), 'offline recovery')

  // Partial/colliding imports must not be accepted as a merge.
  await second.page.locator('input[type=file][accept=".json"]').setInputFiles({ name: 'collision.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ schemaVersion: 5, data: { wrongQuestions: [{ id: 1, question: 'different' }] } })) })
  await second.page.getByText('导入失败：', { exact: false }).waitFor()
  const oldQuestion = { id: 7001, subject: 'english', question: 'Old question', answer: 'A', wrongCount: 1, correctCount: 0, reviewCount: 1, nextReviewAt: 1, createdAt: 1 }
  await rows(second.page, 'wrongQuestions', [oldQuestion])
  await rows(second.page, 'wrongReviews', [{ id: 7001, wrongQuestionId: 7001, subject: 'english', rating: 'again', reviewedAt: 1 }])
  const full = (await api('/api/sync/snapshot', a.token)).data.snapshot.data
  full.wrongQuestions = [{ ...oldQuestion, question: 'Restored different question' }]; full.wrongReviews = []
  await second.page.locator('input[type=file][accept=".json"]').setInputFiles({ name: 'full.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ schemaVersion: 6, data: full })) })
  await second.page.getByText('完整恢复成功', { exact: false }).waitFor()
  assert.equal((await rows(second.page, 'wrongReviews')).length, 0)
  assert.equal((await rows(second.page, 'wrongQuestions'))[0].question, 'Restored different question')
  await second.page.goto(origin + '/vocabulary')
  await second.page.getByPlaceholder('搜索英文、中文释义、音标或例句').fill('ability')
  assert.equal(await second.page.getByRole('heading', { name: 'abandon', exact: true }).count(), 0)
  for (const route of ['/vocabulary', '/login', '/ai-teacher']) {
    await second.page.setViewportSize({ width: 390, height: 844 }); await second.page.goto(origin + route)
    // Startup waits for account sync before mounting the shared shell.
    if (route === '/vocabulary') await second.page.getByRole('heading', { name: '单词表', exact: true }).waitFor()
    if (route === '/login') await second.page.locator('#login-username').waitFor()
    if (route === '/ai-teacher') await second.page.getByRole('button', { name: '+ 新建对话', exact: true }).last().waitFor({ state: 'visible' })
    await second.page.getByRole('button', { name: '打开导航' }).waitFor()
    assert.ok(await second.page.locator('main').first().evaluate(el => el.getBoundingClientRect().width >= 380))
    if (route === '/ai-teacher') assert.ok(await second.page.getByRole('button', { name: '+ 新建对话', exact: true }).last().isVisible())
    await second.page.screenshot({ path: path.join(temp, route.slice(1) + '.png') })
  }

  // Full submitted answer sheets survive refresh and another device.
  await second.page.setViewportSize({ width: 1440, height: 960 })
  await second.page.goto(origin + '/exam')
  await second.page.getByRole('button', { name: '查看须知并进入考场' }).click()
  await second.page.getByRole('button', { name: /开始考试|进入考场|开始计时/ }).last().click()
  await second.page.getByRole('button', { name: 'B', exact: true }).click()
  await second.page.getByRole('button', { name: '标记复查', exact: true }).click()
  const liveAttempt = (await rows(second.page, 'examAttempts'))[0]
  await rows(second.page, 'examAssets', [{ id: 'test-asset', attemptId: liveAttempt.id, questionNo: 1, role: 'answer-photo', dataUrl: 'data:image/png;base64,aGVsbG8=', mime: 'image/png', updatedAt: Date.now() }])
  await second.page.getByTestId('exam-submit').click()
  await second.page.getByTestId('exam-confirm-submit').click()
  await second.page.getByRole('heading', { name: '自评成绩（非官方成绩）' }).waitFor()
  await second.page.getByLabel('本卷自评总分').fill('100')
  await second.page.getByRole('button', { name: '确认自评并保存成绩' }).click()
  await second.page.getByRole('button', { name: '成绩已保存' }).waitFor()
  await second.page.reload(); await second.page.getByRole('button', { name: /查看答卷/ }).first().click()
  await second.page.getByRole('heading', { name: '自评成绩（非官方成绩）' }).waitFor()
  assert.equal(await second.page.getByLabel('本卷自评总分').inputValue(), '100')
  await second.page.goto(origin + '/settings'); await second.page.getByRole('button', { name: '检查保存状态' }).click()
  await waitFor(async () => (await api('/api/sync/snapshot', a.token)).data.snapshot.data.examAttempts.some(r => r.submittedAt && r.score === 100), 'exam on server')
  const third = await device(a)
  assert.ok((await rows(third.page, 'examAttempts')).some(r => r.submittedAt && r.score === 100))
  assert.equal((await rows(third.page, 'examAttempts'))[0].answers['1'], 'B')
  assert.ok((await rows(third.page, 'examAttempts'))[0].marks.includes('1'))
  assert.equal((await rows(third.page, 'examAssets'))[0].id, 'test-asset')
  const v6 = (await api('/api/sync/snapshot', a.token)).data.snapshot
  assert.equal((await api('/api/sync/snapshot', a.token, { schemaVersion: 5, baseRevision: v6.revision, clientMutationId: 'old-client-test-123', data: {} }, { 'If-Match': v6.etag }, 'PUT')).status, 409)

  // Two turns of two images must send a bounded, valid history rather than fail.
  await third.page.evaluate(() => {
    const scope = ':account:' + encodeURIComponent(localStorage.getItem('mate_cloud_user'))
    localStorage.setItem('mate_user_ai_config' + scope, JSON.stringify({ baseURL: 'https://1.1.1.1/v1', model: 'test' }))
    localStorage.setItem('mate_user_ai_key_persistent' + scope, 'test-key-only')
    localStorage.setItem('mate_ai_preferred_channel' + scope, 'user')
  })
  const aiRequests = []
  await third.context.route('**/api/ai/user-chat', route => { aiRequests.push(route.request().postDataJSON()); return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, text: `mock reply ${aiRequests.length}` }) }) })
  await third.page.goto(origin + '/ai-teacher')
  const png = await third.page.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 10; return canvas.toDataURL('image/png').split(',')[1] })
  for (let turn = 0; turn < 2; turn++) {
    await third.page.locator('input[type=file]').setInputFiles([1,2].map(i => ({ name: `${turn}-${i}.png`, mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })))
    await third.page.locator('textarea').fill(`image question ${turn}`)
    await third.page.getByRole('button', { name: '发送', exact: true }).click()
    await third.page.getByText(`mock reply ${turn+1}`, { exact: true }).waitFor()
  }
  assert.equal(aiRequests.length, 2)
  assert.equal(aiRequests[1].messages.reduce((n,m) => n + (m.images?.length || 0), 0), 3)
  await third.page.goto(origin + '/settings'); await third.page.getByRole('button', { name: '检查保存状态' }).click()
  await waitFor(async () => (await api('/api/sync/snapshot', a.token)).data.snapshot.data.aiMessages.length >= 4, 'AI conversations on server')

  // Real Node validation of proxy attribution and malformed URL.
  const statuses = []
  for (let i = 0; i < 22; i++) statuses.push((await api('/api/auth/login', null, { username: 'nobody', password: 'invalid' }, { 'X-Forwarded-For': `203.0.113.${i+1}` })).status)
  assert.ok(statuses.every(code => code === 401))
  const failed = []
  for (let i = 0; i < 6; i++) failed.push((await api('/api/admin/auth/login', null, { username: 'testadmin', password: 'invalid' }, { 'X-Forwarded-For': `203.0.113.${i+1}, 198.51.100.8`, 'X-Forwarded-Proto': 'https' })).status)
  assert.equal(failed.at(-1), 429)
  const malformed = await new Promise(resolve => { const req = http.request({ host: '127.0.0.1', port, path: '/', headers: { Host: '[' } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)) }); req.end() })
  assert.equal(malformed, 400); assert.equal((await api('/api/admin/auth/status')).status, 200)
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ ok: true, accountIsolation: true, freshDeviceRestore: true, conflictRecoveryOnServer: true, offlineReconnect: true, backupCollisionRejected: true, fullRestoreRelations: true, mobileUsable: true, examAndAttachmentsPersisted: true, aiImageHistoryBounded: true, aiMessagesOnServer: true, oldClientRejected: true, providerRaceProtected: true, questionVersionProtected: true, wrongImagesKept: true, trustedProxyRateLimits: true, invalidHostSurvives: true, evidence: temp }, null, 2))
} finally {
  if (browser) await browser.close()
  child.kill(); await exited
  if (stderr) console.error(stderr.slice(-600))
}
