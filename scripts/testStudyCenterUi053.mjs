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
const output = path.join(root, 'tmp', 'qa-053', 'study')
fs.mkdirSync(output, { recursive: true })
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-study-ui-'))
const executablePath = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(file => fs.existsSync(file))
assert.ok(executablePath, 'Edge is required for isolated UI verification')
const port = await new Promise(resolve => { const probe = http.createServer(); probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) }) })
const origin = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp } })
let browser
let logs = ''
server.stderr.on('data', chunk => { logs += String(chunk) })
const errors = []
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
  const page = await browser.newPage({ viewport: { width: 320, height: 760 } })
  page.setDefaultTimeout(12000)
  page.on('pageerror', err => errors.push(err.message))
  const go = route => page.goto(origin + route, { waitUntil: 'networkidle' })
  const button = name => page.getByRole('button', { name, exact: true })
  const snap = name => page.screenshot({ path: path.join(output, name + '.png') })
  const check = async route => {
    assert.equal(await page.getByText('页面暂时无法继续', { exact: true }).count(), 0, route)
    await fits(page, route)
  }

  const dialog = page.getByRole('dialog')
  const pick = i => dialog.locator('.sc-options button').nth(i).click()
  const byText = s => page.getByText(s, { exact: true }).first()
  const widths = [1440, 390, 320, 716, 1024]
  for (const width of widths) {
    await page.setViewportSize({ width, height: width > 1000 ? 960 : 844 })
    await go('/study')
    await button('开始学习').waitFor()
    await check('study-' + width)
    await snap('study-' + width)
    await button('开始学习').click()
    await dialog.waitFor()
    await check('question-' + width)
    await page.waitForTimeout(300)
    await snap('question-' + width)
    await button('关闭对话框').click()
    await button('英语').click()
    await byText('句子与阅读').waitFor()
    await check('english-' + width)
    await page.waitForTimeout(620)
    await snap('english-' + width)
  }


  const submit = async n => {
    await pick(n)
    await button('核对答案').click()
    await dialog.getByRole('status').waitFor()
  }
  await page.setViewportSize({ width: 1440, height: 960 })
  await go('/study')
  await button('开始学习').click()
  await submit(0)
  await button('重新订正').click()
  await submit(2)
  await button('重新订正').click()
  await submit(1)
  await button('下一步').click()
  await dialog.getByText('等价无穷小', { exact: true }).waitFor()
  await page.reload({ waitUntil: 'networkidle' })
  await byText('0 / 1').waitFor()
  await byText('1 项').waitFor()
  await button('继续学习').click()
  for (const choice of [3, 0, 2, 1, 3]) {
    await submit(choice)
    await button('下一步').click()
  }
  await dialog.getByText(/完成 6 步，首次答对 5 题/).waitFor()
  await dialog.getByText('新答 6 题 · 订正 1 题 · 复测 0 题').waitFor()
  await page.waitForTimeout(300)
  await snap('report')
  await button('关闭对话框').click()
  await dialog.waitFor({ state: 'hidden' })
  await snap('completed')
  await button('英语').click()
  await button('开始学习').click()
  await submit(2)
  await button('返回单元').click()
  await byText('1 / 1').waitFor()
  await go('/study')
  await button('进入测验').click()
  await button('开始计时').click()
  await byText('已答 0 题').waitFor()
  await pick(2)
  await byText('已答 1 题').waitFor()
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('.sc-hero button').first().click()
  await byText('已答 1 题').waitFor()
  await snap('test')
  await button('交卷').click()
  await dialog.getByText(/还有 5 题未答/).waitFor()
  await button('确认交卷').click()
  await dialog.getByText('答对 1 / 6 题').waitFor()
  await button('返回单元').click()
  await button('查看学习报告').click()
  await dialog.getByRole('button', { name: /等价无穷小.*测验漏答/ }).click()
  await dialog.getByText('等价无穷小', { exact: true }).waitFor()
  await button('返回单元').click()
  await page.clock.setFixedTime(new Date(Date.now() + 86400000))
  await go('/study')
  await button('开始复测').click()
  await dialog.getByText(/隔日复测 ·/).waitFor()
  await submit(2)
  await button('返回单元').click()
  await byText('复测通过').waitFor()
  await snap('reviewed')

  // A newly registered account must not inherit this browser's guest answers.
  await go('/login?study=english')
  await button('注册').click()
  await page.getByLabel('用户名').fill('studysample053')
  await page.getByLabel('密码', { exact: true }).fill('SyntheticOnly053')
  await page.getByLabel('确认密码').fill('SyntheticOnly053')
  await button('注册并登录').click()
  await page.waitForURL(origin + '/study?subject=english')
  await button('开始学习').click()
  await submit(1)
  await button('返回单元').click()
  await button('去订正').waitFor()
  await page.getByText('已保存到服务器', { exact: true }).first().waitFor()
  const second = await browser.newPage()
  await second.goto(origin + '/login?study=english')
  await second.getByLabel('用户名').fill('studysample053')
  await second.getByLabel('密码', { exact: true }).fill('SyntheticOnly053')
  await second.getByRole('button', { name: '登录', exact: true }).last().click()
  await second.waitForURL(origin + '/study?subject=english')
  await second.getByRole('button', { name: '去订正', exact: true }).waitFor({ timeout: 9000 })
  await second.getByText('0 / 1', {exact: true}).waitFor()
  await second.close()
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ release: buildInfo.release, widths, browserErrors: 0 }))
} finally {
  await browser?.close()
  server.kill()
  await new Promise(resolve => { if (server.exitCode !== null) resolve(); else { server.once('exit', resolve); setTimeout(resolve, 3000) } })
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-study-ui-'), 'Unsafe temp cleanup target')
  fs.rmSync(resolved, { recursive: true, force: true })
}
