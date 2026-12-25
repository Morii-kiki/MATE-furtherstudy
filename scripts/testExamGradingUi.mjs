import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..'), output = process.env.EXAM_GRADING_OUTPUT_DIR ? path.resolve(process.env.EXAM_GRADING_OUTPUT_DIR) : path.join(root, 'design', 'exam-grading-034')
fs.mkdirSync(output, { recursive: true })
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync)
assert.ok(executablePath, 'Edge executable required for isolated UI test')
const child = spawn(process.execPath, ['scripts/previewExamGrading034.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
let origin, temporary, logs = '', browser
const errors = [], legacyGradeCalls = [], checks = []
for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => {
  logs = (logs + chunk).slice(-10000)
  origin = logs.match(/DISPOSABLE_GRADING_QA_URL=(http:\/\/127\.0\.0\.1:\d+)/)?.[1] || origin
  temporary = logs.match(/DISPOSABLE_GRADING_DATA_DIR=([^\r\n]+)/)?.[1] || temporary
})
const until = async (fn, label) => { for (let i = 0; i < 200; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 100)) } throw new Error(`Timed out: ${label}; ${logs.slice(-1000)}`) }
const check = async (name, fn) => { await fn(); checks.push(name); console.log(`PASS ${name}`) }
const getJson = async (pathname, token) => {
  const response = await fetch(origin + pathname, { headers: { Authorization: `Bearer ${token}` } }); assert.ok(response.ok)
  return response.json()
}
const track = page => { page.on('pageerror', e => errors.push(e.message)); page.on('request', request => { if (request.url().endsWith('/api/grade')) legacyGradeCalls.push(request.url()) }) }
const login = async page => {
  await page.goto(origin + '/login', { waitUntil: 'networkidle' })
  await page.getByLabel('用户名', { exact: true }).fill('gradingqa-user'); await page.getByLabel('密码', { exact: true }).fill('Synthetic-034-User-Only')
  await page.getByRole('button', { name: '登录', exact: true }).last().click()
  await page.getByRole('heading', { name: '今日学习', exact: true }).waitFor()
  await page.goto(origin + '/exam', { waitUntil: 'networkidle' })
}
const select = (page, n) => page.getByTestId(`exam-question-${n}`).click()
const start = async (page, subject = 'english') => {
  await page.getByRole('button', { name: subject === 'math' ? '高等数学' : '英语', exact: true }).click()
  await page.getByRole('button', { name: '查看须知并进入考场', exact: true }).click()
  await page.getByTestId('exam-server-mode').check()
  await page.getByTestId('exam-start').click()
  await page.getByTestId('exam-workspace').waitFor()
}
const submit = async page => { await page.getByTestId('exam-submit').click(); await page.getByTestId('exam-confirm-submit').click() }
const saved = page => page.getByTestId('exam-save-status').filter({ hasText: '服务器已确认保存答卷' }).waitFor()
const screenshot = async (page, name) => { await page.getByTestId('exam-answer-pane').locator('div.overflow-y-auto').first().evaluate(el => { el.scrollTop = 0 }); await page.screenshot({ path: path.join(output, name), fullPage: true }) }
const adminScreenshot = async (page, name) => { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: path.join(output, name), fullPage: true }) }
try {
  await until(async () => { if (!origin) return false; try { return (await fetch(origin + '/api/exams/catalog')).ok } catch { return false } }, 'service startup')
  browser = await chromium.launch({ executablePath, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }), page = await context.newPage(); track(page)
  await check('guest cannot start server grading; no horizontal overflow in briefing', async () => {
    await page.goto(origin + '/exam', { waitUntil: 'networkidle' }); await page.getByRole('button', { name: '查看须知并进入考场', exact: true }).click()
    assert.equal(await page.getByTestId('exam-server-mode').isDisabled(), true)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  })
  await login(page)
  let token, englishId, text = 'Synthetic short answer for UI verification.'
  await check('English option, short answer, translation and essay save to server', async () => {
    await start(page)
    await page.getByTestId('exam-answer-editor').getByRole('button', { name: 'C', exact: true }).click()
    for (const [n, value] of [[56, text], [61, 'A synthetic translation answer.'], [71, 'This synthetic essay tests typed answer preservation, not actual scoring accuracy.']]) { await select(page, n); await page.getByTestId('exam-answer-input').fill(value) }
    await saved(page)
    token = await page.evaluate(() => localStorage.getItem('mate_cloud_token'))
    englishId = (await getJson('/api/exams/attempts', token)).items[0].id
    const a = (await getJson(`/api/exams/attempts/${englishId}`, token)).attempt
    assert.equal(a.answers[1].choice, 'C'); assert.equal(a.answers[56].text, text); assert.ok(a.answers[71].text.includes('synthetic essay')); assert.equal(a.report, null)
  })
  await check('an old server ACK cannot mark a newer local answer saved', async () => {
    const pattern = '**/api/exams/attempts/' + englishId
    let release, count = 0
    const gate = new Promise(resolve => { release = resolve })
    await page.route(pattern, async route => {
      if (route.request().method() !== 'PUT') return route.continue()
      const response = await route.fetch()
      if (++count === 1) await gate
      await route.fulfill({ response })
    })
    try {
      const input = page.getByTestId('exam-answer-input'), original = await input.inputValue()
      await input.fill('Synthetic delayed draft.')
      await until(() => count === 1, 'delayed draft')
      await input.fill(original)
      release()
      await page.waitForTimeout(240)
      assert.doesNotMatch(await page.getByTestId('exam-save-status').innerText(), /服务器已确认保存答卷/)
      await saved(page)
      assert.ok(count >= 2)
      assert.equal((await getJson('/api/exams/attempts/' + englishId, token)).attempt.answers[71].text, original)
    } finally { release(); await page.unroute(pattern) }
  })
  await check('offline submit retains typed answer and never claims server acceptance', async () => {
    await context.setOffline(true)
    await submit(page)
    await page.getByRole('alert').filter({ hasText: '服务器尚未确认交卷' }).waitFor()
    assert.equal(await page.getByTestId('exam-grading-report').count(), 0)
    assert.equal(await page.getByTestId('exam-answer-input').inputValue(), 'This synthetic essay tests typed answer preservation, not actual scoring accuracy.')
    await context.setOffline(false)
    let release
    const accepted = new Promise(resolve => { release = resolve })
    await page.route('**/api/exams/attempts/*/submit', async route => { await accepted; await route.continue() })
    await page.getByTestId('exam-confirm-submit').click()
    await until(async () => page.getByTestId('exam-confirm-submit').isDisabled(), 'submit freeze')
    assert.equal(await page.getByTestId('exam-answer-input').evaluate(el => el.matches(':disabled')), true)
    await page.keyboard.press('Escape')
    assert.equal(await page.getByTestId('exam-confirm-submit').count(), 1)
    release()
    await page.getByTestId('exam-grading-report').waitFor()
    await page.unroute('**/api/exams/attempts/*/submit')
  })
  await check('rule score and provisional Agent evidence appear; pending is not zero; no legacy grade calls', async () => {
    await until(async () => (await getJson(`/api/exams/attempts/${englishId}`, token)).attempt.report.aiPoints === 3, 'synthetic scoring')
    await page.getByRole('button', { name: '刷新服务器报告', exact: true }).click()
    await select(page, 56)
    await page.getByTestId('exam-current-grade').filter({ hasText: 'AI 参考暂评' }).waitFor()
    assert.equal(await page.getByTestId('exam-answer-input').evaluate(el => el.matches(':disabled')), true)
    const a = (await getJson(`/api/exams/attempts/${englishId}`, token)).attempt
    assert.equal(a.report.rows[0].points, 2); assert.equal(a.report.total, null); assert.ok(a.report.pendingMax > 0)
    assert.equal(a.report.rows[55].criteria[0].evidence[0].quote, text)
    assert.equal(legacyGradeCalls.length, 0)
    await screenshot(page, 'english-report-desktop.png')
  })
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }), restored = await other.newPage(); track(restored)
  await check('fresh browser context restores server original and grading report without old cache', async () => {
    await login(restored)
    await restored.getByTestId('exam-server-history').getByRole('button').first().click()
    await restored.getByTestId('exam-grading-report').waitFor(); await select(restored, 56)
    assert.equal(await restored.getByTestId('exam-answer-input').inputValue(), text)
    assert.equal(await restored.getByTestId('exam-answer-input').evaluate(el => el.matches(':disabled')), true)
  })
  const admin = await context.newPage(); track(admin)
  await check('backend edits scoring draft and keeps published frozen version', async () => {
    await admin.goto(origin + '/admin/exam-grading', { waitUntil: 'networkidle' })
    await admin.getByLabel('管理员账号').fill('gradingqa'); await admin.getByLabel('密码', { exact: true }).fill('Synthetic-034-Admin-Only')
    await admin.getByRole('button', { name: /进入管理后台|登录管理后台|登录后台|登录/ }).click()
    await admin.getByTestId('admin-exam-grading').waitFor()
    await admin.getByRole('button', { name: '56', exact: true }).click()
    await admin.getByLabel('评分项1名称', { exact: true }).fill('合成编辑回归')
    await admin.getByRole('button', { name: '保存草稿', exact: true }).click()
    await admin.getByRole('status').filter({ hasText: '评分草稿已保存' }).waitFor()
    assert.equal((await getJson(`/api/exams/attempts/${englishId}`, token)).attempt.profile.version, 2)
    await adminScreenshot(admin, 'admin-profile-desktop.png')
  })
  await check('authorized backend review creates new report, student keeps raw answer and sees human source', async () => {
    await admin.getByRole('button', { name: '答卷与异常复核', exact: true }).click()
    await admin.getByRole('button', { name: /gradingqa-user · 2025/ }).first().click()
    await admin.getByLabel('复核题号').selectOption('56')
    await admin.getByLabel('复核后题分').fill('1.5'); await admin.getByLabel('裁分依据').fill('隔离合成样本复核，给部分分并保留原答案。')
    await admin.getByRole('button', { name: '确认复核并生成新报告', exact: true }).click()
    await admin.getByRole('status').filter({ hasText: '复核已保存' }).waitFor()
    await admin.getByTestId('admin-exam-report-history').locator('summary').click()
    assert.ok((await admin.getByTestId('admin-exam-report-history').innerText()).includes('授权管理员复核'))
    await restored.getByRole('button', { name: '刷新服务器报告', exact: true }).click()
    await restored.getByTestId('exam-current-grade').filter({ hasText: '授权管理员复核' }).waitFor()
    assert.equal(await restored.getByTestId('exam-answer-input').inputValue(), text)
    await adminScreenshot(admin, 'admin-review-desktop.png')
  })
  await check('backend review remains usable without horizontal overflow at 390px', async () => {
    await admin.setViewportSize({ width: 390, height: 844 })
    assert.equal(await admin.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    await adminScreenshot(admin, 'admin-review-390.png')
    await admin.setViewportSize({ width: 1440, height: 900 })
  })
  await check('Math typed fill and steps use rubric Agent, preserve process evidence', async () => {
    await page.getByRole('button', { name: '返回真题库', exact: true }).click()
    await start(page, 'math')
    await page.getByTestId('exam-answer-editor').getByRole('button', { name: 'B', exact: true }).click()
    await select(page, 6); await page.getByTestId('exam-answer-input').fill('synthetic fill')
    await select(page, 16); await page.getByTestId('exam-answer-input').fill('Use a synthetic alternative solution method.')
    await saved(page); await submit(page); await page.getByTestId('exam-grading-report').waitFor()
    const id = (await getJson('/api/exams/attempts', token)).items[0].id
    await until(async () => (await getJson(`/api/exams/attempts/${id}`, token)).attempt.report.aiPoints === 2, 'math scoring')
    await page.getByRole('button', { name: '刷新服务器报告', exact: true }).click()
    const a = (await getJson(`/api/exams/attempts/${id}`, token)).attempt
    assert.equal(a.answers[16].steps[0], 'Use a synthetic alternative solution method.')
    assert.equal(a.report.rows[15].criteria[0].evidence[0].type, 'step')
    await screenshot(page, 'math-report-desktop.png')
  })
  await check('390px and 320px reports have usable scrolling and no horizontal overflow', async () => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      assert.equal(await page.getByTestId('exam-answer-pane').evaluate(el => el.scrollWidth > el.clientWidth), false)
      await screenshot(page, `math-report-${width}.png`)
    }
  })
  await check('conflicting remote draft restores authority and exposes unsaved local recovery copy', async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('button', { name: '返回真题库', exact: true }).click()
    await start(page)
    await select(page, 56); await page.getByTestId('exam-answer-input').fill('saved draft baseline')
    await saved(page)
    const id = (await getJson('/api/exams/attempts', token)).items[0].id
    const before = (await getJson(`/api/exams/attempts/${id}`, token)).attempt
    await context.setOffline(true)
    await page.getByTestId('exam-answer-input').fill('unsaved local conflict copy')
    await page.getByTestId('exam-save-status').filter({ hasText: '服务器尚未确认此答卷版本' }).waitFor()
    const changed = await fetch(`${origin}/api/exams/attempts/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRevision: before.revision, answers: { 56: 'new remote authoritative draft' }, assets: [] }) })
    assert.ok(changed.ok)
    await context.setOffline(false)
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: '保存并退出', exact: true }).click()
    await page.getByTestId('exam-server-history').getByRole('button').filter({ hasText: '继续考试' }).click()
    await select(page, 56)
    assert.equal(await page.getByTestId('exam-answer-input').inputValue(), 'new remote authoritative draft')
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: '保存并退出', exact: true }).click()
    await page.getByTestId('exam-unfinished-list').locator('summary').click()
    await page.getByTestId('exam-unfinished-list').getByRole('button').filter({ hasText: '冲突恢复副本' }).first().click()
    await select(page, 56)
    assert.equal(await page.getByTestId('exam-answer-input').inputValue(), 'unsaved local conflict copy')
    assert.equal(await page.getByTestId('exam-grading-report').count(), 0)
    assert.equal((await getJson(`/api/exams/attempts/${id}`, token)).attempt.answers[56].text, 'new remote authoritative draft')
  })
  await check('no browser runtime errors or tutoring score endpoint calls', async () => { assert.deepEqual(errors, []); assert.deepEqual(legacyGradeCalls, []) })
  fs.writeFileSync(path.join(output, 'ui-evidence.json'), JSON.stringify({ release: JSON.parse(fs.readFileSync(path.join(root, 'dist', 'release-info.json'), 'utf8')), syntheticOnly: true, liveModelRequests: 0, checks, errors, legacyGradeCalls }, null, 2))
  console.log(`UI checks passed: ${checks.length}`)
} finally {
  await browser?.close()
  if (child.exitCode === null) { const ended = new Promise(resolve => child.once('exit', resolve)); child.kill(); await ended }
  if (temporary) { assert.ok(path.resolve(temporary).startsWith(path.resolve(os.tmpdir()) + path.sep)); assert.match(path.basename(temporary), /^mate-grading-034-ui-/); fs.rmSync(temporary, { recursive: true, force: true }) }
}
