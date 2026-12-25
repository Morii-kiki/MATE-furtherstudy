import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

// This is an isolated application regression test, not automation of a real
// user's browser. Run after building; never rebuild dist while it is running.
const root = path.resolve(import.meta.dirname, '..')
const output = process.env.VERSION_TUTORIAL_OUTPUT_DIR
  ? path.resolve(process.env.VERSION_TUTORIAL_OUTPUT_DIR)
  : path.join(root, 'design', 'version-tutorial-031-qa')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-version-tutorial-'))
const published = JSON.parse(fs.readFileSync(path.join(root, 'dist/release-info.json'), 'utf8'))
assert.match(published.release, /^MATE-\d{8}-\d{3}$/, 'Build a versioned candidate before this suite')
assert.equal(published.snapshotSchema, 7)
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(candidate => fs.existsSync(candidate))
const port = await new Promise((resolve, reject) => {
  const probe = http.createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => { const port = probe.address().port; probe.close(() => resolve(port)) })
})
const origin = `http://127.0.0.1:${port}`
const checks = []
const pageErrors = []
const aiRequests = []
let server
let browser
let serverLogs = ''
const check = async (label, fn) => { await fn(); checks.push(label) }
const waitRoute = async (page, pathname) => {
  await page.waitForFunction(pathname => {
    const surface = document.getElementById('app-route-surface')
    return location.pathname === pathname && surface?.dataset.route === pathname && surface.dataset.motionState === 'idle' && !surface.inert
  }, pathname)
  await page.getByRole('heading', { level: pathname === '/settings' ? 1 : 2 }).first().waitFor()
  assert.equal(await page.getByText('页面暂时无法继续', { exact: true }).count(), 0)
}
const settleTutorial = async page => page.getByTestId('tutorial-step').evaluate(async element => {
  await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {})))
})
const navigate = async (page, pathname) => {
  await page.evaluate(pathname => {
    // Click an existing router link so the preference bridge and route motion
    // are tested without reloading the application when changing pages.
    const existing = [...document.querySelectorAll('a[href]')].find(item => item.getAttribute('href') === pathname)
    if (!existing) throw new Error(`No router link for ${pathname}`)
    existing.click()
  }, pathname)
  await waitRoute(page, pathname.split('#')[0])
}
const attachEvidence = page => {
  page.on('pageerror', error => pageErrors.push(error.message))
  page.on('request', request => {
    if (['/api/ai/chat', '/api/ai/user-chat'].includes(new URL(request.url()).pathname)) aiRequests.push(request.url())
  })
}

