import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

// Settled build with the 038 feature or later, isolated server data and guest browser.
// SpeechSynthesis is stubbed: this proves invocation, not real audio quality.
const root = path.resolve(import.meta.dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-pronunciation038-qa-'))
const buildInfo = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'release-info.json'), 'utf8'))
const output = path.join(root, 'design', 'pronunciation-038', 'ui', buildInfo.release)
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(file => fs.existsSync(file))
const port = await new Promise(resolve => {
  const probe = http.createServer()
  probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) })
})
const origin = `http://127.0.0.1:${port}`
const checks = [], errors = [], aiRequests = [], externalRequests = [], geometry = [], speechEvidence = []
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
const detail = () => page.locator('#app-main aside')
const pronunciation = () => page.getByTestId('vocabulary-pronunciation')
const searchWord = async word => {
  await page.getByRole('textbox', { name: '搜索单词' }).fill(word)
  await page.getByRole('button').filter({ has: page.getByText(word, { exact: true }) }).first().click()
  await detail().getByRole('heading', { name: word, exact: true }).waitFor()
}
const assertIcon = async locator => {
  assert.equal(await locator.locator('svg[data-audio-icon="speaker"]').count(), 1)
  const icon = locator.locator('svg')
  assert.equal(await icon.getAttribute('viewBox'), '0 0 24 24')
  assert.equal(await icon.getAttribute('aria-hidden'), 'true')
  assert.equal(await icon.getAttribute('fill'), 'none')
  assert.equal(await icon.getAttribute('stroke'), 'currentColor')
  assert.equal(await icon.locator('path').count(), 3)
  assert.equal((await icon.locator('path').first().getAttribute('d')), 'M11 5 6 9H3v6h3l5 4V5Z')
  assert.ok(!(await locator.textContent()).includes('◖'))
}
const speechCalls = () => page.evaluate(() => window.__pronunciationCalls)
const assertNewSpeech = async (button, word, action = 'click') => {
  const before = (await speechCalls()).length
  if (action === 'keyboard') { await button.focus(); await page.keyboard.press('Enter') }
  else await button.click()
  await until(async () => (await speechCalls()).length >= before + 2, 'speech handler invocation')
  const calls = (await speechCalls()).slice(before)
  assert.deepEqual(calls, [{ action: 'cancel' }, { action: 'speak', text: word, lang: 'en-US', rate: 0.82 }])
  speechEvidence.push({ word, action, calls })
}
const assertGeometry = async (width, route, button) => {
  await button.scrollIntoViewIfNeeded()
  const target = await button.boundingBox()
  assert.ok(target && target.x >= -1 && target.x + target.width <= width + 1, JSON.stringify(target))
  const value = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, main: document.querySelector('#app-main').scrollWidth, mainWidth: document.querySelector('#app-main').clientWidth }))
  geometry.push({ route, ...value, target })
  assert.ok(value.document <= width + 1 && value.main <= value.mainWidth + 1, JSON.stringify(value))
}

