import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
import { LESSON_UNITS } from '../src/data/lessonUnits.ts'

const root = path.resolve(import.meta.dirname, '..')
const screenshotDir = process.env.LESSON_SCREENSHOT_DIR ? path.resolve(process.env.LESSON_SCREENSHOT_DIR) : null
if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true })
const capture = async (page, name) => {
  if (!screenshotDir) return
  const stage = page.locator('.lesson-stage')
  if (await stage.count()) await stage.screenshot({ path: path.join(screenshotDir, `${name}.png`) })
  else {
    await page.locator('main').evaluate(element => { element.scrollTop = 0 })
    await page.screenshot({ path: path.join(screenshotDir, `${name}.png`), fullPage: true })
  }
}
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-lesson-flow-'))
const edgeCandidates = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
]
const executablePath = edgeCandidates.find((candidate) => fs.existsSync(candidate))
const lesson = (id) => {
  const unit = LESSON_UNITS.find((entry) => entry.id === id)
  assert.ok(unit, `找不到课程内容：${id}`)
  return unit
}
const math = lesson('math-domain-constraints')
const english = lesson('english-sentence-core')
const reading = lesson('english-reading-evidence')
const DAY = 24 * 60 * 60 * 1000

const port = await new Promise((resolve, reject) => {
  const probe = http.createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const address = probe.address()
    probe.close(() => resolve(address.port))
  })
})
const origin = `http://127.0.0.1:${port}`
let server
let browser
let serverError = ''
const browserErrors = []

