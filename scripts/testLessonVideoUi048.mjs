import { DEFAULT_APP_VERSION } from '../src/data/releaseDefaults.ts'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
import { LESSON_UNITS } from '../src/data/lessonUnits.ts'

// Build once before running. This suite uses only synthetic accounts, its own
// temporary server DATA_DIR, and a clean browser; paid/external calls are blocked.
const root = path.resolve(import.meta.dirname, '..')
const output = path.join(root, 'tmp', 'qa-052', 'ui')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-lesson-video048-'))
const build = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'release-info.json'), 'utf8'))
const lessons = ['math-domain-constraints', 'english-sentence-core'].map(id => LESSON_UNITS.find(unit => unit.id === id))
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(file => fs.existsSync(file))
const port = await new Promise((resolve, reject) => {
  const probe = http.createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) })
})
const origin = `http://127.0.0.1:${port}`
const username = `video048qa${Math.random().toString(36).slice(2, 9)}`
const password = 'Video048SyntheticPassword'
const checks = [], geometry = [], errors = [], externalRequests = [], aiRequests = [], expectedMediaErrors = []
const mediaRequests = []
const cleanup = { browser: false, server: false, temp: false }
let browser, server, page, logs = '', failure
let expectedMediaFailure = false

const check = async (name, task) => { await task(); checks.push(name); console.log(`PASS ${name}`) }
const video = () => page.getByTestId('narrated-lesson-video').locator('video')
const dismissIntro = async () => {
  const skip = page.getByRole('button', { name: '跳过引导', exact: true })
  try { await skip.waitFor({ state: 'visible', timeout: 3500 }); await skip.click() } catch { /* 无引导 */ }
}
const goto = async (unit) => {
  await page.goto(`${origin}/lessons/${unit.id}`, { waitUntil: 'networkidle' })
  await dismissIntro()
  await page.getByRole('heading', { name: unit.title, exact: true }).waitFor()
  await page.getByTestId('narrated-lesson-video').waitFor()
  await page.waitForFunction(() => { const surface = document.querySelector('#app-route-surface'); return surface?.dataset.motionState === 'idle' && !surface.inert })
}
const saved = async () => page.locator('.lesson-player').getByText('已保存到服务器', { exact: true }).waitFor({ timeout: 15000 })
const lessonEvidence = async (unit) => page.evaluate(async id => {
  const response = await fetch('/api/sync/snapshot', { headers: { Authorization: `Bearer ${localStorage.getItem('mate_cloud_token')}` }, cache: 'no-store' })
  if (!response.ok) throw new Error(`Synthetic snapshot status ${response.status}`)
  const data = (await response.json()).snapshot?.data
  return { progress: data?.lessonProgress?.find(item => item.lessonId === id) ?? null, attempts: (data?.lessonAttempts ?? []).filter(item => item.lessonId === id) }
}, unit.id)
const startPlaying = async () => {
  await video().scrollIntoViewIfNeeded()
  const box = await video().boundingBox()
  assert.ok(box && box.height > 0)
  // Activate the real native control before inspecting the media API.
  await video().click({ position: { x: 26, y: Math.max(10, box.height - 25) } })
  await video().evaluate(async element => { if (element.paused) await element.play() })
  await page.waitForFunction(() => { const element = document.querySelector('.lesson-narrated-video video'); return element && element.readyState >= 2 && element.currentTime > .4 && !element.paused }, undefined, { timeout: 15000 })
}
const screenshot = async (name) => {
  const player = page.getByTestId('narrated-lesson-video')
  if (await player.count()) await player.screenshot({ path: path.join(output, `${name}.png`) })
  else await page.screenshot({ path: path.join(output, `${name}.png`) })
}
const fit = async (unit, width) => {
  const value = await page.evaluate(() => {
    const main = document.querySelector('#app-main')
    const player = document.querySelector('.lesson-narrated-video')
    const media = player.querySelector('video').getBoundingClientRect()
    const action = player.querySelector('[data-testid="video-start-independent"]').getBoundingClientRect()
    return { width: innerWidth, documentWidth: document.documentElement.scrollWidth, mainWidth: main.clientWidth, mainScrollWidth: main.scrollWidth, playerWidth: player.getBoundingClientRect().width, videoWidth: media.width, videoHeight: media.height, actionWidth: action.width, actionHeight: action.height }
  })
  assert.ok(value.documentWidth <= width + 1, `${unit.id}: document overflows ${JSON.stringify(value)}`)
  assert.ok(value.mainScrollWidth <= value.mainWidth + 1, `${unit.id}: main overflows ${JSON.stringify(value)}`)
  assert.ok(value.videoWidth > 0 && Math.abs(value.videoWidth / value.videoHeight - 16 / 9) < .03)
  assert.ok(value.actionWidth > 0 && value.actionHeight >= 40)
  geometry.push({ lesson: unit.id, ...value })
}

