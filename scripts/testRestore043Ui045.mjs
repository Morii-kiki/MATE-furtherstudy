import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

// The independently packaged 043 dist is the restoration oracle. Do not treat
// a list of restored strings as proof that the complete original UI returned.
const root = path.resolve(import.meta.dirname, '..')
const baselinePackage = path.join(root, 'tmp/release-043-20261015/package')
const baseline = path.join(baselinePackage, 'dist')
const candidate = path.join(root, 'dist')
const build = JSON.parse(fs.readFileSync(path.join(candidate, 'release-info.json'), 'utf8'))
const originalBuild = JSON.parse(fs.readFileSync(path.join(baseline, 'release-info.json'), 'utf8'))
const output = path.join(root, 'design/restore-043-045/ui', build.release)
// Offline rechecks must not replace the complete browser evidence/report.
const compareOnly = process.argv.includes('--compare-only')
const reportName = compareOnly ? 'comparison-only.json' : 'ui-validation.json'
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex')
const list = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  const resolved = path.join(directory, entry.name)
  return entry.isDirectory() ? list(resolved) : [resolved]
})
const publicFiles = directory => new Map(list(directory).map(file => [path.relative(directory, file).replaceAll('\\', '/'), file]))
const stableName = name => name.replace(/-[-\w]{8}\.(js|css)$/u, '.$1')
const assetMap = files => new Map([...files.keys()].filter(name => /\.(js|css)$/u.test(name)).map(name => [name, stableName(name)]))
const normalise = (text, assets, metadata = false) => {
  let result = text
  for (const [name, stable] of assets) result = result.replaceAll(path.posix.basename(name), path.posix.basename(stable))
  // appRelease and the main client-error reporter carry intentional release
  // identity changes. Other text, CSS, generated code and binaries stay exact.
  if (metadata) result = result.replaceAll(originalBuild.release, 'MATE-RELEASE').replaceAll(build.release, 'MATE-RELEASE')
    .replaceAll(originalBuild.createdUtc, 'BUILD-TIMESTAMP').replaceAll(build.createdUtc, 'BUILD-TIMESTAMP')
  return result
}
const checks = [], geometry = [], errors = [], blockedWrites = [], externalRequests = [], adminReads = []
const equivalence = { baseline: originalBuild, candidate: build, baselineManifestVerified: 0, comparisons: [], mismatches: [] }
let browser, server, page, temp, failure, logs = ''
const check = async (name, run) => { await run(); checks.push(name); console.log(`PASS ${name}`) }
const until = async (predicate, message) => {
  for (let index = 0; index < 160; index++) { if (await predicate()) return; await new Promise(resolve => setTimeout(resolve, 100)) }
  throw new Error(message)
}
const compareBuilds = () => {
  assert.equal(originalBuild.release, 'MATE-20261014-043')
  assert.equal(build.release, 'MATE-20261015-045')
  assert.equal(build.bundleRevision, 1); assert.equal(build.snapshotSchema, 7)
  const originalFiles = publicFiles(baseline), restoredFiles = publicFiles(candidate)
  const manifest = new Map(fs.readFileSync(path.join(baselinePackage, 'SHA256SUMS'), 'utf8').trim().split(/\r?\n/u)
    .map(line => { const match = line.match(/^([a-f\d]{64})\s+(.+)$/u); assert.ok(match, 'Malformed 043 package SHA256SUMS'); return [match[2], match[1]] }))
  for (const [name, file] of originalFiles) {
    assert.equal(sha256(fs.readFileSync(file)), manifest.get(`dist/${name}`), `043 package integrity: ${name}`)
    equivalence.baselineManifestVerified++
  }
  const originalAssets = assetMap(originalFiles), restoredAssets = assetMap(restoredFiles)
  const byStable = new Map([...restoredFiles].map(([name, file]) => [stableName(name), { name, file }]))
  assert.equal(byStable.size, restoredFiles.size, 'Ambiguous candidate stable asset names')
  assert.deepEqual([...originalFiles.keys()].map(stableName).sort(), [...byStable.keys()].sort(), 'Restored public file set differs from 043')
  for (const [name, file] of originalFiles) {
    if (name === 'release-info.json') continue
    const restored = byStable.get(stableName(name))
    const isCode = /\.(js|css|html)$/u.test(name)
    const releaseMetadata = name.startsWith('assets/appRelease-') || /^assets\/index-.+\.js$/u.test(name)
    const before = isCode ? normalise(fs.readFileSync(file, 'utf8'), originalAssets, releaseMetadata) : fs.readFileSync(file)
    const after = isCode ? normalise(fs.readFileSync(restored.file, 'utf8'), restoredAssets, releaseMetadata) : fs.readFileSync(restored.file)
    const beforeHash = sha256(before), afterHash = sha256(after)
    const item = { original: name, restored: restored.name, normalised: isCode, sha256: afterHash, identical: beforeHash === afterHash }
    equivalence.comparisons.push(item)
    if (!item.identical) {
      const beforeString = before.toString(), afterString = after.toString()
      let offset = 0
      while (offset < Math.min(beforeString.length, afterString.length) && beforeString[offset] === afterString[offset]) offset++
      equivalence.mismatches.push({ ...item, firstDifference: offset, originalContext: beforeString.slice(Math.max(0, offset - 100), offset + 160), restoredContext: afterString.slice(Math.max(0, offset - 100), offset + 160) })
    }
  }
  assert.deepEqual(equivalence.mismatches, [], 'Restored compiled output differs from packaged 043 beyond asset hashes and explicit release metadata')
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
const fits = async (target, label) => {
  const value = await target.evaluate(() => {
    const main = document.querySelector('#app-main')
    return { width: innerWidth, documentWidth: document.documentElement.scrollWidth, mainClient: main?.clientWidth, mainScroll: main?.scrollWidth }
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
const routes = ['/', '/volunteer-goal', '/learning-path', '/planner', '/lessons', '/practice', '/vocabulary', '/dictation', '/exam', '/ai-teacher', '/wrongbook', '/stats', '/achievements', '/tutorial', '/settings', '/login']
const restored = {
  '/vocabulary': ['查词、听音、看双语例句并记录掌握状态。先建立理解和记忆参考，再进入主动回忆训练。', 'Study reference', '不要只反复看：按“听音 → 理解释义 → 读例句 → 遮住回忆”学习'],
  '/dictation': ['Vocabulary studio', '把“见过”练成', '每次只练一小组，立刻判断、立刻反馈。答错的单词会自动进入错题复习，不让薄弱点悄悄溜走。'],
  '/practice': ['MINI PRACTICE BUILDER', '自由组一套，练你真正想练的题型', '按浙江专升本真实卷面选择题型，再从已核验真题、原创模拟和公开练习中随机组合小型练习。'],
  '/wrongbook': ['先主动回忆，再按真实掌握程度安排复习。每一次结果都会留下记录，让补漏效果看得见。'],
  '/settings': ['管理个人偏好、版本与动态效果、考试日期、AI 服务及账号存档。志愿目标请前往概览中的志愿目标页。'],
  '/stats': ['从学习时长、任务执行、错题复习和考试表现观察备考节奏。'],
  '/volunteer-goal': ['按浙江省教育考试院 2026 年专业对照表和招生计划筛选可报专业，并在网站内模拟志愿顺序。'],
  '/planner': ['一次安排，保持每日学习节奏。重复任务自动进入今日计划。'],
  '/ai-teacher': ['MATE TEACHER', '把不会的题交给我，我们一步一步拆开。'],
}
const assertRestored = async (target, pathname) => {
  const visible = (await target.locator('body').innerText()).toLowerCase()
  for (const expected of restored[pathname] ?? []) assert.ok(visible.includes(expected.toLowerCase()), `${pathname}: 043 content is missing: ${expected}`)
}
const port = await new Promise(resolve => { const probe = http.createServer(); probe.listen(0, '127.0.0.1', () => { const selected = probe.address().port; probe.close(() => resolve(selected)) }) })
const origin = `http://127.0.0.1:${port}`

try {
  fs.mkdirSync(output, { recursive: true })
  await check('independent 043 package integrity and complete compiled/public output equivalence, allowing only asset hashes and explicit release identity', compareBuilds)
  if (!compareOnly) {
    const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync)
    assert.ok(edge, 'Microsoft Edge is required for isolated browser QA')
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-restore045-qa-'))
    server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DATA_DIR: temp, HOST: '127.0.0.1', PORT: String(port), ADMIN_COOKIE_SECURE: 'false' } })
    for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs = `${logs}${chunk}`.slice(-14000) })
    await until(async () => { try { return (await fetch(origin + '/api/auth/me')).status === 401 } catch { return false } }, `Temporary server failed to start: ${logs}`)
    browser = await chromium.launch({ executablePath: edge, headless: true })
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Asia/Hong_Kong' })
    await protect(context); page = await context.newPage()
    await check('16 student routes restore original 043 presentation at 1440 and 390 without crashes or horizontal overflow', async () => {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 })
        for (const pathname of routes) {
          await goto(page, pathname); await assertRestored(page, pathname); await fits(page, `${width}:${pathname}`)
          if (['/vocabulary', '/dictation', '/practice', '/wrongbook', '/lessons', '/ai-teacher'].includes(pathname)) await snapshot(page, `${pathname.slice(1)}-${width}`)
        }
      }
    })
    await check('restored vocabulary study card, training links, query and phone reference remain fully functional', async () => {
      await goto(page, '/vocabulary')
      assert.ok(await page.getByRole('link', { name: '用当前词库训练', exact: true }).count())
      const search = page.getByPlaceholder('搜索英文、中文释义、音标或例句', { exact: true })
      await search.fill('abandon'); await page.locator('.vocabulary-word-row').first().click()
      const dialog = page.getByRole('dialog', { name: '单词参考', exact: true }); await dialog.waitFor()
      assert.ok((await dialog.innerText()).toLowerCase().includes('abandon'))
      assert.ok(await dialog.getByRole('button', { name: /发音|朗读|播放/ }).count())
      await snapshot(page, 'vocabulary-phone-reference')
      await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' }); assert.equal(await search.inputValue(), 'abandon')
    })
    await check('original recurring-task and wrongbook controls retained, without submitting data', async () => {
      await goto(page, '/planner'); await page.getByRole('button', { name: /设定日常/ }).click()
      const dialog = page.getByRole('dialog'); await dialog.waitFor(); assert.ok(await dialog.getByText(/每天|每日/).count())
      await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' })
      await goto(page, '/wrongbook')
      for (const name of ['今日复习', '全部错题', '效果分析']) { await page.getByRole('button', { name, exact: true }).click(); await fits(page, `wrongbook:${name}`) }
    })
    await check('seven restored admin screens retain original headers/cards and management controls under read-only fixtures', async () => {
      const admin = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Asia/Hong_Kong' })
      const fixtures = {
        '/api/admin/auth/status': { ok: true, configured: true, transportAllowed: true, secureTransport: false, secureCookie: false },
        '/api/admin/auth/me': { ok: true, admin: { username: 'restore045-read-only-admin', role: 'super_admin', permissions: [] }, expiresAt: Date.now() + 600000 },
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
      await protect(admin, fixtures); const target = await admin.newPage()
      for (const width of [1440, 390]) {
        await target.setViewportSize({ width, height: 900 })
        for (const [pathname, title, endpoint, description] of [
          ['/admin', '后台工作台', '/api/admin/overview', '先确认系统状态，再处理用户与内容事务。'],
          ['/admin/users', '用户管理', '/api/admin/users', null],
          ['/admin/questions', '题库快捷管理', '/api/admin/questions', '先按真实题型定位，再集中修复质量问题；修改仍需经过审核与发布。'],
          ['/admin/errors', '用户报错', '/api/admin/client-errors', '聚合同类故障、定位影响页面，并留下完整的处理闭环。'],
          ['/admin/ai', 'API 配置', '/api/admin/ai/providers', '集中维护官方 AI 服务商、模型、密钥、优先级和健康状态。'],
          ['/admin/exam-grading', '考试阅卷管理', '/api/admin/exam-grading/config', null],
          ['/admin/audit', '审计日志', '/api/admin/audit', '追踪管理员登录、用户状态和会话变更，定位“谁在何时做了什么”。'],
        ]) {
          const oldReads = adminReads.filter(value => value === endpoint).length
          await target.goto(origin + pathname, { waitUntil: 'domcontentloaded' }); await target.getByRole('heading', { name: title, exact: true }).waitFor()
          await until(async () => adminReads.filter(value => value === endpoint).length > oldReads, `Fixture not read: ${endpoint}`)
          if (description) assert.ok((await target.locator('body').innerText()).includes(description), `${pathname}: original description missing`)
          await fits(target, `${width}:${pathname}`)
          assert.ok(await target.locator('nav a[href="/admin/questions"]').count())
          if (pathname === '/admin') { assert.ok(await target.getByRole('button', { name: '刷新数据', exact: true }).isEnabled()); await snapshot(target, `admin-${width}-read-only-fixture`) }
          if (pathname === '/admin/ai') { await target.getByText('服务器加密主密钥尚未配置', { exact: true }).waitFor(); assert.ok(await target.getByRole('button', { name: /添加服务商/ }).isDisabled()) }
        }
      }
      await admin.close()
    })
    await check('no true account, HTTP mutation, paid/external call or browser exception; build stayed frozen', async () => {
      assert.equal(await page.evaluate(() => localStorage.getItem('mate_cloud_token')), null)
      assert.deepEqual(errors, []); assert.deepEqual(blockedWrites, []); assert.deepEqual(externalRequests, [])
      assert.equal((await (await fetch(origin + '/api/admin/auth/status')).json()).configured, false)
      assert.deepEqual(await (await fetch(origin + '/release-info.json')).json(), build)
    })
  }
  console.log(JSON.stringify({ checks: checks.length, comparedFiles: equivalence.comparisons.length, build }))
} catch (error) {
  failure = error.stack
  await page?.screenshot({ path: path.join(output, 'ui-failure.png') }).catch(() => {})
  throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise(resolve => server.once('exit', resolve)); server.kill()
    await Promise.race([stopped, new Promise(resolve => setTimeout(resolve, 3000))])
  }
  if (temp) {
    const resolved = path.resolve(temp)
    assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-restore045-qa-'))
    fs.rmSync(resolved, { recursive: true, force: true })
  }
  const cleanup = { browserClosed: !browser || !browser.isConnected(), serverStopped: !server || server.exitCode !== null || server.signalCode !== null, temporaryDataRemoved: !temp || !fs.existsSync(temp) }
  fs.writeFileSync(path.join(output, reportName), JSON.stringify({ mode: compareOnly ? 'comparison-only' : 'browser-and-comparison', checks, build, equivalence, failure, geometry, errors, blockedWrites, externalRequests, adminReads, isolatedData: true, cleanup }, null, 2))
  assert.ok(Object.values(cleanup).every(Boolean), 'Isolated QA processes or temporary data were not fully cleaned up')
}