const axis = (page) => page.locator('input[aria-label="动画时间轴"]')
// Video-backed lessons open with narrated teaching in 048+. These checks
// intentionally exercise the retained diagrams and checkpoints, not the video.
const openDiagramMode = async (page, unit) => {
  await dismissIntro(page)
  await page.getByRole('heading', { name: unit.title, exact: true }).waitFor()
  const mode = page.getByRole('button', { name: '图文练习', exact: true })
  if (await mode.count()) await mode.click()
}
const finishAnimation = async (page) => {
  await axis(page).focus()
  // A real keyboard event reaches React's controlled range input. Directly
  // assigning element.value does not reliably fire its onChange handler.
  await axis(page).press('End')
  await page.waitForFunction(() => Number(document.querySelector('input[aria-label="动画时间轴"]')?.value) >= 95)
}
const answerCorrectly = async (page, question) => {
  await page.getByRole('button', { name: question.answer, exact: false }).click()
  await page.getByRole('button', { name: '确认答案' }).click()
  await page.getByText('判断正确').waitFor()
}
const synced = (page) => page.locator('main').getByText('已保存到服务器').waitFor({ timeout: 15_000 })
const assertFitsPhone = async (page, label) => {
  const sizes = await page.evaluate(() => ({ viewport: window.innerWidth, content: document.documentElement.scrollWidth }))
  assert.ok(sizes.content <= sizes.viewport + 1, `${label} 在 390px 有横向溢出：${JSON.stringify(sizes)}`)
}
const scene0Graphics = [
  { unit: math, kind: 'domain', marker: 'domain-range', property: 'x2' },
  { unit: lesson('math-derivative-meaning'), kind: 'derivative', marker: 'derivative-moving-point', property: 'cx' },
  { unit: english, kind: 'syntax', marker: 'syntax-token-0', property: 'opacity' },
  { unit: reading, kind: 'reading', marker: 'reading-evidence', property: 'backgroundSize' },
]
const graphicState = async (page, { marker, property }) => {
  const graphic = page.getByTestId(marker)
  await graphic.waitFor({ state: 'attached' })
  const state = await graphic.evaluate((element, propertyName) => propertyName === 'opacity'
    ? getComputedStyle(element).opacity
    : propertyName === 'backgroundSize'
      ? getComputedStyle(element).backgroundSize
      : element.getAttribute(propertyName), property)
  assert.ok(state !== null && state !== '', `${marker} 缺少可观察的 ${property} 图形属性`)
  return state
}
const assertScene0GraphicAnimation = async (page, visual) => {
  const { unit, kind } = visual
  assert.equal(unit.scenes[0].visual.kind, kind, `${unit.id} 首场景的视觉类型已改变，请更新动画验收`)
  assert.equal(unit.scenes[0].visual.step, 0, `${unit.id} 首场景不再是 step 0，请更新动画验收`)
  await page.goto(`${origin}/lessons/${unit.id}`, { waitUntil: 'networkidle' })
  await openDiagramMode(page, unit)
  await page.getByRole('heading', { name: unit.scenes[0].title }).waitFor()
  await page.getByTestId(`lesson-visual-${kind}`).waitFor({ state: 'visible' })

  const timeline = axis(page)
  await timeline.focus()
  await timeline.press('Home')
  const initialCue = await page.locator('.lesson-cue p').textContent()
  const states = new Map()
  for (const target of [0, 25, 50, 100]) {
    if (target === 100) await timeline.press('End')
    else {
      const current = Number(await timeline.inputValue())
      for (let tick = current; tick < target; tick += 1) await timeline.press('ArrowRight')
    }
    assert.equal(await timeline.inputValue(), String(target), `${kind} 时间轴未到 ${target}%`)
    // Syntax tokens have a CSS transition; inspect the settled visible style.
    if (kind === 'syntax') await page.waitForTimeout(300)
    states.set(target, await graphicState(page, visual))
  }
  assert.equal(new Set(states.values()).size, 4,
    `${kind} 首场景的图形属性未随 0/25/50/100% 分别变化：${JSON.stringify(Object.fromEntries(states))}`)
  assert.notEqual(await page.locator('.lesson-cue p').textContent(), initialCue, '讲解提示应随演示推进')
  await page.getByText('展开完整讲解 · 随时对照').click()
  await page.locator('.lesson-transcript p').waitFor({ state: 'visible' })
  assert.equal(await page.locator('.lesson-transcript p').textContent(), unit.scenes[0].narration)
  await page.getByText('展开完整讲解 · 随时对照').click()
  await capture(page, `desktop-${kind}`)

  await page.getByRole('button', { name: '回放' }).click()
  assert.equal(await timeline.inputValue(), '0', `${kind} 回放未重置时间轴`)
  if (kind === 'syntax') await page.waitForTimeout(300)
  assert.equal(await graphicState(page, visual), states.get(0), `${kind} 回放未还原图形`)
  await page.getByRole('button', { name: '单步 →' }).click()
  assert.equal(await timeline.inputValue(), '25', `${kind} 单步未推进时间轴`)
  if (kind === 'syntax') await page.waitForTimeout(300)
  assert.equal(await graphicState(page, visual), states.get(25), `${kind} 单步推进后图形不对应 25%`)

  await page.getByRole('button', { name: '回放' }).click()
  await page.getByRole('button', { name: '播放', exact: true }).click()
  await page.waitForFunction(() => Number(document.querySelector('input[aria-label="动画时间轴"]')?.value) >= 25,
    undefined, { timeout: 5_000 })
  await page.getByRole('button', { name: '暂停', exact: true }).click()
  if (kind === 'syntax') await page.waitForTimeout(300)
  assert.notEqual(await graphicState(page, visual), states.get(0), `${kind} 播放仅推进了时间轴，图形没有变化`)
}
const assertDerivativeGeometry = async (page) => {
  const unit = lesson('math-derivative-meaning')
  await page.goto(`${origin}/lessons/${unit.id}`, { waitUntil: 'networkidle' })
  for (const scene of unit.scenes) {
    await page.getByRole('button', { name: scene.title }).click()
    await page.getByRole('heading', { name: scene.title }).waitFor()
    const timeline = axis(page)
    await timeline.focus()
    await timeline.press('Home')
    for (const target of [0, 25, 50, 100]) {
      if (target === 100) await timeline.press('End')
      else {
        const current = Number(await timeline.inputValue())
        for (let tick = current; tick < target; tick += 1) await timeline.press('ArrowRight')
      }
      assert.equal(await timeline.inputValue(), String(target))
      const geometry = await page.getByTestId('lesson-visual-derivative').evaluate((element) => {
        const coordinate = (node, attribute) => Number(node.getAttribute(attribute))
        const point = (testId) => {
          const node = element.querySelector(`[data-testid="${testId}"]`)
          return { x: coordinate(node, 'cx'), y: coordinate(node, 'cy') }
        }
        const moving = point('derivative-moving-point')
        const fixed = point('derivative-fixed-point')
        const line = element.querySelector('[data-testid="derivative-secant"]')
        const start = { x: coordinate(line, 'x1'), y: coordinate(line, 'y1') }
        const end = { x: coordinate(line, 'x2'), y: coordinate(line, 'y2') }
        const dx = end.x - start.x
        const dy = end.y - start.y
        const segmentDistance = (candidate) => {
          const projection = ((candidate.x - start.x) * dx + (candidate.y - start.y) * dy) / (dx * dx + dy * dy)
          const position = Math.max(0, Math.min(1, projection))
          return Math.hypot(candidate.x - start.x - position * dx, candidate.y - start.y - position * dy)
        }
        const curve = element.querySelector('[data-testid="derivative-curve"]')
        const length = curve.getTotalLength()
        const first = curve.getPointAtLength(0)
        const last = curve.getPointAtLength(length)
        let low = 0
        let high = length
        for (let iteration = 0; iteration < 40; iteration += 1) {
          const middle = (low + high) / 2
          if (curve.getPointAtLength(middle).x < moving.x) low = middle
          else high = middle
        }
        const nearest = curve.getPointAtLength((low + high) / 2)
        return {
          movingSegmentDistance: segmentDistance(moving),
          fixedSegmentDistance: segmentDistance(fixed),
          curveStartX: first.x,
          curveEndX: last.x,
          movingX: moving.x,
          movingCurveDistance: Math.hypot(moving.x - nearest.x, moving.y - nearest.y),
        }
      })
      const label = `${scene.id} at ${target}%: ${JSON.stringify(geometry)}`
      assert.ok(geometry.movingSegmentDistance < 0.01, `割线段没有连接到动点：${label}`)
      assert.ok(geometry.fixedSegmentDistance < 0.01, `割线段没有连接到固定点：${label}`)
      assert.ok(geometry.movingX >= geometry.curveStartX && geometry.movingX <= geometry.curveEndX,
        `抛物线绘制范围没有覆盖动点：${label}`)
      // The SVG path samples coordinates to one decimal; allow that rounding.
      assert.ok(geometry.movingCurveDistance < 0.2, `动点没有落在绘制的抛物线上：${label}`)
    }
  }
}
const dismissIntro = async (page) => {
  const skip = page.getByRole('button', { name: '跳过引导', exact: true })
  try { await skip.waitFor({ state: 'visible', timeout: 4000 }); await skip.click() } catch { /* 没有新手引导时直接继续 */ }
}
const register = async (page, username, password) => {
  await page.goto(`${origin}/login`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByLabel('确认密码').fill(password)
  await page.getByRole('button', { name: '注册并登录' }).click()
  await page.waitForURL(`${origin}/`, { timeout: 15_000 })
  await dismissIntro(page)
}
const login = async (page, username, password) => {
  await page.goto(`${origin}/login`, { waitUntil: 'networkidle' })
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '登录', exact: true }).last().click()
  await page.waitForURL(`${origin}/`, { timeout: 15_000 })
  await dismissIntro(page)
}
const runAllScenes = async (page, unit) => {
  await page.goto(`${origin}/lessons/${unit.id}`, { waitUntil: 'networkidle' })
  await openDiagramMode(page, unit)
  for (let index = 0; index < unit.scenes.length; index += 1) {
    const scene = unit.scenes[index]
    await page.getByRole('heading', { name: scene.title }).waitFor()
    await finishAnimation(page)
    if (scene.checkpoint) await answerCorrectly(page, scene.checkpoint)
    const buttonName = index + 1 === unit.scenes.length ? '开始独立练习 →' : '继续下一段 →'
    await page.getByRole('button', { name: buttonName }).click()
  }
}

