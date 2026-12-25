import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

// Completed 039 build only. Guest UI, isolated data, no account or API writes.
// The authenticated admin shell is rendered using read-only GET response stubs.
const root = path.resolve(import.meta.dirname, '..')
const output = path.join(root, 'design', 'brand-039', 'ui')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-brand039-qa-'))
const buildInfo = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'release-info.json'), 'utf8'))
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(file => fs.existsSync(file))
const port = await new Promise(resolve => {
  const probe = http.createServer()
  probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) })
})
const origin = `http://127.0.0.1:${port}`
const checks = [], errors = [], writeRequests = [], externalRequests = [], geometry = [], stubbedAdminReads = []
let child, browser, page, logs = '', failure
const check = async (name, run) => { await run(); checks.push(name); console.log(`PASS ${name}`) }
const until = async (test, name, attempts = 200) => {
  for (let i = 0; i < attempts; i++) { if (await test()) return; await new Promise(resolve => setTimeout(resolve, 100)) }
  throw new Error(`Timed out: ${name}`)
}
const goto = async route => {
  await page.goto(origin + route, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(pathname => {
    const surface = document.querySelector('#app-route-surface')
    return location.pathname === pathname && surface?.dataset.motionState === 'idle' && !surface.inert
  }, route.split('?')[0])
}
const mark = locator => locator.locator('img[data-brand-mark="mate"]')
const assertMark = async (locator, size, label) => {
  await locator.waitFor({ state: 'visible' })
  const value = await locator.evaluate(async image => {
    await image.decode()
    const box = image.getBoundingClientRect(), css = getComputedStyle(image)
    return { source: image.getAttribute('src'), width: box.width, height: box.height,
      complete: image.complete, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
      alt: image.getAttribute('alt'), hidden: image.getAttribute('aria-hidden'),
      attributeWidth: image.getAttribute('width'), attributeHeight: image.getAttribute('height'),
      animation: css.animationName, transform: css.transform }
  })
  assert.equal(value.source, '/brand/mate-mark-039.svg')
  assert.equal(value.complete, true); assert.equal(value.naturalWidth, 64); assert.equal(value.naturalHeight, 64)
  assert.equal(value.alt, ''); assert.equal(value.hidden, 'true')
  assert.equal(value.attributeWidth, String(size)); assert.equal(value.attributeHeight, String(size))
  assert.ok(Math.abs(value.width - size) < 0.01 && Math.abs(value.height - size) < 0.01, JSON.stringify(value))
  assert.equal(value.animation, 'none'); assert.equal(value.transform, 'none')
  geometry.push({ label, ...value })
  return value
}
const checkOverflow = async (width, label) => {
  const value = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }))
  assert.ok(value.document <= width + 1, JSON.stringify(value))
  geometry.push({ label, ...value })
}
const protect = async context => {
  await context.route('**/*', route => {
    const request = route.request(), url = request.url()
    if (url.startsWith(origin + '/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      writeRequests.push({ url, method: request.method() }); return route.abort()
    }
    if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue()
    externalRequests.push(url); return route.abort()
  })
  context.on('page', newPage => newPage.on('pageerror', error => errors.push(error.message)))
}

try {
  assert.ok(executablePath, 'Microsoft Edge required')
  assert.match(buildInfo.release, /^MATE-\d{8}-039$/, 'Test only the completed 039 build')
  assert.equal(buildInfo.bundleRevision, 1); assert.equal(buildInfo.snapshotSchema, 7)
  fs.mkdirSync(output, { recursive: true })
  child = spawn(process.execPath, ['server/server.mjs'], {
    cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DATA_DIR: temp, HOST: '127.0.0.1', PORT: String(port), ADMIN_COOKIE_SECURE: 'false' },
  })
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs = `${logs}${chunk}`.slice(-16000) })
  await until(async () => { try { return (await fetch(origin + '/api/auth/me')).status === 401 } catch { return false } }, 'isolated server ready')
  browser = await chromium.launch({ executablePath, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, timezoneId: 'Asia/Hong_Kong', reducedMotion: 'no-preference' })
  await protect(context)
  page = await context.newPage()

  await check('same safe self-contained SVG is served for the versioned mark and favicon', async () => {
    const responses = await Promise.all(['/brand/mate-mark-039.svg', '/favicon.svg?v=039'].map(route => fetch(origin + route)))
    for (const response of responses) { assert.equal(response.status, 200); assert.match(response.headers.get('content-type'), /^image\/svg\+xml/) }
    const [brand, favicon] = await Promise.all(responses.map(response => response.text()))
    assert.equal(brand, favicon)
    assert.match(brand, /viewBox="0 0 64 64"/)
    assert.equal((brand.match(/<rect\b/g) || []).length, 1)
    assert.equal((brand.match(/<path\b/g) || []).length, 2)
    assert.doesNotMatch(brand, /<(?:script|filter|image|foreignObject|animate|text)\b|(?:href|url\(|https?:\/\/)(?!www\.w3\.org)/i)
    await goto('/vocabulary')
    assert.equal(await page.locator('link[rel="icon"]').getAttribute('href'), '/favicon.svg?v=039')
  })
  await check('desktop sidebar decodes the real 36px vector and retains its named homepage link', async () => {
    const home = page.locator('#app-sidebar').getByRole('link', { name: 'MATE 升本首页', exact: true })
    await assertMark(mark(home), 36, 'desktop-sidebar')
    assert.equal(await home.getAttribute('href'), '/')
    assert.match(await home.textContent(), /MATE.*升本/)
    await page.locator('.sidebar-brand').screenshot({ path: path.join(output, 'desktop-sidebar-brand.png') })
    await page.locator('#app-sidebar').screenshot({ path: path.join(output, 'desktop-sidebar.png') })
    await page.screenshot({ path: path.join(output, 'vocabulary-desktop.png') })
  })
  await check('keyboard Enter on the brand still opens the student homepage', async () => {
    const home = page.locator('#app-sidebar').getByRole('link', { name: 'MATE 升本首页', exact: true })
    await home.focus(); assert.equal(await home.evaluate(element => element === document.activeElement), true)
    await page.keyboard.press('Enter')
    await page.waitForURL(origin + '/')
    await page.waitForFunction(() => document.querySelector('#app-route-surface')?.dataset.motionState === 'idle')
  })
  await check('the static brand keeps reserved dimensions without animation or layout shift', async () => {
    const image = page.locator('#app-sidebar img[data-brand-mark="mate"]')
    const first = await image.boundingBox(); await page.waitForTimeout(200); const next = await image.boundingBox()
    assert.deepEqual(first, next)
    const style = await image.evaluate(element => ({ animation: getComputedStyle(element).animationName, transition: getComputedStyle(element).transitionProperty }))
    assert.equal(style.animation, 'none')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await assertMark(image, 36, 'reduced-motion-sidebar')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
  })
  await check('390px and 320px mobile headers and navigation drawers fit and reuse the vector', async () => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 }); await goto('/vocabulary')
      const header = page.locator('.app-mobile-header')
      await assertMark(mark(header.getByRole('link', { name: 'MATE 升本首页', exact: true })), 28, `mobile-${width}-header`)
      await checkOverflow(width, `mobile-${width}-header`)
      await header.screenshot({ path: path.join(output, `mobile-${width}-header.png`) })
      await page.getByRole('button', { name: '打开导航', exact: true }).click()
      const drawer = page.getByRole('dialog', { name: '主导航', exact: true })
      await page.waitForFunction(() => document.querySelector('#app-sidebar.nav-open')?.getBoundingClientRect().left >= -0.01)
      await assertMark(mark(drawer.getByRole('link', { name: 'MATE 升本首页', exact: true })), 36, `mobile-${width}-drawer`)
      await checkOverflow(width, `mobile-${width}-drawer`)
      const box = await mark(drawer).boundingBox()
      assert.ok(box.x >= 0 && box.x + box.width <= width, JSON.stringify(box))
      await drawer.locator('.sidebar-brand').screenshot({ path: path.join(output, `mobile-${width}-drawer-brand.png`) })
      await page.keyboard.press('Escape')
      await drawer.waitFor({ state: 'hidden' })
    }
  })
  await check('student login renders the 48px mark while retaining login and registration controls', async () => {
    await page.setViewportSize({ width: 1440, height: 900 }); await goto('/login')
    const section = page.locator('#app-main')
    await assertMark(section.locator('img[data-brand-mark="mate"]'), 48, 'student-login')
    await page.getByLabel('用户名', { exact: true }).fill('brand039-guest-check')
    await page.getByLabel('密码', { exact: true }).fill('not-a-submitted-password')
    const loginSubmit = page.getByRole('button', { name: '登录', exact: true }).last()
    await loginSubmit.waitFor({ state: 'visible' })
    assert.equal(await loginSubmit.isEnabled(), true)
    await page.getByRole('button', { name: '注册', exact: true }).click()
    assert.equal(await page.getByLabel('确认密码', { exact: true }).isVisible(), true)
    await section.locator('img[data-brand-mark="mate"]').screenshot({ path: path.join(output, 'login-mark.png') })
  })
  await check('unconfigured admin login uses the same 44px mark without initializing any admin', async () => {
    await page.goto(origin + '/admin', { waitUntil: 'domcontentloaded' })
    await page.getByText('尚未初始化管理员', { exact: true }).waitFor()
    await assertMark(page.locator('.admin-login img[data-brand-mark="mate"]'), 44, 'admin-unconfigured-login')
    assert.equal(await page.getByPlaceholder('请输入管理员账号').isDisabled(), true)
    await page.locator('.admin-login section').last().screenshot({ path: path.join(output, 'admin-unconfigured-login.png') })
  })
  await check('admin shell renders the same 36px asset using only synthetic read-only GET session data', async () => {
    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
    await protect(adminContext)
    const values = {
      '/api/admin/auth/status': { ok: true, configured: true, transportAllowed: true, secureTransport: false, secureCookie: false },
      '/api/admin/auth/me': { ok: true, admin: { username: 'brand-ui-read-only-fixture', role: 'super_admin', permissions: [] }, expiresAt: Date.now() + 600000 },
      '/api/admin/overview': { ok: true, users: { totalUsers: 0, activeUsers: 0, suspendedUsers: 0, activeSessions: 0, cloudSaves: 0 }, ai: { configuredProviders: 0 }, questionBank: { total: 0, published: 0, draft: 0, reviewing: 0, approved: 0, issues: 0, activeRelease: null }, clientErrors: { open: 0, new24h: 0 }, aiManagement: { encryptionReady: false, managed: 0, enabled: 0 }, runtime: { uptimeSeconds: 60, persistence: 'fixture', nodeVersion: 'fixture' }, recentAudit: [] },
    }
    await adminContext.route('**/api/admin/**', route => {
      const request = route.request(), endpoint = new URL(request.url()).pathname
      if (request.method() !== 'GET' || !values[endpoint]) { writeRequests.push({ url: request.url(), method: request.method() }); return route.abort() }
      stubbedAdminReads.push(endpoint)
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(values[endpoint]) })
    })
    const adminPage = await adminContext.newPage()
    await adminPage.goto(origin + '/admin', { waitUntil: 'domcontentloaded' })
    await adminPage.getByRole('heading', { name: '后台工作台', exact: true }).waitFor()
    const home = adminPage.getByRole('link', { name: 'MATE 管理后台首页', exact: true })
    await assertMark(mark(home), 36, 'admin-shell-get-fixture')
    assert.equal(await home.getAttribute('href'), '/admin')
    await home.screenshot({ path: path.join(output, 'admin-shell-brand-read-only-fixture.png') })
    assert.ok(stubbedAdminReads.includes('/api/admin/auth/me'))
    await adminContext.close()
  })
  await check('no guest account, browser exception, API mutation, or external request occurred', async () => {
    assert.equal(await page.evaluate(() => localStorage.getItem('mate_cloud_token')), null)
    assert.deepEqual(errors, []); assert.deepEqual(writeRequests, []); assert.deepEqual(externalRequests, [])
    const status = await (await fetch(origin + '/api/admin/auth/status')).json()
    assert.equal(status.configured, false)
  })
  console.log(JSON.stringify({ checks: checks.length, buildInfo, isolatedData: true, adminShellReadOnlyStub: true, errors }))
} catch (error) {
  failure = error.stack
  await page?.screenshot({ path: path.join(output, 'ui-failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'ui-validation.json'), JSON.stringify({ checks, failure, errors, writeRequests, externalRequests, geometry, stubbedAdminReads, buildInfo, isolatedData: true, adminShellReadOnlyStub: true, logs }, null, 2))
  await browser?.close()
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill()
    await Promise.race([stopped, new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-brand039-qa-'))
  fs.rmSync(resolved, { recursive: true, force: true })
}
