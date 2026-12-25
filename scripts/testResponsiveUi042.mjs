import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

// Run only against the root's settled 042 build. This suite has a new DATA_DIR,
// new Edge profiles, guest fixtures and one explicitly synthetic lesson account.
// Viewports/API mocks are not physical devices, Safari or real keyboard tests.
const root = path.resolve(import.meta.dirname, '..')
const release = JSON.parse(fs.readFileSync(path.join(root, 'dist/release-info.json'), 'utf8'))
const output = path.join(root, 'design/responsive-042/ui')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-responsive042-qa-'))
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync)
const port = await new Promise(resolve => {
  const probe = http.createServer()
  probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) })
})
const origin = `http://127.0.0.1:${port}`
const collect = process.argv.includes('--collect')
const sizes = [
  { width: 320, height: 720 }, { width: 360, height: 780 }, { width: 390, height: 844 },
  { width: 600, height: 900 }, { width: 840, height: 900 }, { width: 1024, height: 768 },
  { width: 900, height: 420 }, { width: 1440, height: 900 },
]
const routes = ['/', '/volunteer-goal', '/learning-path', '/planner', '/lessons', '/practice', '/vocabulary', '/dictation', '/exam', '/ai-teacher', '/wrongbook', '/stats', '/achievements', '/tutorial', '/settings', '/login']
const checks = [], geometry = [], errors = [], blockedWrites = [], fixtureWrites = [], external = [], aiRequests = [], routeFailures = [], stubbedAdminReads = []
let browser, server, page, failure, logs = ''
const check = async (name, run) => {
  try { await run(); checks.push({ name, passed: true }); console.log(`PASS ${name}`) }
  catch (error) {
    checks.push({ name, passed: false, error: error.message })
    await page?.screenshot({ path: path.join(output, `check-failure-${checks.length}.png`) }).catch(() => {})
    if (!collect) throw error
    console.log(`FAIL ${name}: ${error.message}`)
  }
}
const waitRoute = async (page, pathname) => {
  await page.waitForFunction(expected => {
    const surface = document.querySelector('#app-route-surface')
    return location.pathname === expected && surface?.dataset.motionState === 'idle' && !surface.inert
      && [...surface.querySelectorAll('h1,h2')].some(element => element.getBoundingClientRect().height > 0)
  }, pathname)
  assert.equal(await page.getByText('页面暂时无法继续', { exact: true }).count(), 0, `${pathname} render crash`)
  await page.evaluate(() => document.fonts.ready)
}
const goto = async (page, pathname) => {
  await page.goto(origin + pathname, { waitUntil: 'domcontentloaded' })
  await waitRoute(page, pathname)
}
const resize = async (page, size) => {
  await page.setViewportSize(size)
  if (!await page.locator('.app-shell,.admin-shell,.admin-login').count()) return
  // Compact can stay compact across a resize. Waiting on only that enum would
  // sample the previous dimensions before the provider's coalesced rAF commits.
  await page.waitForFunction(({ width, height }) => {
    const style = document.documentElement.style
    return style.getPropertyValue('--app-viewport-width') === `${width}px`
      && style.getPropertyValue('--app-viewport-height') === `${height}px`
      && document.documentElement.dataset.viewportLayout === (width < 1024 || height < 500 ? 'compact' : 'wide')
  }, size)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
}
const assertVisibleFocus = async (page, label) => {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
  const focus = await page.evaluate(() => {
    const element = document.activeElement, box = element?.getBoundingClientRect()
    return { tag: element?.tagName, id: element?.id, label: element?.getAttribute('aria-label'),
      visible: element !== document.body && element !== document.documentElement && box?.width > 0 && box?.height > 0
        && !element.closest('[inert],[aria-hidden="true"]') && getComputedStyle(element).visibility !== 'hidden' }
  })
  assert.ok(focus.visible, `${label}: focus ended on body/hidden/inert element ${JSON.stringify(focus)}`)
}
const getGeometry = async (page, label) => {
  const value = await page.evaluate(() => {
    const rect = selector => {
      const element = document.querySelector(selector)
      if (!element) return null
      const box = element.getBoundingClientRect(), style = getComputedStyle(element)
      return { x: box.x, y: box.y, right: box.right, bottom: box.bottom, width: box.width, height: box.height,
        clientWidth: element.clientWidth, scrollWidth: element.scrollWidth, clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight, scrollTop: element.scrollTop, inert: element.inert,
        display: style.display, fontSize: style.fontSize }
    }
    const offenders = [...document.querySelectorAll('#app-main *')].filter(element => {
      const box = element.getBoundingClientRect()
      return box.width > 0 && box.right > innerWidth + 1 && getComputedStyle(element).position !== 'fixed'
    }).slice(0, 8).map(element => ({ tag: element.tagName, classes: element.className?.baseVal ?? element.className, text: element.textContent?.slice(0, 70) }))
    return { width: innerWidth, height: innerHeight, documentWidth: document.documentElement.scrollWidth,
      layout: document.documentElement.dataset.viewportLayout, shell: rect('.app-shell'), main: rect('#app-main'),
      header: rect('.app-mobile-header'), surface: rect('#app-route-surface'), ai: rect('.ai-teacher-page'),
      composer: rect('[data-testid="ai-composer"]'), messages: rect('[data-testid="ai-message-scroll"]'),
      input: rect('.ai-composer textarea'), exam: rect('[data-testid="exam-workspace"]'),
      answer: rect('[data-testid="exam-answer-pane"]'), paper: rect('[data-testid="exam-paper-pane"]'), offenders }
  })
  geometry.push({ label, ...value }); return value
}
const fits = (value, label) => {
  assert.ok(value.documentWidth <= value.width + 1, `${label}: document horizontal overflow ${JSON.stringify(value)}`)
  if (value.main) assert.ok(value.main.scrollWidth <= value.main.clientWidth + 1, `${label}: main horizontal overflow ${JSON.stringify(value)}`)
  if (value.shell) {
    assert.ok(value.shell.x >= -1 && value.shell.right <= value.width + 1, `${label}: shell horizontal clipping`)
    assert.ok(value.shell.bottom <= value.height + 1, `${label}: shell bottom outside viewport`)
  }
}
const aiFits = (value, label, bottom = value.height) => {
  fits(value, label)
  assert.ok(value.composer && value.composer.height > 0 && value.composer.bottom <= bottom + 1, `${label}: composer unavailable ${JSON.stringify(value)}`)
  assert.ok(value.messages && value.messages.clientHeight > 0, `${label}: messages have no available height ${JSON.stringify(value)}`)
  assert.ok(value.input && value.input.width >= 50 && value.input.right <= value.width + 1, `${label}: input clipped`)
}
const makePage = async ({ size = sizes[2], account, mocks = false, motion = 'reduce', adminFixture = false } = {}) => {
  const context = await browser.newContext({ viewport: size, reducedMotion: motion, timezoneId: 'Asia/Hong_Kong' })
  if (account) await context.addInitScript(account => { localStorage.setItem('mate_cloud_token', account.token); localStorage.setItem('mate_cloud_user', account.username) }, account)
  if (mocks) await context.addInitScript(() => {
    const state = { width: null, height: null, offsetLeft: 0, offsetTop: 0, scale: 1, segments: null }
    const visual = new EventTarget()
    for (const key of ['width', 'height', 'offsetLeft', 'offsetTop', 'scale']) Object.defineProperty(visual, key, { get: () => state[key] ?? (key === 'width' ? innerWidth : innerHeight) })
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: visual })
    Object.defineProperty(window, 'viewport', { configurable: true, value: { get segments() { return state.segments } } })
    window.__setResponsiveViewport = patch => {
      Object.assign(state, patch)
      visual.dispatchEvent(new Event('resize')); visual.dispatchEvent(new Event('scroll')); dispatchEvent(new Event('resize'))
    }
  })
  await context.route('**/*', route => {
    const request = route.request(), url = request.url(), pathname = new URL(url).pathname
    if (url.startsWith(origin + '/')) {
      if (adminFixture && request.method() === 'GET' && pathname.startsWith('/api/admin/')) {
        const values = {
          '/api/admin/auth/status': { ok: true, configured: true, transportAllowed: true, secureTransport: false, secureCookie: false },
          '/api/admin/auth/me': { ok: true, admin: { username: 'responsive042-read-only-admin', role: 'super_admin', permissions: [] }, expiresAt: Date.now() + 600000 },
          '/api/admin/overview': { ok: true, users: { totalUsers: 0, activeUsers: 0, suspendedUsers: 0, activeSessions: 0, cloudSaves: 0 }, ai: { configuredProviders: 0 }, questionBank: { total: 0, published: 0, draft: 0, reviewing: 0, approved: 0, issues: 0, activeRelease: null }, clientErrors: { open: 0, new24h: 0 }, aiManagement: { encryptionReady: false, managed: 0, enabled: 0 }, runtime: { uptimeSeconds: 60, persistence: 'fixture', nodeVersion: 'fixture' }, recentAudit: [] },
        }
        assert.ok(values[pathname], `unexpected admin fixture read ${pathname}`)
        stubbedAdminReads.push(pathname)
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(values[pathname]) })
      }
      if (/^\/api\/(?:ai\/(?:chat|user-chat)|grade)(?:\/|$)/.test(pathname)) { aiRequests.push(url); return route.abort() }
      if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return route.continue()
      if (account && request.method() === 'PUT' && pathname === '/api/sync/snapshot') {
        fixtureWrites.push({ method: request.method(), pathname, syntheticAccount: true }); return route.continue()
      }
      blockedWrites.push({ method: request.method(), pathname, syntheticAccount: Boolean(account) }); return route.abort()
    }
    if (url.startsWith('data:') || url.startsWith('blob:')) return route.continue()
    external.push(url); return route.abort()
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => dialog.accept())
  return { page, context }
}
const screenshot = (page, name) => page.screenshot({ path: path.join(output, `${name}.png`) })
const selectAnswerTab = async page => {
  const button = page.getByTestId('exam-answer-tab')
  if (await button.isVisible()) await button.click()
}
const startExam = async (page, subject = 'english') => {
  await goto(page, '/exam')
  if (subject === 'math') await page.getByRole('button', { name: '高等数学', exact: true }).click()
  await page.getByRole('button', { name: '查看须知并进入考场', exact: true }).click()
  await page.getByTestId('exam-start').click(); await page.getByTestId('exam-workspace').waitFor()
  await selectAnswerTab(page)
}