try {
  assert.ok(executablePath, '未找到 Microsoft Edge，无法执行课程浏览器验收')
  assert.ok(fs.existsSync(path.join(root, 'dist', 'index.html')), '请先执行 npm run build')
  server = spawn(process.execPath, ['server/server.mjs'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: { ...process.env, DATA_DIR: tempRoot, PORT: String(port), HOST: '127.0.0.1' },
  })
  server.stderr.on('data', (chunk) => { serverError += chunk.toString() })
  let ready = false
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) break
    try {
      const response = await fetch(`${origin}/lessons`)
      if (response.ok) { ready = true; break }
    } catch { /* Server is starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.ok(ready, `隔离课程服务启动失败：${serverError.slice(0, 500)}`)

  browser = await chromium.launch({ executablePath, headless: true })
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await desktop.newPage()
  page.on('pageerror', (error) => browserErrors.push(`desktop: ${error.message}`))
  page.on('console', (message) => { if (message.type() === 'error') browserErrors.push(`desktop console: ${message.text()}`) })

  await page.goto(`${origin}/lessons`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '跟着学', exact: true }).waitFor()
  await capture(page, 'desktop-catalog')
  assert.ok(LESSON_UNITS.length >= 16, '课程目录不应少于四节样板课与完整高数课程')
  for (const unit of LESSON_UNITS.filter((entry) => entry.subject === 'math')) {
    assert.ok(await page.locator(`a[href="/lessons/${unit.id}"]`).count() >= 1, `高数目录缺少 ${unit.id}`)
  }
  await page.goto(`${origin}/lessons?subject=english`, { waitUntil: 'networkidle' })
  for (const unit of LESSON_UNITS.filter((entry) => entry.subject === 'english')) {
    assert.ok(await page.locator(`a[href="/lessons/${unit.id}"]`).count() >= 1, `英语目录缺少 ${unit.id}`)
  }
  await page.goto(`${origin}/lessons`, { waitUntil: 'networkidle' })
  await page.goto(`${origin}/lessons/${math.id}`)
  await page.getByRole('link', { name: /登录继续本课/ }).waitFor()
  assert.equal(await page.locator('video').count(), 1)
  assert.equal(await page.locator('.lesson-question-panel').count(), 0)

  const username = `lessonqa${Math.random().toString(36).slice(2, 9)}`
  const password = 'QaPassword1234'
  await register(page, username, password)

  for (const visual of scene0Graphics) await assertScene0GraphicAnimation(page, visual)
  await assertDerivativeGeometry(page)

  await page.goto(`${origin}/lessons/${math.id}`)
  await page.getByRole('heading', { name: math.title }).waitFor()
  await openDiagramMode(page, math)
  await page.getByRole('button', { name: '单步 →' }).click()
  assert.equal(await axis(page).inputValue(), '25')
  await page.getByRole('button', { name: '播放', exact: true }).click()
  await page.waitForTimeout(450)
  await page.getByRole('button', { name: '暂停', exact: true }).click()
  assert.ok(Number(await axis(page).inputValue()) > 25, '动画没有前进')
  await page.getByRole('button', { name: '回放' }).click()
  assert.equal(await axis(page).inputValue(), '0')

  // First math lesson: all checkpoints, refresh resume, and 3 independent items.
  for (let index = 0; index < math.scenes.length; index += 1) {
    const scene = math.scenes[index]
    await page.getByRole('heading', { name: scene.title }).waitFor()
    await finishAnimation(page)
    if (scene.checkpoint) await answerCorrectly(page, scene.checkpoint)
    await page.getByRole('button', { name: index + 1 === math.scenes.length ? '开始独立练习 →' : '继续下一段 →' }).click()
    if (index === 1) {
      await page.reload({ waitUntil: 'networkidle' })
      await openDiagramMode(page, math)
      await page.getByRole('heading', { name: math.scenes[index + 1].title }).waitFor()
    }
  }
  for (let index = 0; index < 3; index += 1) {
    await page.getByText(math.independent[index].prompt).waitFor()
    await answerCorrectly(page, math.independent[index])
    if (index === 0) {
      await synced(page)
      await page.reload({ waitUntil: 'networkidle' })
      await page.getByText(math.independent[1].prompt).waitFor()
    } else {
      await page.getByRole('button', { name: index === 2 ? '查看本课结果 →' : '下一题 →' }).click()
    }
  }
  await page.getByRole('heading', { name: '这节课进入延时复测' }).waitFor()
  await synced(page)

  // Advance client time to the first due date. Review commit must be atomic:
  // reload immediately after the answer, without using the optional result button.
  await page.clock.install({ time: new Date() })
  await page.clock.setFixedTime(new Date(Date.now() + DAY + 2 * 60 * 60 * 1000))
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '开始异题复测 →' }).click()
  await page.getByText(math.review[0].prompt).waitFor()
  await answerCorrectly(page, math.review[0])
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '这节课进入延时复测' }).waitFor()
  await page.getByText('第 2/3 次').waitFor()
  await synced(page)

  await page.clock.setFixedTime(new Date(Date.now() + 5 * DAY))
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '开始异题复测 →' }).click()
  await page.getByText(math.review[1].prompt).waitFor()

  await runAllScenes(page, english)
  const wrongOption = english.independent[0].options.find((option) => option !== english.independent[0].answer)
  assert.ok(wrongOption, '英语独立题没有错误选项，无法验证错因反馈')
  await page.getByText(english.independent[0].prompt).waitFor()
  await page.getByRole('button', { name: wrongOption, exact: false }).click()
  await page.getByRole('button', { name: '确认答案' }).click()
  await page.getByText('常见错因：', { exact: false }).waitFor()
  await page.getByRole('button', { name: '下一题 →' }).click()
  for (let index = 1; index < 3; index += 1) {
    await page.getByText(english.independent[index].prompt).waitFor()
    await answerCorrectly(page, english.independent[index])
    await page.getByRole('button', { name: index === 2 ? '查看本课结果 →' : '下一题 →' }).click()
  }
  await page.getByRole('heading', { name: '这节课进入延时复测' }).waitFor()
  await page.getByText('本轮独立题首次作答 2/3 正确。', { exact: false }).waitFor()
  await synced(page)

  // Open a brand-new course directly. Reaching and answering its first
  // checkpoint must work without clicking the sidebar or pre-seeding progress.
  assert.ok(reading.scenes[1].checkpoint, '阅读样板课缺少首道课中题')
  await page.goto(`${origin}/lessons/${reading.id}`, { waitUntil: 'networkidle' })
  for (let index = 0; index < 2; index += 1) {
    await page.getByRole('heading', { name: reading.scenes[index].title }).waitFor()
    await finishAnimation(page)
    if (reading.scenes[index].checkpoint) await answerCorrectly(page, reading.scenes[index].checkpoint)
    await page.getByRole('button', { name: '继续下一段 →' }).click()
  }
  assert.equal(await page.locator('main [role="alert"]').count(), 0, '直接进入新课后首道课中题报错')
  await synced(page)
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: reading.scenes[2].title }).waitFor()

  // A fresh browser context has no local cache. Only start it after desktop
  // writes are synced, so this tests restore rather than intentional conflicts.
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })
  const phone = await mobile.newPage()
  phone.on('pageerror', (error) => browserErrors.push(`phone: ${error.message}`))
  phone.on('console', (message) => { if (message.type() === 'error') browserErrors.push(`phone console: ${message.text()}`) })
  await login(phone, username, password)
  await phone.goto(`${origin}/lessons/${math.id}`, { waitUntil: 'networkidle' })
  await phone.getByText('第 2/3 次').waitFor()
  await assertFitsPhone(phone, math.id)
  await phone.getByRole('button', { name: math.scenes[0].title }).click()
  await axis(phone).waitFor()
  await assertFitsPhone(phone, `${math.id} visual`)
  await finishAnimation(phone)
  await capture(phone, 'mobile-domain')
  await phone.goto(`${origin}/lessons/${english.id}`, { waitUntil: 'networkidle' })
  await phone.getByRole('heading', { name: '这节课进入延时复测' }).waitFor()
  await phone.getByRole('button', { name: english.scenes[0].title }).click()
  await axis(phone).waitFor()
  await assertFitsPhone(phone, `${english.id} visual`)
  await finishAnimation(phone)
  await capture(phone, 'mobile-syntax')
  for (const id of ['math-derivative-meaning', reading.id]) {
    await phone.goto(`${origin}/lessons/${id}`, { waitUntil: 'networkidle' })
    const mode = phone.getByRole('button', { name: '图文练习', exact: true })
    if (await mode.count()) await mode.click()
    await axis(phone).waitFor()
    await phone.getByRole('button', { name: '单步 →' }).click()
    await assertFitsPhone(phone, `${id} visual`)
    await capture(phone, `mobile-${id}`)
  }
  await phone.goto(`${origin}/lessons`, { waitUntil: 'networkidle' })
  await assertFitsPhone(phone, '课程目录')
  await capture(phone, 'mobile-catalog')

  const lowMotion = await browser.newContext({ reducedMotion: 'reduce' })
  const staticPage = await lowMotion.newPage()
  staticPage.on('pageerror', (error) => browserErrors.push(`reduced-motion: ${error.message}`))
  await login(staticPage, username, password)
  await staticPage.goto(`${origin}/lessons/${math.id}`, { waitUntil: 'networkidle' })
  await staticPage.getByRole('heading', { name: math.title }).waitFor()
  assert.equal(await staticPage.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true, '浏览器未启用减少动态效果媒体设置')
  await staticPage.getByRole('button', { name: math.scenes[0].title }).click()
  await staticPage.getByText('低动态模式：使用单步或时间轴阅读每一步。').waitFor()
  assert.equal(await staticPage.getByRole('button', { name: '播放', exact: true }).isDisabled(), true)
  await staticPage.getByRole('button', { name: '单步 →' }).click()
  assert.equal(await axis(staticPage).inputValue(), '25')

  assert.deepEqual(browserErrors, [], '课程浏览器出现 JavaScript 或控制台错误')
  console.log(JSON.stringify({ ok: true, catalog: 'four lessons', guestGuard: 'passed', scene0Graphics: 'four kinds at 0/25/50/100, single-step and playback', derivativeGeometry: 'four scenes at 0/25/50/100, secant connects both points and curve covers moving point', mathFlow: 'passed', englishFlow: 'passed', spacedReviewAtomicRefresh: 'passed', reviewQuestionsUnseen: 'passed', crossBrowserRestore: 'passed', mobile390: 'passed', reducedMotion: 'passed', browserErrors: 0 }, null, 2))
} finally {
  if (browser) {
    try { await browser.close() } catch (error) { console.error('关闭测试浏览器失败：', error); process.exitCode = 1 }
  }
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill()
    await Promise.race([
      new Promise((resolve) => server.once('exit', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ])
  }
  const resolvedTemp = path.resolve(tempRoot)
  const resolvedOsTemp = path.resolve(os.tmpdir())
  const insideTemp = resolvedTemp.startsWith(`${resolvedOsTemp}${path.sep}`)
  const namedForThisTest = path.basename(resolvedTemp).startsWith('mate-lesson-flow-')
  if (!insideTemp || !namedForThisTest) {
    console.error(`拒绝清理非本次测试目录：${resolvedTemp}`)
    process.exitCode = 1
  } else if (server && server.exitCode === null && server.signalCode === null) {
    console.error('隔离服务未退出，临时数据目录尚未清理')
    process.exitCode = 1
  } else {
    try { fs.rmSync(resolvedTemp, { recursive: true, force: true }) } catch (error) { console.error('清理测试数据目录失败：', error); process.exitCode = 1 }
  }
}
