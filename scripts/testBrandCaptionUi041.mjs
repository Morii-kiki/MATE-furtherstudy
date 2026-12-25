import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

// Settled 041 guest-only caption checks. No account, API mutation or external network.
const root = path.resolve(import.meta.dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-brand041-qa-'))
const release = JSON.parse(fs.readFileSync(path.join(root, 'dist/release-info.json'), 'utf8'))
const output = path.join(root, 'design/brand-041/ui')
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(file => fs.existsSync(file))
const port = await new Promise(resolve => {
  const probe = http.createServer()
  probe.listen(0, '127.0.0.1', () => { const port = probe.address().port; probe.close(() => resolve(port)) })
})
const origin = `http://127.0.0.1:${port}`
const checks = [], geometry = [], errors = [], writes = [], externalRequests = []
let server, browser, page, failure, logs = ''
const check = async (name, run) => { await run(); checks.push(name); console.log(`PASS ${name}`) }
const settled = async () => page.waitForFunction(() => document.querySelector('#app-route-surface')?.dataset.motionState === 'idle')
const caption = () => page.locator('#app-sidebar .brand-caption')
const capture = async element => element.evaluate(element => {
  const box = element.getBoundingClientRect(), css = getComputedStyle(element)
  return { text: element.textContent, x: box.x, y: box.y, width: box.width, height: box.height,
    fontFamily: css.fontFamily, fontSize: css.fontSize, fontStyle: css.fontStyle, fontWeight: css.fontWeight,
    lineHeight: css.lineHeight, letterSpacing: css.letterSpacing, whiteSpace: css.whiteSpace,
    color: css.color, animation: css.animationName, transform: css.transform,
    scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }
})

try {
  assert.ok(edge, 'Microsoft Edge required')
  assert.equal(release.release, 'MATE-20261013-041'); assert.equal(release.bundleRevision, 1); assert.equal(release.snapshotSchema, 7)
  fs.mkdirSync(output, { recursive: true })
  server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DATA_DIR: temp, HOST: '127.0.0.1', PORT: String(port), ADMIN_COOKIE_SECURE: 'false' } })
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs = `${logs}${chunk}`.slice(-8000) })
  let ready = false
  for (let attempt = 0; attempt < 200; attempt++) {
    try { ready = (await fetch(origin + '/api/auth/me')).status === 401 } catch { /* wait for isolated service */ }
    if (ready) break
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(ready, 'Isolated guest server ready')
  browser = await chromium.launch({ executablePath: edge, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'no-preference', timezoneId: 'Asia/Hong_Kong' })
  await context.route('**/*', route => {
    const request = route.request(), url = request.url()
    if (url.startsWith(origin + '/')) {
      if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return route.continue()
      writes.push({ url, method: request.method() }); return route.abort()
    }
    if (url.startsWith('data:') || url.startsWith('blob:')) return route.continue()
    externalRequests.push(url); return route.abort()
  })
  page = await context.newPage(); page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin + '/vocabulary', { waitUntil: 'domcontentloaded' }); await settled()

  await check('desktop replaces the old subtitle with exact FLY TO NEXT LEVEL and preserves MATE 学习 SVG', async () => {
    assert.equal(await caption().textContent(), 'FLY TO NEXT LEVEL')
    assert.equal(await page.getByText('每天，学得更明白', { exact: true }).count(), 0)
    const logo = page.locator('#app-sidebar [data-brand-logo="mate-learning"]')
    assert.equal(await logo.getAttribute('aria-label'), 'MATE 学习')
    assert.equal(await logo.locator('.mate-brand-study').textContent(), '学习')
    assert.equal(await logo.locator('img').getAttribute('src'), '/brand/mate-wordmark-040.svg')
    await logo.locator('img').evaluate(image => image.decode())
    assert.equal(await page.locator('link[rel="icon"]').getAttribute('href'), '/favicon.svg?v=040')
  })
  await check('light italic system-font caption is static, fits desktop brand and is captured', async () => {
    const value = await capture(caption()); geometry.push({ surface: 'desktop', ...value })
    assert.equal(value.fontStyle, 'italic'); assert.equal(value.fontWeight, '600'); assert.equal(value.fontSize, '10px')
    assert.equal(value.lineHeight, '14px'); assert.equal(value.letterSpacing, '1.4px'); assert.equal(value.whiteSpace, 'nowrap')
    assert.match(value.fontFamily, /Trebuchet MS/); assert.match(value.fontFamily, /Segoe UI/)
    assert.equal(value.color, 'rgb(96, 114, 140)'); assert.equal(value.animation, 'none'); assert.equal(value.transform, 'none')
    assert.ok(value.scrollWidth <= value.clientWidth + 1)
    const brand = await page.locator('.sidebar-brand').boundingBox()
    assert.ok(value.x >= brand.x && value.x + value.width <= brand.x + brand.width)
    await page.locator('.sidebar-brand').screenshot({ path: path.join(output, 'desktop-sidebar-brand.png') })
    console.log(`SCREENSHOT ${path.join(output, 'desktop-sidebar-brand.png')}`)
  })
  await check('390px and 320px drawers show the entire caption without colliding with close controls; compact headers remain uncluttered', async () => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      const header = page.locator('.app-mobile-header')
      await header.waitFor({ state: 'visible' })
      assert.equal(await header.locator('.brand-caption').count(), 0)
      assert.equal(await header.locator('[data-brand-logo="mate-learning"]').count(), 1)
      await page.getByRole('button', { name: '打开导航', exact: true }).click()
      const drawer = page.getByRole('dialog', { name: '主导航', exact: true })
      await page.waitForFunction(() => document.querySelector('#app-sidebar.nav-open')?.getBoundingClientRect().left >= -0.01)
      const value = await capture(caption()), close = await drawer.getByRole('button', { name: '关闭导航', exact: true }).boundingBox()
      geometry.push({ surface: `drawer-${width}`, ...value, close })
      assert.equal(value.text, 'FLY TO NEXT LEVEL'); assert.ok(value.x >= 0 && value.x + value.width <= width)
      assert.ok(value.scrollWidth <= value.clientWidth + 1); assert.ok(value.x + value.width + 8 <= close.x)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      await drawer.locator('.sidebar-brand').screenshot({ path: path.join(output, `mobile${width}-drawer-brand.png`) })
      await header.screenshot({ path: path.join(output, `mobile${width}-header.png`) })
      await page.keyboard.press('Escape'); await drawer.waitFor({ state: 'hidden' })
    }
  })
  await check('homepage keyboard navigation and reduced-motion retain the exact static caption', async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const home = page.locator('#app-sidebar').getByRole('link', { name: 'MATE 学习首页', exact: true })
    await home.focus(); assert.equal(await home.evaluate(element => element === document.activeElement), true)
    await page.keyboard.press('Enter'); await page.waitForURL(origin + '/'); await settled()
    const before = await caption().boundingBox()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const after = await caption().boundingBox(); assert.deepEqual(after, before)
    const value = await capture(caption()); geometry.push({ surface: 'reduced-motion', ...value })
    assert.equal(value.text, 'FLY TO NEXT LEVEL'); assert.equal(value.animation, 'none'); assert.equal(value.transform, 'none')
  })
  await check('guest-only checks produce zero browser errors, account writes or external/font requests', async () => {
    assert.equal(await page.evaluate(() => localStorage.getItem('mate_cloud_token')), null)
    assert.deepEqual(errors, []); assert.deepEqual(writes, []); assert.deepEqual(externalRequests, [])
  })
  console.log(JSON.stringify({ checks: checks.length, release: release.release, isolatedData: true, errors, writes, externalRequests }))
} catch (error) {
  failure = error.stack
  await page?.screenshot({ path: path.join(output, 'ui-failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'ui-validation.json'), JSON.stringify({ checks, failure, release, geometry, errors, writes, externalRequests, isolatedData: true, logs }, null, 2))
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise(resolve => server.once('exit', resolve)); server.kill()
    await Promise.race([stopped, new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-brand041-qa-'))
  fs.rmSync(resolved, { recursive: true, force: true })
}
