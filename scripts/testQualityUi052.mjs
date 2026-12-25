import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..')
const releaseFile = path.join(root, 'dist', 'release-info.json')
const buildInfo = fs.existsSync(releaseFile) ? JSON.parse(fs.readFileSync(releaseFile, 'utf8')) : null
const output = path.join(root, 'tmp', 'qa-052', 'quality')
fs.mkdirSync(output, { recursive: true })
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-quality-ui-'))
const executablePath = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(file => fs.existsSync(file))
assert.ok(executablePath, 'Edge is required for isolated UI verification')
const port = await new Promise(resolve => { const probe = http.createServer(); probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) }) })
const origin = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp, MATE_ADMIN_BOOTSTRAP_USERNAME: 'uiqaadmin', MATE_ADMIN_BOOTSTRAP_PASSWORD: 'UiQaAdminPassword1234', ADMIN_COOKIE_SECURE: 'false' } })
let browser
let logs = ''
server.stderr.on('data', chunk => { logs += String(chunk) })
const errors = []
const fits = async (page, route) => {
  const overflow = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, main: document.querySelector('.app-main')?.scrollWidth }))
  assert.ok(overflow.document <= overflow.viewport + 1, `${route} document overflows: ${JSON.stringify(overflow)}`)
  const main = page.locator('main').first()
  const box = await main.boundingBox()
  if (box && overflow.main) assert.ok(overflow.main <= box.width + 1, `${route} content overflows: ${JSON.stringify(overflow)}`)
}
try {
  for (let n = 0; n < 80; n++) {
    try { if ((await fetch(`${origin}/lessons`)).ok) break } catch { /* start */ }
    if (n === 79) throw Error(`Server failed: ${logs}`)
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  browser = await chromium.launch({ executablePath, headless: true })
  const page = await browser.newPage({ viewport: { width: 320, height: 760 } })
  page.setDefaultTimeout(12000)
  page.on('pageerror', err => errors.push(err.message))
  const go = route => page.goto(origin + route, { waitUntil: 'networkidle' })
  const button = name => page.getByRole('button', { name, exact: true })
  const snap = name => page.screenshot({ path: path.join(output, name + '.png') })
  const check = async route => {
    assert.equal(await page.getByText('页面暂时无法继续', { exact: true }).count(), 0, route)
    await fits(page, route)
  }
  for (const width of [320, 716]) {
    await page.setViewportSize({ width, height: 820 })
    for (const route of ['/', '/lessons', '/exam?subject=math', '/practice?subject=math&topic=math-indefinite', '/stats', '/wrongbook', '/planner', '/settings']) {
      await go(route)
      await check(route)
      if (route === '/' || route.startsWith('/practice')) await snap((route === '/' ? 'home-' : 'practice-') + width)
    }
  }
  await go('/practice?subject=math&topic=math-indefinite&count=5')
  await page.getByText('已限定章节 · 不定积分').waitFor()
  await page.getByText('当前组合只有 3 道可判分题目。', {exact:false}).waitFor()
  await button('生成这组练习 →').click()
  await page.getByText('第 1 / 3 题', { exact: false }).waitFor()

  await go('/practice?subject=math&types=math-choice')
  await button('生成这组练习 →').click()
  const questionId = await page.locator('[data-question-id]').first().getAttribute('data-question-id')
  const seed = JSON.parse(fs.readFileSync(path.join(root, 'server/question-seed.json'), 'utf8')).questions
  const correct = seed.find(q => q.id === questionId).answer
  await button('加入错题本').click()
  await button('✓ 已收藏').waitFor()
  await button('结束练习').click()
  await button('生成这组练习 →').waitFor()
  await go('/wrongbook')
  await page.getByRole('button', { name: /复习薄弱题/ }).first().click()
  await page.getByRole('button', { name: correct === 'A' ? /^B/ : /^A/ }).first().click()
  await button('核对答案 →').click()
  await page.getByText('选错了，明天再练一次').waitFor()
  assert.equal(await page.getByRole('button', { name: /很熟练/ }).count(), 0)
  await page.getByRole('button', { name: /记为答错/ }).click()
  await page.getByText('选择题正确率', { exact: true }).first().waitFor()
  await page.setViewportSize({ width: 1440, height: 960 })
  await go('/')
  await page.locator('.study-actions a').first().click()
  await page.locator('video').waitFor()
  await page.getByRole('link', { name: /登录继续本课/ }).click()
  await button('注册').click()
  await page.getByLabel('用户名').fill('quality052')
  await page.getByLabel('密码', { exact: true }).fill('SyntheticOnly052')
  await page.getByLabel('确认密码').fill('SyntheticOnly052')
  await button('注册并登录').click()
  await page.waitForURL(origin + '/lessons/math-domain-constraints')
  await page.getByText('已保存到服务器', { exact: true }).first().waitFor()
  await go('/')
  const receipts = []
  let authorization
  let dropped = false
  await page.route('**/api/sync/snapshot', async route => {
    if (route.request().method() !== 'PUT') return route.continue()
    authorization = route.request().headers().authorization
    const body = route.request().postDataJSON()
    const response = await route.fetch()
    receipts.push({ ok: response.ok(), body })
    if (!dropped && body.data.checkins.length > 0) {
      dropped = true
      await route.abort('failed')
    } else await route.fulfill({ response })
  })
  await page.getByRole('button', { name: /今日打卡 ·/ }).click()
  await page.getByText(/变更已暂存/).first().waitFor()
  assert.ok(dropped && receipts.at(-1).ok)
  await page.getByRole('link', { name: /听读并默写/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  assert.equal(await dialog.getByLabel('任务内容').inputValue(), '听读并默写 10 个单词')
  await dialog.getByRole('button', { name: '添加任务', exact: true }).click()
  await page.getByTestId('recurring-rule').getByText(/听读并默写/).first().waitFor()
  await page.getByText('已保存到服务器', { exact: true }).first().waitFor()
  assert.ok(receipts.length >= 2 && receipts.every(r => r.ok))
  const latest = receipts.at(-1).body
  assert.ok(latest.baseRevision > receipts[0].body.baseRevision)
  assert.equal(latest.data.checkins.length, 1)
  assert.equal(Number(latest.data.settings.find(r => r.key === 'xp').value), 20)
  assert.ok(latest.data.tasks.some(t => t.title === '听读并默写 10 个单词' && t.recurrenceId))
  await go('/')
  await page.getByRole('heading', { name: '听读并默写 10 个单词' }).waitFor()
  await snap('daily-home')

  // Simulate a category confirmed on another device via the isolated account API.
  const snapshot = async () => (await (await page.request.get(origin + '/api/sync/snapshot', { headers: { authorization } })).json()).snapshot
  const remote = await snapshot()
  remote.data.settings.push({ key: 'volunteerGoalV1', value: JSON.stringify({ schemaVersion: 1, category: '理工类', selections: [] }) })
  const response = await page.request.put(origin + '/api/sync/snapshot', {
    headers: { authorization, 'If-Match': remote.etag },
    data: { schemaVersion: 7, baseRevision: remote.revision, deviceId: 'temporary-device', clientMutationId: crypto.randomUUID(), data: remote.data },
  })
  assert.ok(response.ok())
  await go('/learning-path')
  await page.getByText('课程复测通过 0/2').waitFor()
  assert.equal(await page.locator('main a[href*="topic=math-"]').count() >= 8, true)
  const mixed = page.getByRole('link', { name: /高数 10 题混合小测/ }).first()
  const mixedHref = await mixed.getAttribute('href')
  assert.equal(new URL(mixedHref, origin).searchParams.get('count'), '10')
  await snap('path')
  await button('开始今天').click()
  await page.waitForURL(url => url.pathname !== '/learning-path')
  await page.getByText('已保存到服务器', { exact: true }).first().waitFor()
  const planned = (await snapshot()).data.tasks.length
  assert.ok(planned > latest.data.tasks.length)
  await go('/learning-path')
  await button('开始今天').click()
  await page.waitForURL(url => url.pathname !== '/learning-path')
  await page.getByText('已保存到服务器', { exact: true }).first().waitFor()
  assert.equal((await snapshot()).data.tasks.length, planned, 'no duplicate path tasks')
  await go(mixedHref)
  await button('生成这组练习 →').click()
  await page.getByText('第 1 / 10 题', { exact: false }).waitFor()
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ release: buildInfo.release, widths: [320, 716], routesPerWidth: 8, lessonReturn: true, droppedReceipt: true, recurring: true, wrongChoice: true, pathTasks: true, tenQuestions: true, browserErrors: 0 }))
} finally {
  await browser?.close()
  server.kill()
  await new Promise(resolve => { if (server.exitCode !== null) resolve(); else { server.once('exit', resolve); setTimeout(resolve, 3000) } })
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-quality-ui-'), 'Unsafe temp cleanup target')
  fs.rmSync(resolved, { recursive: true, force: true })
}
