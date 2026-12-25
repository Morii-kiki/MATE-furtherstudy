import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
import { DATA_TABLES } from '../src/db/snapshot.ts'
import { SCHOOL_CRESTS, getSchoolCrest } from '../src/data/schoolCrests.ts'

// Run only after the coordinated production build. All account writes use an
// ephemeral DATA_DIR, random local port, and isolated Edge browser contexts.
const root = path.resolve(import.meta.dirname, '..')
const buildInfo = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'release-info.json'), 'utf8'))
const output = path.join(root, 'design', 'target-ui-032')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-target032-qa-'))
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(candidate => fs.existsSync(candidate))
const admissions = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'generated', 'admissions2026.json'), 'utf8'))
const sourceMajor = admissions.sourceMajors.find(major => major.code === '510201' && major.name === '计算机应用技术')
const allowed = plan => {
  const match = plan.notes.match(/高职高专阶段所学专业为(.+?)的考生可报考/s)
  return !match || match[1].split(/[、，,]/).map(name => name.trim()).includes(sourceMajor.name)
}
const hduPlan = admissions.plans.find(plan => plan.institutionName === '杭州电子科技大学' && plan.majorName === '软件工程' && plan.category === '理工类')
const secondPlan = admissions.plans.find(plan => plan.institutionName !== hduPlan.institutionName && plan.category === '理工类' && getSchoolCrest(plan.institutionName) && allowed(plan))
const port = await new Promise((resolve, reject) => {
  const probe = http.createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) })
})
const origin = `http://127.0.0.1:${port}`
const username = `targetqa${Math.random().toString(36).slice(2, 10)}`
const password = 'QaTarget032Password'
const notice = '章节路径提供方向；旧版章节百分比仍是成绩与学习行为的估算，不能证明已经掌握。讲课页的独立新题与跨日复测会单独保存真实学习证据。'
const checks = [], errors = [], geometries = [], assets = [], targetButtons = [], renderedCrests = [], imageFailures = []
let server, browser, page, context
let logs = ''

