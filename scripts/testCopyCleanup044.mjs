import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

// Browser regression of the settled 044 copy-cleanup build. All browser HTTP
// mutations/external calls are blocked. Guest edits use only a fresh local
// browser profile, and admin screens use explicit read-only GET fixtures.
const root = path.resolve(import.meta.dirname, '..')
const build = JSON.parse(fs.readFileSync(path.join(root, 'dist/release-info.json'), 'utf8'))
const output = path.join(root, 'design/copy-cleanup-044/ui', build.release)
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-copy044-qa-'))
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync)
const port = await new Promise(resolve => {
  const probe = http.createServer()
  probe.listen(0, '127.0.0.1', () => { const selected = probe.address().port; probe.close(() => resolve(selected)) })
})
const origin = `http://127.0.0.1:${port}`
const checks = [], geometry = [], errors = [], blockedWrites = [], externalRequests = [], adminReads = []
const routes = ['/', '/volunteer-goal', '/learning-path', '/planner', '/lessons', '/practice', '/vocabulary', '/dictation', '/exam', '/ai-teacher', '/wrongbook', '/stats', '/achievements', '/tutorial', '/settings', '/login']
const removedCopy = [
  '查词、听音、看双语例句并记录掌握状态。先建立理解和记忆参考，再进入主动回忆训练。',
  '不要只反复看：按',
  '单词表负责提供可靠参考和整理重点',
  '用主动回忆代替重复浏览。选择一种训练方式，完成一组短而专注的词汇练习。',
  '每次只练一小组，立刻判断、立刻反馈。答错的单词会自动进入错题复习，不让薄弱点悄悄溜走。',
  '从你最需要强化的记忆路径开始。',
  '按浙江专升本真实卷面选择题型，再从已核验真题、原创模拟和公开练习中随机组合小型练习。',
  '自由组一套，练你真正想练的题型',
  '先主动回忆，再按真实掌握程度安排复习。每一次结果都会留下记录，让补漏效果看得见。',
  '从学习时长、任务执行、错题复习和考试表现观察备考节奏。',
  '管理个人偏好、版本与动态效果、考试日期、AI 服务及账号存档。志愿目标请前往概览中的志愿目标页。',
  '按浙江省教育考试院 2026 年专业对照表和招生计划筛选可报专业，并在网站内模拟志愿顺序。',
  '一次安排，保持每日学习节奏。重复任务自动进入今日计划。',
  '先确认系统状态，再处理用户与内容事务。',
  '聚合同类故障、定位影响页面，并留下完整的处理闭环。',
  '先按真实题型定位，再集中修复质量问题；修改仍需经过审核与发布。',
  '集中维护官方 AI 服务商、模型、密钥、优先级和健康状态。',
  '追踪管理员登录、用户状态和会话变更，定位“谁在何时做了什么”。',
]
let browser, server, page, logs = '', failure
const check = async (name, run) => { await run(); checks.push(name); console.log(`PASS ${name}`) }
const until = async (predicate, message) => {
  for (let index = 0; index < 160; index++) {
    if (await predicate()) return
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(message)
}
const goto = async (target, pathname) => {
  await target.goto(origin + pathname, { waitUntil: 'domcontentloaded' })
  await target.waitForFunction(expected => {
    const surface = document.querySelector('#app-route-surface')
    return location.pathname === expected && surface?.dataset.motionState === 'idle' && !surface.inert
      && [...surface.querySelectorAll('h1,h2')].some(element => element.getBoundingClientRect().height > 0)
  }, pathname)
  assert.equal(await target.getByText('页面暂时无法继续', { exact: true }).count(), 0, pathname)
}
const absent = async target => {
  const text = await target.locator('body').innerText()
  for (const copy of removedCopy) assert.ok(!text.includes(copy), `Removed copy is still visible: ${copy}`)
}
const fits = async (target, label) => {
  const value = await target.evaluate(() => {
    const main = document.querySelector('#app-main')
    return { width: innerWidth, documentWidth: document.documentElement.scrollWidth,
      mainClient: main?.clientWidth, mainScroll: main?.scrollWidth }
  })
  assert.ok(value.documentWidth <= value.width + 1, `${label}: document overflow ${JSON.stringify(value)}`)
  if (value.mainClient) assert.ok(value.mainScroll <= value.mainClient + 1, `${label}: main overflow ${JSON.stringify(value)}`)
  geometry.push({ label, ...value })
}
const protect = async (context, fixtures = {}) => {
  await context.route('**/*', route => {
    const request = route.request(), url = request.url(), pathname = new URL(url).pathname
    if (url.startsWith(origin + '/')) {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) { blockedWrites.push({ method: request.method(), pathname }); return route.abort() }
      if (pathname.startsWith('/api/admin/') && Object.keys(fixtures).length) {
        const value = fixtures[pathname]
        if (!value) { errors.push(`Unexpected admin fixture read ${pathname}`); return route.abort() }
        adminReads.push(pathname)
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(value) })
      }
      return route.continue()
    }
    if (url.startsWith('blob:') || url.startsWith('data:')) return route.continue()
    externalRequests.push(url); return route.abort()
  })
  context.on('page', target => {
    target.on('pageerror', error => errors.push(error.message))
    target.on('dialog', dialog => dialog.dismiss())
  })
}
const snapshot = async (target, name) => target.screenshot({ path: path.join(output, `${name}.png`) })
const selectAnswerTab = async target => {
  const tab = target.getByTestId('exam-answer-tab')
  if (await tab.isVisible()) await tab.click()
}
const startExam = async (target, subject) => {
  await goto(target, '/exam')
  if (subject === 'math') await target.getByRole('button', { name: '高等数学', exact: true }).click()
  await target.getByRole('button', { name: '查看须知并进入考场', exact: true }).click()
  assert.ok(await target.getByText(/只有服务器回执才算交卷/).count(), 'Keep the actual submission boundary')
  assert.ok(await target.getByText(/将发送至网站配置的第三方模型/).count(), 'Keep AI answer-data disclosure')
  await target.getByTestId('exam-start').click()
  await target.getByTestId('exam-workspace').waitFor()
  await selectAnswerTab(target)
}

