import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

// Settled 040 feature or later. Isolated guest UI and read-only GET admin fixtures.
// 043 replaces the visual brand descriptor only; older builds retain 学习.
const root = path.resolve(import.meta.dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-brand040-qa-'))
const buildInfo = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'release-info.json'), 'utf8'))
const featureNumber = Number(buildInfo.release.slice(-3))
const descriptor = featureNumber >= 43 ? '追求 坚持' : '学习'
const imageLabel = `MATE ${descriptor}`
const output = path.join(root, 'design', featureNumber >= 43 ? 'brand-043' : 'brand-040', 'ui', buildInfo.release)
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
const logo = locator => locator.locator('[data-brand-logo="mate-learning"]')
const assertLogo = async (locator, width, height, font, label) => {
  await locator.waitFor({ state: 'visible' })
  assert.equal(await locator.count(), 1)
  assert.equal(await locator.getAttribute('role'), 'img')
  assert.equal(await locator.getAttribute('aria-label'), imageLabel)
  assert.equal(await locator.locator('[data-brand-mark]').count(), 0, 'No extra M badge')
  assert.equal(await locator.locator('.mate-brand-study').textContent(), descriptor)
  const value = await locator.evaluate(async element => {
    const image = element.querySelector('img[data-brand-wordmark="mate"]')
    await image.decode()
    const box = image.getBoundingClientRect()
    const text = element.querySelector('.mate-brand-study')
    const rect = item => { const value = item.getBoundingClientRect(); return { x: value.x, y: value.y, width: value.width, height: value.height, right: value.right, bottom: value.bottom } }
    const bounds = element.closest('.sidebar-brand,.app-mobile-header,.admin-login section,.admin-shell aside')
    const style = item => { const css = getComputedStyle(item); return {
      background: css.backgroundColor, shadow: css.boxShadow, border: [css.borderTopWidth, css.borderRightWidth, css.borderBottomWidth, css.borderLeftWidth],
      animation: css.animationName, transform: css.transform } }
    return { source: image.getAttribute('src'), width: box.width, height: box.height,
      complete: image.complete, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
      alt: image.getAttribute('alt'), hidden: image.getAttribute('aria-hidden'),
      attributeWidth: image.getAttribute('width'), attributeHeight: image.getAttribute('height'),
      textFont: getComputedStyle(text).fontSize, textWhiteSpace: getComputedStyle(text).whiteSpace,
      logoBox: rect(element), textBox: rect(text), imageBox: rect(image), parentBox: bounds ? rect(bounds) : null,
      viewportWidth: innerWidth, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth,
      container: style(element), image: style(image), imageCount: element.querySelectorAll('img').length }
  })
  assert.equal(value.source, '/brand/mate-wordmark-040.svg')
  assert.equal(value.complete, true); assert.equal(value.naturalWidth, 124); assert.equal(value.naturalHeight, 32)
  assert.equal(value.alt, ''); assert.equal(value.hidden, 'true'); assert.equal(value.imageCount, 1)
  assert.equal(value.attributeWidth, String(width)); assert.equal(value.attributeHeight, String(height))
  assert.ok(Math.abs(value.width - width) < 0.1 && Math.abs(value.height - height) < 0.1, JSON.stringify(value))
  assert.equal(value.textFont, `${font}px`)
  assert.equal(value.textWhiteSpace, 'nowrap')
  assert.ok(value.logoBox.x >= -0.5 && value.logoBox.right <= value.viewportWidth + 0.5, `Whole logo exceeds viewport: ${JSON.stringify(value)}`)
  assert.ok(value.scrollWidth <= value.clientWidth + 1, `Logo internal overflow: ${JSON.stringify(value)}`)
  for (const box of [value.imageBox, value.textBox]) {
    assert.ok(box.x >= value.logoBox.x - 0.5 && box.right <= value.logoBox.right + 0.5, `Logo child escapes full bounds: ${JSON.stringify(value)}`)
    assert.ok(box.y >= value.logoBox.y - 0.5 && box.bottom <= value.logoBox.bottom + 0.5, `Logo child vertical clipping: ${JSON.stringify(value)}`)
  }
  assert.ok(value.imageBox.right + 4 <= value.textBox.x, `SVG overlaps descriptor: ${JSON.stringify(value)}`)
  if (value.parentBox) assert.ok(value.logoBox.x >= value.parentBox.x - 0.5 && value.logoBox.right <= value.parentBox.right + 0.5, `Logo exceeds its surface: ${JSON.stringify(value)}`)
  for (const item of [value.container, value.image]) {
    assert.equal(item.background, 'rgba(0, 0, 0, 0)'); assert.equal(item.shadow, 'none')
    assert.deepEqual(item.border, ['0px', '0px', '0px', '0px'])
    assert.equal(item.animation, 'none'); assert.equal(item.transform, 'none')
  }
  geometry.push({ label, ...value })
}
const assertSeparated = async (first, second, label, minimumGap = 4) => {
  const [a, b] = await Promise.all([first.boundingBox(), second.boundingBox()])
  assert.ok(a && b, `Both controls visible: ${label}`)
  const gap = b.x - a.x - a.width
  assert.ok(gap >= minimumGap - 0.5, `Brand/control collision ${label}: ${JSON.stringify({ a, b, gap })}`)
  geometry.push({ label, first: a, second: b, gap })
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
  assert.match(buildInfo.release, /^MATE-\d{8}-\d{3}$/, 'Require a settled MATE build')
  assert.ok(buildInfo.release >= 'MATE-20261013-040', 'Require the 040 wordmark feature or later')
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

  await check('wordmark and matching M favicon are transparent self-contained path-only SVGs', async () => {
    const responses = await Promise.all(['/brand/mate-wordmark-040.svg', '/brand/mate-mark-040.svg', '/favicon.svg?v=040'].map(route => fetch(origin + route)))
    for (const response of responses) { assert.equal(response.status, 200); assert.match(response.headers.get('content-type'), /^image\/svg\+xml/) }
    const [wordmark, mark, favicon] = await Promise.all(responses.map(response => response.text()))
    assert.match(wordmark, /viewBox="0 0 124 32"/); assert.match(mark, /viewBox="0 0 32 32"/)
    const wordPaths = wordmark.match(/<path\b[^>]*\/>/g), markPaths = mark.match(/<path\b[^>]*\/>/g)
    assert.equal(wordPaths.length, 5); assert.equal(markPaths.length, 2)
    assert.deepEqual(wordPaths.slice(0, 2), markPaths, 'The wordmark first M is the favicon, not a second badge')
    const pathData = svg => [...svg.matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map(match => match[1])
    assert.deepEqual(pathData(favicon), pathData(mark))
    assert.match(favicon, /viewBox="0 0 32 32"/)
    for (const svg of [wordmark, mark, favicon]) assert.doesNotMatch(svg, /<(?:rect|script|filter|image|foreignObject|animate|text)\b|(?:href|url\(|https?:\/\/)(?!www\.w3\.org)/i)
    const iconPage = await context.newPage()
    await iconPage.emulateMedia({ colorScheme: 'light' }); await iconPage.goto(origin + '/favicon.svg?v=040')
    assert.equal(await iconPage.locator('.mark-base').evaluate(element => getComputedStyle(element).fill), 'rgb(38, 57, 79)')
    await iconPage.emulateMedia({ colorScheme: 'dark' })
    assert.equal(await iconPage.locator('.mark-base').evaluate(element => getComputedStyle(element).fill), 'rgb(237, 243, 251)')
    assert.equal(await iconPage.locator('.mark-fold').evaluate(element => getComputedStyle(element).fill), 'rgb(138, 184, 241)')
    await iconPage.close()
    await goto('/vocabulary')
    assert.equal(await page.locator('link[rel="icon"]').getAttribute('href'), '/favicon.svg?v=040')
  })
  await check(`desktop sidebar displays borderless ${imageLabel} with no separate M badge`, async () => {
    const home = page.locator('#app-sidebar').getByRole('link', { name: 'MATE 学习首页', exact: true })
    await assertLogo(logo(home), 101, 26, 18, 'desktop-sidebar')
    assert.equal(await home.getAttribute('href'), '/')
    assert.equal(await home.locator('[data-brand-mark]').count(), 0)
    await page.locator('.sidebar-brand').screenshot({ path: path.join(output, 'desktop-sidebar-brand.png') })
    await logo(home).screenshot({ path: path.join(output, 'brand-motto-desktop.png') })
    await page.locator('#app-sidebar').screenshot({ path: path.join(output, 'desktop-sidebar.png') })
    await page.screenshot({ path: path.join(output, 'vocabulary-desktop.png') })
  })
  await check('keyboard homepage link and static reduced-motion dimensions remain intact', async () => {
    const home = page.locator('#app-sidebar').getByRole('link', { name: 'MATE 学习首页', exact: true })
    await home.focus(); assert.equal(await home.evaluate(element => element === document.activeElement), true)
    await page.keyboard.press('Enter'); await page.waitForURL(origin + '/')
    await page.waitForFunction(() => document.querySelector('#app-route-surface')?.dataset.motionState === 'idle')
    const wordmark = page.locator('#app-sidebar img[data-brand-wordmark="mate"]')
    const first = await wordmark.boundingBox(); await page.waitForTimeout(200); const next = await wordmark.boundingBox()
    assert.deepEqual(first, next)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await assertLogo(logo(page.locator('#app-sidebar')), 101, 26, 18, 'reduced-motion-sidebar')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
  })
  await check('phone and expanded-foldable mobile headers and drawers fit the entire wordmark without control collisions', async () => {
    for (const width of featureNumber >= 42 ? [390, 320, 840] : [390, 320]) {
      await page.setViewportSize({ width, height: 844 }); await goto('/vocabulary')
      const header = page.locator('.app-mobile-header')
      await assertLogo(logo(header), 85, 22, 16, `mobile-${width}-header`)
      await assertSeparated(header.getByRole('button', { name: '打开导航', exact: true }), logo(header), `mobile-${width}-menu-logo`)
      await assertSeparated(logo(header), header.getByRole('link', { name: /^存档状态：/ }), `mobile-${width}-logo-login`)
      await checkOverflow(width, `mobile-${width}-header`)
      await header.screenshot({ path: path.join(output, `mobile${width}-header.png`) })
      await page.getByRole('button', { name: '打开导航', exact: true }).click()
      const drawer = page.getByRole('dialog', { name: '主导航', exact: true })
      await page.waitForFunction(() => document.querySelector('#app-sidebar.nav-open')?.getBoundingClientRect().left >= -0.01)
      await assertLogo(logo(drawer), featureNumber >= 43 ? 85 : 101, featureNumber >= 43 ? 22 : 26, featureNumber >= 43 ? 16 : 18, `mobile-${width}-drawer`)
      await assertSeparated(logo(drawer), drawer.getByRole('button', { name: '关闭导航', exact: true }), `mobile-${width}-logo-close`)
      if (featureNumber >= 41) assert.equal(await drawer.locator('.brand-caption').textContent(), 'FLY TO NEXT LEVEL')
      await checkOverflow(width, `mobile-${width}-drawer`)
      const box = await logo(drawer).boundingBox()
      assert.ok(box.x >= 0 && box.x + box.width <= width, JSON.stringify(box))
      await drawer.locator('.sidebar-brand').screenshot({ path: path.join(output, `mobile${width}-drawer-brand.png`) })
      await page.keyboard.press('Escape'); await drawer.waitFor({ state: 'hidden' })
    }
  })
  if (featureNumber >= 41) await check('FLY TO NEXT LEVEL stays exact, static and contained after the descriptor change', async () => {
    await page.setViewportSize({ width: 1440, height: 900 }); await goto('/vocabulary')
    const caption = page.locator('#app-sidebar .brand-caption')
    assert.equal(await caption.textContent(), 'FLY TO NEXT LEVEL')
    assert.equal(await page.getByText('每天，学得更明白', { exact: true }).count(), 0)
    const value = await caption.evaluate(element => {
      const css = getComputedStyle(element), box = element.getBoundingClientRect(), brand = element.closest('.sidebar-brand').getBoundingClientRect()
      return { fontStyle: css.fontStyle, fontSize: css.fontSize, letterSpacing: css.letterSpacing, fontFamily: css.fontFamily,
        animation: css.animationName, transform: css.transform, left: box.left, right: box.right, brandLeft: brand.left, brandRight: brand.right,
        scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }
    })
    assert.equal(value.fontStyle, 'italic'); assert.equal(value.fontSize, '10px'); assert.equal(value.letterSpacing, '1.4px')
    assert.match(value.fontFamily, /Trebuchet MS/); assert.match(value.fontFamily, /Segoe UI/)
    assert.equal(value.animation, 'none'); assert.equal(value.transform, 'none')
    assert.ok(value.left >= value.brandLeft && value.right <= value.brandRight); assert.ok(value.scrollWidth <= value.clientWidth + 1)
    geometry.push({ label: 'unchanged-caption', ...value })
  })
  await check(`student login retains all controls and the larger transparent ${imageLabel} brand`, async () => {
    for (const width of [1440, 840, 390, 320]) {
      await page.setViewportSize({ width, height: 900 }); await goto('/login')
      await assertLogo(logo(page.locator('#app-main')), 124, 32, 22, `student-login-${width}`)
      await checkOverflow(width, `student-login-${width}`)
      await page.getByLabel('用户名', { exact: true }).fill('brand040-guest-check')
      await page.getByLabel('密码', { exact: true }).fill('not-a-submitted-password')
      assert.equal(await page.getByRole('button', { name: '登录', exact: true }).last().isEnabled(), true)
      await page.getByRole('button', { name: '注册', exact: true }).click()
      assert.equal(await page.getByLabel('确认密码', { exact: true }).isVisible(), true)
      await logo(page.locator('#app-main')).screenshot({ path: path.join(output, `student-login-${width}-brand.png`) })
    }
  })
  await check('admin login at desktop, tablet and phone widths uses the same borderless logo without initialization', async () => {
    for (const width of [1440, 1024, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(origin + '/admin', { waitUntil: 'domcontentloaded' })
      await page.getByText('尚未初始化管理员', { exact: true }).waitFor()
      await assertLogo(logo(page.locator('.admin-login')), 101, 26, 18, `admin-unconfigured-login-${width}`)
      await checkOverflow(width, `admin-unconfigured-login-${width}`)
      assert.equal(await page.getByPlaceholder('请输入管理员账号').isDisabled(), true)
      assert.equal(await page.locator('.admin-login [data-brand-mark]').count(), 0)
      await page.locator('.admin-login section').last().screenshot({ path: path.join(output, `admin-unconfigured-login-${width}.png`) })
    }
  })
  await check('admin shell compact brand is visible using synthetic read-only GET session data', async () => {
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
    for (const width of [1440, 1024]) {
      await adminPage.setViewportSize({ width, height: 900 })
      await adminPage.goto(origin + '/admin', { waitUntil: 'domcontentloaded' })
      await adminPage.getByRole('heading', { name: '后台工作台', exact: true }).waitFor()
      const home = adminPage.getByRole('link', { name: 'MATE 学习管理后台首页', exact: true })
      await assertLogo(logo(home), 85, 22, 16, `admin-shell-get-fixture-${width}`)
      await assertSeparated(logo(home), adminPage.getByRole('link', { name: '返回学习端', exact: true }), `admin-shell-${width}-brand-return`)
      assert.equal(await home.getAttribute('href'), '/admin')
      assert.equal(await home.locator('[data-brand-mark]').count(), 0)
      await home.screenshot({ path: path.join(output, `admin-shell-brand-${width}-read-only-fixture.png`) })
    }
    assert.ok(stubbedAdminReads.includes('/api/admin/auth/me'))
    await adminContext.close()
  })
  await check('no real account, browser exception, API mutation or external request occurred', async () => {
    assert.equal(await page.evaluate(() => localStorage.getItem('mate_cloud_token')), null)
    assert.deepEqual(errors, []); assert.deepEqual(writeRequests, []); assert.deepEqual(externalRequests, [])
    const status = await (await fetch(origin + '/api/admin/auth/status')).json()
    assert.equal(status.configured, false)
    assert.deepEqual(await (await fetch(origin + '/release-info.json')).json(), buildInfo, 'Build must remain frozen during UI checks')
  })
  console.log(JSON.stringify({ checks: checks.length, descriptor, buildInfo, isolatedData: true, adminShellReadOnlyStub: true, errors }))
} catch (error) {
  failure = error.stack
  await page?.screenshot({ path: path.join(output, 'ui-failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'ui-validation.json'), JSON.stringify({ checks, descriptor, failure, errors, writeRequests, externalRequests, geometry, stubbedAdminReads, buildInfo, isolatedData: true, adminShellReadOnlyStub: true, logs }, null, 2))
  await browser?.close()
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill()
    await Promise.race([stopped, new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-brand040-qa-'))
  fs.rmSync(resolved, { recursive: true, force: true })
}