const check = async (name, work) => { await work(); checks.push({ name, passed: true }); console.log(`PASS ${name}`) }
const attach = target => target.on('pageerror', error => errors.push(error.message))
const waitRoute = async (target, route) => {
  await target.waitForFunction(expected => {
    const surface = document.querySelector('#app-route-surface')
    return location.pathname === expected && surface?.dataset.route === expected && surface.dataset.motionState === 'idle' && !surface.inert
  }, route)
  assert.equal(await target.getByText('页面暂时无法继续', { exact: true }).count(), 0)
}
const goto = async (target, route) => {
  await target.goto(`${origin}${route}`, { waitUntil: 'networkidle' })
  await waitRoute(target, route)
}
const remote = target => target.evaluate(async () => {
  const response = await fetch('/api/sync/snapshot', { headers: { Authorization: `Bearer ${localStorage.getItem('mate_cloud_token')}` }, cache: 'no-store' })
  if (!response.ok) throw new Error(`Snapshot request failed: ${response.status}`)
  return (await response.json()).snapshot
})
const setting = (snapshot, key) => snapshot?.data.settings.find(row => row.key === key)?.value
const waitRemote = async (target, predicate) => {
  for (let attempt = 0; attempt < 50; attempt++) {
    const snapshot = await remote(target)
    if (snapshot && predicate(snapshot)) return snapshot
    await target.waitForTimeout(200)
  }
  throw new Error('Timed out waiting for server-confirmed volunteer goal')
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
// The school/major attributes are on the plan row itself, not a child element.
const planRow = (target, plan) => target.locator(`[data-testid="volunteer-plan"][data-school=${JSON.stringify(plan.institutionName)}][data-major=${JSON.stringify(plan.majorName)}]`)
const targetButton = (target, plan) => planRow(target, plan).getByTestId('set-volunteer-target')
const crestFor = (target, school) => target.locator(`[data-school-crest][data-school=${JSON.stringify(school)}]`)
const assertCrest = async (target, school) => {
  const crest = crestFor(target, school)
  await crest.locator('img').waitFor()
  await target.waitForFunction(name => {
    const node = [...document.querySelectorAll('[data-school-crest]')].find(element => element.dataset.school === name)
    const image = node?.querySelector('img')
    return node?.dataset.schoolCrest === 'image' && image?.complete && image.naturalWidth > 0 && image.naturalHeight > 0
  }, school)
  assert.equal(await crest.locator('img').getAttribute('alt'), `${school}校徽`)
  assert.equal(await crest.locator('img').getAttribute('src'), getSchoolCrest(school).src)
  assert.equal(await target.locator('[data-school-crest] img').count(), 1, 'Target hero must not retain a stale second school logo')
}
const fit = async (target, name) => {
  // Viewport changes also transition the responsive navigation drawer (240ms).
  // Measure the settled layout rather than capturing its mid-transition edge.
  await target.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(resolve))
    await Promise.allSettled((document.querySelector('#app-sidebar')?.getAnimations() || []).map(animation => animation.finished))
    await new Promise(resolve => requestAnimationFrame(resolve))
  })
  const geometry = await target.evaluate(() => {
    const main = document.querySelector('#app-main')
    const crest = document.querySelector('[data-school-crest]')?.getBoundingClientRect()
    const describe = element => {
      const rect = element.getBoundingClientRect(), style = getComputedStyle(element)
      return { tag: element.tagName, id: element.id, className: element.className, text: element.textContent?.trim().slice(0, 100),
        left: rect.left, right: rect.right, width: rect.width, clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,
        display: style.display, minWidth: style.minWidth, maxWidth: style.maxWidth, overflowX: style.overflowX,
        gridColumns: style.gridTemplateColumns, gap: style.gap, flexWrap: style.flexWrap, flexShrink: style.flexShrink }
    }
    const overflowElements = main.scrollWidth > main.clientWidth + 1 ? [...main.querySelectorAll('*')]
      .filter(element => {
        const rect = element.getBoundingClientRect()
        return rect.width > 0 && rect.right > main.getBoundingClientRect().right + 1
      }).slice(0, 16).map(element => {
        const parents = []
        for (let parent = element.parentElement; parent && parents.length < 4; parent = parent.parentElement) parents.push(describe(parent))
        return { ...describe(element), parents }
      }) : []
    const sidebar = document.querySelector('#app-sidebar')
    return { viewport: innerWidth, document: document.documentElement.scrollWidth, main: main?.scrollWidth, mainWidth: main?.clientWidth,
      sidebar: sidebar ? { ...describe(sidebar), ariaHidden: sidebar.getAttribute('aria-hidden'), inert: sidebar.inert, transform: getComputedStyle(sidebar).transform } : null,
      overflowElements,
      crest: crest ? { left: crest.left, right: crest.right, top: crest.top, bottom: crest.bottom, width: crest.width, height: crest.height } : null }
  })
  geometries.push({ name, ...geometry })
  assert.ok(geometry.document <= geometry.viewport + 1 && geometry.main <= geometry.mainWidth + 1, `${name} horizontal overflow: ${JSON.stringify(geometry)}`)
  if (geometry.crest) assert.ok(geometry.crest.left >= 0 && geometry.crest.right <= geometry.viewport && geometry.crest.width >= 48 && geometry.crest.width <= 96, `${name} crest bounds: ${JSON.stringify(geometry.crest)}`)
  await target.screenshot({ path: path.join(output, `${name}.png`), fullPage: true })
}
const assertProminentButton = async (button, name) => {
  const metrics = await button.evaluate(element => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const luminance = value => {
      const rgb = value.match(/[\d.]+/g).slice(0, 3).map(Number).map(channel => { const fraction = channel / 255; return fraction <= 0.04045 ? fraction / 12.92 : ((fraction + 0.055) / 1.055) ** 2.4 })
      return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
    }
    const foreground = luminance(style.color), background = luminance(style.backgroundColor)
    return { height: rect.height, width: rect.width, color: style.color, background: style.backgroundColor, weight: style.fontWeight,
      contrast: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05), className: element.className }
  })
  targetButtons.push({ name, ...metrics })
  assert.ok(metrics.height >= 40 && metrics.width >= 120 && metrics.contrast >= 4.5 && Number(metrics.weight) >= 500, `${name} insufficient primary affordance: ${JSON.stringify(metrics)}`)
  assert.ok(metrics.className.includes('bg-blue-600') && !metrics.className.includes('bg-transparent'), `${name} must be a filled primary button`)
}
const chooseTarget = async (target, plan) => {
  await goto(target, '/volunteer-goal')
  await target.getByPlaceholder('筛选院校或本科专业').fill(plan.institutionName)
  const row = planRow(target, plan)
  await row.waitFor()
  const button = targetButton(target, plan)
  await assertProminentButton(button, plan.institutionName)
  await button.click()
  const current = row.getByTestId('current-volunteer-target')
  await current.waitFor()
  assert.equal(await current.getAttribute('role'), 'status')
  assert.equal(await current.evaluate(element => element.tagName === 'BUTTON'), false, 'A selected target should be a static status, not a disabled interactive button')
  assert.equal(await current.evaluate(element => getComputedStyle(element).opacity), '1', 'Selected target status must not look disabled or faded')
  assert.match(await current.textContent(), /已设为目标/)
  await waitRemote(target, snapshot => setting(snapshot, 'targetSchool') === plan.institutionName && setting(snapshot, 'targetMajor') === plan.majorName)
  assert.equal(await target.getByLabel('目标院校', { exact: true }).inputValue(), plan.institutionName)
  assert.equal(await target.getByLabel('目标专业', { exact: true }).inputValue(), plan.majorName)
}

