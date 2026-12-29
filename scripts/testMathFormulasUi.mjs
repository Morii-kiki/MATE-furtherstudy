import assert from 'node:assert/strict'
import fs from 'node:fs'
import { chromium } from 'playwright-core'
import { MATH_FORMULAS } from '../src/data/mathFormulas.ts'

const origin = process.env.MATE_ORIGIN || 'http://127.0.0.1:8792'
const edgeCandidates = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
]
const executablePath = edgeCandidates.find((candidate) => fs.existsSync(candidate))
assert.ok(executablePath, '需要本机 Edge 浏览器执行公式页面验收')
assert.equal((await fetch(`${origin}/`)).status, 200, `请先启动本地服务：${origin}`)

const browser = await chromium.launch({ executablePath, headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()
const browserErrors = []
page.on('pageerror', (error) => browserErrors.push(error.message))
page.on('console', (message) => { if (message.type() === 'error') browserErrors.push(message.text()) })

try {
  await page.goto(`${origin}/vocabulary?subject=math`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '公式', exact: true }).waitFor()
  const tabs = page.getByRole('navigation', { name: '学科功能' })
  assert.equal(await tabs.getByRole('link', { name: '公式', exact: true }).getAttribute('aria-current'), 'page')
  assert.equal(await tabs.getByRole('link', { name: '单词表', exact: true }).count(), 0)
  assert.equal(await page.getByRole('heading', { name: '术语与公式', exact: true }).count(), 0)
  assert.equal(await page.locator('[data-formula-id]').count(), MATH_FORMULAS.length)
  assert.equal(await page.getByText(`显示 ${MATH_FORMULAS.length} / ${MATH_FORMULAS.length} 条公式`).count(), 1)

  // Formula analysis is shown for the expanded formula with four explanatory blocks.
  const firstFormula = page.locator('[data-formula-id]').first()
  assert.equal(await firstFormula.locator('[data-formula-analysis]').count(), 1)
  assert.equal(await firstFormula.locator('[data-analysis-block]').count(), 4)
  assert.match(await firstFormula.locator('[data-analysis-block="reasoning"]').innerText(), /平方差/)
  assert.match(await firstFormula.locator('[data-analysis-block="example"]').innerText(), /x\+1/)

  await page.getByPlaceholder('搜索公式名称、表达式或要点').fill('洛必达')
  assert.ok(await page.locator('[data-formula-id]').count() >= 1)
  const lhopital = MATH_FORMULAS.find((item) => item.title === '洛必达法则')
  const lhopitalCard = page.locator(`[data-formula-id="${lhopital.id}"]`)
  assert.equal(await lhopitalCard.count(), 1)
  assert.match(await lhopitalCard.locator('[data-analysis-block="reasoning"]').innerText(), /柯西中值定理/)
  await page.getByPlaceholder('搜索公式名称、表达式或要点').fill('积分因子')
  assert.equal(await page.locator('[data-formula-id]').count(), 1)
  assert.match(await page.locator('[data-formula-id]').first().innerText(), /一阶线性微分方程/)
  await page.getByPlaceholder('搜索公式名称、表达式或要点').fill('')

  await page.getByRole('button', { name: 'M9 向量与空间几何', exact: true }).click()
  assert.equal(await page.locator('[data-formula-id]').count(), 9)
  assert.equal(await page.locator('[data-formula-id][open] [data-analysis-block]').count(), 9 * 4)
  assert.ok(await page.getByText('向量积（叉积）').count() >= 1)
  const lessonHref = await page.locator('[data-formula-id] a[href^="/lessons/"]').first().getAttribute('href')
  assert.ok(lessonHref?.startsWith('/lessons/math-'))
  await page.getByRole('button', { name: '全部', exact: true }).click()
  assert.equal(await page.locator('[data-formula-id]').count(), MATH_FORMULAS.length)
  assert.equal(await page.locator('[data-formula-id][open] [data-analysis-block]').count(), 4)

  await page.setViewportSize({ width: 390, height: 844 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(overflow <= 1, `手机视口出现横向溢出：${overflow}px`)
  await page.setViewportSize({ width: 1440, height: 900 })

  // English vocabulary remains intact.
  await page.goto(`${origin}/vocabulary`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '单词表', exact: true }).waitFor()
  assert.equal(await tabs.getByRole('link', { name: '单词表', exact: true }).count(), 1)
  assert.equal(await tabs.getByRole('link', { name: '公式', exact: true }).count(), 0)
  await page.getByPlaceholder('查单词，听发音').waitFor()

  assert.deepEqual(browserErrors, [], `浏览器报错：${browserErrors.join(' | ')}`)
  console.log('PASS 高数公式手册与导航标题，英语单词表保持不变')
} finally {
  await browser.close()
}
