import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
import { shiftTaskDate, taskWeekday } from '../src/utils/taskRecurrence.ts'

// Build first. This launches a disposable server and isolated browser profiles;
// no developer account, real server/data, or external AI endpoint is touched.
const root = path.resolve(import.meta.dirname, '..')
const buildInfo = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'release-info.json'), 'utf8'))
const output = path.join(root, 'design', 'recurring-tasks-031-qa')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-recurring-031-'))
const executablePath = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(candidate => fs.existsSync(candidate))
const port = await new Promise((resolve, reject) => { const probe = http.createServer(); probe.once('error', reject); probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) }) })
const origin = `http://127.0.0.1:${port}`
const username = `recqa${Math.random().toString(36).slice(2, 10)}`
const password = 'QaRecurring031Password'
const checks = []
const errors = []
let server
let browser
let page
let logs = ''

const check = async (name, work) => { await work(); checks.push({ name, passed: true }); console.log(`PASS ${name}`) }
const attach = target => target.on('pageerror', error => errors.push(error.message))
const waitRoute = async (target, route) => {
  await target.waitForFunction(expected => { const surface = document.querySelector('#app-route-surface'); return location.pathname === expected && surface?.dataset.route === expected && surface.dataset.motionState === 'idle' && !surface.inert }, route)
  assert.equal(await target.getByText('页面暂时无法继续', { exact: true }).count(), 0)
}
const goto = async (target, route) => { await target.goto(`${origin}${route}`, { waitUntil: 'networkidle' }); await waitRoute(target, route) }
const readState = target => target.evaluate(async () => {
  const name = `mate-account:${encodeURIComponent(localStorage.getItem('mate_cloud_user'))}`
  const database = await new Promise((resolve, reject) => { const request = indexedDB.open(name); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
  try {
    const tx = database.transaction(['settings', 'tasks', 'sessions'], 'readonly')
    const read = store => new Promise((resolve, reject) => { const request = tx.objectStore(store).getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    const [settings, tasks, sessions] = await Promise.all(['settings', 'tasks', 'sessions'].map(read))
    return { settings, tasks, sessions, rules: JSON.parse(settings.find(row => row.key === 'taskRecurrenceRules:v1')?.value || '[]'), xp: Number(settings.find(row => row.key === 'xp')?.value || 0) }
  } finally { database.close() }
})
const waitState = async (target, predicate) => {
  for (let i = 0; i < 40; i++) { const state = await readState(target); if (predicate(state)) return state; await target.waitForTimeout(150) }
  throw new Error('Timed out waiting for expected task transaction')
}
const remote = target => target.evaluate(async () => {
  const response = await fetch('/api/sync/snapshot', { headers: { Authorization: `Bearer ${localStorage.getItem('mate_cloud_token')}` }, cache: 'no-store' })
  const payload = await response.json()
  return payload.snapshot?.data
})
const waitRemote = async (target, predicate) => {
  for (let i = 0; i < 35; i++) { const snapshot = await remote(target); if (snapshot && predicate(snapshot)) return snapshot; await target.waitForTimeout(300) }
  throw new Error('Timed out waiting for server-confirmed account snapshot')
}
const register = async target => {
  await goto(target, '/login')
  await target.getByRole('button', { name: '注册', exact: true }).click()
  await target.getByLabel('用户名').fill(username)
  await target.getByLabel('密码', { exact: true }).fill(password)
  await target.getByLabel('确认密码').fill(password)
  await target.getByRole('button', { name: '注册并登录', exact: true }).click()
  await target.waitForURL(`${origin}/`)
  await waitRoute(target, '/')
}
const login = async target => {
  await goto(target, '/login')
  await target.getByLabel('用户名').fill(username)
  await target.getByLabel('密码', { exact: true }).fill(password)
  await target.getByRole('button', { name: '登录', exact: true }).last().click()
  await target.waitForURL(`${origin}/`)
  await waitRoute(target, '/')
}
const dialog = target => target.getByRole('dialog')
const ruleRow = (target, title) => target.getByTestId('recurring-rule').filter({ hasText: title })
const taskRow = (target, title) => target.getByTestId('planner-task').filter({ hasText: title })
const addDaily = async (target, title) => {
  await target.getByRole('button', { name: '设定日常任务', exact: true }).click()
  await dialog(target).getByLabel('任务内容').fill(title)
  await dialog(target).getByRole('button', { name: '添加任务', exact: true }).click()
  await dialog(target).waitFor({ state: 'hidden' })
  await ruleRow(target, title).waitFor()
}
const fit = async (target, name) => {
  const geometry = await target.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, main: document.querySelector('#app-main')?.scrollWidth, mainWidth: document.querySelector('#app-main')?.clientWidth }))
  assert.ok(geometry.document <= geometry.viewport + 1 && geometry.main <= geometry.mainWidth + 1, `${name} overflow: ${JSON.stringify(geometry)}`)
  await target.screenshot({ path: path.join(output, `${name}.png`), fullPage: true })
}

try {
  assert.ok(executablePath, 'Edge is required for isolated UI QA')
  fs.mkdirSync(output, { recursive: true })
  server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  server.stdout.on('data', value => { logs += value.toString() }); server.stderr.on('data', value => { logs += value.toString() })
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${origin}/api/health`)).ok) break } catch {} await new Promise(resolve => setTimeout(resolve, 100)) }
  browser = await chromium.launch({ executablePath, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Hong_Kong' })
  page = await context.newPage(); attach(page)
  await register(page)
  await goto(page, '/planner')
  const today = await page.evaluate(() => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` })
  const nextWeekStart = shiftTaskDate(today, 8 - (taskWeekday(today) || 7))
  const dailyTitle = 'QA 每日 20 个单词'
  let dailyId

  await check('daily rule creates only bounded matching dates; refresh is idempotent', async () => {
    await addDaily(page, dailyTitle)
    const first = await waitState(page, state => state.rules.some(rule => rule.title === dailyTitle) && state.tasks.some(task => task.title === dailyTitle && task.date === today))
    dailyId = first.rules.find(rule => rule.title === dailyTitle).id
    assert.ok(first.tasks.filter(task => task.recurrenceId === dailyId).every(task => task.date >= today))
    await page.reload({ waitUntil: 'networkidle' }); await waitRoute(page, '/planner')
    const after = await readState(page)
    assert.equal(after.tasks.filter(task => task.recurrenceId === dailyId && task.date === today).length, 1)
    assert.equal(after.tasks.length, first.tasks.length)
  })

  await check('dashboard auto-generates with real cross-tab serialized transactions', async () => {
    await goto(page, '/stats')
    const second = await context.newPage(); attach(second); await goto(second, '/stats')
    const state = await readState(page)
    const seeded = { ...state.rules.find(rule => rule.id === dailyId), id: 'concurrent-real-dexie-031', title: 'QA 双标签并发', createdAt: Date.now(), updatedAt: Date.now() }
    await page.evaluate(async rules => {
      const database = await new Promise((resolve, reject) => { const request = indexedDB.open(`mate-account:${encodeURIComponent(localStorage.getItem('mate_cloud_user'))}`); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
      try { await new Promise((resolve, reject) => { const tx = database.transaction('settings', 'readwrite'); tx.objectStore('settings').put({ key: 'taskRecurrenceRules:v1', value: JSON.stringify(rules) }); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error) }) } finally { database.close() }
    }, [...state.rules, seeded])
    await Promise.all([goto(page, '/'), goto(second, '/')])
    const result = await waitState(page, data => data.tasks.some(task => task.recurrenceId === seeded.id && task.date === today))
    assert.equal(result.tasks.filter(task => task.recurrenceId === seeded.id && task.date === today).length, 1)
    await page.getByText(seeded.title, { exact: true }).waitFor()
    await second.getByText(seeded.title, { exact: true }).waitFor()
    await waitRemote(page, data => data.tasks.filter(task => task.recurrenceId === seeded.id && task.date === today).length === 1)
    await second.close()
    // Change this isolated document's calendar only. Native browser timers and
    // the test server clock remain real; focus checks exercise the actual hook.
    const nextDay = shiftTaskDate(today, 1)
    await page.evaluate(date => {
      const OriginalDate = Date
      const timestamp = OriginalDate.parse(`${date}T12:00:00+08:00`)
      window.__recurringOriginalDate = OriginalDate
      window.Date = class extends OriginalDate { constructor(...args) { super(...(args.length ? args : [timestamp])) } static now() { return timestamp } }
      window.dispatchEvent(new Event('focus'))
    }, nextDay)
    await waitState(page, data => data.tasks.some(task => task.recurrenceId === seeded.id && task.date === nextDay))
    await page.evaluate(() => { window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('focus')) })
    assert.equal((await readState(page)).tasks.filter(task => task.recurrenceId === seeded.id && task.date === nextDay).length, 1)
    await page.evaluate(() => { window.Date = window.__recurringOriginalDate; delete window.__recurringOriginalDate; window.dispatchEvent(new Event('focus')) })
  })

  await check('single skip persists; restore then removal stores a non-resurrection tombstone', async () => {
    await goto(page, '/planner')
    await taskRow(page, dailyTitle).getByRole('button', { name: '跳过本次', exact: true }).click()
    await waitState(page, state => state.tasks.find(task => task.recurrenceId === dailyId && task.date === today)?.status === 'skipped')
    await page.reload({ waitUntil: 'networkidle' }); await waitRoute(page, '/planner')
    assert.equal((await readState(page)).tasks.filter(task => task.recurrenceId === dailyId && task.date === today).length, 1)
    await taskRow(page, dailyTitle).getByRole('button', { name: '恢复本次', exact: true }).click()
    await taskRow(page, dailyTitle).getByRole('button', { name: '移除本次', exact: true }).click()
    await waitState(page, state => state.rules.find(rule => rule.id === dailyId)?.excludedDates.includes(today) && !state.tasks.some(task => task.recurrenceId === dailyId && task.date === today))
    await page.reload({ waitUntil: 'networkidle' }); await waitRoute(page, '/planner')
    assert.equal((await readState(page)).tasks.filter(task => task.recurrenceId === dailyId && task.date === today).length, 0)
  })

  await check('future preview cannot be completed or contaminate today counts', async () => {
    await page.getByRole('button', { name: '下周 →', exact: true }).click()
    const future = (await waitState(page, state => state.tasks.some(task => task.recurrenceId === dailyId && task.date >= nextWeekStart))).tasks.find(task => task.recurrenceId === dailyId && task.date >= nextWeekStart)
    await page.getByRole('button', { name: new RegExp(`^${future.date} `) }).click()
    const completion = taskRow(page, dailyTitle).getByRole('button', { name: `完成任务：${dailyTitle}`, exact: true })
    assert.equal(await completion.isDisabled(), true)
    await goto(page, '/')
    assert.equal(await page.getByText(dailyTitle, { exact: true }).count(), 0)
    await goto(page, '/planner')
  })

  const historyTitle = 'QA 今日数学复习'
  let historyId
  await check('complete, reopen and complete again reward and record study time exactly once', async () => {
    await addDaily(page, historyTitle)
    historyId = (await readState(page)).rules.find(rule => rule.title === historyTitle).id
    const before = await readState(page)
    await taskRow(page, historyTitle).getByRole('button', { name: `完成任务：${historyTitle}`, exact: true }).click()
    const completed = await waitState(page, state => state.tasks.find(task => task.recurrenceId === historyId && task.date === today)?.status === 'done' && state.xp > before.xp)
    await taskRow(page, historyTitle).getByRole('button', { name: `撤销完成：${historyTitle}`, exact: true }).click()
    await taskRow(page, historyTitle).getByRole('button', { name: `完成任务：${historyTitle}`, exact: true }).click()
    const again = await waitState(page, state => state.tasks.find(task => task.recurrenceId === historyId && task.date === today)?.status === 'done')
    assert.equal(again.xp, completed.xp)
    assert.equal(again.sessions.length, completed.sessions.length)
    assert.equal(again.sessions.length, before.sessions.length + 1)
  })

  const changedTitle = 'QA 编辑后未来任务'
  await check('editing changes only future todo, while today completed history stays unchanged', async () => {
    const historyBefore = (await readState(page)).tasks.find(task => task.recurrenceId === historyId && task.date === today)
    await ruleRow(page, historyTitle).getByRole('button', { name: '编辑', exact: true }).click()
    await dialog(page).getByLabel('任务内容').fill(changedTitle)
    await dialog(page).getByLabel('预计时长（分钟，5–480）').fill('45')
    await dialog(page).getByRole('button', { name: '保存规则', exact: true }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    const updated = await readState(page)
    assert.deepEqual(updated.tasks.find(task => task.recurrenceId === historyId && task.date === today), historyBefore)
    assert.ok(updated.tasks.filter(task => task.recurrenceId === historyId && task.date > today).every(task => task.title === changedTitle && task.duration === 45))
  })

  await check('pause removes future todos, resume does not recreate removed today or past tasks', async () => {
    await ruleRow(page, dailyTitle).getByRole('button', { name: '暂停', exact: true }).click()
    let state = await waitState(page, data => data.rules.find(rule => rule.id === dailyId)?.state === 'paused')
    assert.equal(state.tasks.filter(task => task.recurrenceId === dailyId && task.date > today && task.status === 'todo').length, 0)
    await ruleRow(page, dailyTitle).getByRole('button', { name: '恢复', exact: true }).click()
    state = await waitState(page, data => data.rules.find(rule => rule.id === dailyId)?.state === 'active')
    assert.equal(state.tasks.filter(task => task.recurrenceId === dailyId && task.date <= today).length, 0)
  })

  await check('custom weekdays and end date constrain future preview', async () => {
    await page.getByRole('button', { name: '设定日常任务', exact: true }).click()
    await dialog(page).getByLabel('任务内容').fill('QA 自选星期')
    await dialog(page).getByRole('button', { name: '自选周几', exact: true }).click()
    for (const name of ['周一', '周二', '周三', '周四', '周五']) await dialog(page).getByRole('button', { name, exact: true }).click()
    await dialog(page).getByRole('button', { name: '周日', exact: true }).click()
    const endDate = shiftTaskDate(today, 8)
    await dialog(page).getByLabel('结束日期（可不填）').fill(endDate)
    await dialog(page).getByRole('button', { name: '添加任务', exact: true }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: '下周 →', exact: true }).click()
    const state = await waitState(page, data => data.rules.some(rule => rule.title === 'QA 自选星期'))
    const id = state.rules.find(rule => rule.title === 'QA 自选星期').id
    const rows = state.tasks.filter(task => task.recurrenceId === id)
    assert.ok(rows.length >= 1)
    assert.ok(rows.every(task => taskWeekday(task.date) === 0 && task.date <= endDate && task.date >= today))
    await page.getByRole('button', { name: '本周', exact: true }).click()
  })

  await check('ending a rule requires confirmation and retains completed history', async () => {
    await ruleRow(page, changedTitle).getByRole('button', { name: '结束', exact: true }).click()
    await dialog(page).getByRole('button', { name: '结束规则', exact: true }).click()
    await dialog(page).waitFor({ state: 'hidden' })
    const state = await waitState(page, data => data.rules.find(rule => rule.id === historyId)?.state === 'ended')
    assert.ok(state.tasks.some(task => task.recurrenceId === historyId && task.date === today && task.status === 'done'))
    assert.equal(state.tasks.filter(task => task.recurrenceId === historyId && task.date > today && task.status === 'todo').length, 0)
  })

  await check('server snapshot restores rules, tombstones, completion and reward guards in a fresh browser', async () => {
    const local = await readState(page)
    await waitRemote(page, data => JSON.parse(data.settings.find(row => row.key === 'taskRecurrenceRules:v1')?.value || '[]').length === local.rules.length && data.tasks.some(task => task.recurrenceId === historyId && task.date === today && task.status === 'done'))
    const fresh = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Hong_Kong' })
    const restoredPage = await fresh.newPage(); attach(restoredPage); await login(restoredPage)
    const restored = await readState(restoredPage)
    assert.deepEqual(restored.rules, local.rules)
    assert.ok(restored.tasks.some(task => task.recurrenceId === historyId && task.date === today && task.status === 'done'))
    assert.equal(restored.tasks.filter(task => task.recurrenceId === dailyId && task.date === today).length, 0)
    assert.equal(restored.xp, local.xp)
    assert.equal(restored.sessions.length, local.sessions.length)
    await fresh.close()
  })

  await check('future preview does not lower the current task completion rate in statistics', async () => {
    const local = await readState(page)
    const due = local.tasks.filter(task => task.date <= today)
    const done = due.filter(task => task.status === 'done').length
    assert.ok(local.tasks.some(task => task.date > today), 'The assertion must include real future preview fixtures')
    await goto(page, '/stats')
    const summary = await page.locator('.ui-stat-card').filter({ hasText: '任务完成' }).textContent()
    assert.ok(summary.includes(`${done} / ${due.length}`) && summary.includes('截至今天'), summary)
    await goto(page, '/planner')
  })

  await check('390px and 320px planner, custom weekday dialog have no horizontal overflow', async () => {
    await fit(page, 'desktop-planner')
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 })
      await fit(page, `planner-${width}`)
      await page.getByRole('button', { name: '设定日常任务', exact: true }).click()
      await dialog(page).getByRole('button', { name: '自选周几', exact: true }).click()
      await fit(page, `custom-dialog-${width}`)
      await dialog(page).evaluate(element => { element.scrollTop = element.scrollHeight })
      const dateFields = await dialog(page).locator('input[type="date"]').evaluateAll(elements => elements.map(element => { const box = element.getBoundingClientRect(); return { top: box.top, width: box.width } }))
      assert.equal(dateFields.length, 2)
      assert.ok(dateFields.every(field => field.width >= 180) && dateFields[1].top > dateFields[0].top + 40, 'Narrow dialog should stack dates with room for a full calendar value')
      const footer = dialog(page).getByRole('button', { name: '取消', exact: true })
      const bounds = await footer.evaluate(element => { const button = element.getBoundingClientRect(); const panel = element.closest('[role="dialog"]').getBoundingClientRect(); const hit = document.elementFromPoint(button.x + button.width / 2, button.y + button.height / 2); return { contained: button.top >= panel.top && button.bottom <= panel.bottom, reachable: hit === element || element.contains(hit) } })
      assert.ok(bounds.contained && bounds.reachable, 'Short viewport must keep the form footer reachable through dialog scrolling')
      await fit(page, `custom-dialog-footer-${width}`)
      await dialog(page).getByRole('button', { name: '取消', exact: true }).click()
      await dialog(page).waitFor({ state: 'hidden' })
    }
  })
  await check('no application exceptions', async () => assert.deepEqual(errors, []))
  console.log(JSON.stringify({ ok: true, checks: checks.length, isolatedData: true, buildInfo, output }))
} catch (error) {
  checks.push({ name: 'failure', passed: false, error: error.stack })
  await page?.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'evidence.json'), JSON.stringify({ checks, errors, isolatedData: true, buildInfo, serverLogs: logs }, null, 2))
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) { server.kill(); await Promise.race([new Promise(resolve => server.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 3000))]) }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-recurring-031-'), 'Unsafe isolated-data cleanup path')
  fs.rmSync(resolved, { recursive: true, force: true })
}