try {
  assert.ok(executablePath, 'Isolated UI verification requires Microsoft Edge')
  fs.mkdirSync(output, { recursive: true })
  server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: temp, ADMIN_COOKIE_SECURE: 'false' } })
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { serverLogs = `${serverLogs}${String(chunk)}`.slice(-16000) })
  let ready = false
  for (let index = 0; index < 80; index++) {
    try { if ((await fetch(`${origin}/settings`)).ok) { ready = true; break } } catch { /* Starting. */ }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(ready, `Isolated server failed to start: ${serverLogs}`)
  browser = await chromium.launch({ executablePath, headless: true })

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await context.addInitScript(() => {
    window.__tutorialAnimations = []
    document.addEventListener('animationstart', event => {
      if (event.animationName.startsWith('tutorial-step-')) window.__tutorialAnimations.push(event.animationName)
    }, true)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.__copiedVersion = text } } })
    localStorage.setItem('qa-private-token', 'DO-NOT-COPY-TOKEN')
  })
  let metadata = published
  let metadataType = 'application/json'
  let metadataBody
  await context.route('**/release-info.json', route => route.fulfill({ contentType: metadataType, body: metadataBody ?? JSON.stringify(metadata) }))
  const page = await context.newPage()
  attachEvidence(page)
  await page.goto(`${origin}/settings`, { waitUntil: 'networkidle' })
  await waitRoute(page, '/settings')
  await page.waitForFunction(() => document.querySelector('[data-testid="release-check"]')?.dataset.checkState === 'same')
  await check('page identity and static publish identity are separately rendered', async () => {
    assert.equal(await page.getByTestId('loaded-version').textContent(), published.release)
    assert.equal(await page.getByTestId('published-version').textContent(), published.release)
    assert.ok(await page.getByTestId('ui-motion-status').textContent().then(text => text.includes('系统或浏览器')))
    assert.equal(await page.locator('#ui-motion-preference').inputValue(), 'system')
  })
  await check('different server release never changes loaded page identity', async () => {
    metadata = { ...published, release: 'MATE-20261008-030', candidate: published.release }
    await page.getByRole('button', { name: '检查版本', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('[data-testid="release-check"]')?.dataset.checkState === 'different')
    assert.equal(await page.getByTestId('loaded-version').textContent(), published.release)
    assert.equal(await page.getByTestId('published-version').textContent(), metadata.release)
  })
  await check('same release with another bundle revision is different', async () => {
    metadata = { ...published, bundleRevision: published.bundleRevision + 1 }
    await page.getByRole('button', { name: '检查版本', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('[data-testid="release-check"]')?.dataset.checkState === 'different')
  })
  await check('same release with missing build identity is unverified', async () => {
    metadata = { release: published.release }
    await page.getByRole('button', { name: '检查版本', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('[data-testid="release-check"]')?.dataset.checkState === 'unverified')
  })
  await check('HTML fallback and malformed release are not treated as current', async () => {
    metadataType = 'text/html'
    metadataBody = '<html>SPA fallback</html>'
    await page.getByRole('button', { name: '检查版本', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('[data-testid="release-check"]')?.dataset.checkState === 'unavailable')
    metadataType = 'application/json'
    metadataBody = '{"release":"<script>alert(1)</script>"}'
    await page.getByRole('button', { name: '检查版本', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('[data-testid="release-check"]')?.dataset.checkState === 'unavailable')
  })
  await check('offline is explicitly unknown, reconnection rechecks', async () => {
    metadataBody = undefined
    metadata = published
    await context.setOffline(true)
    await page.waitForFunction(() => document.querySelector('[data-testid="release-check"]')?.dataset.checkState === 'offline')
    assert.equal(await page.getByTestId('published-version').count(), 0)
    await context.setOffline(false)
    await page.waitForFunction(() => document.querySelector('[data-testid="release-check"]')?.dataset.checkState === 'same')
  })
  await check('copied version summary omits account, query, API and other storage', async () => {
    await page.locator('#ai-key').fill('DO-NOT-COPY-API-KEY')
    await page.getByRole('button', { name: '复制版本摘要', exact: true }).click()
    const summary = await page.evaluate(() => window.__copiedVersion)
    assert.ok(summary.includes(published.release))
    assert.ok(summary.includes('页面路径：/settings'))
    assert.ok(!summary.includes('DO-NOT-COPY'))
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied') } })
    await page.getByRole('button', { name: '复制版本摘要', exact: true }).click()
    assert.ok((await page.getByLabel('手动复制版本摘要').inputValue()).includes(published.release))
  })
  await page.screenshot({ path: path.join(output, 'settings-version-and-motion.png') })

  await navigate(page, '/tutorial')
  await settleTutorial(page)
  await check('system reduce keeps tutorial static and explains the reason', async () => {
    assert.equal(await page.locator('.tutorial-page').getAttribute('data-tutorial-motion'), 'reduced')
    await page.getByTestId('tutorial-next').click()
    await page.getByTestId('tutorial-step').filter({ hasText: '用一节小课' }).waitFor()
    assert.equal(await page.getByTestId('tutorial-step').evaluate(element => getComputedStyle(element).animationName), 'none')
    assert.equal(await page.getByTestId('tutorial-progress').locator('div').evaluate(element => getComputedStyle(element).transitionDuration), '0s')
    assert.equal((await page.evaluate(() => window.__tutorialAnimations)).length, 0)
    assert.ok((await page.getByTestId('tutorial-step').textContent()).includes('共 4 节样板课'))
  })
  await navigate(page, '/settings#appearance')
  await page.locator('#ui-motion-preference').selectOption('full')
  await page.waitForFunction(() => document.documentElement.dataset.uiMotionPreference === 'full')
  await page.locator('#ui-motion-preference:not(:disabled)').waitFor()
  await page.reload({ waitUntil: 'networkidle' })
  await waitRoute(page, '/settings')
  await check('explicit full preference persists, even with OS reduce', async () => {
    assert.equal(await page.locator('#ui-motion-preference').inputValue(), 'full')
    assert.equal(await page.evaluate(() => document.documentElement.dataset.uiMotionPreference), 'full')
  })
  await navigate(page, '/tutorial')
  await settleTutorial(page)
  await check('explicit full gives observable single-mounted step and progress animations', async () => {
    await page.evaluate(() => { window.__tutorialAnimations = [] })
    await page.getByTestId('tutorial-next').click()
    await page.waitForFunction(() => window.__tutorialAnimations.length > 0)
    assert.equal(await page.getByTestId('tutorial-step').count(), 1)
    assert.equal(await page.locator('.tutorial-page').getAttribute('data-tutorial-motion'), 'full')
    const progressDuration = await page.getByTestId('tutorial-progress').locator('div').evaluate(element => getComputedStyle(element).transitionDuration)
    assert.notEqual(progressDuration, '0s')
    const progress = await page.getByTestId('tutorial-progress').locator('div').evaluate(async element => {
      const transitions = element.getAnimations()
      const observed = transitions.some(animation => animation instanceof CSSTransition && animation.transitionProperty === 'transform')
      await Promise.all(transitions.map(animation => animation.finished.catch(() => {})))
      return { observed, scale: new DOMMatrixReadOnly(getComputedStyle(element).transform).a }
    })
    assert.ok(progress.observed, 'Progress transform transition must actually run, not only exist in CSS')
    assert.ok(Math.abs(progress.scale - 2 / 9) < .001, 'Progress must settle at the selected step')
    await settleTutorial(page)
    const end = await page.getByTestId('tutorial-step').evaluate(element => ({ opacity: getComputedStyle(element).opacity, transform: getComputedStyle(element).transform }))
    assert.equal(end.opacity, '1')
    assert.ok(['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(end.transform), 'Settled step must have no residual offset')
  })
  await check('keyboard previous/next works and moves focus to the new heading', async () => {
    await page.keyboard.press('ArrowRight')
    await page.getByText('3 / 9 · 快速上手教程', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'tutorial-step-title')
    await page.keyboard.press('ArrowLeft')
    await page.getByText('2 / 9 · 快速上手教程', { exact: true }).waitFor()
    await page.getByRole('button', { name: '第 6 步', exact: true }).click()
    assert.ok((await page.getByTestId('tutorial-step').textContent()).includes('2025 英语含 1—70 题'))
    await settleTutorial(page)
  })
  await page.screenshot({ path: path.join(output, 'tutorial-computer-exam-desktop.png') })

  await page.setViewportSize({ width: 320, height: 568 })
  await check('320px all 9 steps fill background and retain reachable footer controls', async () => {
    for (let step = 1; step <= 9; step++) {
      await page.getByRole('button', { name: `第 ${step} 步`, exact: true }).click()
      await page.getByText(`${step} / 9 · 快速上手教程`, { exact: true }).waitFor()
      await settleTutorial(page)
      await page.locator('.tutorial-footer').scrollIntoViewIfNeeded()
      const geometry = await page.evaluate(() => {
        const main = document.getElementById('app-main')
        const page = document.querySelector('.tutorial-page')
        const footer = document.querySelector('.tutorial-footer')
        return { viewport: innerWidth, document: document.documentElement.scrollWidth, mainWidth: main.clientWidth, mainScrollWidth: main.scrollWidth,
          mainHeight: main.clientHeight, pageHeight: page.getBoundingClientRect().height, buttons: [...footer.querySelectorAll('button')].map(element => {
            const box = element.getBoundingClientRect()
            const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
            return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, hit: hit === element || element.contains(hit) }
          }) }
      })
      assert.ok(geometry.document <= geometry.viewport + 1, `Step ${step} document overflows`)
      assert.ok(geometry.mainScrollWidth <= geometry.mainWidth + 1, `Step ${step} main overflows`)
      assert.ok(geometry.pageHeight >= geometry.mainHeight, `Step ${step} does not fill background`)
      assert.equal(geometry.buttons.length, 11)
      for (const button of geometry.buttons) assert.ok(button.left >= 0 && button.right <= 321 && button.width > 0 && button.hit, `Step ${step} button is clipped: ${JSON.stringify(button)}`)
    }
  })
  await page.screenshot({ path: path.join(output, 'tutorial-small-phone-footer.png') })
  await navigate(page, '/settings#appearance')
  await page.locator('#ui-motion-preference').selectOption('reduced')
  await page.waitForFunction(() => document.documentElement.dataset.uiMotionPreference === 'reduced')
  await page.locator('#ui-motion-preference:not(:disabled)').waitFor()
  await navigate(page, '/tutorial')
  await check('explicit reduced cancels tutorial animations without hiding content', async () => {
    await page.getByTestId('tutorial-next').click()
    assert.equal(await page.getByTestId('tutorial-step').evaluate(element => getComputedStyle(element).animationName), 'none')
    assert.equal(await page.getByTestId('tutorial-step').evaluate(element => getComputedStyle(element).opacity), '1')
    assert.equal(await page.getByTestId('tutorial-step').count(), 1)
  })
  await check('no page exceptions or AI chats', async () => { assert.deepEqual(pageErrors, []); assert.deepEqual(aiRequests, []) })
  await context.close()
  console.log(JSON.stringify({ ok: true, checks, isolatedData: true, pageErrors: pageErrors.length, aiRequests: aiRequests.length, buildInfo: published, output }, null, 2))
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'version-tutorial-evidence.json'), JSON.stringify({ checks, pageErrors, aiRequests, isolatedData: true, buildInfo: published }, null, 2) + '\n')
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill()
    await Promise.race([new Promise(resolve => server.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-version-tutorial-'), 'Unsafe test cleanup path')
  fs.rmSync(resolved, { recursive: true, force: true })
}