try {
  assert.ok(edge, 'Microsoft Edge required')
  assert.equal(release.release, 'MATE-20261014-042'); assert.equal(release.bundleRevision, 1); assert.equal(release.snapshotSchema, 7)
  fs.mkdirSync(output, { recursive: true })
  server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DATA_DIR: temp, HOST: '127.0.0.1', PORT: String(port), ADMIN_COOKIE_SECURE: 'false' } })
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs = `${logs}${chunk}`.slice(-12000) })
  let ready = false
  for (let index = 0; index < 150; index++) {
    try { ready = (await fetch(origin + '/api/auth/me')).status === 401 } catch { /* wait for temp server */ }
    if (ready) break
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(ready, `Isolated server failed to start: ${logs}`)
  browser = await chromium.launch({ executablePath: edge, headless: true })
  const guest = await makePage(); page = guest.page
  for (const width of [320, 840]) await check(`${width}px all 16 student routes settle without document/main horizontal overflow`, async () => {
    await resize(page, { width, height: 900 })
    const failed = []
    for (const pathname of routes) {
      await goto(page, pathname)
      try { fits(await getGeometry(page, `${width}:${pathname}`), `${width}:${pathname}`) }
      catch (error) {
        if (!collect) throw error
        failed.push(pathname); routeFailures.push({ width, pathname, error: error.message })
        await screenshot(page, `overflow-${width}-${pathname === '/' ? 'dashboard' : pathname.slice(1)}`)
      }
    }
    assert.deepEqual(failed, [], `${width}px overflowing routes`)
  })
  for (const pathname of ['/vocabulary', '/lessons', '/ai-teacher']) await check(`${pathname} fits the eight phone/expanded/landscape/desktop sizes`, async () => {
    await goto(page, pathname)
    for (const size of sizes) {
      await resize(page, size)
      await page.waitForFunction(({ width, height }) => document.documentElement.dataset.viewportLayout === (width < 1024 || height < 500 ? 'compact' : 'wide'), size)
      const value = await getGeometry(page, `${size.width}x${size.height}:${pathname}`)
      if (pathname === '/ai-teacher') aiFits(value, `${size.width}:${pathname}`); else fits(value, `${size.width}:${pathname}`)
      if (pathname === '/vocabulary' && [320, 390].includes(size.width)) {
        const summary = await page.locator('.vocabulary-summary-grid').evaluate(element => ({
          columns: getComputedStyle(element).gridTemplateColumns.split(' ').length,
          cards: [...element.children].map(card => {
            const box = card.getBoundingClientRect(), number = card.querySelector('strong'), numberBox = number?.getBoundingClientRect()
            return { text: card.textContent, x: box.x, y: box.y, right: box.right, bottom: box.bottom,
              number: number?.textContent, numberWidth: numberBox?.width, numberHeight: numberBox?.height,
              clipped: card.scrollWidth > card.clientWidth + 1, font: number ? getComputedStyle(number).fontSize : null }
          }),
        }))
        assert.equal(summary.columns, 2, `${size.width}px vocabulary summary must use two columns`)
        assert.equal(summary.cards.length, 4)
        assert.ok(Math.abs(summary.cards[0].y - summary.cards[1].y) <= 1 && Math.abs(summary.cards[2].y - summary.cards[3].y) <= 1)
        assert.ok(summary.cards[2].y > summary.cards[0].y && summary.cards[1].x > summary.cards[0].x)
        assert.deepEqual(summary.cards.map(card => card.number), ['7,100', '0', '0', '0'])
        for (const card of summary.cards) assert.ok(card.numberWidth > 0 && card.numberHeight >= 26 && card.font === '26px'
          && !card.clipped && card.x >= 0 && card.right <= size.width + 1 && card.bottom < size.height, `${size.width}px unreadable summary ${JSON.stringify(summary)}`)
      }
      if (pathname === '/vocabulary' && size.width === 390) await screenshot(page, 'mobile-vocabulary')
      if (pathname === '/lessons' && size.width === 840) await screenshot(page, 'expanded-lessons')
      if (pathname === '/ai-teacher' && size.height === 420) await screenshot(page, 'ai-short-height')
    }
    if (pathname === '/vocabulary') {
      await resize(page, { width: 390, height: 844 })
      const query = page.getByRole('textbox', { name: '搜索单词', exact: true })
      await query.fill('ab')
      const word = page.locator('.vocabulary-word-row').nth(2)
      await word.scrollIntoViewIfNeeded()
      const before = await page.locator('#app-main').evaluate(element => element.scrollTop)
      await word.click()
      const detail = page.getByRole('dialog', { name: '单词参考', exact: true })
      await detail.waitFor({ state: 'visible' })
      assert.equal(await detail.locator('[data-audio-icon="speaker"]').count(), 1, 'mobile word reference loses pronunciation control')
      const box = await detail.boundingBox()
      assert.ok(box.x >= 0 && box.x + box.width <= 391 && box.y + box.height <= 845)
      await screenshot(page, 'mobile-word-reference')
      await detail.getByRole('button', { name: '关闭对话框', exact: true }).click()
      await detail.waitFor({ state: 'hidden' })
      assert.equal(await query.inputValue(), 'ab')
      assert.ok(Math.abs(await page.locator('#app-main').evaluate(element => element.scrollTop) - before) <= 2, 'closing word reference loses list scroll position')
      await page.locator('.vocabulary-detail-trigger').click(); await detail.waitFor({ state: 'visible' })
      await resize(page, { width: 1440, height: 900 })
      await detail.waitFor({ state: 'hidden' })
      await assertVisibleFocus(page, 'word reference automatic close on expansion')
      assert.ok(await page.locator('.vocabulary-reference-panel').isVisible(), 'expanded viewport should use inline reference')
      await resize(page, { width: 840, height: 900 })
      for (const control of [query, page.getByRole('combobox', { name: '词库范围', exact: true }), page.getByRole('combobox', { name: '学习状态', exact: true }), page.getByRole('button', { name: '随机一词', exact: true })]) {
        await control.scrollIntoViewIfNeeded()
        const box = await control.boundingBox()
        assert.ok(box.width >= 40 && box.x >= 0 && box.x + box.width <= 841, '840px vocabulary filter clipped')
      }
    }
  })
  await check('compact navigation opens at 840px, traps focus, then wide resize removes inert/backdrop and restores accessible navigation', async () => {
    await resize(page, { width: 840, height: 900 }); await goto(page, '/vocabulary')
    const toggle = page.getByRole('button', { name: '打开导航', exact: true })
    await toggle.click()
    const drawer = page.getByRole('dialog', { name: '主导航', exact: true }); await drawer.waitFor({ state: 'visible' })
    assert.equal(await page.locator('#app-main').evaluate(element => element.inert), true)
    await page.keyboard.press('Tab'); assert.ok(await drawer.evaluate(element => element.contains(document.activeElement)))
    await resize(page, { width: 1200, height: 900 })
    await page.waitForFunction(() => !document.querySelector('#app-main').inert && document.documentElement.dataset.viewportLayout === 'wide')
    assert.equal(await page.locator('.mobile-nav-backdrop.nav-open').count(), 0)
    assert.equal(await page.locator('#app-sidebar').getAttribute('aria-hidden'), 'false')
    await resize(page, { width: 360, height: 780 }); await toggle.waitFor({ state: 'visible' })
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
    assert.equal(await page.locator('#app-sidebar').evaluate(element => element.inert), true)
    await toggle.click(); await page.keyboard.press('Escape'); await drawer.waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '打开导航')
  })
  await check('fold/unfold 360→840→1200→360 retains unsent AI draft and composer/send control', async () => {
    await goto(page, '/ai-teacher')
    const input = page.locator('.ai-composer textarea'), draft = '折叠形态回归测试：保留尚未发送的草稿。'
    await input.fill(draft)
    for (const width of [360, 840, 1200, 360]) {
      await resize(page, { width, height: 780 })
      await page.waitForFunction(width => document.documentElement.dataset.viewportLayout === (width < 1024 ? 'compact' : 'wide'), width)
      assert.equal(await input.inputValue(), draft)
      aiFits(await getGeometry(page, `draft-fold-${width}`), `draft-fold-${width}`)
      assert.ok(await page.getByRole('button', { name: '发送', exact: true }).isVisible())
    }
  })
  await check('mobile editable controls use at least 16px computed text to avoid automatic iOS focus zoom', async () => {
    for (const pathname of ['/ai-teacher', '/vocabulary', '/login', '/settings']) {
      await goto(page, pathname)
      const bad = await page.locator('#app-main input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]),#app-main textarea,#app-main select').evaluateAll(elements => elements.filter(element => element.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(element).fontSize) < 15.99).map(element => ({ label: element.getAttribute('aria-label') ?? element.placeholder ?? element.id, fontSize: getComputedStyle(element).fontSize })))
      assert.deepEqual(bad, [], `${pathname}: input font below 16px`)
    }
  })
  await guest.context.close()
  const mocked = await makePage({ mocks: true }); page = mocked.page
  await check('mock VisualViewport keyboard shrinks AI workspace to 350px while retaining draft/send; pinch does not collapse layout', async () => {
    await goto(page, '/ai-teacher')
    await page.locator('.ai-composer textarea').fill('Keyboard viewport fixture; never send.')
    await page.evaluate(() => __setResponsiveViewport({ height: 350, scale: 1 }))
    await page.waitForFunction(() => document.querySelector('.app-shell').getBoundingClientRect().height <= 351)
    aiFits(await getGeometry(page, 'mock-keyboard350'), 'mock-keyboard350', 350)
    assert.ok((await page.getByRole('button', { name: '发送', exact: true }).boundingBox()).y < 350)
    await page.locator('.app-shell').screenshot({ path: path.join(output, 'ai-mock-keyboard350.png') })
    await page.getByTestId('ai-compact-settings').click()
    const settings = page.getByRole('dialog', { name: '辅导设置', exact: true })
    await settings.waitFor({ state: 'visible' })
    const conversations = settings.getByRole('combobox', { name: '切换会话', exact: true })
    assert.ok(await conversations.isVisible())
    await settings.getByRole('button', { name: '+ 新建对话', exact: true }).click()
    await page.waitForFunction(() => Boolean(document.querySelector('[data-testid="ai-settings-dialog"] select')?.value))
    await conversations.selectOption(await conversations.inputValue())
    await settings.getByRole('button', { name: '英语', exact: true }).click()
    assert.equal(await settings.getByRole('button', { name: '英语', exact: true }).getAttribute('aria-pressed'), 'true')
    await settings.getByRole('button', { name: '个人 API', exact: true }).click()
    assert.equal(await settings.getByRole('button', { name: '个人 API', exact: true }).getAttribute('aria-pressed'), 'true')
    await settings.getByRole('button', { name: '官方 API', exact: true }).click()
    const panelBox = await settings.boundingBox()
    assert.ok(panelBox.y >= 0 && panelBox.y + panelBox.height <= 351, 'short AI settings are outside keyboard viewport')
    await page.locator('.ui-dialog-overlay').screenshot({ path: path.join(output, 'ai-settings-keyboard350.png') })
    await settings.getByRole('button', { name: '完成', exact: true }).click(); await settings.waitFor({ state: 'hidden' })
    assert.equal(await page.locator('.ai-composer textarea').inputValue(), 'Keyboard viewport fixture; never send.')
    await page.evaluate(() => __setResponsiveViewport({ height: 280 }))
    await page.waitForFunction(() => document.querySelector('.app-shell').getBoundingClientRect().height <= 281)
    aiFits(await getGeometry(page, 'mock-keyboard280'), 'mock-keyboard280', 280)
    assert.ok((await page.getByRole('button', { name: '发送', exact: true }).boundingBox()).y < 280)
    await page.getByTestId('ai-compact-settings').click(); await settings.waitFor({ state: 'visible' })
    await page.evaluate(() => __setResponsiveViewport({ height: null, scale: 1 }))
    await page.waitForFunction(() => document.querySelector('.app-shell').getBoundingClientRect().height > 800)
    await settings.getByRole('button', { name: '完成', exact: true }).click(); await settings.waitFor({ state: 'hidden' })
    await assertVisibleFocus(page, 'short AI settings close after expanding height')
    assert.equal(await page.locator('.ai-composer textarea').inputValue(), 'Keyboard viewport fixture; never send.')
    const before = await page.locator('.app-shell').boundingBox()
    await page.evaluate(() => __setResponsiveViewport({ width: 190, height: 350, scale: 2 }))
    await page.waitForTimeout(50)
    const after = await page.locator('.app-shell').boundingBox()
    assert.ok(Math.abs(before.width - after.width) < 1 && Math.abs(before.height - after.height) < 1, 'pinch zoom must not reflow shell')
    assert.equal(await page.locator('.ai-composer textarea').inputValue(), 'Keyboard viewport fixture; never send.')
    await page.evaluate(() => __setResponsiveViewport({ width: null, height: null, scale: 1 }))
  })
  await check('mock 24px physical hinge keeps the entire application on a single 408px segment; contiguous unfolded segments use full width', async () => {
    await resize(page, { width: 840, height: 900 }); await goto(page, '/vocabulary')
    await page.evaluate(() => __setResponsiveViewport({ segments: [{ left: 0, top: 0, width: 408, height: 900, right: 408, bottom: 900 }, { left: 432, top: 0, width: 408, height: 900, right: 840, bottom: 900 }] }))
    await page.waitForFunction(() => document.querySelector('.app-shell').getBoundingClientRect().width <= 409)
    const hinge = await getGeometry(page, 'mock-hinge24'), box = hinge.shell
    assert.ok(box.right <= 409 || box.x >= 431, `application crosses physical hinge ${JSON.stringify(box)}`)
    assert.ok(hinge.main.scrollWidth <= hinge.main.clientWidth + 1)
    await screenshot(page, 'mock-hinge24-vocabulary')
    await page.evaluate(() => __setResponsiveViewport({ segments: [{ left: 0, top: 0, width: 420, height: 900, right: 420, bottom: 900 }, { left: 420, top: 0, width: 420, height: 900, right: 840, bottom: 900 }] }))
    await page.waitForFunction(() => document.querySelector('.app-shell').getBoundingClientRect().width > 830)
    fits(await getGeometry(page, 'mock-contiguous-unfolded840'), 'mock-contiguous-unfolded840')
    await page.evaluate(() => __setResponsiveViewport({ segments: null }))
  })
  await check('real task dialog is portaled, remains within keyboard-reduced viewport, scrolls body and closes without a write', async () => {
    await resize(page, { width: 390, height: 844 }); await goto(page, '/planner')
    await page.getByRole('button', { name: '+ 添加任务', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '添加学习任务', exact: true })
    await dialog.waitFor({ state: 'visible' })
    assert.equal(await dialog.evaluate(element => !document.querySelector('#app-route-surface').contains(element)), true, 'modal must portal outside route transforms')
    await page.evaluate(() => __setResponsiveViewport({ height: 350 }))
    await page.waitForFunction(() => document.querySelector('.ui-dialog-panel').getBoundingClientRect().bottom <= 351)
    const content = dialog.locator('.ui-dialog-body')
    assert.ok(await content.evaluate(element => element.scrollHeight > element.clientHeight && element.clientHeight > 0))
    await content.evaluate(element => { element.scrollTop = element.scrollHeight })
    assert.ok(await content.evaluate(element => element.scrollTop > 0))
    const close = await dialog.getByRole('button', { name: '关闭对话框', exact: true }).boundingBox()
    const cancel = await dialog.getByRole('button', { name: '取消', exact: true }).boundingBox()
    assert.ok(close.y >= 0 && close.y + close.height <= 350 && cancel.y + cancel.height <= 350)
    await screenshot(page, 'task-dialog-keyboard350')
    await dialog.getByRole('button', { name: '取消', exact: true }).click(); await dialog.waitFor({ state: 'hidden' })
    await page.evaluate(() => __setResponsiveViewport({ height: null }))
  })
  await mocked.context.close()
  const exam = await makePage({ mocks: true }); page = exam.page
  await check('English writing answer and current question survive eight viewport sizes; mobile answer pane/footer stays accessible', async () => {
    await startExam(page)
    await page.getByTestId('exam-question-71').click()
    const input = page.getByTestId('exam-answer-input'), answer = 'Learning on different screen sizes should keep my electronic answer.'
    await input.fill(answer)
    for (const size of sizes) {
      await resize(page, size); await selectAnswerTab(page)
      await page.waitForFunction(({ width, height }) => document.documentElement.dataset.viewportLayout === (width < 1024 || height < 500 ? 'compact' : 'wide'), size)
      assert.equal(await input.inputValue(), answer)
      const value = await getGeometry(page, `exam:${size.width}x${size.height}`); fits(value, 'exam')
      const footer = await page.getByTestId('exam-answer-pane').locator('footer').boundingBox()
      assert.ok(footer.height > 0 && footer.y + footer.height <= size.height + 1, 'exam footer falls below available height')
      if (size.width === 390) await screenshot(page, 'mobile-exam-writing')
    }
    await resize(page, { width: 1200, height: 420 }); await selectAnswerTab(page)
    assert.equal(await page.getByTestId('exam-paper-pane').isVisible(), false, 'short desktop must show only the active answer tab')
    assert.equal(await page.getByTestId('exam-answer-pane').isVisible(), true)
    fits(await getGeometry(page, 'exam-short1200x420'), 'short desktop exam')
    await page.getByTestId('exam-paper-tab').click()
    assert.equal(await page.getByTestId('exam-paper-pane').isVisible(), true)
    assert.equal(await page.getByTestId('exam-answer-pane').isVisible(), false)
    await selectAnswerTab(page)
    assert.equal(await page.getByTestId('exam-answer-pane').isVisible(), true)
    assert.equal(await page.getByTestId('exam-paper-pane').isVisible(), false)
    assert.equal(await input.inputValue(), answer)
    await screenshot(page, 'exam-short1200x420')
    await resize(page, { width: 1280, height: 900 })
    await page.evaluate(() => __setResponsiveViewport({ segments: [{ left: 0, top: 0, width: 620, height: 900 }, { left: 660, top: 0, width: 620, height: 900 }] }))
    await page.waitForFunction(() => document.querySelector('.app-shell').getBoundingClientRect().width <= 621)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
    await selectAnswerTab(page)
    assert.equal(await page.getByTestId('exam-paper-pane').isVisible(), false, 'large-window narrow hinge segment must not retain lg double panes')
    const pane = await page.getByTestId('exam-answer-pane').boundingBox()
    assert.ok(pane.width <= 621); assert.equal(await input.inputValue(), answer)
    fits(await getGeometry(page, 'exam-mock-wide1280-hinge40'), 'hinge exam')
    await page.getByTestId('exam-workspace').screenshot({ path: path.join(output, 'exam-mock-hinge40.png') })
  })
  await exam.context.close()
  const math = await makePage({ size: sizes[1] }); page = math.page
  await check('Math typed process and real canvas pixels survive fold/unfold without repaint/answer deletion', async () => {
    await startExam(page, 'math'); await page.getByTestId('exam-question-16').click()
    await page.getByTestId('exam-answer-input').fill('Let u=x; apply integration by parts.')
    await page.getByRole('button', { name: '展开手写作答 / 答案图片', exact: true }).click()
    const canvas = page.getByLabel('可选正式答案画板', { exact: true })
    await canvas.scrollIntoViewIfNeeded()
    const box = await canvas.boundingBox()
    await page.mouse.move(box.x + 15, box.y + 15); await page.mouse.down(); await page.mouse.move(box.x + 45, box.y + 45, { steps: 5 }); await page.mouse.up()
    const ink = await canvas.evaluate(element => element.toDataURL())
    for (const width of [840, 1200, 360]) {
      await resize(page, { width, height: 900 }); await selectAnswerTab(page)
      assert.equal(await canvas.evaluate(element => element.toDataURL()), ink)
      assert.equal(await page.getByTestId('exam-answer-input').inputValue(), 'Let u=x; apply integration by parts.')
    }
    await screenshot(page, 'mobile-math-drawing')
  })
  await math.context.close()
  await check('synthetic-account lesson timeline and stage preserve playback position when folded/unfolded', async () => {
    const response = await fetch(origin + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'responsive042-lesson', password: 'IsolatedLesson042-1234' }) })
    assert.equal(response.status, 200)
    const account = await response.json(); fixtureWrites.push({ method: 'POST', pathname: '/api/auth/register', syntheticAccount: true })
    const lesson = await makePage({ size: sizes[1], account, motion: 'no-preference' }); page = lesson.page
    await goto(page, '/lessons/math-domain-constraints')
    const timeline = page.getByRole('slider', { name: '动画时间轴', exact: true })
    await timeline.waitFor({ state: 'visible' }); await page.getByRole('button', { name: '单步 →', exact: true }).click()
    const progress = await timeline.inputValue(); assert.ok(Number(progress) > 0)
    for (const width of [360, 840, 1200, 360]) {
      await resize(page, { width, height: 900 })
      await page.waitForFunction(width => document.documentElement.dataset.viewportLayout === (width < 1024 ? 'compact' : 'wide'), width)
      assert.equal(await timeline.inputValue(), progress)
      fits(await getGeometry(page, `lesson-fold${width}`), `lesson-fold${width}`)
      assert.ok(await page.getByRole('button', { name: '播放', exact: true }).isVisible())
      if (width === 840) await screenshot(page, 'expanded-lesson-player')
    }
    await lesson.context.close()
  })
  await check('read-only admin fixture exposes all seven compact landscape tabs and scrollable desktop navigation without footer overlap', async () => {
    const admin = await makePage({ size: { width: 1024, height: 400 }, adminFixture: true }); page = admin.page
    await page.goto(origin + '/admin', { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: '后台工作台', exact: true }).waitFor()
    const nav = page.locator('.admin-shell > aside > nav'), links = nav.locator('a')
    assert.equal(await links.count(), 7)
    assert.equal(await nav.evaluate(element => getComputedStyle(element).display), 'flex')
    for (const link of await links.all()) {
      await link.scrollIntoViewIfNeeded()
      const box = await link.boundingBox(), container = await nav.boundingBox()
      assert.ok(box.x >= container.x - 1 && box.x + box.width <= container.x + container.width + 1 && box.y + box.height <= 400, 'compact admin link cannot be reached')
    }
    fits(await getGeometry(page, 'admin1024x400-get-fixture'), 'admin compact')
    await screenshot(page, 'admin-landscape-read-only-fixture')
    await resize(page, { width: 1280, height: 600 })
    await page.waitForFunction(() => document.documentElement.dataset.viewportLayout === 'wide')
    assert.ok(await nav.evaluate(element => element.scrollHeight > element.clientHeight && element.clientHeight > 0), 'desktop admin nav must be its own scroll area')
    const navBox = await nav.boundingBox(), footerBox = await page.locator('.admin-shell > aside > div').last().boundingBox()
    assert.ok(navBox.y + navBox.height <= footerBox.y + 1 && footerBox.y + footerBox.height <= 601, 'admin footer overlaps navigation')
    await screenshot(page, 'admin-desktop-read-only-fixture')
    await admin.context.close()
  })
  await check('CSS retains safe-area inset handling; zero browser errors, AI calls, blocked guest/account writes or external requests', async () => {
    const cssFiles = fs.readdirSync(path.join(root, 'dist/assets')).filter(name => name.endsWith('.css'))
    const css = cssFiles.map(name => fs.readFileSync(path.join(root, 'dist/assets', name), 'utf8')).join('\n')
    assert.match(css, /safe-area-inset-bottom/); assert.match(css, /safe-area-inset-top/)
    assert.deepEqual(errors, []); assert.deepEqual(aiRequests, []); assert.deepEqual(blockedWrites, []); assert.deepEqual(external, [])
    assert.deepEqual(await (await fetch(origin + '/release-info.json')).json(), release, 'served release differs from settled dist')
  })
  assert.ok(checks.every(value => value.passed), 'Collected UI failures remain; see ui-validation.json')
  console.log(JSON.stringify({ checks: checks.length, geometrySamples: geometry.length, release: release.release, browserErrors: errors.length, aiCalls: aiRequests.length, isolatedData: true }))
} catch (error) {
  failure = error.stack
  await page?.screenshot({ path: path.join(output, 'ui-failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  const evidence = JSON.stringify({ checks, failure, release, geometry, errors, blockedWrites, fixtureWrites, external, aiRequests, routeFailures, stubbedAdminReads,
    isolatedData: true, limitations: ['Headless Edge emulation, not real mobile hardware, Safari or WebKit.', 'Mock VisualViewport/segments exercise feature-detection branches, not physical keyboard or hinge APIs.', 'Synthetic local account only; no production cloud-save verification.'], logs }, null, 2)
  fs.writeFileSync(path.join(output, 'ui-validation.json'), evidence)
  if (collect) fs.writeFileSync(path.join(output, 'ui-validation-collect.json'), evidence)
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise(resolve => server.once('exit', resolve)); server.kill()
    await Promise.race([stopped, new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-responsive042-qa-'), 'unsafe temp cleanup target')
  fs.rmSync(resolved, { recursive: true, force: true })
}
