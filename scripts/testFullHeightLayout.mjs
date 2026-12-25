import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

// Run after building. All accounts, IndexedDB data and browser contexts here
// are disposable; this suite never touches the development server/profile.
const root = path.resolve(import.meta.dirname, '..')
const releaseFile = path.join(root, 'dist', 'release-info.json')
const buildInfo = fs.existsSync(releaseFile) ? JSON.parse(fs.readFileSync(releaseFile, 'utf8')) : null
const baseline = process.argv.includes('--baseline')
const collectFailures = process.argv.includes('--collect')
const output = process.env.LAYOUT_OUTPUT_DIR || path.join(root, 'design', baseline ? 'full-height-029-baseline' : 'full-height-029-qa')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-full-height-'))
const executablePath = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find(candidate => fs.existsSync(candidate))
const viewports = [
  { label: 'desktop', width: 1440, height: 900 },
  { label: 'reported', width: 1617, height: 874 },
  { label: 'tablet', width: 820, height: 900 },
  { label: 'phone', width: 390, height: 844 },
  { label: 'small-phone', width: 320, height: 568 },
]
const port = await new Promise((resolve, reject) => {
  const probe = http.createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const value = probe.address().port
    probe.close(() => resolve(value))
  })
})
const origin = `http://127.0.0.1:${port}`
const checks = []
const geometries = []
const browserErrors = []
const aiRequests = []
let browser
let server
let serverLogs = ''