try {
  assert.equal(build.release, DEFAULT_APP_VERSION, '需要当前署名版构建')
  assert.equal(build.snapshotSchema, 7)
  assert.ok(executablePath, 'Microsoft Edge is required')
  assert.ok(lessons.every(Boolean))
  fs.mkdirSync(output, { recursive: true })
  server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DATA_DIR: temp, PORT: String(port), HOST: '127.0.0.1' } })
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-8000) })
  let ready = false
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) break
    try { if ((await fetch(origin + '/api/auth/me')).status === 401) { ready = true; break } } catch { /* isolated server startup */ }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(ready, `Isolated video server failed: ${logs}`)
  browser = await chromium.launch({ executablePath, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Hong_Kong' })
  await context.route('**/*', route => {
    const request = route.request(), url = request.url()
    if (!url.startsWith(origin + '/') && !url.startsWith('data:') && !url.startsWith('blob:')) { externalRequests.push(url); return route.abort() }
    const pathname = new URL(url).pathname
    // Settings reads local availability only. It never contacts a model at this GET endpoint.
    if (pathname.startsWith('/api/ai/') && !(pathname === '/api/ai/status' && request.method() === 'GET')) { aiRequests.push(pathname); return route.abort() }
    if (pathname.endsWith('.mp4')) mediaRequests.push({ path: pathname, range: request.headers().range ?? null })
    return route.continue()
  })
  page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() !== 'error') return
    const location = message.location().url
    if (expectedMediaFailure && (location.includes('/lesson-videos/') || /media|video|503|ERR_FAILED/i.test(message.text()))) expectedMediaErrors.push(message.text())
    else errors.push(`console: ${message.text()}`)
  })
  await page.goto(origin + '/login', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByLabel('确认密码').fill(password)
  await page.getByRole('button', { name: '注册并登录', exact: true }).click()
  await page.waitForURL(origin + '/')
  await dismissIntro()

  await check('development attribution is readable in settings and does not mark sourced papers', async () => {
    await page.goto(origin + '/settings')
    const mark = page.locator('[data-creator-signature]')
    await mark.waitFor()
    assert.equal(await mark.textContent(), '⟡ NAPLEO · MATE')
    assert.equal(await page.locator('meta[name="author"]').getAttribute('content'), 'NAPLEO')
    await page.goto(origin + '/exam')
    await page.locator('#app-route-surface').waitFor()
    assert.equal(await page.locator('[data-creator-signature]').count(), 0)
  })

  await check('both lessons default to native video without autoplay or eager MP4 download', async () => {
    for (const unit of lessons) {
      const before = mediaRequests.length
      await goto(unit)
      const flags = await video().evaluate(element => ({ controls: element.controls, autoplay: element.autoplay, preload: element.preload, playsInline: element.playsInline, paused: element.paused, time: element.currentTime }))
      assert.deepEqual(flags, { controls: true, autoplay: false, preload: 'none', playsInline: true, paused: true, time: 0 })
      assert.equal(mediaRequests.length, before, `${unit.id} downloaded its MP4 before play`)
      assert.equal(await page.locator('.lesson-stage').count(), 0)
      assert.equal(await page.getByRole('button', { name: '视频讲解', exact: true }).getAttribute('aria-pressed'), 'true')
      assert.equal(await page.getByTestId('narrated-lesson-video').locator('[data-creator-signature]').textContent(), '⟡ NAPLEO · MATE')
      await page.getByRole('button', { name: '图文练习', exact: true }).click()
      assert.equal(await page.locator('.lesson-canvas [data-creator-signature]').textContent(), '⟡ NAPLEO · MATE')
    }
  })

  await check('actual MP4s play with an audio track, pause, seek and change speed', async () => {
    for (const unit of lessons) {
      await goto(unit)
      await saved()
      const baseline = await lessonEvidence(unit)
      await startPlaying()
      const playback = await video().evaluate(element => {
        const stream = typeof element.captureStream === 'function' ? element.captureStream() : null
        const tracks = stream?.getAudioTracks() ?? []
        const audioTracks = tracks.length
        for (const track of stream?.getTracks() ?? []) track.stop()
        return { duration: element.duration, audioTracks, decodedAudioBytes: element.webkitAudioDecodedByteCount ?? 0, muted: element.muted, volume: element.volume }
      })
      assert.ok(Number.isFinite(playback.duration) && playback.duration > 60, `${unit.id}: incomplete media ${JSON.stringify(playback)}`)
      assert.ok(playback.audioTracks > 0 || playback.decodedAudioBytes > 0, `${unit.id}: no decoded audio track`)
      assert.equal(playback.muted, false)
      assert.ok(playback.volume > 0)
      await video().evaluate(element => element.pause())
      const pausedAt = await video().evaluate(element => element.currentTime)
      await page.waitForTimeout(300)
      assert.ok(Math.abs(await video().evaluate(element => element.currentTime) - pausedAt) < .08)
      const seekTo = Math.min(playback.duration - 2, playback.duration * .45)
      await video().evaluate((element, time) => { element.currentTime = time }, seekTo)
      await page.waitForFunction(time => { const element = document.querySelector('.lesson-narrated-video video'); return element.readyState >= 2 && !element.seeking && Math.abs(element.currentTime - time) < .3 }, seekTo)
      for (const rate of ['0.75', '1', '1.25', '1.5']) {
        await page.getByLabel('视频播放速度', { exact: true }).selectOption(rate)
        assert.equal(await video().evaluate(element => element.playbackRate), Number(rate))
      }
      await screenshot(`desktop-${unit.id}`)
      await video().evaluate(async element => { element.currentTime = element.duration - .35; await element.play() })
      await page.getByText('讲解结束，接下来用新题检验理解。', { exact: true }).waitFor()
      assert.deepEqual(await lessonEvidence(unit), baseline, 'Playback/end must not write mastery or answers')
      const partial = await fetch(origin + `/lesson-videos/051/${unit.id}.mp4`, { headers: { Range: 'bytes=0-1023' } })
      assert.equal(partial.status, 206)
      assert.match(partial.headers.get('content-type') ?? '', /^video\/mp4/)
      assert.equal((await partial.arrayBuffer()).byteLength, 1024)
      assert.match(partial.headers.get('content-range') ?? '', /^bytes 0-1023\/\d+$/)
    }
  })

  await check('leaving video mode pauses and unmounts its media element', async () => {
    await goto(lessons[0])
    await startPlaying()
    await video().evaluate(element => { window.__video048Previous = element })
    await page.getByRole('button', { name: '图文练习', exact: true }).click()
    await page.locator('input[aria-label="动画时间轴"]').waitFor()
    await page.waitForFunction(() => window.__video048Previous.paused)
    assert.equal(await page.locator('.lesson-narrated-video video').count(), 0)
    const stoppedAt = await page.evaluate(() => window.__video048Previous.currentTime)
    await page.waitForTimeout(300)
    assert.ok(Math.abs(await page.evaluate(() => window.__video048Previous.currentTime) - stoppedAt) < .08)
  })

  await check('both video pages fit desktop and 390/320px with usable practice controls', async () => {
    for (const width of [1440, 390, 320]) for (const unit of lessons) {
      await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
      await goto(unit)
      await fit(unit, width)
      await page.getByTestId('video-start-independent').scrollIntoViewIfNeeded()
      assert.equal(await page.getByTestId('video-start-independent').isEnabled(), true)
      await screenshot(`${width}-${unit.id}`)
    }
    await page.setViewportSize({ width: 1440, height: 1000 })
  })

  await check('a failed media request supports real retry and diagram fallback', async () => {
    const unit = lessons[1]
    let failNext = true
    const mediaUrl = `${origin}/lesson-videos/051/${unit.id}.mp4`
    const failMedia = async route => {
      if (failNext) { failNext = false; return route.fulfill({ status: 503, contentType: 'text/plain', body: 'Synthetic media failure' }) }
      return route.continue()
    }
    await page.route(mediaUrl, failMedia)
    expectedMediaFailure = true
    await goto(unit)
    await video().evaluate(element => { void element.play().catch(() => {}) })
    await page.getByRole('alert').filter({ hasText: '视频暂时没有加载成功' }).waitFor()
    await screenshot('media-error-retry')
    await page.getByRole('button', { name: '重试播放', exact: true }).click()
    await page.waitForFunction(() => { const element = document.querySelector('.lesson-narrated-video video'); return element && !element.paused && element.currentTime > .3 }, undefined, { timeout: 15000 })
    assert.equal(await page.getByRole('alert').count(), 0)
    await video().evaluate(element => element.pause())
    failNext = true
    await video().evaluate(element => { element.load(); void element.play().catch(() => {}) })
    await page.getByRole('alert').filter({ hasText: '视频暂时没有加载成功' }).waitFor()
    await page.getByRole('button', { name: '打开图文练习', exact: true }).click()
    await page.locator('input[aria-label="动画时间轴"]').waitFor()
    assert.equal(await page.getByTestId('narrated-lesson-video').count(), 0)
    await page.unroute(mediaUrl, failMedia)
    expectedMediaFailure = false
  })

  await check('video practice uses the existing independent round and server review state', async () => {
    const unit = lessons[0]
    await goto(unit)
    await page.getByTestId('video-start-independent').click()
    for (let index = 0; index < 3; index++) {
      const question = unit.independent[index]
      await page.getByText(question.prompt, { exact: true }).waitFor()
      await page.getByRole('button', { name: question.answer, exact: false }).click()
      await page.getByRole('button', { name: '确认答案', exact: true }).click()
      await page.getByText('判断正确', { exact: true }).waitFor()
      await page.getByRole('button', { name: index === 2 ? '查看本课结果 →' : '下一题 →', exact: true }).click()
    }
    await page.getByRole('heading', { name: '这节课进入延时复测', exact: true }).waitFor()
    await saved()
    const evidence = await lessonEvidence(unit)
    assert.equal(evidence.progress.status, 'awaiting-review')
    assert.equal(evidence.progress.reviewStage, 0)
    assert.equal(evidence.attempts.filter(item => item.kind === 'independent').length, 3)
    assert.ok(evidence.progress.nextReviewAt > Date.now())
    await page.getByRole('button', { name: unit.scenes[0].title }).click()
    await page.getByRole('button', { name: '视频讲解', exact: true }).click()
    await page.getByTestId('video-start-independent').filter({ hasText: '返回学习结果' }).click()
    await page.getByRole('heading', { name: '这节课进入延时复测', exact: true }).waitFor()
    assert.deepEqual(await lessonEvidence(unit), evidence, 'Readonly replay must preserve settled attempts')
    await screenshot('independent-result')
  })

  await check('no application errors or external/paid requests occurred', async () => {
    assert.deepEqual(errors, [])
    assert.deepEqual(externalRequests, [])
    assert.deepEqual(aiRequests, [])
  })
} catch (error) {
  failure = error
  if (page) { try { await page.screenshot({ path: path.join(output, 'failure.png') }) } catch { /* preserve original failure */ } }
  process.exitCode = 1
} finally {
  if (browser) { try { await browser.close(); cleanup.browser = true } catch { process.exitCode = 1 } }
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill()
    await Promise.race([new Promise(resolve => server.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 3000))])
  }
  cleanup.server = !server || server.exitCode !== null || server.signalCode !== null
  const resolvedTemp = path.resolve(temp), osTemp = path.resolve(os.tmpdir())
  if (cleanup.server && resolvedTemp.startsWith(`${osTemp}${path.sep}`) && path.basename(resolvedTemp).startsWith('mate-lesson-video048-')) {
    try { fs.rmSync(resolvedTemp, { recursive: true, force: true }); cleanup.temp = true } catch { process.exitCode = 1 }
  } else process.exitCode = 1
  fs.mkdirSync(output, { recursive: true })
  const report = { ok: !failure && Object.values(cleanup).every(Boolean), build, checks, geometry, browserErrors: errors, externalRequests, aiRequests, expectedMediaErrors, mediaRequestCount: mediaRequests.length, cleanup, ...(failure ? { failure: failure.stack ?? String(failure) } : {}) }
  fs.writeFileSync(path.join(output, 'ui-validation.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  if (failure) console.error(failure)
}
