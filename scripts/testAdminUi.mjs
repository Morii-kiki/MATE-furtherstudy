import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..')
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-admin-ui-test-'))
const edgeCandidates = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
]
const executablePath = edgeCandidates.find((candidate) => fs.existsSync(candidate))
if (!executablePath) throw new Error('未找到 Microsoft Edge，无法执行后台浏览器验收')

const port = await new Promise((resolve, reject) => {
  const probe = http.createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const address = probe.address()
    probe.close(() => resolve(address.port))
  })
})
const origin = `http://127.0.0.1:${port}`
const child = spawn(process.execPath, ['server/server.mjs'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
  env: {
    ...process.env,
    DATA_DIR: tempRoot,
    PORT: String(port),
    HOST: '127.0.0.1',
    MATE_ADMIN_BOOTSTRAP_USERNAME: 'uitestadmin',
    MATE_ADMIN_BOOTSTRAP_PASSWORD: 'UiTestAdminPassword-123',
    ADMIN_COOKIE_SECURE: 'false',
  },
})
let serverError = ''
child.stderr.on('data', (chunk) => { serverError += chunk.toString() })

const waitForServer = async () => {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try { if ((await fetch(`${origin}/api/admin/auth/status`)).ok) return } catch { /* starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`隔离测试服务启动失败：${serverError.slice(0, 500)}`)
}

let browser
try {
  await waitForServer()
  browser = await chromium.launch({ executablePath, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  const browserErrors = []
  page.on('console', (message) => { if (message.type() === 'error') browserErrors.push(`[console] ${message.text()}`) })
  page.on('pageerror', (error) => browserErrors.push(`[pageerror] ${error.message}`))

  await page.goto(`${origin}/admin`, { waitUntil: 'networkidle' })
  await page.getByPlaceholder('请输入管理员账号').fill('uitestadmin')
  await page.getByPlaceholder('请输入密码').fill('UiTestAdminPassword-123')
  await page.getByRole('button', { name: /安全登录/ }).click()
  await page.getByRole('heading', { name: '后台工作台' }).waitFor()

  await page.evaluate(async () => {
    await Promise.all([
      fetch('/api/client-errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'api', severity: 'error', feature: 'admin-ui-test', code: 'HTTP_503', message: '自动化界面验收错误', path: '/ai-teacher?private=1', method: 'POST', httpStatus: 503, release: 'ui-test' }),
      }),
      fetch('/api/client-errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'feedback', severity: 'warning', feature: 'question-content', code: 'QUESTION_WRONG-ANSWER', message: '用户报告题目内容问题', path: '/practice', questionId: 'test-en-001', category: 'wrong-answer', userComment: '这道题答案可能有误', release: 'ui-test' }),
      }),
    ])
  })

  await page.getByRole('link', { name: /用户报错/ }).click()
  await page.getByRole('heading', { name: '用户报错' }).waitFor()
  await page.getByText('自动化界面验收错误').waitFor()
  await page.locator('tr', { hasText: '自动化界面验收错误' }).getByRole('button', { name: '查看处理' }).click()
  await page.getByText('API failure').waitFor()
  await page.locator('#incident-note').fill('浏览器验收确认已解决')
  await page.getByRole('button', { name: '标记已解决' }).click()
  await page.getByText('上次处理记录').waitFor()
  await page.getByRole('button', { name: '关闭' }).click()

  await page.locator('tr', { hasText: '用户报告题目内容问题' }).getByRole('button', { name: '查看处理' }).click()
  await page.getByText('用户指出题目 test-en-001 存在问题').waitFor()
  await page.getByText('这道题答案可能有误').waitFor()
  await page.getByRole('link', { name: /去题库定位/ }).click()
  await page.getByRole('heading', { name: '题库快捷管理' }).waitFor()
  await page.getByPlaceholder('搜索 ID、题干、答案、来源或题号').waitFor()
  assert.equal(await page.getByPlaceholder('搜索 ID、题干、答案、来源或题号').inputValue(), 'test-en-001')

  await page.evaluate(async () => {
    const me = await fetch('/api/admin/auth/me').then((response) => response.json())
    await fetch('/api/admin/questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrfToken },
      body: JSON.stringify({
        id: 'ui-test-problem-question', reason: '浏览器问题队列验收',
        question: { id: 'ui-test-problem-question', subject: 'english', type: 'single', practiceType: 'english-cloze', question: 'UI test question', options: ['A', 'B'], answer: '', analysis: '', source: 'generated', sourceLabel: 'isolated ui test' },
      }),
    })
  })

  await page.getByRole('link', { name: /题库管理/ }).click()
  await page.getByRole('heading', { name: '题库快捷管理' }).waitFor()
  await page.getByPlaceholder('搜索 ID、题干、答案、来源或题号').fill('')
  await page.getByText('按真实卷面题型').waitFor()
  await page.getByRole('button', { name: /完形填空/ }).first().click()
  await page.getByRole('button', { name: '问题题目优先' }).click()
  const row = page.locator('tr', { hasText: 'ui-test-problem-question' })
  await row.waitFor()
  await row.getByRole('button', { name: '快速编辑' }).click()
  await page.getByRole('heading', { name: /快捷编辑 ui-test-problem-question/ }).waitFor()
  await page.getByText('需要处理的质量问题').waitFor()
  await page.getByRole('button', { name: '关闭' }).click()

  await page.goto(`${origin}/practice`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /生成这组练习/ }).click()
  await page.getByRole('button', { name: /反馈题目/ }).click()
  await page.getByRole('heading', { name: '这道题哪里有问题？' }).waitFor()
  await page.getByRole('button', { name: '题意不清' }).click()
  await page.getByPlaceholder('例如：正确答案应为 B，第 2 行公式少了负号').fill('自动化验收：题干指代不够清楚')
  await page.getByRole('button', { name: '提交反馈' }).click()
  await page.getByRole('heading', { name: '反馈已提交' }).waitFor()

  await page.goto(`${origin}/vocabulary`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '单词表' }).waitFor()
  const totalWords = await page.locator('.vocabulary-summary-grid strong').first().innerText()
  assert.ok(Number(totalWords.replaceAll(',', '')) > 6063, `词库总量未包含六级扩充：${totalWords}`)
  await page.getByPlaceholder('搜索英文、中文释义、音标或例句').fill('abandon')
  await page.getByRole('heading', { name: 'abandon' }).waitFor()
  await page.getByRole('button', { name: '学习中', exact: true }).click()
  await page.getByRole('button', { name: '☆ 加入收藏' }).click()
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '★ 已加入收藏' }).waitFor()
  assert.equal(await page.getByRole('button', { name: '学习中', exact: true }).getAttribute('aria-pressed'), 'true')
  await page.getByRole('link', { name: /进入英语默写/ }).click()
  await page.getByRole('heading', { name: '英语默写' }).waitFor()
  assert.equal(await page.getByRole('button', { name: /全部词库/ }).getAttribute('aria-pressed'), 'true')

  const unexpectedErrors = browserErrors.filter((message) => !message.includes('status of 401 (Unauthorized)'))
  assert.deepEqual(unexpectedErrors, [])
  console.log(JSON.stringify({ ok: true, errorWorkflow: 'passed', questionFeedbackLink: 'passed', questionReportDialog: 'passed', questionQuickFilters: 'passed', quickEditor: 'passed', vocabularyReference: 'passed', vocabularyProgressPersistence: 'passed', vocabularyToDictation: 'passed', unexpectedBrowserErrors: 0 }, null, 2))
} finally {
  if (browser) await browser.close()
  child.kill()
  await new Promise((resolve) => child.once('exit', resolve))
  const resolvedTemp = path.resolve(tempRoot)
  const resolvedOsTemp = `${path.resolve(os.tmpdir())}${path.sep}`
  if (resolvedTemp.startsWith(resolvedOsTemp) && path.basename(resolvedTemp).startsWith('mate-admin-ui-test-')) fs.rmSync(resolvedTemp, { recursive: true, force: true })
}