try {
  assert.ok(executablePath, 'Microsoft Edge required')
  assert.match(buildInfo.release, /^MATE-\d{8}-\d{3}$/, 'Require a settled MATE build')
  assert.ok(buildInfo.release >= 'MATE-20261013-038', 'Require the 038 pronunciation feature or later')
  assert.equal(buildInfo.snapshotSchema, 7)
  fs.mkdirSync(output, { recursive: true })
  child = spawn(process.execPath, ['server/server.mjs'], {
    cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DATA_DIR: temp, HOST: '127.0.0.1', PORT: String(port), ADMIN_COOKIE_SECURE: 'false' },
  })
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs = `${logs}${chunk}`.slice(-16000) })
  await until(async () => { try { return (await fetch(origin + '/api/auth/me')).status === 401 } catch { return false } }, 'isolated server ready')
  browser = await chromium.launch({ executablePath, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Hong_Kong', reducedMotion: 'no-preference' })
  await context.addInitScript(() => {
    window.__pronunciationCalls = []
    class StubUtterance {
      constructor(text) { this.text = text; this.lang = ''; this.rate = 1 }
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: StubUtterance })
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      cancel() { window.__pronunciationCalls.push({ action: 'cancel' }) },
      speak(utterance) { window.__pronunciationCalls.push({ action: 'speak', text: utterance.text, lang: utterance.lang, rate: utterance.rate }) },
    } })
  })
  await context.route('**/*', route => {
    const url = route.request().url()
    if (/\/api\/grade(?:\?|$)|\/api\/ai\//.test(url)) { aiRequests.push(url); return route.abort() }
    if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue()
    externalRequests.push(url); return route.abort()
  })
  page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await goto('/vocabulary')
  await searchWord('abandon')

  await check('the actual vocabulary card uses the shared line speaker SVG, not a text glyph', async () => {
    await assertIcon(pronunciation())
    assert.equal((await pronunciation().textContent()).trim(), '')
    assert.equal(await pronunciation().getAttribute('aria-label'), '朗读 abandon')
    assert.equal(await pronunciation().getAttribute('title'), '朗读 abandon')
  })
  await check('the dark card button is a 44px lighter rounded target with bounded hover feedback', async () => {
    const style = await pronunciation().evaluate(button => {
      const value = getComputedStyle(button)
      return { width: button.clientWidth, height: button.clientHeight, borderWidth: value.borderTopWidth, borderRadius: value.borderTopLeftRadius, background: value.backgroundColor, borderColor: value.borderTopColor, duration: value.transitionDuration }
    })
    const box = await pronunciation().boundingBox()
    assert.ok(Math.abs(box.width - 44) < 0.01); assert.ok(Math.abs(box.height - 44) < 0.01)
    assert.equal(style.borderWidth, '1px'); assert.equal(style.borderRadius, '16px')
    assert.match(style.background, /0\.05\)/); assert.match(style.borderColor, /0\.1\)/)
    assert.ok(style.duration.split(',').every(value => Number.parseFloat(value) >= 0.12 && Number.parseFloat(value) <= 0.18), style.duration)
    await pronunciation().hover()
    await page.waitForTimeout(180)
    const hovered = await pronunciation().evaluate(button => getComputedStyle(button).backgroundColor)
    assert.notEqual(hovered, style.background)
    await page.mouse.move(10, 10)
    await page.waitForTimeout(180)
    await detail().locator('div.bg-slate-950').first().screenshot({ path: path.join(output, 'vocabulary-card-header.png') })
    await page.screenshot({ path: path.join(output, 'vocabulary-desktop.png') })
  })
  await check('click cancels the previous utterance and requests the selected word using en-US and rate 0.82', async () => {
    await assertNewSpeech(pronunciation(), 'abandon')
  })
  await check('changing the selected word updates both accessible name and speech text', async () => {
    await searchWord('ability')
    assert.equal(await pronunciation().getAttribute('aria-label'), '朗读 ability')
    await assertNewSpeech(pronunciation(), 'ability')
  })
  await check('keyboard Enter activates the real button and retains its focus indicator', async () => {
    await assertNewSpeech(pronunciation(), 'ability', 'keyboard')
    const focused = await pronunciation().evaluate(button => button === document.activeElement && button.matches(':focus-visible'))
    assert.equal(focused, true)
  })
  await check('390px and 320px vocabulary pages do not overflow and keep a reachable 44px pronunciation target', async () => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await goto('/vocabulary')
      await searchWord('abandon')
      await assertGeometry(width, '/vocabulary', pronunciation())
      const box = await pronunciation().boundingBox()
      assert.ok(Math.abs(box.width - 44) < 0.01); assert.ok(Math.abs(box.height - 44) < 0.01)
      await assertNewSpeech(pronunciation(), 'abandon')
      await page.screenshot({ path: path.join(output, `vocabulary-${width}.png`) })
      await detail().locator('div.bg-slate-950').first().screenshot({ path: path.join(output, `vocabulary-card-${width}.png`) })
    }
  })
  await check('reduced-motion removes the pronunciation button transition', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await pronunciation().hover()
    const before = await pronunciation().evaluate(button => getComputedStyle(button).transitionDuration)
    assert.ok(before.split(',').every(value => Number.parseFloat(value) === 0), before)
  })
  await check('Dictation normal and compact audio controls render the same SVG and call the same speech contract', async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await goto('/dictation')
    await page.getByRole('button').filter({ hasText: '听音写词' }).first().click()
    await page.getByRole('button').filter({ hasText: '开始本组训练' }).click()
    const normal = page.getByRole('button', { name: /^朗读 / }).first()
    await normal.waitFor()
    const word = (await normal.getAttribute('aria-label')).slice(3)
    await assertIcon(normal)
    assert.match(await normal.textContent(), /再听一遍/)
    await assertNewSpeech(normal, word)
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await assertGeometry(width, '/dictation-active', normal)
      await page.screenshot({ path: path.join(output, `dictation-${width}.png`) })
    }
    await page.getByLabel('你的答案', { exact: true }).fill('qa038-incorrect')
    await page.getByRole('button').filter({ hasText: '提交答案' }).click()
    await page.getByRole('heading', { name: '这次没有写对', exact: true }).waitFor()
    const compact = page.getByRole('button', { name: `朗读 ${word}`, exact: true }).last()
    await assertIcon(compact)
    assert.equal((await compact.textContent()).trim(), '')
    await assertNewSpeech(compact, word)
    await page.screenshot({ path: path.join(output, 'dictation-compact.png') })
  })
  await check('the guest-only run has no account, exceptions, AI requests or external service requests', async () => {
    assert.equal(await page.evaluate(() => localStorage.getItem('mate_cloud_token')), null)
    assert.deepEqual(errors, [])
    assert.deepEqual(aiRequests, [])
    assert.deepEqual(externalRequests, [])
  })
  console.log(JSON.stringify({ checks: checks.length, buildInfo, isolatedData: true, speechStubOnly: true, errors }))
} catch (error) {
  failure = error.stack
  await page?.screenshot({ path: path.join(output, 'ui-failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'ui-validation.json'), JSON.stringify({ checks, failure, errors, aiRequests, externalRequests, geometry, speechEvidence, buildInfo, isolatedData: true, speechStubOnly: true, logs }, null, 2))
  await browser?.close()
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill()
    await Promise.race([stopped, new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-pronunciation038-qa-'))
  fs.rmSync(resolved, { recursive: true, force: true })
}