try {
  assert.ok(executablePath, 'Edge is required for isolated UI QA')
  assert.equal(buildInfo.release, 'MATE-20261009-032', 'Run against the coordinated 032 build, not stale dist')
  assert.equal(buildInfo.snapshotSchema, 7)
  assert.ok(sourceMajor && hduPlan && allowed(hduPlan), 'Official source-major fixture must be eligible for HDU software engineering')
  assert.ok(secondPlan, 'At least one other eligible institution must have a verified local crest')
  assert.ok(SCHOOL_CRESTS.length >= 2 && getSchoolCrest(hduPlan.institutionName), 'HDU and multiple verified crests must be registered')
  fs.mkdirSync(output, { recursive: true })
  server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp } })
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-16000) })
  let ready = false
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(`${origin}/api/auth/me`)).status === 401) { ready = true; break } } catch { /* isolated server startup */ }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(ready, `Isolated server did not start: ${logs}`)
  browser = await chromium.launch({ executablePath, headless: true })
  context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Hong_Kong' })
  page = await context.newPage(); attach(page)

  await check('release metadata identifies the same built 032 bundle and unchanged schema 7', async () => {
    const response = await fetch(`${origin}/release-info.json`, { cache: 'no-store' })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), buildInfo)
  })

  await check('every registered school crest is a local real image with official provenance', async () => {
    assert.equal(new Set(SCHOOL_CRESTS.map(crest => crest.school)).size, SCHOOL_CRESTS.length, 'School registry must not contain ambiguous duplicate names')
    assert.equal(getSchoolCrest('QA未收录目标院校'), undefined, 'An unknown institution must never inherit an unrelated emblem')
    for (const crest of SCHOOL_CRESTS) {
      assert.equal(getSchoolCrest(` ${crest.school} `)?.src, crest.src, `${crest.school} exact identity mapping or whitespace normalization is broken`)
      assert.match(crest.src, /^\/school-crests\/[\w.-]+$/)
      assert.match(crest.source, /^https?:\/\//)
      assert.match(crest.imageSource, /^https?:\/\//)
      const response = await fetch(origin + crest.src)
      assert.equal(response.status, 200, `${crest.school} missing local asset`)
      assert.match(response.headers.get('content-type') || '', /^image\//, `${crest.school} must not receive an HTML SPA fallback`)
      const bytes = Buffer.from(await response.arrayBuffer())
      assert.ok(bytes.length > 50, `${crest.school} empty logo`)
      assert.doesNotMatch(bytes.subarray(0, 400).toString('utf8'), /<!doctype html|<html[\s>]/i)
      assets.push({ school: crest.school, src: crest.src, source: crest.source, status: response.status, mime: response.headers.get('content-type'), bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })
    }
    await goto(page, '/login')
    const decoded = await page.evaluate(rows => Promise.all(rows.map(row => new Promise(resolve => {
      const image = new Image()
      image.onload = () => resolve({ src: row.src, width: image.naturalWidth, height: image.naturalHeight, loaded: true })
      image.onerror = () => resolve({ src: row.src, loaded: false })
      image.src = row.src
    }))), SCHOOL_CRESTS.map(crest => ({ src: crest.src })))
    assert.ok(decoded.every(row => row.loaded && row.width > 0 && row.height > 0), `Undecodable assets: ${JSON.stringify(decoded.filter(row => !row.loaded))}`)
    for (const asset of assets) Object.assign(asset, decoded.find(row => row.src === asset.src))
  })

  await register(page)
  await check('unused chapter notice is removed and an unselected target has no broken image', async () => {
    await goto(page, '/learning-path')
    assert.equal(await page.getByText(notice, { exact: true }).count(), 0)
    assert.equal(await page.locator('[data-school-crest] img').count(), 0)
    await fit(page, 'unselected-desktop')
  })

  await check('source-major category selection preserves official eligibility and is saved to server', async () => {
    await goto(page, '/volunteer-goal')
    await page.getByLabel('高职高专专业名称或 6 位国标码').fill(sourceMajor.code)
    await page.getByRole('button', { name: new RegExp(`${sourceMajor.code}.*${sourceMajor.name}`) }).click()
    await page.getByRole('button', { name: '理工类', exact: true }).click()
    await page.getByRole('button', { name: '保存方案', exact: true }).click()
    await waitRemote(page, snapshot => {
      const value = setting(snapshot, 'volunteerGoalV1')
      if (!value) return false
      const goal = JSON.parse(value)
      return goal.sourceMajorCode === sourceMajor.code && goal.category === '理工类'
    })
    await goto(page, '/learning-path')
    const blank = crestFor(page, '')
    assert.equal(await blank.getAttribute('data-school-crest'), 'fallback')
    assert.equal(await blank.locator('img').count(), 0)
    assert.equal(await blank.getByRole('img', { name: '尚未选择目标院校', exact: true }).count(), 1)
    await fit(page, 'category-selected-no-target')
  })

  await check('HDU target action is prominent, distinct from adding a simulated volunteer, and saves automatically', async () => {
    await chooseTarget(page, hduPlan)
    const simulated = planRow(page, hduPlan).getByRole('button', { name: /^加入志愿：/ })
    assert.ok(!(await simulated.getAttribute('class')).includes('bg-blue-600'), 'Secondary simulated-volunteer action must not compete with target action')
    const snapshot = await remote(page)
    assert.equal(snapshot.schemaVersion, 7)
    for (const table of DATA_TABLES) assert.ok(Array.isArray(snapshot.data[table]), `Snapshot ${table} must retain the existing schema`)
    await fit(page, 'hdu-volunteer-desktop')
    await goto(page, '/learning-path')
    await assertCrest(page, hduPlan.institutionName)
    for (const width of [1440, 1024, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : width < 600 ? 844 : 900 })
      await fit(page, `hdu-learning-path-${width}`)
    }
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  await check('a fresh browser with empty storage restores school, major and the correct emblem from server', async () => {
    await context.close()
    context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Hong_Kong' })
    page = await context.newPage(); attach(page)
    await goto(page, '/login')
    assert.equal(await page.evaluate(() => localStorage.getItem('mate_cloud_user')), null)
    await login(page)
    await goto(page, '/learning-path')
    await assertCrest(page, hduPlan.institutionName)
    assert.ok((await page.locator('#app-main').textContent()).includes(hduPlan.majorName))
    await fit(page, 'fresh-browser-hdu-restored')
  })

  await check('switching schools replaces the emblem rather than keeping an old school image', async () => {
    await chooseTarget(page, secondPlan)
    await goto(page, '/learning-path')
    await assertCrest(page, secondPlan.institutionName)
    assert.equal(await page.getByRole('img', { name: `${hduPlan.institutionName}校徽`, exact: true }).count(), 0)
    await fit(page, 'second-school-learning-path-desktop')
    await page.reload({ waitUntil: 'networkidle' }); await waitRoute(page, '/learning-path')
    await assertCrest(page, secondPlan.institutionName)
  })

  await check('a failed image falls back accessibly with no broken-image glyph or retry loop', async () => {
    const src = getSchoolCrest(secondPlan.institutionName).src
    let attempts = 0
    await context.route(origin + src, route => { attempts++; return route.abort('failed') })
    await page.reload({ waitUntil: 'networkidle' }); await waitRoute(page, '/learning-path')
    const fallback = crestFor(page, secondPlan.institutionName)
    await page.waitForFunction(school => [...document.querySelectorAll('[data-school-crest]')].some(node => node.dataset.school === school && node.dataset.schoolCrest === 'fallback'), secondPlan.institutionName)
    assert.equal(await fallback.locator('img').count(), 0)
    assert.equal(await fallback.getByRole('img', { name: `${secondPlan.institutionName}校徽暂不可用`, exact: true }).count(), 1)
    assert.match(await fallback.textContent(), /校徽\s*待补/)
    const initialAttempts = attempts
    await page.waitForTimeout(600)
    assert.ok(initialAttempts >= 1 && initialAttempts <= 3, 'Initial loading must be bounded across account/route hydration')
    assert.equal(attempts, initialAttempts, 'Failed asset must not trigger a retry loop after the fallback renders')
    imageFailures.push({ school: secondPlan.institutionName, src, initialAttempts, settledAttempts: attempts, stableForMs: 600, fallbackHasImage: await fallback.locator('img').count() })
    await fit(page, 'failed-logo-accessible-fallback')
    await context.unroute(origin + src)
    await page.reload({ waitUntil: 'networkidle' }); await waitRoute(page, '/learning-path')
    await assertCrest(page, secondPlan.institutionName)
  })

  await check('volunteer rows and target buttons remain usable at desktop, 1024px, 390px and 320px', async () => {
    await goto(page, '/volunteer-goal')
    await page.getByPlaceholder('筛选院校或本科专业').fill(hduPlan.institutionName)
    for (const width of [1440, 1024, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : width < 600 ? 844 : 900 })
      await assertProminentButton(targetButton(page, hduPlan), `hdu-button-${width}`)
      await fit(page, `volunteer-goal-${width}`)
      if (width === 320) {
        const button = targetButton(page, hduPlan)
        await button.scrollIntoViewIfNeeded()
        const bounds = await button.evaluate(element => {
          const rect = element.getBoundingClientRect(), hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height,
            visible: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight,
            reachable: hit === element || element.contains(hit) }
        })
        targetButtons.push({ name: 'hdu-button-320-visible-hit-target', ...bounds })
        assert.ok(bounds.height >= 44 && bounds.visible && bounds.reachable, `320px primary target action must be fully visible and reachable: ${JSON.stringify(bounds)}`)
        await planRow(page, hduPlan).screenshot({ path: path.join(output, 'volunteer-hdu-plan-row-320.png') })
        await fit(page, 'volunteer-visible-primary-button-320')
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  await check('unknown manual targets use a truthful text fallback, preserve the school name, and wrap safely', async () => {
    const unknownSchool = 'QA未收录校徽的手动目标院校LongSchoolNameABCDEFGHIJKLMNOPQRSTUVWXYZ'
    await page.getByLabel('目标院校', { exact: true }).fill(unknownSchool)
    await page.getByLabel('目标专业', { exact: true }).fill('QA手动数学英语目标专业')
    await page.getByRole('button', { name: '保存方案', exact: true }).click()
    await waitRemote(page, snapshot => setting(snapshot, 'targetSchool') === unknownSchool)
    await goto(page, '/learning-path')
    const fallback = crestFor(page, unknownSchool)
    assert.equal(await fallback.getAttribute('data-school-crest'), 'fallback')
    assert.equal(await fallback.locator('img').count(), 0)
    assert.equal(await fallback.getByRole('img', { name: `${unknownSchool}校徽暂不可用`, exact: true }).count(), 1)
    assert.ok((await page.locator('#app-main').textContent()).includes(unknownSchool))
    for (const width of [1440, 1024, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : width < 600 ? 844 : 900 })
      await fit(page, `unknown-school-${width}`)
    }
  })

  await check('all registered school emblems render through the actual production component with crop and background styles', async () => {
    const galleryContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Hong_Kong' })
    const galleryPage = await galleryContext.newPage(); attach(galleryPage)
    try {
      await goto(galleryPage, '/volunteer-goal')
      await galleryPage.getByLabel('高职高专专业名称或 6 位国标码').fill(sourceMajor.code)
      await galleryPage.getByRole('button', { name: new RegExp(`${sourceMajor.code}.*${sourceMajor.name}`) }).click()
      await galleryPage.getByRole('button', { name: '理工类', exact: true }).click()
      await galleryPage.getByRole('button', { name: '保存方案', exact: true }).click()
      await galleryPage.getByText('志愿目标与模拟表已保存', { exact: true }).waitFor()
      for (const crest of SCHOOL_CRESTS) {
        await goto(galleryPage, '/volunteer-goal')
        await galleryPage.getByLabel('目标院校', { exact: true }).fill(crest.school)
        await galleryPage.getByLabel('目标专业', { exact: true }).fill('QA 校徽视觉核查')
        await galleryPage.getByRole('button', { name: '保存方案', exact: true }).click()
        await galleryPage.waitForFunction(async school => {
          const database = await new Promise((resolve, reject) => {
            const request = indexedDB.open('mate-guest-v2')
            request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error)
          })
          try {
            const saved = await new Promise((resolve, reject) => {
              const request = database.transaction('settings', 'readonly').objectStore('settings').get('targetSchool')
              request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error)
            })
            return saved?.value === school
          } finally { database.close() }
        }, crest.school)
        await goto(galleryPage, '/learning-path')
        await assertCrest(galleryPage, crest.school)
        await crestFor(galleryPage, crest.school).locator('img').evaluate(image => image.decode())
        if (['浙江财经大学东方学院', '上海财经大学浙江学院', '浙江广厦建设职业技术大学', '温州医科大学仁济学院', '浙江科技大学'].includes(crest.school)) {
          await crestFor(galleryPage, crest.school).screenshot({ path: path.join(output, `actual-component-${path.basename(crest.src)}.png`) })
        }
        const rendered = await crestFor(galleryPage, crest.school).evaluate(element => {
          const image = element.querySelector('img')
          const viewport = image.parentElement.getBoundingClientRect()
          const box = image.getBoundingClientRect()
          return { school: element.dataset.school, html: element.outerHTML, background: getComputedStyle(element).backgroundColor,
            imageStyle: image.getAttribute('style'), viewport: { width: viewport.width, height: viewport.height },
            image: { width: box.width, height: box.height, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight } }
        })
        assert.ok(rendered.viewport.width >= 32 && rendered.viewport.height >= 32, `${crest.school} emblem viewport is too small`)
        if (crest.crop) {
          for (const value of Object.values(crest.crop)) assert.ok(Number.isFinite(value) && value >= 0 && value <= 1, `${crest.school} invalid normalized crop`)
          assert.ok(crest.crop.width > 0 && crest.crop.height > 0 && crest.crop.x + crest.crop.width <= 1.01 && crest.crop.y + crest.crop.height <= 1.01)
          assert.ok(rendered.imageStyle && rendered.image.width >= rendered.viewport.width && rendered.image.height >= rendered.viewport.height, `${crest.school} crop must fill its clipped viewport`)
        }
        renderedCrests.push(rendered)
      }
      // These are exact clones of already-rendered production components,
      // not a reimplementation of crop math or an application-state mutation.
      await galleryPage.evaluate(rows => {
        const gallery = document.createElement('section')
        gallery.id = 'qa-school-crest-gallery'
        gallery.style.cssText = 'position:fixed;inset:0;z-index:999999;overflow:auto;background:#edf2f8;padding:32px;color:#18263a;'
        const title = document.createElement('h1'); title.textContent = 'MATE 032 · 官方校徽组件视觉核查'
        title.style.cssText = 'font-size:24px;font-weight:700;margin-bottom:24px;'; gallery.append(title)
        const grid = document.createElement('div'); grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px;'
        for (const row of rows) {
          const card = document.createElement('div'); card.style.cssText = 'min-height:164px;padding:24px;border:1px solid #dce3ed;border-radius:16px;background:#fff;display:flex;align-items:center;gap:16px;'
          const holder = document.createElement('div'); holder.innerHTML = row.html
          const label = document.createElement('div'); label.textContent = row.school; label.style.cssText = 'min-width:0;font-size:14px;line-height:1.7;font-weight:600;overflow-wrap:anywhere;'
          card.append(holder.firstElementChild, label); grid.append(card)
        }
        gallery.append(grid); document.body.append(gallery)
      }, renderedCrests)
      await galleryPage.setViewportSize({ width: 1440, height: Math.max(900, Math.ceil(renderedCrests.length / 4) * 184 + 160) })
      await galleryPage.waitForFunction(() => [...document.querySelectorAll('#qa-school-crest-gallery img')].every(image => image.complete && image.naturalWidth > 0))
      await galleryPage.evaluate(async () => {
        await Promise.all([...document.querySelectorAll('#qa-school-crest-gallery img')].map(image => image.decode()))
        await new Promise(resolve => requestAnimationFrame(resolve))
        await new Promise(resolve => requestAnimationFrame(resolve))
      })
      await galleryPage.screenshot({ path: path.join(output, 'all-school-crests-montage.png'), fullPage: false })
    } finally { await galleryContext.close() }
  })

  await check('no application exceptions', async () => assert.deepEqual(errors, []))
  console.log(JSON.stringify({ ok: true, checks: checks.length, assetCount: assets.length, secondSchool: secondPlan.institutionName, browserErrors: errors.length, isolatedData: true, buildInfo, output }))
} catch (error) {
  checks.push({ name: 'failure', passed: false, error: error.stack })
  await page?.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'evidence.json'), JSON.stringify({ checks, errors, geometries, targetButtons, assets, renderedCrests, imageFailures, isolatedData: true, buildInfo, serverLogs: logs }, null, 2))
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise(resolve => server.once('exit', resolve))
    server.kill()
    await Promise.race([stopped, new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-target032-qa-'), 'Unsafe isolated data cleanup path')
  fs.rmSync(resolved, { recursive: true, force: true })
}
