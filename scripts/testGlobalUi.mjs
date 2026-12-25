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
const baseline = process.argv.includes('--baseline')
const output = process.env.GLOBAL_UI_OUTPUT_DIR
  ? path.resolve(process.env.GLOBAL_UI_OUTPUT_DIR)
  : path.join(root, 'design', `global-ui-026-${baseline ? 'before' : 'after'}`)
fs.mkdirSync(output, { recursive: true })
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-global-ui-'))
const executablePath = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(file => fs.existsSync(file))
assert.ok(executablePath, 'Edge is required for isolated UI verification')
const port = await new Promise(resolve => { const probe = http.createServer(); probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) }) })
const origin = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp, MATE_ADMIN_BOOTSTRAP_USERNAME: 'uiqaadmin', MATE_ADMIN_BOOTSTRAP_PASSWORD: 'UiQaAdminPassword1234', ADMIN_COOKIE_SECURE: 'false' } })
let browser
let logs = ''
server.stderr.on('data', chunk => { logs += String(chunk) })
const errors = []
const metrics = []
const routes = ['/', '/lessons', '/planner', '/learning-path', '/volunteer-goal', '/practice', '/vocabulary', '/dictation', '/exam', '/ai-teacher', '/wrongbook', '/stats', '/achievements', '/settings', '/tutorial', '/login']
const screenshot = async (page, name) => {
  await page.locator('main').first().evaluate(element => { element.scrollTop = 0 }).catch(() => {})
  await page.screenshot({ path: path.join(output, `${name}.png`) })
}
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
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  await context.addInitScript(() => {
    window.__uiLongTasks = []
    try { new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__uiLongTasks.push(entry.duration) }).observe({ type: 'longtask', buffered: true }) } catch { /* optional metric */ }
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => { if (msg.type() === 'error' && !msg.text().includes('401')) errors.push(msg.text()) })
  for (const route of routes) {
    await page.goto(`${origin}${route}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(100)
    assert.equal(await page.getByText('页面暂时无法继续', { exact: true }).count(), 0, `${route} crashed`)
    assert.ok(await page.locator('h1,h2').count(), `${route} did not finish loading`)
    if (['/', '/lessons', '/dictation', '/settings'].includes(route)) await screenshot(page, `desktop-${route === '/' ? 'home' : route.slice(1)}`)
    metrics.push(await page.evaluate(route => ({ route, jsBytes: performance.getEntriesByType('resource').filter(r => r.name.endsWith('.js')).reduce((sum, r) => sum + r.decodedBodySize, 0), jsResources: performance.getEntriesByType('resource').filter(r => r.name.endsWith('.js')).length, domNodes: document.querySelectorAll('*').length, activeAnimations: document.getAnimations().filter(a => a.playState === 'running').length, longTasks: window.__uiLongTasks.length, longTaskMs: Math.round(window.__uiLongTasks.reduce((sum, n) => sum + n, 0)) }), route))
  }
  await page.setViewportSize({ width: 390, height: 844 })
  for (const route of routes) {
    await page.goto(`${origin}${route}`, { waitUntil: 'networkidle' })
    if (!baseline) await fits(page, route)
    if (['/', '/lessons', '/dictation', '/settings'].includes(route)) await screenshot(page, `mobile-${route === '/' ? 'home' : route.slice(1)}`)
  }
  if (!baseline) {
    // Navigation uses a nested scroll container; POP must restore it after
    // lazy content has loaded without remounting the global account shell.
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto(`${origin}/lessons`, { waitUntil: 'networkidle' })
    await page.locator('main').evaluate(e => { e.scrollTop = 240 })
    const previousScroll = await page.locator('main').evaluate(e => e.scrollTop)
    await page.getByRole('link', { name: '随机练习', exact: true }).click()
    await page.waitForURL(`${origin}/practice`)
    await page.waitForFunction(() => document.querySelector('main').scrollTop === 0)
    await page.goBack({ waitUntil: 'networkidle' })
    await page.waitForFunction(expected => Math.abs(document.querySelector('main').scrollTop - expected) < 2, previousScroll)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`${origin}/lessons`, { waitUntil: 'networkidle' })
    const toggle = page.getByRole('button', { name: '打开导航', exact: true })
    await toggle.click()
    await page.getByRole('button', { name: '关闭导航', exact: true }).last().waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.querySelector('.app-sidebar').getBoundingClientRect().left >= -.5)
    assert.equal(await page.locator('main').evaluate(e => e.inert), true, 'Drawer must isolate background focus')
    await screenshot(page, 'mobile-navigation')
    await page.keyboard.press('Escape')
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false', 'Escape must close drawer')
    await page.waitForTimeout(250)
    assert.equal(await toggle.evaluate(e => document.activeElement === e), true, 'Close must restore focus')
    await toggle.click()
    await page.getByRole('link', { name: '单词表', exact: true }).click()
    await page.waitForURL(`${origin}/vocabulary`)
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false', 'Route selection must close drawer')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await toggle.click()
    await page.waitForTimeout(100)
    assert.equal(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length), 0, 'Reduced motion must stop interface animations')
    await page.keyboard.press('Escape')
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(`${origin}/admin`, { waitUntil: 'networkidle' })
  await page.getByPlaceholder('请输入管理员账号').fill('uiqaadmin')
  await page.getByPlaceholder('请输入密码').fill('UiQaAdminPassword1234')
  await page.getByRole('button', { name: /安全登录/ }).click()
  await page.getByRole('heading', { name: '后台工作台' }).waitFor()
  await screenshot(page, 'desktop-admin')
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('\n')}`)
  fs.writeFileSync(path.join(output, 'metrics.json'), `${JSON.stringify({ baseline, metrics, browserErrors: errors.length, buildInfo }, null, 2)}\n`)
  const first = metrics[0]
  const beforePath = path.join(root, 'design/global-ui-026-before/metrics.json')
  const before = !baseline && fs.existsSync(beforePath) ? JSON.parse(fs.readFileSync(beforePath, 'utf8')).metrics[0] : null
  console.log(JSON.stringify({ ok: true, mode: baseline ? 'baseline' : 'final', routes: routes.length, mobile390: baseline ? 'capture-only' : 'passed', drawerKeyboard: baseline ? 'not-checked' : 'passed', reducedMotion: baseline ? 'not-checked' : 'passed', initialJsBytes: first.jsBytes, beforeInitialJsBytes: before?.jsBytes, browserErrors: errors.length, buildInfo, output }, null, 2))
} finally {
  await browser?.close()
  server.kill()
  await new Promise(resolve => { if (server.exitCode !== null) resolve(); else { server.once('exit', resolve); setTimeout(resolve, 3000) } })
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-global-ui-'), 'Unsafe temp cleanup target')
  fs.rmSync(resolved, { recursive: true, force: true })
}