const check = async (label, task) => {
  try { await task(); checks.push({ label, passed: true }) }
  catch (error) {
    checks.push({ label, passed: false, error: error.message })
    if (!baseline && !collectFailures) throw error
  }
}
const attachEvidence = (page, label) => {
  page.on('pageerror', error => browserErrors.push(`${label}: ${error.message}`))
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('401')) browserErrors.push(`${label}: ${message.text()}`)
  })
  page.on('request', request => {
    if (['/api/ai/chat', '/api/ai/user-chat'].includes(new URL(request.url()).pathname)) aiRequests.push(request.url())
  })
}
const waitRoute = async (page, pathname) => {
  await page.waitForFunction(expected => {
    const surface = document.getElementById('app-route-surface')
    return location.pathname === expected && surface?.dataset.route === expected
      && surface.dataset.motionState === 'idle' && !surface.inert
      && !document.documentElement.hasAttribute('data-ui-motion')
      && [...surface.querySelectorAll('h1,h2')].some(heading => heading.getBoundingClientRect().height > 0)
  }, pathname)
  await page.locator('#app-route-surface').evaluate(async surface => {
    await document.fonts.ready
    await Promise.all(surface.getAnimations({ subtree: true })
      .filter(animation => animation.effect?.getTiming().iterations !== Infinity)
      .map(animation => animation.finished.catch(() => {})))
  })
  assert.equal(await page.getByText('页面暂时无法继续', { exact: true }).count(), 0, `${pathname} crashed`)
}
const goto = async (page, pathname) => {
  await page.goto(`${origin}${pathname}`, { waitUntil: 'networkidle' })
  await waitRoute(page, pathname)
}
const capture = async (page, label) => {
  const geometry = await page.evaluate(() => {
    const rect = selector => {
      const element = document.querySelector(selector)
      if (!element) return null
      const box = element.getBoundingClientRect()
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, width: box.width, height: box.height,
        clientHeight: element.clientHeight, scrollHeight: element.scrollHeight, clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth, scrollTop: element.scrollTop }
    }
    const surface = document.querySelector('#app-route-surface')
    const child = surface?.firstElementChild
    const aiPage = document.querySelector('.ai-teacher-page') || (location.pathname === '/ai-teacher' ? child : null)
    const aiMain = aiPage?.querySelector('main')
    const composer = document.querySelector('.ai-composer') || aiMain?.lastElementChild
    const pane = document.querySelector('.ai-message-scroll') || aiMain?.children[3]
    const box = element => {
      if (!element) return null
      const value = element.getBoundingClientRect()
      return { top: value.top, bottom: value.bottom, height: value.height, clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight, scrollTop: element.scrollTop }
    }
    return { viewport: { width: innerWidth, height: innerHeight }, documentWidth: document.documentElement.scrollWidth,
      main: rect('#app-main'), surface: rect('#app-route-surface'), notice: rect('.legacy-save-notice'),
      mobileHeader: rect('.app-mobile-header'), aiPage: box(aiPage), composer: box(composer), pane: box(pane),
      tutorial: rect('.tutorial-page'), tutorialCard: rect('.tutorial-page > div'),
      pageContent: rect('#app-route-surface > div,#app-route-surface > section'),
      surfaceOpacity: surface ? getComputedStyle(surface).opacity : null,
      surfaceTransform: surface ? getComputedStyle(surface).transform : null,
      inert: surface?.inert, motionState: surface?.dataset.motionState, motionMode: surface?.dataset.motionMode }
  })
  geometries.push({ label, ...geometry })
  await page.screenshot({ path: path.join(output, `${label}.png`) })
  return geometry
}
const assertFits = (geometry, label) => {
  assert.ok(geometry.documentWidth <= geometry.viewport.width + 1, `${label}: document horizontal overflow`)
  assert.ok(geometry.main.scrollWidth <= geometry.main.clientWidth + 1, `${label}: main horizontal overflow`)
  assert.equal(geometry.motionState, 'idle', `${label}: route did not settle`)
  assert.equal(geometry.inert, false, `${label}: settled route remains inert`)
  assert.equal(Number(geometry.surfaceOpacity), 1, `${label}: settled route remains transparent`)
  assert.equal(geometry.surfaceTransform, 'none', `${label}: settled route remains translated`)
  const expectedTop = geometry.notice?.bottom ?? geometry.main.top - geometry.main.scrollTop
  assert.ok(Math.abs(geometry.surface.top - expectedTop) <= 2, `${label}: route must start below the notice`)
  assert.ok(geometry.surface.height >= geometry.main.clientHeight - (geometry.notice?.height ?? 0) - 2,
    `${label}: route surface does not fill available main height: ${JSON.stringify(geometry)}`)
  if (geometry.viewport.width < 768) {
    assert.ok(geometry.mobileHeader.height > 0, `${label}: mobile navigation header is missing`)
    assert.ok(Math.abs(geometry.main.top - geometry.mobileHeader.bottom) <= 2, `${label}: mobile header overlaps main`)
    assert.ok(Math.abs(geometry.main.bottom - geometry.viewport.height) <= 2, `${label}: main must end at the viewport`)
  }
}
const assertAiGeometry = (geometry, label) => {
  assertFits(geometry, label)
  assert.ok(Math.abs(geometry.aiPage.bottom - geometry.main.bottom) <= 2,
    `${label}: AI workspace ends above/below main: ${JSON.stringify(geometry)}`)
  assert.ok(Math.abs(geometry.composer.bottom - geometry.main.bottom) <= 2,
    `${label}: composer is not aligned to available main bottom: ${JSON.stringify(geometry)}`)
  assert.ok(geometry.main.scrollHeight <= geometry.main.clientHeight + 2, `${label}: AI outer page must not scroll`)
  assert.ok(geometry.pane.clientHeight > 0, `${label}: message scroll pane has no usable height`)
}
const assertTutorialGeometry = (geometry, label) => {
  assertFits(geometry, label)
  assert.ok(geometry.tutorial.height >= geometry.main.clientHeight - (geometry.notice?.height ?? 0) - 2,
    `${label}: tutorial gradient leaves an unfilled bottom area: ${JSON.stringify(geometry)}`)
  if (geometry.tutorialCard.height + 48 <= geometry.main.clientHeight - (geometry.notice?.height ?? 0)) {
    const cardCenter = (geometry.tutorialCard.top + geometry.tutorialCard.bottom) / 2
    const pageCenter = (geometry.tutorial.top + geometry.tutorial.bottom) / 2
    assert.ok(Math.abs(cardCenter - pageCenter) <= 2, `${label}: tutorial card is not vertically centered when it fits`)
  }
}
const assertMinHeightPage = (geometry, label) => {
  assertFits(geometry, label)
  assert.ok(geometry.pageContent?.height >= geometry.main.clientHeight - (geometry.notice?.height ?? 0) - 2,
    `${label}: min-h-full route content does not fill its available height: ${JSON.stringify(geometry)}`)
}
const assertTutorialSteps = async (page, label) => {
  for (let index = 1; index <= 9; index++) {
    const card = page.locator('.tutorial-page > div')
    const footer = card.locator(':scope > div').last()
    await footer.scrollIntoViewIfNeeded()
    await page.getByRole('button', { name: `第 ${index} 步`, exact: true }).click({ timeout: 3000 })
    await page.getByText(`${index} / 9 · 快速上手教程`, { exact: true }).waitFor()
    // A newly selected longer step can move the footer; verify the new step,
    // not the outgoing step's still-visible controls.
    await footer.scrollIntoViewIfNeeded()
    const buttons = await footer.locator('button').evaluateAll(elements => elements.map(element => {
      const box = element.getBoundingClientRect()
      const cardBox = element.closest('.tutorial-page > div').getBoundingClientRect()
      const mainBox = document.getElementById('app-main').getBoundingClientRect()
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      return { text: element.textContent.trim(), label: element.getAttribute('aria-label'), width: box.width, height: box.height,
        contained: box.left >= cardBox.left - 1 && box.right <= cardBox.right + 1,
        inViewport: box.top >= mainBox.top - 1 && box.bottom <= mainBox.bottom + 1,
        hit: hit === element || element.contains(hit) }
    }))
    assert.equal(buttons.length, 11, `${label}: tutorial footer lost a navigation control`)
    for (const button of buttons) assert.ok(button.contained && button.inViewport && button.hit && button.width > 0,
      `${label}: step ${index} footer button clipped/unreachable: ${JSON.stringify(buttons)}`)
    const geometry = await capture(page, `${label}-tutorial-step-${index}`)
    assertFits(geometry, `${label} tutorial step ${index}`)
  }
}
const seedConversation = async page => {
  await page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('mate-guest-v2')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      const now = Date.now()
      await new Promise((resolve, reject) => {
        const transaction = database.transaction(['aiConversations', 'aiMessages'], 'readwrite')
        const conversations = transaction.objectStore('aiConversations')
        const messages = transaction.objectStore('aiMessages')
        conversations.put({ id: 'layout-long-conversation', title: '布局回归 · 48 条消息', subject: 'math', channel: 'official', createdAt: now, updatedAt: now })
        for (let index = 0; index < 30; index++) conversations.put({ id: `layout-history-${index}`, title: `历史对话 ${index + 1} · ${'历史'.repeat(16)}`, subject: 'english', channel: 'official', createdAt: now - index - 1, updatedAt: now - index - 1 })
        for (let index = 0; index < 48; index++) messages.put({ id: `layout-message-${index}`, conversationId: 'layout-long-conversation',
          role: index % 2 === 0 ? 'user' : 'assistant', status: 'complete', createdAt: now + index,
          text: `回归消息 ${index + 1}\n定义域必须同时满足根式与分母的条件。\n${'LongUnbrokenLayoutToken'.repeat(24)}\n${'逐步检查并写出交集。'.repeat(10)}` })
        transaction.oncomplete = resolve
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () => reject(transaction.error)
      })
    } finally { database.close() }
  })
  await page.reload({ waitUntil: 'networkidle' })
  await waitRoute(page, '/ai-teacher')
  await page.getByText('回归消息 48', { exact: false }).waitFor()
}
const assertLongAi = async (page, label) => {
  const geometry = await capture(page, label)
  assertAiGeometry(geometry, label)
  assert.ok(geometry.pane.scrollHeight > geometry.pane.clientHeight + 200, `${label}: fixture is not long enough to verify message-only scrolling`)
  const pane = page.getByTestId('ai-message-scroll')
  await pane.evaluate(element => { element.scrollTop = 0 })
  assert.equal(await page.locator('#app-main').evaluate(element => element.scrollTop), 0, `${label}: message scroll moved outer page`)
  await pane.evaluate(element => { element.scrollTop = element.scrollHeight })
  assert.ok(await pane.evaluate(element => element.scrollTop > 100), `${label}: messages cannot scroll to the bottom`)
  const textarea = page.getByPlaceholder('描述你的问题，Enter 发送，Shift+Enter 换行…')
  await textarea.fill('输入框可见性测试，不发送任何 AI 请求。' + 'InputToken'.repeat(48))
  await textarea.focus()
  const input = await textarea.boundingBox()
  const send = await page.getByRole('button', { name: '发送', exact: true }).boundingBox()
  assert.ok(input && input.width >= 40 && input.x >= 0 && input.x + input.width <= geometry.viewport.width + 1, `${label}: input is horizontally clipped`)
  assert.ok(send && send.y + send.height <= geometry.main.bottom + 1, `${label}: send control is below the viewport`)
  assert.equal(await page.locator('#app-main').evaluate(element => element.scrollTop), 0, `${label}: focusing input moved outer page`)
}
const makePage = async (viewport, { fallback = false } = {}) => {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, reducedMotion: 'no-preference' })
  if (fallback) await context.addInitScript(() => { document.startViewTransition = undefined })
  const page = await context.newPage()
  attachEvidence(page, viewport.label)
  return { context, page }
}
const navigate = async (page, pathname) => {
  const toggle = page.getByRole('button', { name: '打开导航', exact: true })
  if (await toggle.isVisible()) {
    await toggle.click()
    await page.waitForFunction(() => document.querySelector('.app-sidebar').getBoundingClientRect().left >= -.5)
  }
  await page.locator(`.app-navigation a[href="${pathname}"]`).click()
  await waitRoute(page, pathname)
}

