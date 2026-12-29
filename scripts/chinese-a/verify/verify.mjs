import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..', '..', '..')
const flowDir = path.join(import.meta.dirname, 'flow')
fs.mkdirSync(flowDir, { recursive: true })
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-chinese-a-'))
const executablePath = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find((file) => fs.existsSync(file))
assert.ok(executablePath, 'Edge is required for isolated UI verification')
const port = await new Promise((resolve) => {
  const probe = http.createServer()
  probe.listen(0, '127.0.0.1', () => {
    const value = probe.address().port
    probe.close(() => resolve(value))
  })
})
const origin = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['server/server.mjs'], {
  cwd: root,
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp },
})
let logs = ''
server.stderr.on('data', (chunk) => { logs += String(chunk) })
let browser
const pageErrors = []
const consoleErrors = []
const checkOverflow = async (page, route) => {
  const overflow = await page.evaluate(() => ({
    viewport: innerWidth,
    document: document.documentElement.scrollWidth,
    main: document.querySelector('.app-main')?.scrollWidth ?? 0,
  }))
  assert.ok(overflow.document <= overflow.viewport + 1, `${route} document overflows: ${JSON.stringify(overflow)}`)
  const mainBox = await page.locator('main').first().boundingBox()
  if (mainBox && overflow.main) assert.ok(overflow.main <= mainBox.width + 1, `${route} content overflows: ${JSON.stringify(overflow)}`)
}
try {
  for (let n = 0; n < 100; n++) {
    try { if ((await fetch(`${origin}/lessons`)).ok) break } catch { /* starting */ }
    if (n === 99) throw new Error(`Server failed: ${logs}`)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  browser = await chromium.launch({ executablePath, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 835 } })
  page.setDefaultTimeout(15000)
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
  const go = (route) => page.goto(origin + route, { waitUntil: 'networkidle' })
  const submitButton = () => page.getByRole('button', { name: '提交答案', exact: true })
  const questionHeading = () => page.locator('section h3')
  const navigator = (title) => page.locator('aside button').filter({ hasText: title })

  // 1. Lessons -> practice, keyboard activation, vocabulary chips.
  await go('/lessons?subject=chinese')
  await page.getByRole('heading', { name: '文言文阅读', exact: true }).waitFor()
  assert.equal(await page.locator('main article').count(), 6, 'Chinese lessons should contain six knowledge points')
  const lessonButton = page.locator('main article button').filter({ hasText: '代词的指向' })
  assert.equal(await lessonButton.getAttribute('aria-expanded'), 'false')
  await lessonButton.focus()
  await page.keyboard.press('Enter')
  await page.getByText('学而时习之。所习的就是所学的内容。', { exact: true }).waitFor()
  assert.equal(await lessonButton.getAttribute('aria-expanded'), 'true')
  await page.getByRole('link', { name: '去练这个知识点 →', exact: true }).click()
  await page.waitForURL(origin + '/practice?subject=chinese&step=reference')
  await page.getByRole('heading', { name: '「学而时习之」中，「之」指什么？', exact: true }).waitFor()
  await page.waitForTimeout(350)
  assert.equal(await navigator('代词的指向').getAttribute('aria-current'), 'step')
  await page.screenshot({ path: path.join(flowDir, 'practice-focus.png') })

  // 2. Switch question, use keyboard to answer, record a deliberate wrong answer.
  await navigator('虚词连接关系').click()
  await page.locator('section h3').filter({ hasText: /人不知而不愠|学而不思则罔/ }).waitFor()
  const firstOption = page.locator('section .academy-options button').first()
  await firstOption.focus()
  await page.keyboard.press('Enter')
  assert.equal(await firstOption.getAttribute('aria-pressed'), 'true')
  await page.waitForTimeout(80)
  const submit = submitButton()
  await submit.focus()
  await page.keyboard.press('Enter')
  await page.locator('section [role="status"]').filter({ hasText: '答错了，已记录到语文错题本' }).waitFor()
  assert.ok((await navigator('虚词连接关系').innerText()).includes('答错 · 待复习'))
  await page.screenshot({ path: path.join(flowDir, 'practice-wrong.png') })

  // 3. Answer the remaining knowledge points and complete the round.
  for (let i = 0; i < 6; i++) {
    const item = page.locator('aside button').nth(i)
    await item.click()
    await page.waitForTimeout(100)
    if (!(await item.innerText()).includes('未作答')) continue
    await submitButton().waitFor()
    await page.locator('section .academy-options button').first().click()
    await submitButton().click()
    await submitButton().waitFor({ state: 'detached' })
    await page.waitForTimeout(100)
  }
  await page.getByText('本轮练习已完成', { exact: true }).waitFor()
  assert.match(await page.locator('body').innerText(), /答对 \d+ \/ 6 题/)
  assert.equal(await page.getByRole('link', { name: '去语文错题本 →', exact: true }).count(), 1)
  await page.screenshot({ path: path.join(flowDir, 'practice-complete.png') })
  await page.getByRole('button', { name: '再练一轮 →', exact: true }).click()
  await submitButton().waitFor()
  await page.getByText('已答 0 / 6', { exact: true }).waitFor()
  assert.equal(await page.getByText('本轮练习已完成', { exact: true }).count(), 0)

  // 4. Wrong-book record persisted and can be opened.
  await go('/wrongbook?subject=chinese')
  await page.getByText(/人不知而不愠|学而不思则罔/).first().waitFor()
  await page.screenshot({ path: path.join(flowDir, 'wrongbook.png') })

  // 5. Vocabulary search, focused term and practice link.
  await go('/vocabulary?subject=chinese')
  await page.getByRole('heading', { name: '文言字词', exact: true }).waitFor()
  assert.equal(await page.locator('main article').count(), 8)
  const search = page.getByLabel('搜索文言字词')
  await search.fill('交通')
  await page.getByText('找到 1 个词条', { exact: true }).waitFor()
  assert.equal(await page.locator('main article').count(), 1)
  assert.ok((await page.locator('main article').first().innerText()).includes('交通'))
  await page.screenshot({ path: path.join(flowDir, 'vocabulary-search.png') })
  await page.getByRole('button', { name: '清空搜索', exact: true }).first().click()
  await page.getByText('共 8 个词条', { exact: true }).waitFor()
  await go('/vocabulary?subject=chinese&term=' + encodeURIComponent('之'))
  await page.getByText('当前词条', { exact: true }).waitFor()
  const focusedArticle = page.locator('main article').first()
  assert.ok((await focusedArticle.innerText()).includes('之'))
  assert.ok((await focusedArticle.innerText()).includes('代词'))
  await page.screenshot({ path: path.join(flowDir, 'vocabulary-focus.png') })
  await focusedArticle.getByRole('link', { name: '去练一练 →', exact: true }).click()
  await page.waitForURL(origin + '/practice?subject=chinese&step=reference')
  await page.getByRole('heading', { name: '「学而时习之」中，「之」指什么？', exact: true }).waitFor()

  // 6. Study center entry and existing Chinese B/other-subject branches are intact.
  await go('/study?subject=chinese')
  await page.getByRole('button', { name: '开始学习', exact: true }).waitFor()
  await page.getByRole('button', { name: '单元准备', exact: true }).click()
  await page.getByRole('link', { name: '文言字词 →', exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await go('/exam?subject=chinese')
  await page.getByRole('heading', { name: '大学语文历年真题', exact: true }).waitFor()
  await page.getByText('选择一套真题', { exact: true }).waitFor()
  await page.getByRole('button', { name: /2025/ }).first().waitFor()
  await page.getByRole('link', { name: '← 返回语文学习中心', exact: true }).waitFor()
  await go('/vocabulary?subject=math')
  await page.getByRole('heading', { name: '术语与公式', exact: true }).waitFor()
  await page.getByText('极限', { exact: true }).first().waitFor()
  await page.getByText('等价无穷小', { exact: true }).first().waitFor()
  await page.screenshot({ path: path.join(flowDir, 'math-vocabulary.png') })
  await go('/study?subject=math')
  await page.getByRole('button', { name: '开始学习', exact: true }).waitFor()
  await page.getByText('极限与连续', { exact: true }).first().waitFor()
  await go('/study?subject=english')
  await page.getByRole('button', { name: '开始学习', exact: true }).waitFor()
  await page.getByText('句子与阅读', { exact: true }).first().waitFor()

  // 7. Responsive overflow across the Chinese A pages.
  const responsive = await browser.newPage({ viewport: { width: 320, height: 760 } })
  responsive.setDefaultTimeout(15000)
  responsive.on('pageerror', (error) => pageErrors.push(error.message))
  for (const [width, height] of [[320, 760], [390, 844], [716, 844], [1024, 835], [1366, 768], [1440, 835]]) {
    await responsive.setViewportSize({ width, height })
    for (const [route, marker] of [
      ['/study?subject=chinese', '文言文阅读'],
      ['/lessons?subject=chinese', '文言文阅读'],
      ['/practice?subject=chinese', '提交答案'],
      ['/vocabulary?subject=chinese', '文言字词'],
    ]) {
      await responsive.goto(origin + route, { waitUntil: 'networkidle' })
      await responsive.getByText(marker, { exact: true }).first().waitFor()
      await responsive.waitForTimeout(450)
      await checkOverflow(responsive, `${route} @ ${width}`)
    }
  }
  await responsive.close()
  assert.deepEqual(pageErrors, [], 'browser page errors')
  console.log(JSON.stringify({ ok: true, browserErrors: pageErrors.length, consoleErrors: consoleErrors.length, widths: [320, 390, 716, 1024, 1366, 1440], flowScreens: fs.readdirSync(flowDir) }))
} finally {
  await browser?.close()
  server.kill()
  await new Promise((resolve) => {
    if (server.exitCode !== null) resolve()
    else { server.once('exit', resolve); setTimeout(resolve, 3000) }
  })
  fs.rmSync(temp, { recursive: true, force: true })
}
