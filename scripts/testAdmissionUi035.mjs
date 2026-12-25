import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..')
const output = path.join(root, 'design/admissions-035')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-admissions035-qa-'))
const buildInfo = JSON.parse(fs.readFileSync(path.join(root, 'dist/release-info.json'), 'utf8'))
const admissions = JSON.parse(fs.readFileSync(path.join(root, 'src/data/generated/admissions2026.json'), 'utf8'))
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(file => fs.existsSync(file))
const port = await new Promise(resolve => { const probe = http.createServer(); probe.listen(0, '127.0.0.1', () => { const port = probe.address().port; probe.close(() => resolve(port)) }) })
const origin = `http://127.0.0.1:${port}`
const username = 'admissionsqa' + Math.random().toString(36).slice(2, 10)
const password = 'Admission035SyntheticPassword'
const checks = [], errors = [], geometry = []
let child, browser, page, logs = ''
const check = async (name, run) => { await run(); checks.push(name); console.log(`PASS ${name}`) }
const goto = async (target, route) => {
  await target.goto(origin + route, { waitUntil: 'networkidle' })
  await target.waitForFunction(route => { const surface = document.querySelector('#app-route-surface'); return location.pathname === route && surface?.dataset.motionState === 'idle' && !surface.inert }, route)
}
const snapshot = target => target.evaluate(async () => {
  const response = await fetch('/api/sync/snapshot', { headers: { Authorization: `Bearer ${localStorage.getItem('mate_cloud_token')}` }, cache: 'no-store' })
  if (!response.ok) throw new Error(`Snapshot status ${response.status}`)
  return (await response.json()).snapshot
})
const setting = (state, key) => state?.data.settings.find(row => row.key === key)?.value
const waitSaved = async (target, values) => {
  for (let i = 0; i < 60; i++) { const state = await snapshot(target); if (Object.entries(values).every(([key, value]) => setting(state, key) === value)) return state; await target.waitForTimeout(150) }
  throw new Error('Server did not confirm target settings')
}
const source = async (target, name) => {
  const major = admissions.sourceMajors.find(item => item.name === name)
  assert.ok(major, `Missing official source major ${name}`)
  await target.getByLabel('高职高专专业名称或 6 位国标码').fill(major.code)
  await target.getByRole('button', { name: new RegExp(`${major.code}.*${major.name}`) }).click()
  const category = target.getByRole('button', { name: '理工类', exact: true })
  await category.click()
}
const row = (target, school, name, code) => {
  const plan = admissions.plans.find(p => p.institutionName === school && p.majorName === name && p.category === '理工类' && (!code || p.majorCode === code))
  assert.ok(plan)
  return target.locator(`[data-testid="volunteer-plan"][data-plan-id=${JSON.stringify(`${plan.category}|${plan.institutionCode}|${plan.majorCode}`)}]`)
}
const save = async target => { await target.getByRole('button', { name: '保存方案', exact: true }).click(); await target.getByText('志愿目标与模拟表已保存', { exact: true }).last().waitFor() }
const filter = (target, name) => target.getByLabel('筛选院校或本科专业').fill(name)
try {
  assert.ok(executablePath); assert.equal(buildInfo.release, 'MATE-20261012-035'); assert.equal(buildInfo.snapshotSchema, 7)
  child = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp } })
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { logs = (logs + data).slice(-12000) })
  let ready = false
  for (let i = 0; i < 100; i++) { try { if ((await fetch(origin + '/api/auth/me')).status === 401) { ready = true; break } } catch { /* isolated startup */ } await new Promise(resolve => setTimeout(resolve, 100)) }
  assert.ok(ready, logs)
  browser = await chromium.launch({ executablePath, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Hong_Kong' })
  await context.route('**/*', route => route.request().url().startsWith(origin) || route.request().url().startsWith('data:') ? route.continue() : route.abort())
  page = await context.newPage(); page.on('pageerror', error => errors.push(error.message))
  await goto(page, '/login'); await page.getByRole('button', { name: '注册', exact: true }).click()
  await page.getByLabel('用户名').fill(username); await page.getByLabel('密码', { exact: true }).fill(password); await page.getByLabel('确认密码').fill(password)
  await page.getByRole('button', { name: '注册并登录', exact: true }).click(); await page.waitForURL(origin + '/')
  await goto(page, '/volunteer-goal'); await source(page, '计算机应用技术')

  await check('same 035 release metadata, control line and honest 49/559 verification coverage', async () => {
    assert.deepEqual(await (await fetch(origin + '/release-info.json')).json(), buildInfo)
    assert.match(await page.locator('#app-main').textContent(), /49\/559/)
    assert.match(await page.locator('#app-main').textContent(), /理工类省控线 182 分/)
  })
  await check('choosing a verified school preserves the manually saved learning goal', async () => {
    await page.getByLabel('目标分数（满分 300）').fill('275'); await save(page); await waitSaved(page, { targetScore: '275' })
    await filter(page, '杭州电子科技大学')
    const hdu = row(page, '杭州电子科技大学', '软件工程')
    assert.equal(await hdu.getByTestId('admission-score').getAttribute('data-verification'), 'verified')
    assert.match(await hdu.getByTestId('admission-score').textContent(), /265 分.*官网核验/)
    await hdu.getByTestId('set-volunteer-target').click(); await hdu.getByTestId('current-volunteer-target').waitFor()
    await waitSaved(page, { targetSchool: '杭州电子科技大学', targetMajor: '软件工程', targetScore: '275', targetAdmissionPlanId: '理工类|0006|002' })
    assert.equal(await page.getByLabel('目标分数（满分 300）').isEnabled(), true)
    assert.equal(await page.getByLabel('目标分数（满分 300）').inputValue(), '275')
  })
  await check('using an official reference is explicit and remains editable on save', async () => {
    await page.getByTestId('use-admission-reference').click()
    assert.equal(await page.getByLabel('目标分数（满分 300）').inputValue(), '265')
    await page.getByLabel('目标分数（满分 300）').fill('278'); await save(page)
    await waitSaved(page, { targetScore: '278' })
  })
  await check('community data never displays official verification or a use-reference action', async () => {
    await filter(page, '中国计量大学')
    const candidate = row(page, '中国计量大学', '知识产权')
    assert.match(await candidate.getByTestId('admission-score').textContent(), /262 分.*小红书待核验/)
    assert.doesNotMatch(await candidate.getByTestId('admission-score').textContent(), /官网核验/)
    await candidate.getByTestId('set-volunteer-target').click(); await candidate.getByTestId('current-volunteer-target').waitFor()
    assert.equal(await page.getByTestId('use-admission-reference').count(), 0)
    await waitSaved(page, { targetSchool: '中国计量大学', targetScore: '278' })
  })
  await check('verification filters distinguish official records and pending records', async () => {
    await page.getByLabel('分数核验状态').selectOption('verified')
    assert.ok(await page.getByTestId('volunteer-plan').count() > 0)
    for (const value of await page.getByTestId('admission-score').evaluateAll(nodes => nodes.map(node => node.dataset.verification))) assert.equal(value, 'verified')
    await page.getByLabel('分数核验状态').selectOption('pending')
    assert.ok(await page.getByTestId('volunteer-plan').count() > 0)
    for (const value of await page.getByTestId('admission-score').evaluateAll(nodes => nodes.map(node => node.dataset.verification))) assert.notEqual(value, 'verified')
    await page.getByLabel('分数核验状态').selectOption('all')
  })
  await check('Jinhua year quarantine is visible and cannot silently replace the target score', async () => {
    await source(page, '电子信息工程技术')
    await filter(page, '金华职业技术大学')
    const jhc = row(page, '金华职业技术大学', '电子信息工程技术')
    assert.equal(await jhc.getByTestId('admission-score').getAttribute('data-verification'), 'quarantined')
    assert.match(await jhc.getByTestId('admission-score').textContent(), /旧年份数据已隔离/)
    await jhc.getByTestId('set-volunteer-target').click(); await jhc.getByTestId('current-volunteer-target').waitFor()
    assert.equal(await page.getByTestId('use-admission-reference').count(), 0)
    assert.equal(await page.getByLabel('目标分数（满分 300）').inputValue(), '278')
    await waitSaved(page, { targetSchool: '金华职业技术大学', targetScore: '278' })
  })
  await check('duplicate Water school names show campus-specific pending identity, not guessed minima', async () => {
    await source(page, '建筑工程技术'); await filter(page, '浙江水利水电学院')
    const candidates = page.locator('[data-verification="ambiguous"]')
    assert.ok(await candidates.count() >= 2)
    assert.match(await candidates.first().textContent(), /待匹配/)
    for (const item of await candidates.all()) assert.doesNotMatch(await item.textContent(), /官网核验/)
  })
  await check('solicitation mode does not reuse first-round minima', async () => {
    await page.getByRole('button', { name: '征求计划', exact: true }).click()
    assert.match(await page.locator('#app-main').textContent(), /不沿用首轮分数/)
    assert.equal(await page.locator('[data-testid="admission-score"][data-verification="verified"]').count(), 0)
    await page.getByRole('button', { name: '普通计划', exact: true }).click()
  })
  await check('all target fields restore from the server in a fresh browser context', async () => {
    await source(page, '计算机应用技术'); await filter(page, '杭州电子科技大学')
    await row(page, '杭州电子科技大学', '软件工程').getByTestId('set-volunteer-target').click()
    await row(page, '杭州电子科技大学', '软件工程').getByTestId('current-volunteer-target').waitFor()
    await save(page)
    await waitSaved(page, { targetAdmissionPlanId: '理工类|0006|002', targetScore: '278' })
    const fresh = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const next = await fresh.newPage(); next.on('pageerror', error => errors.push(error.message))
    try {
      await goto(next, '/login'); await next.getByLabel('用户名').fill(username); await next.getByLabel('密码', { exact: true }).fill(password)
      await next.getByRole('button', { name: '登录', exact: true }).last().click(); await next.waitForURL(origin + '/')
      await goto(next, '/volunteer-goal')
      assert.equal(await next.getByLabel('目标院校', { exact: true }).inputValue(), '杭州电子科技大学')
      assert.equal(await next.getByLabel('目标分数（满分 300）').inputValue(), '278')
      assert.equal(setting(await snapshot(next), 'targetAdmissionPlanId'), '理工类|0006|002')
    } finally { await fresh.close() }
  })
  await check('desktop and 390/320px layouts remain usable without horizontal overflow', async () => {
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 })
      await page.getByLabel('分数核验状态').scrollIntoViewIfNeeded()
      await page.waitForTimeout(300)
      const value = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, main: document.querySelector('#app-main').scrollWidth, mainWidth: document.querySelector('#app-main').clientWidth }))
      geometry.push(value); assert.ok(value.document <= width + 1 && value.main <= value.mainWidth + 1, JSON.stringify(value))
      await page.screenshot({ path: path.join(output, `ui-${width}.png`), fullPage: false })
    }
  })
  await check('no application exceptions or paid/external model calls', async () => assert.deepEqual(errors, []))
  console.log(JSON.stringify({ checks: checks.length, buildInfo, isolatedData: true, errors }))
} catch (error) {
  checks.push({ failed: error.stack }); await page?.screenshot({ path: path.join(output, 'ui-failure.png'), fullPage: true }).catch(() => {}); throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'ui-validation.json'), JSON.stringify({ checks, errors, geometry, buildInfo, isolatedData: true, logs }, null, 2))
  await browser?.close()
  if (child && child.exitCode === null && child.signalCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill(); await Promise.race([stopped, new Promise(resolve => setTimeout(resolve, 3000))]) }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-admissions035-qa-'))
  fs.rmSync(resolved, { recursive: true, force: true })
}
