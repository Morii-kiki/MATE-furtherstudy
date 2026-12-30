import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..')
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-practice-persistence-'))
const edgeCandidates = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
]
const executablePath = edgeCandidates.find((candidate) => fs.existsSync(candidate))
assert.ok(executablePath, '需要本机 Edge 浏览器执行练习持久化验收')

const port = await new Promise((resolve, reject) => {
  const probe = http.createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const address = probe.address()
    probe.close(() => resolve(address.port))
  })
})
const origin = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['server/server.mjs'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
  env: { ...process.env, DATA_DIR: tempRoot, PORT: String(port), HOST: '127.0.0.1' },
})
let serverError = ''
server.stderr.on('data', (chunk) => { serverError += chunk.toString() })
let ready = false
for (let attempt = 0; attempt < 80; attempt += 1) {
  if (server.exitCode !== null) break
  try {
    const response = await fetch(`${origin}/practice`)
    if (response.ok) { ready = true; break }
  } catch { /* Server is starting. */ }
  await new Promise((resolve) => setTimeout(resolve, 100))
}
assert.ok(ready, `隔离练习服务启动失败：${serverError.slice(0, 500)}`)

const browser = await chromium.launch({ executablePath, headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()
const browserErrors = []
page.on('pageerror', (error) => browserErrors.push(error.message))
page.on('console', (message) => { if (message.type() === 'error') browserErrors.push(message.text()) })

const readSession = () => page.evaluate(async () => {
  const names = await indexedDB.databases()
  const target = names.find((entry) => entry.name === 'mate-guest-v2' || entry.name?.startsWith('mate-account:'))
  if (!target?.name) throw new Error('找不到应用 IndexedDB')
  return await new Promise((resolve, reject) => {
    const open = indexedDB.open(target.name)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('practiceSessions', 'readonly')
      const get = tx.objectStore('practiceSessions').get('current')
      get.onsuccess = () => resolve(get.result)
      get.onerror = () => reject(get.error)
    }
    open.onerror = () => reject(open.error)
  })
})

try {
  await page.goto(`${origin}/practice?subject=math`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '选择题目来源' }).waitFor()
  const lessonSource = page.locator('section button[aria-pressed]').filter({ hasText: '跟着学讲课' })
  assert.equal(await lessonSource.count(), 1)
  assert.equal(await lessonSource.getAttribute('aria-pressed'), 'true', '高数随机练习应默认按讲课内容出题')

  await page.getByRole('button', { name: 'M2', exact: true }).click()
  await page.getByRole('button', { name: '生成这组练习 →' }).click()
  await page.getByText('跟着学讲课', { exact: true }).first().waitFor()
  const firstId = await page.locator('[data-question-id]').first().getAttribute('data-question-id')
  assert.ok(firstId?.startsWith('lesson-'), `题目应来自讲课内容，实际：${firstId}`)
  const firstPrompt = await page.locator('[data-question-id]').first().locator('div').first().innerText()
  assert.ok(firstPrompt.length > 5)
  await page.locator('[data-practice-choice="A"]').click()
  await page.getByRole('button', { name: '下一题 →' }).click()
  const secondId = await page.locator('[data-question-id]').first().getAttribute('data-question-id')
  assert.ok(secondId?.startsWith('lesson-'))
  assert.notEqual(firstId, secondId)
  await page.locator('[data-practice-choice="B"]').click()

  const saved = await readSession()
  assert.equal(saved.phase, 'doing')
  assert.equal(saved.current, 1)
  assert.equal(saved.moduleCode, 'M2')
  assert.equal(saved.answers[firstId], 'A')
  assert.equal(saved.answers[secondId], 'B')

  // Leave and come back from a completely different page.
  await page.goto(`${origin}/lessons?subject=math`, { waitUntil: 'networkidle' })
  await page.goto(`${origin}/practice?subject=math`, { waitUntil: 'networkidle' })
  await page.getByText(`第 2 / ${saved.questions.length} 题`).waitFor()
  assert.equal(await page.locator('[data-question-id]').first().getAttribute('data-question-id'), secondId)
  assert.equal(await page.locator('[data-practice-choice="B"]').count(), 1)
  const navButtons = page.locator('[data-practice-nav] button')
  assert.equal(await navButtons.count(), saved.questions.length)
  assert.match(await navButtons.nth(0).getAttribute('class'), /emerald|rose/)
  assert.match(await navButtons.nth(1).getAttribute('class'), /border-blue-600/)

  // Return via the default navigation entry (/practice without query).
  await page.goto(`${origin}/lessons?subject=math`, { waitUntil: 'networkidle' })
  await page.goto(`${origin}/practice`, { waitUntil: 'networkidle' })
  await page.getByText(`第 2 / ${saved.questions.length} 题`).waitFor()
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByText(`第 2 / ${saved.questions.length} 题`).waitFor()
  await page.getByRole('button', { name: '上一题' }).click()
  assert.equal(await page.locator('[data-question-id]').first().getAttribute('data-question-id'), firstId)
  assert.match(await page.locator('[data-practice-choice="A"]').getAttribute('class'), /emerald|rose/)

  // Finish and confirm the result screen is also restored.
  await page.getByRole('button', { name: '结束练习' }).click()
  await page.getByRole('heading', { name: '这组练习完成了' }).waitFor()
  await page.goto(`${origin}/lessons?subject=math`, { waitUntil: 'networkidle' })
  await page.goto(`${origin}/practice?subject=math`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '这组练习完成了' }).waitFor()

  await page.getByRole('button', { name: '重新组合一组' }).click()
  await page.getByRole('heading', { name: '选择题目来源' }).waitFor()
  await page.getByRole('button', { name: 'M2', exact: true }).waitFor()
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '选择题目来源' }).waitFor()
  assert.equal(await lessonSource.getAttribute('aria-pressed'), 'true')

  // Switching to a different subject starts a fresh setup.
  await page.goto(`${origin}/practice?subject=english`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '选择题目来源' }).waitFor()
  assert.equal(await page.locator('section button[aria-pressed]').filter({ hasText: '跟着学讲课' }).getAttribute('aria-pressed'), 'false')

  assert.deepEqual(browserErrors, [], `浏览器报错：${browserErrors.join(' | ')}`)
  console.log('PASS 讲课内容生成练习 + 逐题保存 + 离开返回恢复现场')
} finally {
  await browser.close()
  server.kill('SIGTERM')
  fs.rmSync(tempRoot, { recursive: true, force: true })
}
