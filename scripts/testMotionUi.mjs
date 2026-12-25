import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
import { LESSON_UNITS } from '../src/data/lessonUnits.ts'

// This suite starts a separate server and creates disposable users. It never
// reads or writes the development server's account database or browser profile.
const root = path.resolve(import.meta.dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-motion-ui-'))
const executablePath = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find(candidate => fs.existsSync(candidate))
const unit = LESSON_UNITS.find(candidate => candidate.id === 'math-domain-constraints')
assert.ok(unit, 'Motion verification requires the domain sample lesson')
const port = await new Promise((resolve, reject) => {
  const probe = http.createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const value = probe.address().port
    probe.close(() => resolve(value))
  })
})
const origin = `http://127.0.0.1:${port}`
const errors = []
const results = []
let browser
let server
let serverLogs = ''

const attachErrors = (page, label) => {
  page.on('pageerror', error => errors.push(`${label}: ${error.message}`))
  page.on('console', message => {
    // A guest session's unauthenticated /me response is expected, not an app
    // failure. Registered lesson playback below is fully authenticated.
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(`${label} console: ${message.text()}`)
  })
}
const waitRoute = async (page, pathname, surfaceId = 'app-route-surface') => {
  await page.waitForFunction(({ expected, id }) => {
    const surface = document.getElementById(id)
    return location.pathname === expected && surface?.dataset.route === expected
      && surface.dataset.motionState === 'idle' && !surface.inert
      && !document.documentElement.hasAttribute('data-ui-motion')
  }, { expected: pathname, id: surfaceId }, { timeout: 10_000 })
  assert.equal(await page.getByText('页面暂时无法继续', { exact: true }).count(), 0, `${pathname} crashed`)
}
const fits = async (page, label) => {
  const sizes = await page.evaluate(() => {
    const main = document.querySelector('.app-main')
    return { viewport: innerWidth, document: document.documentElement.scrollWidth, main: main?.scrollWidth, mainWidth: main?.clientWidth }
  })
  assert.ok(sizes.document <= sizes.viewport + 1, `${label} document overflows: ${JSON.stringify(sizes)}`)
  assert.ok(sizes.main <= sizes.mainWidth + 1, `${label} main overflows: ${JSON.stringify(sizes)}`)
}
const openNavigation = async page => {
  const toggle = page.getByRole('button', { name: '打开导航', exact: true })
  if (await toggle.isVisible()) {
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
    await page.waitForFunction(() => document.querySelector('.app-sidebar')?.getBoundingClientRect().left >= -.5)
  }
}
const navigate = async (page, pathname) => {
  await openNavigation(page)
  await page.locator(`.app-navigation a[href="${pathname}"]`).click()
  await waitRoute(page, pathname)
}
const register = async (page, label) => {
  await page.goto(`${origin}/login`, { waitUntil: 'networkidle' })
  await waitRoute(page, '/login')
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await page.getByLabel('用户名').fill(`motion${label}${Math.random().toString(36).slice(2, 8)}`)
  await page.getByLabel('密码', { exact: true }).fill('MotionQaPassword1234')
  await page.getByLabel('确认密码').fill('MotionQaPassword1234')
  await page.getByRole('button', { name: '注册并登录' }).click()
  await waitRoute(page, '/')
}
const makeContext = async ({ label, width = 1440, reduced = false, fallback = false }) => {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: reduced ? 'reduce' : 'no-preference' })
  await context.addInitScript(({ fallbackMode }) => {
    window.__motionEvents = []
    window.__nativeTransitions = []
    window.__pageEntryAnimations = []
    document.addEventListener('animationstart', event => {
      const surface = document.querySelector('#app-route-surface')
      if (event.animationName === 'ui-page-in') window.__pageEntryAnimations.push({ route: location.pathname, displayed: surface?.dataset.route, state: surface?.dataset.motionState, mode: surface?.dataset.motionMode })
    }, true)
    if (fallbackMode) document.startViewTransition = undefined
    else if (typeof document.startViewTransition === 'function') {
      const start = document.startViewTransition.bind(document)
      document.startViewTransition = (...args) => {
        const transition = start(...args)
        transition.ready.then(() => {
          window.__nativeTransitions.push({
            route: location.pathname,
            marker: document.documentElement.dataset.uiMotion,
            animations: document.getAnimations().map(animation => ({ name: animation.animationName || '', pseudo: animation.effect?.pseudoElement || '' })),
          })
        }, () => { /* A superseded transition may intentionally skip. */ })
        return transition
      }
    }
    const observer = new MutationObserver(() => {
      const surface = document.querySelector('#app-route-surface,#admin-route-surface')
      if (!surface) return
      const value = { state: surface.dataset.motionState, mode: surface.dataset.motionMode, route: surface.dataset.route, inert: surface.inert, animations: surface.getAnimations().length }
      const previous = window.__motionEvents.at(-1)
      if (!previous || previous.state !== value.state || previous.mode !== value.mode || previous.route !== value.route || previous.animations !== value.animations) window.__motionEvents.push(value)
    })
    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-motion-state', 'data-motion-mode', 'data-route', 'inert'] })
  }, { fallbackMode: fallback })
  const page = await context.newPage()
  attachErrors(page, label)
  await register(page, label)
  return { context, page }
}
const resetRouteEvidence = page => page.evaluate(() => { window.__motionEvents = []; window.__nativeTransitions = []; window.__pageEntryAnimations = [] })
const assertNoSecondEntry = async page => {
  // Two paint opportunities expose CSS animations accidentally re-triggered
  // when the route wrapper returns to idle. No wall-clock sleep is needed.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const evidence = await page.evaluate(() => ({
    // A first-paint initial animation of the outgoing page can be queued just
    // before navigation. Only idle destination entries are post-settle repeats.
    starts: window.__pageEntryAnimations.filter(entry => entry.state === 'idle' && entry.mode !== 'initial'),
    running: document.querySelector('#app-route-surface').getAnimations({ subtree: true }).filter(animation => animation.animationName === 'ui-page-in' && animation.playState === 'running').length,
  }))
  assert.deepEqual(evidence.starts, [], `A second CSS page entrance started during/after the route transition: ${JSON.stringify(evidence)}`)
  assert.equal(evidence.running, 0, 'Settled route still has a second page entrance')
}
const assertRouteMotion = async (page, mode) => {
  await resetRouteEvidence(page)
  await navigate(page, '/lessons')
  const evidence = await page.evaluate(() => ({ events: window.__motionEvents, native: window.__nativeTransitions, mode: document.querySelector('#app-route-surface').dataset.motionMode }))
  assert.equal(evidence.mode, mode, `Expected ${mode} route mode: ${JSON.stringify(evidence)}`)
  if (mode === 'native') {
    assert.ok(evidence.native.some(entry => entry.marker === 'route' && entry.animations.some(animation => /^ui-route-(in|out)$/.test(animation.name))), `Native page snapshots did not animate: ${JSON.stringify(evidence)}`)
  } else if (mode === 'fallback') {
    assert.ok(evidence.events.some(entry => entry.state === 'leaving' && entry.inert), `Fallback exit was not observable or interactive content was not isolated: ${JSON.stringify(evidence)}`)
    assert.ok(evidence.events.some(entry => entry.state === 'entering' && entry.animations > 0), `Fallback enter animation was not observable: ${JSON.stringify(evidence)}`)
  } else {
    assert.ok(evidence.events.every(entry => entry.state === 'idle'), `Reduced motion unexpectedly delayed a route: ${JSON.stringify(evidence)}`)
    assert.equal(evidence.native.length, 0, 'Reduced motion must not invoke native snapshots')
  }
  await fits(page, `${mode} lessons`)
  await assertNoSecondEntry(page)
  return evidence
}
const assertRapidNavigation = async page => {
  // Start one change, then replace its destination while its exit/enter is
  // active. The shell remains mounted, so these are real router link events.
  await page.locator('.app-navigation a[href="/practice"]').click()
  await page.waitForFunction(() => document.querySelector('#app-route-surface')?.dataset.motionState !== 'idle')
  await page.evaluate(() => {
    document.querySelector('.app-navigation a[href="/settings"]').click()
    document.querySelector('.app-navigation a[href="/lessons"]').click()
  })
  await waitRoute(page, '/lessons')
  assert.equal(await page.locator('#app-route-surface').evaluate(element => element.inert), false, 'Superseded route left content inert')
}
const assertBackScroll = async page => {
  await page.locator('main').evaluate(element => { element.scrollTop = 240 })
  const previous = await page.locator('main').evaluate(element => element.scrollTop)
  assert.ok(previous > 0, 'Catalog must be scrollable to verify browser-back restoration')
  await navigate(page, '/practice')
  await page.waitForFunction(() => document.querySelector('main').scrollTop === 0)
  await page.goBack()
  await waitRoute(page, '/lessons')
  await page.waitForFunction(expected => Math.abs(document.querySelector('main').scrollTop - expected) < 2, previous)
}
const assertSamePageNavigation = async page => {
  await page.locator('main').evaluate(element => { element.scrollTop = 240 })
  const previous = await page.locator('main').evaluate(element => element.scrollTop)
  await page.evaluate(() => { window.__samePageContent = document.querySelector('.lesson-home') })
  await resetRouteEvidence(page)
  await page.locator('.app-navigation a[href="/lessons"]').click()
  await page.waitForFunction(() => document.querySelector('#app-route-surface')?.dataset.motionMode === 'none')
  await waitRoute(page, '/lessons')
  assert.equal(await page.locator('main').evaluate(element => element.scrollTop), previous, 'Same-path PUSH must preserve the current nested scroll position')
  assert.equal(await page.evaluate(() => document.querySelector('.lesson-home') === window.__samePageContent), true, 'Same-path PUSH must not remount lesson content')
  assert.ok((await page.evaluate(() => window.__motionEvents)).every(entry => entry.state === 'idle'), 'Same-path PUSH unexpectedly started a page transition')
  await assertNoSecondEntry(page)

  await navigate(page, '/settings')
  await page.getByRole('heading', { name: '设置', exact: true }).waitFor()
  await page.getByLabel('昵称', { exact: true }).fill('未保存的动效测试草稿')
  await page.evaluate(() => { window.__sameSettingsContent = document.querySelector('#app-route-surface').firstElementChild })
  await resetRouteEvidence(page)
  // The UI has no query-bearing Link. Create an isolated history entry and
  // notify BrowserRouter through its standard popstate listener instead.
  await page.evaluate(() => {
    const state = { ...history.state, key: 'motion-query', idx: (history.state?.idx || 0) + 1 }
    history.pushState(state, '', '/settings?motion=qa')
    dispatchEvent(new PopStateEvent('popstate', { state }))
  })
  await page.waitForFunction(() => location.search === '?motion=qa' && document.querySelector('#app-route-surface')?.dataset.motionMode === 'none')
  await waitRoute(page, '/settings')
  assert.equal(await page.evaluate(() => document.querySelector('#app-route-surface').firstElementChild === window.__sameSettingsContent), true, 'Same-path query must keep form DOM mounted')
  assert.equal(await page.getByLabel('昵称', { exact: true }).inputValue(), '未保存的动效测试草稿', 'Query navigation must preserve unsaved form state')
  assert.ok((await page.evaluate(() => window.__motionEvents)).every(entry => entry.state === 'idle'), 'Same-path query unexpectedly started a page transition')
  await assertNoSecondEntry(page)

  const expectedAnchorTop = await page.evaluate(() => {
    const main = document.querySelector('main')
    const cloud = document.getElementById('cloud')
    const top = cloud.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop
    return Math.min(main.scrollHeight - main.clientHeight, Math.max(0, top - parseFloat(getComputedStyle(cloud).scrollMarginTop || '0')))
  })
  await resetRouteEvidence(page)
  await page.locator('.app-sidebar a[href="/settings#cloud"]').click()
  await page.waitForFunction(() => location.hash === '#cloud' && location.search === '')
  await waitRoute(page, '/settings')
  await page.waitForFunction(expected => Math.abs(document.querySelector('main').scrollTop - expected) < 2, expectedAnchorTop)
  assert.equal(await page.evaluate(() => document.querySelector('#app-route-surface').firstElementChild === window.__sameSettingsContent), true, 'Hash navigation must not remount settings form content')
  assert.ok((await page.evaluate(() => window.__motionEvents)).every(entry => entry.state === 'idle'), 'Same-path hash unexpectedly started a page transition')
  await assertNoSecondEntry(page)
  await navigate(page, '/lessons')
}
const assertLiveReducedMotion = async page => {
  await resetRouteEvidence(page)
  await page.locator('.app-navigation a[href="/practice"]').click()
  await page.waitForFunction(() => document.querySelector('#app-route-surface')?.dataset.motionState === 'leaving')
  const before = await page.locator('#app-route-surface').getAttribute('data-motion-state')
  assert.equal(before, 'leaving', 'Preference change must be exercised during the fallback exit')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await waitRoute(page, '/practice')
  const reducedEvidence = await page.locator('#app-route-surface').evaluate(element => ({ mode: element.dataset.motionMode, inert: element.inert, active: element.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length }))
  assert.equal(reducedEvidence.mode, 'reduced', 'Changing preference in-flight must commit through reduced mode')
  assert.equal(reducedEvidence.inert, false, 'Changing preference stranded content inert')
  assert.equal(reducedEvidence.active, 0, 'Changing preference left fallback WAAPI running')
  await assertNoSecondEntry(page)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await assertRouteMotion(page, 'fallback')
}
const assertDelayedDestination = async page => {
  let delayed = 0
  const statsChunk = /\/assets\/Stats-[^/]+\.js(?:\?.*)?$/
  await page.route(statsChunk, async route => {
    delayed++
    await new Promise(resolve => setTimeout(resolve, 600))
    await route.continue()
  })
  await page.evaluate(() => {
    window.__delayedRouteEvidence = []
    window.__delayObserver = new MutationObserver(() => {
      const surface = document.querySelector('#app-route-surface')
      if (surface?.dataset.route === '/stats' && surface.textContent.includes('正在准备页面…')) {
        const oldCatalog = surface.querySelector('.lesson-home')
        // React Suspense may retain its former children with display:none.
        // A hidden fallback cache is not a visible second page.
        window.__delayedRouteEvidence.push({ url: location.pathname, displayed: surface.dataset.route, oldCatalogVisible: !!oldCatalog?.getClientRects().length && getComputedStyle(oldCatalog).visibility !== 'hidden' })
      }
    })
    window.__delayObserver.observe(document.querySelector('#app-route-surface'), { subtree: true, childList: true, attributes: true, attributeFilter: ['data-route'] })
  })
  await resetRouteEvidence(page)
  await page.locator('.app-navigation a[href="/stats"]').click()
  await page.getByRole('heading', { name: '数据统计', exact: true }).waitFor()
  await waitRoute(page, '/stats')
  assert.equal(delayed, 1, 'Stats must be a fresh lazy chunk so the bounded warmup path is exercised')
  const evidence = await page.evaluate(() => window.__delayedRouteEvidence)
  assert.ok(evidence.length > 0, 'Destination loading surface was not displayed while its chunk exceeded the 180ms warmup bound')
  assert.ok(evidence.every(entry => entry.url === '/stats' && entry.displayed === '/stats' && !entry.oldCatalogVisible), `Loading content did not match the committed URL: ${JSON.stringify(evidence)}`)
  assert.equal(await page.locator('#app-route-surface .lesson-home').count(), 0, 'Old Suspense children must be removed once destination loading completes')
  await assertNoSecondEntry(page)
  await page.evaluate(() => window.__delayObserver.disconnect())
  await page.unroute(statsChunk)
  await navigate(page, '/lessons')
}
const waitLessonIdle = async page => {
  await page.waitForFunction(() => document.querySelector('.lesson-content')?.dataset.motionState === 'idle'
    && !document.documentElement.hasAttribute('data-lesson-motion'))
}
const assertPressFeedback = async page => {
  const button = page.getByRole('button', { name: '单步 →', exact: true })
  await button.scrollIntoViewIfNeeded()
  const box = await button.boundingBox()
  assert.ok(box, 'Transport button is not visible')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  try {
    await page.waitForFunction(() => {
      const button = [...document.querySelectorAll('.lesson-player button')].find(element => element.textContent === '单步 →')
      return button && getComputedStyle(button).transform !== 'none'
    })
  } finally { await page.mouse.up() }
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll('.lesson-player button')].find(element => element.textContent === '单步 →')
    return button && getComputedStyle(button).transform === 'none'
  })
  await page.getByRole('button', { name: '回放', exact: true }).click()
}
const assertTranscript = async (page, reduced) => {
  const toggle = page.getByRole('button', { name: '展开完整讲解 · 随时对照', exact: true })
  const panelId = await toggle.getAttribute('aria-controls')
  assert.ok(panelId, 'Transcript toggle needs an explicit aria-controls panel')
  const panel = page.locator(`[id="${panelId}"]`)
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.click()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
  assert.equal(await panel.getAttribute('data-open'), 'true')
  await panel.locator('p').waitFor({ state: 'visible' })
  assert.equal(await panel.locator('p').textContent(), unit.scenes[0].narration)
  await panel.evaluate(async element => { await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))) })
  if (reduced) assert.equal(await panel.evaluate(element => element.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length), 0, 'Reduced transcript unexpectedly animates')
  await toggle.click()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await panel.getAttribute('data-open'), 'false')
  await panel.locator('p').waitFor({ state: 'hidden' })
  assert.equal(await toggle.getAttribute('aria-controls'), panelId, 'Transcript association changed during close')
}
const assertCueBoundaries = async page => {
  await page.getByRole('button', { name: '回放', exact: true }).click()
  const cue = page.locator('.lesson-cue')
  const initial = await cue.getAttribute('data-cue-key')
  assert.ok(initial?.endsWith(':0'), `Initial teaching cue key is missing: ${initial}`)
  await page.evaluate(() => {
    window.__cueChanges = []
    window.__cueAdds = 0
    window.__cuePreviousKey = document.querySelector('.lesson-cue').dataset.cueKey
    window.__cueNode = document.querySelector('.lesson-cue p')
    window.__cueObserver?.disconnect()
    window.__cueObserver = new MutationObserver(records => {
      const currentKey = document.querySelector('.lesson-cue')?.dataset.cueKey
      if (currentKey !== window.__cuePreviousKey) {
        window.__cueChanges.push(currentKey)
        window.__cuePreviousKey = currentKey
      }
      for (const record of records) for (const node of record.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue
        if (node.matches('.lesson-cue')) window.__cueAdds++
        else window.__cueAdds += node.querySelectorAll('.lesson-cue').length
      }
    })
    window.__cueObserver.observe(document.querySelector('.lesson-content'), { subtree: true, childList: true, attributes: true, attributeFilter: ['data-cue-key'] })
  })
  const step = page.getByRole('button', { name: '单步 →', exact: true })
  await step.click()
  assert.equal(await cue.getAttribute('data-cue-key'), initial, '25% must remain in the first teaching cue')
  assert.equal(await page.evaluate(() => document.querySelector('.lesson-cue p') === window.__cueNode), true, 'Every playback update must not remount the cue')
  await step.click()
  const middle = await cue.getAttribute('data-cue-key')
  assert.ok(middle.endsWith(':1'), `50% should reveal cue 2: ${middle}`)
  assert.equal(await page.evaluate(() => document.querySelector('.lesson-cue p') === window.__cueNode), false, 'A new cue should have one fresh animation target')
  await page.evaluate(() => { window.__cueNode = document.querySelector('.lesson-cue p') })
  await step.click()
  assert.equal(await cue.getAttribute('data-cue-key'), middle, '75% must remain in the second teaching cue')
  assert.equal(await page.evaluate(() => document.querySelector('.lesson-cue p') === window.__cueNode), true, 'The same cue should remain mounted within its interval')
  await step.click()
  const final = await cue.getAttribute('data-cue-key')
  assert.ok(final.endsWith(':2'), `100% should reveal the final cue: ${final}`)
  assert.deepEqual(await page.evaluate(() => window.__cueChanges), [middle, final], 'Cue animation should trigger once per crossed boundary, not once per frame')
  assert.equal(await page.evaluate(() => window.__cueAdds), 2, 'Cue nodes should be replaced exactly twice across the two boundaries')
  await page.evaluate(() => window.__cueObserver.disconnect())
}
const assertSceneSwitch = async (page, reduced) => {
  await page.evaluate(() => {
    window.__sceneIdChanges = []
    window.__sceneStage = document.querySelector('.lesson-stage')
    window.__sceneStates = []
    const content = document.querySelector('.lesson-content')
    window.__sceneObserver = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'attributes' && record.attributeName === 'data-motion-state') window.__sceneStates.push(content.dataset.motionState)
        if (record.type === 'attributes' && record.attributeName === 'data-scene-id') window.__sceneIdChanges.push(record.target.dataset.sceneId)
      }
    })
    window.__sceneObserver.observe(content, { subtree: true, attributes: true, attributeFilter: ['data-motion-state', 'data-scene-id'] })
  })
  await page.getByRole('button', { name: unit.scenes[1].title }).click()
  await page.getByRole('heading', { name: unit.scenes[1].title, exact: true }).waitFor()
  await waitLessonIdle(page)
  assert.equal(await page.locator('input[aria-label="动画时间轴"]').inputValue(), '0', 'A new scene must start at its own zero position')
  const evidence = await page.evaluate(() => ({ sceneIds: window.__sceneIdChanges, stableStage: window.__sceneStage === document.querySelector('.lesson-stage'), states: window.__sceneStates }))
  assert.deepEqual(evidence.sceneIds, [unit.scenes[1].id], `Scene data should commit exactly once: ${JSON.stringify(evidence)}`)
  assert.equal(evidence.stableStage, true, 'Scene motion should preserve the transport/player DOM')
  if (!reduced) assert.ok(evidence.states.includes('exiting') && evidence.states.includes('entering'), `Scene exit/enter states were not observable: ${JSON.stringify(evidence)}`)
  await page.evaluate(() => window.__sceneObserver.disconnect())
}
const assertLessonMotion = async (page, { reduced = false, phone = false } = {}) => {
  await page.goto(`${origin}/lessons/${unit.id}`, { waitUntil: 'networkidle' })
  await waitRoute(page, `/lessons/${unit.id}`)
  await waitLessonIdle(page)
  await page.getByRole('heading', { name: unit.scenes[0].title, exact: true }).waitFor()
  if (reduced) {
    await page.getByText('低动态模式：使用单步或时间轴阅读每一步。').waitFor()
    assert.equal(await page.getByRole('button', { name: '播放', exact: true }).isDisabled(), true)
  } else await assertPressFeedback(page)
  await assertTranscript(page, reduced)
  await assertCueBoundaries(page)
  await assertSceneSwitch(page, reduced)
  await fits(page, `${phone ? '390px' : 'desktop'} lesson ${reduced ? 'reduced' : 'fallback'}`)
  if (reduced) {
    assert.equal(await page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length), 0, 'Reduced motion must leave no active interface animation')
    assert.equal(await page.locator('input[aria-label="动画时间轴"]').isEnabled(), true, 'Reduced motion must keep manual study controls usable')
    await page.getByRole('button', { name: '单步 →', exact: true }).click()
    assert.equal(await page.locator('input[aria-label="动画时间轴"]').inputValue(), '25')
  }
}
const assertDialogMotion = async (page, reduced = false) => {
  await navigate(page, '/planner')
  const opener = page.getByRole('button', { name: '+ 添加任务', exact: true }).first()
  await opener.evaluate(element => { window.__dialogOpener = element })
  await opener.click()
  const dialog = page.getByRole('dialog', { name: '添加学习任务', exact: true })
  await dialog.waitFor({ state: 'visible' })
  assert.equal(await dialog.evaluate(element => element.contains(document.activeElement)), true, 'Dialog should focus its own controls')
  await dialog.evaluate(async element => { await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))) })
  await page.evaluate(() => {
    window.__dialogExits = []
    const overlay = document.querySelector('.ui-dialog-overlay')
    window.__dialogObserver = new MutationObserver(() => {
      if (overlay.dataset.motionState === 'leaving') window.__dialogExits.push(overlay.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length)
    })
    window.__dialogObserver.observe(overlay, { attributes: true, attributeFilter: ['data-motion-state'] })
  })
  await dialog.getByRole('button', { name: '关闭对话框', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const evidence = await page.evaluate(() => ({ exits: window.__dialogExits, focusRestored: document.activeElement === window.__dialogOpener }))
  if (reduced) assert.deepEqual(evidence.exits, [], 'Reduced dialog must close without an animated exit state')
  else assert.ok(evidence.exits.some(count => count >= 2), `Dialog overlay/panel exit was not observable: ${JSON.stringify(evidence)}`)
  assert.equal(evidence.focusRestored, true, 'Dialog close must restore opener focus, including when a child uses autoFocus')
  await page.evaluate(() => window.__dialogObserver.disconnect())
  await fits(page, `${reduced ? 'reduced' : 'fallback'} planner dialog`)
}
const assertAdminMotion = async page => {
  await page.goto(`${origin}/admin`, { waitUntil: 'networkidle' })
  await page.getByPlaceholder('请输入管理员账号').fill('motionqaadmin')
  await page.getByPlaceholder('请输入密码').fill('MotionAdminPassword1234')
  await page.getByRole('button', { name: /安全登录/ }).click()
  await page.getByRole('heading', { name: '后台工作台', exact: true }).waitFor()
  await waitRoute(page, '/admin', 'admin-route-surface')
  await page.locator('.admin-shell nav a[href="/admin/users"]').click()
  await waitRoute(page, '/admin/users', 'admin-route-surface')
  await page.getByRole('heading', { name: '用户管理', exact: true }).waitFor()
  await page.evaluate(() => {
    window.__adminShell = document.querySelector('.admin-shell')
    window.__adminHeader = window.__adminShell.querySelector('header')
  })
  await resetRouteEvidence(page)
  await page.locator('.admin-shell nav a[href="/admin/questions"]').click()
  await waitRoute(page, '/admin/questions', 'admin-route-surface')
  await page.getByRole('heading', { name: '题库快捷管理', exact: true }).waitFor()
  assert.equal(await page.locator('#admin-route-surface').count(), 1, 'Admin transition must not mount duplicate route surfaces')
  assert.equal(await page.locator('#admin-route-surface h1').count(), 1, 'Admin transition must leave only the destination page mounted')
  const evidence = await page.evaluate(() => ({
    stableShell: window.__adminShell === document.querySelector('.admin-shell'),
    stableHeader: window.__adminHeader === document.querySelector('.admin-shell header'),
    mode: document.querySelector('#admin-route-surface').dataset.motionMode,
    events: window.__motionEvents,
  }))
  assert.equal(evidence.stableShell, true, 'Admin motion unexpectedly remounted the authenticated shell')
  assert.equal(evidence.stableHeader, true, 'Admin motion unexpectedly remounted navigation/session chrome')
  assert.equal(evidence.mode, 'fallback')
  assert.ok(evidence.events.some(entry => entry.state === 'entering' && entry.animations > 0), `Admin body did not animate: ${JSON.stringify(evidence)}`)
}

try {
  assert.ok(executablePath, 'Microsoft Edge is required for isolated motion verification')
  assert.ok(fs.existsSync(path.join(root, 'dist/index.html')), 'Build the current application before running this suite')
  server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp, MATE_ADMIN_BOOTSTRAP_USERNAME: 'motionqaadmin', MATE_ADMIN_BOOTSTRAP_PASSWORD: 'MotionAdminPassword1234', ADMIN_COOKIE_SECURE: 'false' } })
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { serverLogs = `${serverLogs}${String(chunk)}`.slice(-32_000) })
  let ready = false
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server.exitCode !== null) break
    try { if ((await fetch(`${origin}/lessons`)).ok) { ready = true; break } } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(ready, `Isolated motion server did not start: ${serverLogs}`)
  browser = await chromium.launch({ executablePath, headless: true })

  const native = await makeContext({ label: 'native' })
  assert.equal(await native.page.evaluate(() => typeof document.startViewTransition), 'function', 'This Edge version needs native View Transition support to verify both implementation paths')
  await assertRouteMotion(native.page, 'native')
  await assertRapidNavigation(native.page)
  await assertBackScroll(native.page)
  // Rejected native capture is a distinct path from unsupported API or sync
  // throw: the update may already be committed, but needs a visible entrance.
  await native.page.evaluate(() => {
    document.startViewTransition = update => {
      const finished = Promise.resolve().then(update)
      return { ready: Promise.reject(new Error('isolated native capture rejected')), finished, skipTransition() {} }
    }
  })
  await resetRouteEvidence(native.page)
  await navigate(native.page, '/tutorial')
  const nativeFailure = await native.page.evaluate(() => ({ mode: document.querySelector('#app-route-surface').dataset.motionMode,
    entries: window.__motionEvents.filter(entry => entry.state === 'entering' && entry.animations > 0),
    opacity: getComputedStyle(document.querySelector('#app-route-surface')).opacity }))
  assert.equal(nativeFailure.mode, 'fallback')
  assert.ok(nativeFailure.entries.length, 'Rejected native ready must receive WAAPI entrance')
  assert.equal(nativeFailure.opacity, '1')
  results.push('asynchronously rejected native capture receives fallback entrance and settles')
  results.push('native page snapshots, rapid navigation, browser-back scroll')
  await native.context.close()

  const fallback = await makeContext({ label: 'fallback', fallback: true })
  await assertRouteMotion(fallback.page, 'fallback')
  await assertRapidNavigation(fallback.page)
  await assertBackScroll(fallback.page)
  await assertSamePageNavigation(fallback.page)
  await assertLiveReducedMotion(fallback.page)
  await assertDelayedDestination(fallback.page)
  await assertDialogMotion(fallback.page)
  await assertLessonMotion(fallback.page)
  await assertAdminMotion(fallback.page)
  results.push('fallback page exit/enter, scene switch, cue boundaries, transcript, press feedback')
  results.push('same-path PUSH/query/hash, live reduced-motion cancellation/resumption, 600ms lazy chunk, no duplicate CSS entrance')
  results.push('admin users-to-questions transition, stable authenticated shell, single mounted route')
  await fallback.context.close()

  const mobile = await makeContext({ label: 'phone', width: 390, fallback: true })
  await assertRouteMotion(mobile.page, 'fallback')
  await assertLessonMotion(mobile.page, { phone: true })
  results.push('390px route, scene, transcript and overflow')
  await mobile.context.close()

  const reduced = await makeContext({ label: 'reduced', width: 390, reduced: true })
  await assertRouteMotion(reduced.page, 'reduced')
  await assertDialogMotion(reduced.page, true)
  await assertLessonMotion(reduced.page, { reduced: true, phone: true })
  results.push('reduced-motion immediate navigation, accessible transcript and manual lesson controls')
  await reduced.context.close()

  assert.deepEqual(errors, [], `Browser errors: ${errors.join('\n')}`)
  console.log(JSON.stringify({ ok: true, checks: results, browserErrors: errors.length, isolatedData: true }, null, 2))
} finally {
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill()
    await Promise.race([new Promise(resolve => server.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-motion-ui-'), 'Unsafe test-data cleanup target')
  fs.rmSync(resolved, { recursive: true, force: true })
}