try {
  assert.ok(executablePath, 'Microsoft Edge is required for isolated full-height verification')
  assert.ok(fs.existsSync(path.join(root, 'dist/index.html')), 'Build the current application before running this suite')
  fs.mkdirSync(output, { recursive: true })
  server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp, ADMIN_COOKIE_SECURE: 'false' } })
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { serverLogs = `${serverLogs}${String(chunk)}`.slice(-32_000) })
  let ready = false
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server.exitCode !== null) break
    try { if ((await fetch(`${origin}/lessons`)).ok) { ready = true; break } } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(ready, `Isolated layout server did not start: ${serverLogs}`)
  browser = await chromium.launch({ executablePath, headless: true })
  for (const viewport of viewports) {
    const { context, page } = await makePage(viewport)
    await goto(page, '/ai-teacher')
    await check(`${viewport.label} empty AI fills available height`, async () => assertAiGeometry(await capture(page, `${viewport.label}-ai-empty`), viewport.label))
    await goto(page, '/tutorial')
    await check(`${viewport.label} tutorial gradient fills and centers`, async () => assertTutorialGeometry(await capture(page, `${viewport.label}-tutorial`), viewport.label))
    if (viewport.label === 'small-phone') await check('320px all tutorial steps/buttons remain reachable', () => assertTutorialSteps(page, 'small-phone'))
    for (const pathname of ['/login', '/exam']) {
      await goto(page, pathname)
      await check(`${viewport.label} ${pathname} min-h-full fills without clipping`, async () => assertMinHeightPage(await capture(page, `${viewport.label}-${pathname.slice(1)}`), `${viewport.label} ${pathname}`))
    }
    await goto(page, '/ai-teacher')
    await seedConversation(page)
    await check(`${viewport.label} long AI message-only scroll/input`, () => assertLongAi(page, `${viewport.label}-ai-long`))
    if (viewport.label === 'phone') {
      // A viewport reduction approximates available space after a keyboard is
      // shown; this does not claim to exercise an actual OS keyboard.
      await page.setViewportSize({ width: 390, height: 560 })
      await check('phone reduced viewport with focused input', () => assertLongAi(page, 'phone-ai-viewport-shrink'))
      await page.setViewportSize({ width: 390, height: 844 })
      await check('mobile route drawer navigation settles without clipping', async () => {
        await navigate(page, '/tutorial')
        assertTutorialGeometry(await capture(page, 'phone-tutorial-after-navigation'), 'phone navigation')
      })
    }
    await context.close()
  }

  for (const viewport of [viewports[0], viewports[3]]) {
    const { context, page } = await makePage({ ...viewport, label: `${viewport.label}-legacy` })
    // JSON status document has the correct origin but no app initialization.
    // Create the legacy DB before Layout's Dexie.exists check can run.
    await page.goto(`${origin}/api/ai/status`)
    await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open('mate-lec', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('settings', { keyPath: 'key' })
      request.onsuccess = () => { request.result.close(); resolve() }
      request.onerror = () => reject(request.error)
    }))
    await goto(page, '/tutorial')
    await page.locator('.legacy-save-notice').waitFor({ state: 'visible' })
    await check(`${viewport.label} legacy notice subtracts tutorial height`, async () => assertTutorialGeometry(await capture(page, `${viewport.label}-legacy-tutorial`), `${viewport.label} legacy`))
    await goto(page, '/ai-teacher')
    await check(`${viewport.label} legacy DB does not add AI notice/gap`, async () => {
      assert.equal(await page.locator('.legacy-save-notice').count(), 0, 'AI page must omit the legacy notice')
      assertAiGeometry(await capture(page, `${viewport.label}-legacy-ai`), `${viewport.label} legacy AI`)
    })
    await context.close()
  }

  for (const fallback of [false, true]) {
    const mode = fallback ? 'fallback' : 'native'
    const { context, page } = await makePage({ ...viewports[0], label: mode }, { fallback })
    await goto(page, '/tutorial')
    await check(`${mode} transition into full-height AI settles`, async () => {
      await navigate(page, '/ai-teacher')
      const geometry = await capture(page, `${mode}-ai-after-navigation`)
      assert.equal(geometry.motionMode, mode, `Expected ${mode} route transition`)
      assertAiGeometry(geometry, `${mode} navigation`)
    })
    await page.setViewportSize({ width: 390, height: 844 })
    for (const route of ['/lessons', '/settings']) {
      await goto(page, route)
      await check(`${mode} ordinary ${route} remains main-scrollable`, async () => {
        const main = page.locator('#app-main')
        assert.ok(await main.evaluate(element => element.scrollHeight > element.clientHeight + 40), `${route} fixture needs ordinary page scrolling`)
        await main.evaluate(element => { element.scrollTop = Math.min(260, element.scrollHeight - element.clientHeight) })
        const saved = await main.evaluate(element => element.scrollTop)
        assert.ok(saved > 40, `${route} cannot scroll`)
        await navigate(page, '/ai-teacher')
        assert.equal(await page.locator('#app-main').evaluate(element => element.scrollTop), 0, 'New full-height route must reset old scroll')
        await page.goBack({ waitUntil: 'networkidle' })
        await waitRoute(page, route)
        await page.waitForFunction(expected => Math.abs(document.querySelector('#app-main').scrollTop - expected) < 2, saved)
        assertFits(await capture(page, `${mode}-${route.slice(1)}-pop`), `${mode} ${route} POP`)
      })
    }
    await context.close()
  }
  await check('no browser errors or AI requests', async () => {
    assert.deepEqual(browserErrors, [], `Browser errors: ${browserErrors.join('\n')}`)
    assert.deepEqual(aiRequests, [], 'Layout checks must not send real AI requests')
  })
  console.log(JSON.stringify({ ok: checks.every(value => value.passed), baseline, checks, browserErrors: browserErrors.length,
    aiRequests: aiRequests.length, isolatedData: true, buildInfo, output }, null, 2))
  if (!baseline && checks.some(value => !value.passed)) process.exitCode = 1
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'layout-evidence.json'), `${JSON.stringify({ baseline, checks, geometries, browserErrors, aiRequests, isolatedData: true, buildInfo }, null, 2)}\n`)
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill()
    await Promise.race([new Promise(resolve => server.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-full-height-'), 'Unsafe test-data cleanup target')
  fs.rmSync(resolved, { recursive: true, force: true })
}