try {
  fs.mkdirSync(output, { recursive: true })
  assert.ok(edge, 'Microsoft Edge is required for isolated browser QA')
  assert.equal(build.release, 'MATE-20261015-044'); assert.equal(build.bundleRevision, 1); assert.equal(build.snapshotSchema, 7)
  server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DATA_DIR: temp, HOST: '127.0.0.1', PORT: String(port), ADMIN_COOKIE_SECURE: 'false' } })
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs = `${logs}${chunk}`.slice(-14000) })
  await until(async () => { try { return (await fetch(origin + '/api/auth/me')).status === 401 } catch { return false } }, `Temporary server failed to start: ${logs}`)
  browser = await chromium.launch({ executablePath: edge, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Asia/Hong_Kong' })
  await protect(context); page = await context.newPage()

  await check('16 student routes at desktop and phone sizes settle without removed intros, crashes or horizontal overflow', async () => {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      for (const pathname of routes) { await goto(page, pathname); await absent(page); await fits(page, `${width}:${pathname}`) }
    }
  })
  await check('word lookup, pronunciation and mobile word reference remain available after removing the introductory annotation', async () => {
    await goto(page, '/vocabulary')
    const search = page.getByPlaceholder(/单词|词义|中文/).first()
    await search.fill('abandon')
    const word = page.locator('.vocabulary-word-row').first()
    await word.waitFor(); await word.click()
    const detail = page.getByRole('dialog', { name: '单词参考', exact: true })
    await detail.waitFor()
    assert.ok((await detail.innerText()).toLowerCase().includes('abandon'))
    assert.ok(await detail.getByRole('button', { name: /发音|朗读|播放/ }).count() > 0)
    await absent(page); await snapshot(page, 'vocabulary-phone-word-reference')
    await page.keyboard.press('Escape'); await detail.waitFor({ state: 'hidden' })
    assert.equal(await search.inputValue(), 'abandon')
    await search.fill(''); await snapshot(page, 'vocabulary-phone')
    await page.setViewportSize({ width: 1440, height: 900 }); await goto(page, '/vocabulary'); await snapshot(page, 'vocabulary-desktop')
  })
  await check('settings retains version diagnostics, source license, personal-key privacy and backup controls', async () => {
    await goto(page, '/settings')
    assert.equal(await page.getByTestId('loaded-version').innerText(), build.release)
    assert.ok(await page.getByLabel('界面动效', { exact: true }).isVisible())
    assert.ok(await page.getByRole('button', { name: '检查版本', exact: true }).count())
    assert.ok(await page.locator('a[href="/licenses/ECDICT-MIT.txt"]').count())
    assert.ok(await page.getByLabel(/用户 API Key/).count())
    assert.ok(await page.getByText('记住在本设备', { exact: true }).count())
    assert.ok(await page.getByText(/公共电脑/).count())
    assert.ok(await page.getByRole('button', { name: /导出备份/ }).count())
    assert.ok(await page.getByRole('button', { name: /导入备份/ }).count())
    assert.ok(await page.getByRole('button', { name: /清除此设备缓存/ }).count())
    await snapshot(page, 'settings-desktop')
  })
  await check('planner recurring task editor still opens without creating or submitting tasks', async () => {
    await goto(page, '/planner')
    await page.getByRole('button', { name: /设定日常/ }).click()
    const dialog = page.getByRole('dialog'); await dialog.waitFor()
    assert.ok(await dialog.getByText(/每天|每日/).count())
    assert.ok(await dialog.locator('input,select').count() >= 3)
    await snapshot(page, 'planner-recurring-editor')
    await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' })
  })
  await check('wrongbook today, library and insights controls remain usable without introductory narration', async () => {
    await goto(page, '/wrongbook')
    for (const name of ['今日复习', '全部错题', '效果分析']) { await page.getByRole('button', { name, exact: true }).click(); await absent(page); await fits(page, `wrongbook:${name}`) }
    await page.getByRole('button', { name: '今日复习', exact: true }).click(); await snapshot(page, 'wrongbook-desktop')
  })
  await check('actual lesson account gate and tutorial learning instructions remain present', async () => {
    await goto(page, '/lessons/math-domain-constraints')
    assert.ok(await page.getByRole('heading', { name: '先登录，再开始这节课', exact: true }).isVisible())
    assert.ok(await page.getByText(/登录后记录会自动保存到服务器/).count())
    assert.ok(await page.getByRole('link', { name: /登录账号/ }).count())
    await goto(page, '/tutorial')
    const next = page.getByRole('button', { name: /下一步/ })
    await next.click()
    assert.ok(await page.getByRole('button', { name: /上一步/ }).isEnabled())
    assert.ok((await page.locator('#app-main').innerText()).length > 60, 'Tutorial content must not be emptied')
  })
  await check('English essay and math typed-answer editors remain usable without altering saved-content or submit rules', async () => {
    for (const subject of ['english', 'math']) {
      const examContext = await browser.newContext({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Asia/Hong_Kong' })
      await protect(examContext)
      const target = await examContext.newPage(); await startExam(target, subject)
      if (subject === 'english') await target.locator('[data-testid^="exam-question-"]').filter({ hasText: '作文' }).click()
      else await target.getByTestId('exam-question-11').click()
      const input = target.getByTestId('exam-answer-input'); await input.waitFor()
      await input.fill(subject === 'english' ? 'Copy cleanup retains the complete essay editor.' : 'x = 2; f(x) = 4')
      assert.ok((await input.inputValue()).length > 10)
      assert.ok(await target.getByTestId('exam-answer-tab').isVisible())
      await snapshot(target, `${subject}-typed-answer-phone`); await examContext.close()
    }
  })
  await check('seven admin screens use read-only fixtures and retain management controls and security warnings without redundant header instructions', async () => {
    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Asia/Hong_Kong' })
    const fixtures = {
      '/api/admin/auth/status': { ok: true, configured: true, transportAllowed: true, secureTransport: false, secureCookie: false },
      '/api/admin/auth/me': { ok: true, admin: { username: 'copy044-read-only-admin', role: 'super_admin', permissions: [] }, expiresAt: Date.now() + 600000 },
      '/api/admin/overview': { ok: true, users: { totalUsers: 0, activeUsers: 0, suspendedUsers: 0, activeSessions: 0, cloudSaves: 0 }, ai: { configuredProviders: 0 }, questionBank: { total: 0, published: 0, draft: 0, reviewing: 0, approved: 0, issues: 0, activeRelease: null }, clientErrors: { total: 0, open: 0, resolved: 0, ignored: 0, fatalOpen: 0, new24h: 0, occurrences: 0 }, aiManagement: { encryptionReady: false, managed: 0, enabled: 0 }, runtime: { uptimeSeconds: 60, persistence: 'fixture', nodeVersion: 'fixture' }, recentAudit: [] },
      '/api/admin/users': { ok: true, items: [], total: 0, page: 1, pageSize: 20, pages: 1 },
      '/api/admin/questions': { ok: true, items: [], total: 0, page: 1, pageSize: 20, pages: 1, stats: { total: 0, published: 0, draft: 0, reviewing: 0, approved: 0, issues: 0, activeRelease: null }, facets: { subjects: [], interactionTypes: [], sources: [], statuses: [], practiceTypes: [] } },
      '/api/admin/releases': { ok: true, items: [] },
      '/api/admin/client-errors': { ok: true, items: [], total: 0, page: 1, pageSize: 30, pages: 1, stats: { total: 0, open: 0, resolved: 0, ignored: 0, fatalOpen: 0, new24h: 0, occurrences: 0 } },
      '/api/admin/ai/providers': { ok: true, items: [], status: { encryptionReady: false, managed: 0, enabled: 0 } },
      '/api/admin/audit': { ok: true, items: [] },
      '/api/admin/exam-grading/profiles': { ok: true, items: [] },
      '/api/admin/exam-grading/config': { ok: true, config: { version: 1, enabled: false, visionEnabled: false, mathProviderId: '', englishProviderId: '', reviewProviderId: '', samplePercent: 10, maxCallsPerAttempt: 100, maxCallsPerDay: 100 } },
      '/api/admin/exam-grading/attempts': { ok: true, items: [] },
    }
    await protect(adminContext, fixtures); const target = await adminContext.newPage()
    for (const width of [1440, 390]) {
      await target.setViewportSize({ width, height: 900 })
      for (const [pathname, title, endpoint] of [
        ['/admin', '后台工作台', '/api/admin/overview'],
        ['/admin/users', '用户管理', '/api/admin/users'],
        ['/admin/questions', '题库快捷管理', '/api/admin/questions'],
        ['/admin/errors', '用户报错', '/api/admin/client-errors'],
        ['/admin/ai', 'API 配置', '/api/admin/ai/providers'],
        ['/admin/exam-grading', '考试阅卷管理', '/api/admin/exam-grading/config'],
        ['/admin/audit', '审计日志', '/api/admin/audit'],
      ]) {
        const oldReadCount = adminReads.filter(value => value === endpoint).length
        await target.goto(origin + pathname, { waitUntil: 'domcontentloaded' })
        await target.getByRole('heading', { name: title, exact: true }).waitFor()
        await until(async () => adminReads.filter(value => value === endpoint).length > oldReadCount, `Admin fixture was not read: ${endpoint}`)
        await absent(target); await fits(target, `${width}:${pathname}`)
        assert.ok(await target.locator('nav a[href="/admin/users"]').count())
        assert.ok(await target.locator('nav a[href="/admin/questions"]').count())
        assert.ok(await target.locator('nav a[href="/admin/ai"]').count())
        if (pathname === '/admin') assert.ok(await target.getByRole('button', { name: '刷新数据', exact: true }).isEnabled())
        if (pathname === '/admin/ai') {
          await target.getByText('服务器加密主密钥尚未配置', { exact: true }).waitFor()
          assert.ok(await target.getByRole('button', { name: /添加服务商/ }).isDisabled())
        }
        if (['/admin', '/admin/ai'].includes(pathname)) await snapshot(target, `admin-${pathname === '/admin' ? 'overview' : 'api'}-${width}-read-only-fixture`)
      }
    }
    await adminContext.close()
  })
  await check('no real account, API mutation, external request or browser exception occurred and the build remained frozen', async () => {
    assert.equal(await page.evaluate(() => localStorage.getItem('mate_cloud_token')), null)
    assert.deepEqual(errors, []); assert.deepEqual(blockedWrites, []); assert.deepEqual(externalRequests, [])
    assert.equal((await (await fetch(origin + '/api/admin/auth/status')).json()).configured, false)
    assert.deepEqual(await (await fetch(origin + '/release-info.json')).json(), build)
    assert.ok(adminReads.includes('/api/admin/auth/me'))
  })
  console.log(JSON.stringify({ checks: checks.length, build, isolatedData: true, adminGetFixtures: true, errors, blockedWrites }))
} catch (error) {
  failure = error.stack
  await page?.screenshot({ path: path.join(output, 'ui-failure.png') }).catch(() => {})
  throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'ui-validation.json'), JSON.stringify({ checks, build, removedCopy, failure, geometry, errors, blockedWrites, externalRequests, adminReads, isolatedData: true, logs }, null, 2))
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise(resolve => server.once('exit', resolve)); server.kill()
    await Promise.race([stopped, new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-copy044-qa-'))
  fs.rmSync(resolved, { recursive: true, force: true })
}
