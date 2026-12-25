import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'
import { ENGLISH_PAPER_STRUCTURES, englishPaperQuestionMap } from '../src/data/englishPaperStructure.ts'

// Run against a settled 036 build only. All accounts, browser contexts and
// DATA_DIR are disposable. The test never reads a real account or calls AI.
const root = path.resolve(import.meta.dirname, '..')
const output = path.join(root, 'design', 'exam-036', 'ui')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-english036-qa-'))
const buildInfo = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'release-info.json'), 'utf8'))
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync)
const port = await new Promise(resolve => {
  const probe = http.createServer()
  probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) })
})
const origin = `http://127.0.0.1:${port}`
const checks = [], errors = [], aiRequests = [], externalRequests = [], geometry = [], frozenProfileRequests = []
const username = `english036qa${Math.random().toString(36).slice(2, 10)}`
const password = 'English036SyntheticPassword'
let child, browser, lastPage, logs = '', failure
const check = async (name, run) => { await run(); checks.push(name); console.log(`PASS ${name}`) }
const until = async (test, name, attempts = 150) => {
  for (let i = 0; i < attempts; i++) { if (await test()) return; await new Promise(resolve => setTimeout(resolve, 100)) }
  throw new Error(`Timed out: ${name}`)
}
const api = async (pathname, token, body) => {
  const response = await fetch(origin + pathname, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { status: response.status, data: await response.json() }
}
const readRows = (page, table) => page.evaluate(({ table, prefix }) => new Promise((resolve, reject) => {
  const user = localStorage.getItem('mate_cloud_user'), request = indexedDB.open(user ? `${prefix}${encodeURIComponent(user)}` : 'mate-guest-v2')
  request.onerror = () => reject(request.error)
  request.onsuccess = () => {
    const database = request.result, transaction = database.transaction(table), get = transaction.objectStore(table).getAll()
    get.onsuccess = () => resolve(get.result); get.onerror = () => reject(get.error); transaction.oncomplete = () => database.close()
  }
}), { table, prefix: 'mate-account:' })
const seed = (page, attempts, assets = []) => page.evaluate(({ attempts, assets }) => new Promise((resolve, reject) => {
  const user = localStorage.getItem('mate_cloud_user'), request = indexedDB.open(user ? `mate-account:${encodeURIComponent(user)}` : 'mate-guest-v2')
  request.onerror = () => reject(request.error)
  request.onsuccess = () => {
    const database = request.result, transaction = database.transaction(['examAttempts', 'examAssets'], 'readwrite')
    for (const value of attempts) transaction.objectStore('examAttempts').put(value)
    for (const value of assets) transaction.objectStore('examAssets').put(value)
    transaction.oncomplete = () => { database.close(); resolve() }; transaction.onerror = () => reject(transaction.error)
  }
}), { attempts, assets })
const goto = async (page, route) => {
  await page.goto(origin + route, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(route => {
    const surface = document.querySelector('#app-route-surface')
    return location.pathname === route && surface?.dataset.motionState === 'idle' && !surface.inert
  }, route)
}
const device = async ({ account, width = 1440, height = 900 } = {}) => {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', timezoneId: 'Asia/Hong_Kong' })
  await context.route('**/*', route => {
    const url = route.request().url()
    if (/\/api\/grade(?:\?|$)|\/api\/ai\/.*chat/.test(url)) { aiRequests.push(url); return route.abort() }
    if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue()
    externalRequests.push(url); return route.abort()
  })
  const page = await context.newPage(); lastPage = page
  page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => dialog.accept())
  if (account) {
    await goto(page, '/login')
    await page.getByLabel('用户名').fill(account.username)
    await page.getByLabel('密码', { exact: true }).fill(account.password)
    await page.getByRole('button', { name: '登录', exact: true }).last().click()
    await page.waitForURL(origin + '/')
  }
  await goto(page, '/exam')
  await page.getByRole('heading', { name: '历年真题模拟考场', exact: true }).waitFor()
  return { context, page }
}
const start = async (page, year) => {
  await page.getByRole('button').filter({ hasText: new RegExp(`^${year}\\s*浙江专升本`) }).click()
  await page.getByRole('button', { name: '查看须知并进入考场', exact: true }).click()
  for (const control of await page.getByTestId('exam-question-map-editor').all()) assert.equal(await control.isVisible(), false, `${year} must not require manual setup`)
  assert.equal(await page.getByTestId('exam-structure-summary').count(), 1)
  await page.locator('input[name="exam-grade-mode"][value="self"]').check()
  await page.getByTestId('exam-start').click(); await page.getByTestId('exam-workspace').waitFor()
}
const select = async (page, number) => { await page.getByTestId(`exam-question-${number}`).click(); await page.getByTestId('exam-answer-editor').waitFor() }
const editor = page => page.getByTestId('exam-answer-editor')
const saved = page => page.getByTestId('exam-save-status').filter({ hasText: /已保存到服务器|已暂存本机/ }).waitFor({ timeout: 20000 })
const attempt = async (page, id) => (await readRows(page, 'examAttempts')).find(row => !id || row.id === id)
const answerText = answer => typeof answer === 'string' ? answer : answer?.text || ''
// JSON cannot carry optional `undefined` fields. Compare actual wire values,
// not IndexedDB's incidental presence of `grade: undefined` / empty metadata.
const wireValue = value => JSON.parse(JSON.stringify(value))
const formalAssets = (rows, id) => rows.filter(row => row.attemptId === id && ['answer-photo', 'answer-drawing'].includes(row.role))
const remoteData = async token => (await api('/api/sync/snapshot', token)).data.snapshot?.data
const questionIds = page => page.getByTestId('exam-navigation').locator('button[data-testid^="exam-question-"]').evaluateAll(nodes => nodes.map(node => Number(node.dataset.testid.replace('exam-question-', ''))))
const syntheticPng = page => page.evaluate(() => {
  const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 90
  const context = canvas.getContext('2d'); context.fillStyle = '#fff'; context.fillRect(0, 0, 160, 90)
  context.fillStyle = '#172033'; context.font = '18px sans-serif'; context.fillText('QA answer', 12, 45)
  return canvas.toDataURL('image/png')
})
const showAttachments = async page => {
  if (await editor(page).locator('canvas').count()) return
  await editor(page).getByRole('button').filter({ hasText: /(?:展开|添加).*(?:手写|画板|答案图片)/ }).first().click()
  await editor(page).locator('canvas').first().waitFor({ state: 'visible' })
}
const inspectInputKind = async (page, question) => {
  const area = editor(page), letters = (await area.getByRole('button').allTextContents()).map(text => text.trim()).filter(text => /^[A-Z]$/.test(text))
  if (['choice', 'seven', 'word-bank', 'cloze'].includes(question.kind)) {
    assert.deepEqual(letters, question.options, `question ${question.number} options must match its actual year`)
    assert.equal(await area.locator('legend').filter({ hasText: '选择本题答案' }).count(), 1)
    assert.equal(await area.getByTestId('exam-answer-input').count(), 0)
  } else {
    assert.deepEqual(letters, [], `subjective ${question.number} must not show letters`)
    assert.equal(await area.locator('legend').filter({ hasText: '选择本题答案' }).count(), 0)
    assert.equal(await area.getByTestId('exam-answer-input').count(), 1)
    assert.equal(await area.getByTestId('exam-answer-input').isEnabled(), true)
  }
}

try {
  assert.ok(executablePath, 'Microsoft Edge required')
  assert.equal(buildInfo.release, 'MATE-20261012-036', 'Do not test a previous build')
  assert.equal(buildInfo.snapshotSchema, 7)
  assert.equal(Object.keys(ENGLISH_PAPER_STRUCTURES).length, 14, 'All fourteen source-PDF manifests are required')
  fs.mkdirSync(output, { recursive: true })
  child = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DATA_DIR: temp, HOST: '127.0.0.1', PORT: String(port), ADMIN_COOKIE_SECURE: 'false' } })
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs = `${logs}${chunk}`.slice(-16000) })
  await until(async () => { try { return (await fetch(origin + '/api/auth/me')).status === 401 } catch { return false } }, 'isolated server ready')
  browser = await chromium.launch({ executablePath, headless: true })

  for (let year = 2012; year <= 2025; year++) {
    const test = await device(), map = englishPaperQuestionMap(year), structure = ENGLISH_PAPER_STRUCTURES[year]
    assert.ok(map?.length)
    try {
      await start(test.page, year)
      await check(`${year}: original-year navigation count and every section boundary input kind`, async () => {
        assert.deepEqual(await questionIds(test.page), map.map(question => question.number))
        for (const number of [...new Set(structure.sections.flatMap(section => [section.from, section.to]))]) {
          await select(test.page, number); await inspectInputKind(test.page, map.find(question => question.number === number))
        }
        await saved(test.page)
        const row = await attempt(test.page)
        assert.equal(row.paperId, `english-${year}`); assert.equal(row.questionMap.length, map.length)
        assert.equal(row.paperStructureVersion, structure.version)
        assert.ok(row.questionMap.every(question => question.verified === true))
        if ([2012, 2024, 2025].includes(year)) await test.page.screenshot({ path: path.join(output, `english-${year}-writing-desktop.png`) })
      })
    } finally { await test.context.close() }
  }

  const registered = await api('/api/auth/register', null, { username, password })
  assert.equal(registered.status, 200)
  const account = { username, password, token: registered.data.token }, current = await device({ account })
  let baseline, expectedAssets
  const map2024 = englishPaperQuestionMap(2024), translation = map2024.filter(question => question.kind === 'translation').at(-1), writing = map2024.find(question => question.kind === 'writing')
  assert.ok(translation && writing)
  try {
    await start(current.page, 2024)
    await check('2024 Chinese translation and English writing persist as keyboard answers', async () => {
      await select(current.page, translation.number); await inspectInputKind(current.page, translation)
      await current.page.getByTestId('exam-answer-input').fill('读书可以帮助我们理解世界，保持学习的习惯。')
      await select(current.page, writing.number); await inspectInputKind(current.page, writing)
      await current.page.getByTestId('exam-answer-input').fill('Daily practice helps me make progress. I can complete an English examination directly on my computer.')
      await until(async () => answerText((await attempt(current.page))?.answers[String(writing.number)]) === 'Daily practice helps me make progress. I can complete an English examination directly on my computer.', 'both keyboard answers persisted')
      await saved(current.page); baseline = await attempt(current.page)
      assert.equal(answerText(baseline.answers[String(translation.number)]), '读书可以帮助我们理解世界，保持学习的习惯。')
      assert.equal(answerText(baseline.answers[String(writing.number)]), 'Daily practice helps me make progress. I can complete an English examination directly on my computer.')
    })
    await check('actual mouse handwriting and uploaded synthetic PNG save with the original question number', async () => {
      await select(current.page, translation.number); await showAttachments(current.page)
      const canvas = editor(current.page).locator('canvas').first(); await canvas.scrollIntoViewIfNeeded()
      const box = await canvas.boundingBox(); assert.ok(box && box.width > 0 && box.height > 0)
      await current.page.mouse.move(box.x + box.width * .15, box.y + box.height * .3)
      await current.page.mouse.down(); await current.page.mouse.move(box.x + box.width * .65, box.y + box.height * .65, { steps: 14 }); await current.page.mouse.up()
      await until(async () => (await readRows(current.page, 'examAssets')).some(row => row.questionNo === translation.number && row.role === 'answer-drawing'), 'real pointer stroke saved')
      const png = await syntheticPng(current.page)
      await editor(current.page).locator('input[type="file"]').first().setInputFiles({ name: 'synthetic-answer-036.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') })
      await until(async () => (await readRows(current.page, 'examAssets')).some(row => row.questionNo === translation.number && row.role === 'answer-photo'), 'uploaded synthetic answer saved')
      await until(async () => { const answer = (await attempt(current.page))?.answers[String(translation.number)]; return answer?.hasPhoto === true && answer?.hasDrawing === true }, 'both formal attachment flags persisted')
      await saved(current.page)
      baseline = await attempt(current.page); expectedAssets = formalAssets(await readRows(current.page, 'examAssets'), baseline.id)
      assert.equal(expectedAssets.length, 2)
      for (const asset of expectedAssets) { assert.equal(asset.questionNo, translation.number); assert.ok(asset.dataUrl.startsWith('data:image/')); assert.equal(asset.id, `${baseline.id}:${translation.number}:${asset.role}`) }
      assert.equal(answerText(baseline.answers[String(translation.number)]), '读书可以帮助我们理解世界，保持学习的习惯。')
      await until(async () => { const data = await remoteData(account.token); return data?.examAttempts.some(row => row.id === baseline.id && answerText(row.answers[String(writing.number)]) === answerText(baseline.answers[String(writing.number)])) && data.examAssets.filter(row => row.attemptId === baseline.id).length === 2 }, 'typed and attached answers confirmed by server', 250)
      await current.page.screenshot({ path: path.join(output, 'english-2024-translation-handwriting.png') })
    })
    await check('refresh restores the same deadline, text, question identity and both formal attachments', async () => {
      await current.page.reload({ waitUntil: 'domcontentloaded' }); await current.page.getByTestId('exam-continue').click()
      await saved(current.page)
      const restored = await attempt(current.page, baseline.id)
      assert.equal(restored.endsAt, baseline.endsAt); assert.deepEqual(restored.answers, baseline.answers)
      assert.deepEqual(restored.questionMap, baseline.questionMap); assert.equal(restored.paperStructureVersion, baseline.paperStructureVersion)
      assert.deepEqual(formalAssets(await readRows(current.page, 'examAssets'), baseline.id), expectedAssets)
      assert.equal(await current.page.getByTestId('exam-answer-input').inputValue(), answerText(baseline.answers[String(translation.number)]))
    })
  } finally { await current.context.close() }
  const fresh = await device({ account })
  try {
    await check('fresh browser UI login recovers complete electronic answers and formal images from server', async () => {
      await fresh.page.getByTestId('exam-continue').click(); await saved(fresh.page)
      const restored = await attempt(fresh.page, baseline.id)
      assert.equal(restored.endsAt, baseline.endsAt); assert.deepEqual(wireValue(restored.answers), wireValue(baseline.answers))
      assert.deepEqual(wireValue(restored.questionMap), wireValue(baseline.questionMap)); assert.equal(restored.paperStructureVersion, baseline.paperStructureVersion)
      assert.deepEqual(wireValue(formalAssets(await readRows(fresh.page, 'examAssets'), baseline.id)), wireValue(expectedAssets))
      await select(fresh.page, writing.number); assert.equal(await fresh.page.getByTestId('exam-answer-input').inputValue(), answerText(baseline.answers[String(writing.number)]))
    })
  } finally { await fresh.context.close() }

  for (const width of [390, 320]) {
    const test = await device({ width, height: 844 })
    try {
      await start(test.page, 2024)
      await test.page.getByRole('button', { name: /答题卡 ·/ }).click()
      await select(test.page, writing.number)
      await check(`${width}px: writing reachable, no horizontal overflow and footer remains usable`, async () => {
        await test.page.getByTestId('exam-answer-input').fill('A small-screen writing answer remains accessible.')
        const value = await test.page.evaluate(() => {
          const pane = document.querySelector('[data-testid="exam-answer-pane"]'), footer = pane.querySelector('footer').getBoundingClientRect()
          return { viewport: innerWidth, document: document.documentElement.scrollWidth, pane: pane.getBoundingClientRect().width, footerBottom: footer.bottom, footerHeight: footer.height, height: innerHeight }
        })
        geometry.push(value); assert.ok(value.document <= width + 1 && value.pane <= width + 1, JSON.stringify(value))
        assert.ok(value.footerBottom <= value.height + 1 && value.footerHeight > 0)
        assert.equal(await test.page.getByRole('heading', { name: '作文', exact: true }).count(), 1)
        await saved(test.page); await test.page.screenshot({ path: path.join(output, `english-2024-writing-${width}.png`) })
      })
    } finally { await test.context.close() }
  }

  for (const year of [2012, 2024]) {
    const test = await device(), now = Date.now(), map = englishPaperQuestionMap(year), subjective = map.find(question => ['short', 'translation', 'writing'].includes(question.kind)), id = `legacy-default-${year}-036`
    const sourceMap = Array.from({ length: 60 }, (_, i) => ({ number: i + 1, label: String(i + 1), section: '待按原卷确认', kind: 'unverified', verified: false }))
    const oldAnswers = { '1': 'B', [subjective.number]: 'A', '82': 'Retain this extra historical answer.' }
    const png = await syntheticPng(test.page), asset = { id: `${id}:84:answer-photo`, attemptId: id, questionNo: 84, role: 'answer-photo', dataUrl: png, mime: 'image/png', updatedAt: now }
    const scratch = { ...asset, id: `${id}:85:scratch`, questionNo: 85, role: 'scratch' }
    try {
      await seed(test.page, [{ id, paperId: `english-${year}`, startedAt: now - 60000, endsAt: now + 600000, answers: oldAnswers, marks: ['1', '83'], current: subjective.number, ...(year === 2024 ? { questionMap: sourceMap } : {}) }], [asset, scratch])
      await test.page.reload({ waitUntil: 'domcontentloaded' }); await test.page.getByTestId('exam-continue').click()
      await check(`${year}: legacy default expands safely, ambiguous subjective letter needs re-entry and extra records survive`, async () => {
        await test.page.getByText(/旧.*(?:选项|字母)/).first().waitFor()
        assert.equal(await test.page.getByTestId('exam-answer-input').inputValue(), '')
        assert.match(await test.page.getByTestId(`exam-question-${subjective.number}`).getAttribute('aria-label'), /未作答/)
        await saved(test.page)
        const restored = await attempt(test.page, id)
        assert.deepEqual(restored.answers, oldAnswers); assert.deepEqual(restored.marks, ['1', '83'])
        assert.ok(restored.legacyChoiceNumbers.includes(subjective.number))
        for (const question of map) assert.equal(restored.questionMap.find(row => row.number === question.number).kind, question.kind)
        for (const extra of [82, 83, 84, 85]) assert.ok(restored.questionMap.some(question => question.number === extra), `missing preserved question ${extra}`)
        assert.deepEqual(await readRows(test.page, 'examAssets'), [asset, scratch])
        await test.page.getByTestId('exam-answer-input').fill('Re-entered actual subjective answer.')
        await until(async () => { const row = await attempt(test.page, id); return answerText(row.answers[String(subjective.number)]) === 'Re-entered actual subjective answer.' && !row.legacyChoiceNumbers?.includes(subjective.number) }, 'explicit subjective re-entry')
        assert.match(await test.page.getByTestId(`exam-question-${subjective.number}`).getAttribute('aria-label'), /已作答/)
        await saved(test.page); assert.equal((await attempt(test.page, id)).answers['82'], oldAnswers['82'])
      })
    } finally { await test.context.close() }
  }

  for (const submitted of [false, true]) {
    const test = await device(), now = Date.now(), id = submitted ? 'submitted-custom-036' : 'custom-map-036'
    const customMap = [{ number: 1, label: '自定义译文甲', section: '我确认的翻译', kind: 'translation', options: ['A', 'B', 'C', 'D'], verified: false }, { number: 80, label: '补充作文', section: '自定义写作', kind: 'writing', verified: false }]
    const oldAnswers = { '1': { text: 'Preserve the custom translation.', choice: 'B' }, '80': 'Preserve custom writing.' }
    const fixture = { id, paperId: 'english-2024', startedAt: now - 60000, endsAt: now + 600000, current: 1, marks: ['80'], answers: oldAnswers, questionMap: customMap, answerSchema: 2, ...(submitted ? { submittedAt: now - 1000 } : {}) }
    try {
      await seed(test.page, [fixture]); await test.page.reload({ waitUntil: 'domcontentloaded' })
      if (submitted) await test.page.getByRole('button').filter({ hasText: /2024.*查看答卷/ }).click()
      else await test.page.getByTestId('exam-continue').click()
      await check(`${submitted ? 'submitted' : 'custom'}: original labels, types and raw answers stay intact; stale options cannot hide text`, async () => {
        await test.page.getByTestId('exam-answer-input').waitFor()
        assert.equal(await editor(test.page).locator('legend').filter({ hasText: '选择本题答案' }).count(), 0)
        assert.equal(await test.page.getByTestId('exam-answer-input').inputValue(), 'Preserve the custom translation.')
        assert.equal(await test.page.getByTestId('exam-answer-input').isDisabled(), submitted)
        await saved(test.page); const restored = await attempt(test.page, id)
        assert.deepEqual(restored.questionMap, customMap); assert.deepEqual(restored.answers, oldAnswers); assert.deepEqual(restored.marks, ['80'])
        assert.equal(restored.paperStructureVersion, undefined)
      })
    } finally { await test.context.close() }
  }

  const legacyMetadata = await device()
  try {
    const now = Date.now(), id = 'submitted-legacy-letter-metadata-036'
    const questions = [{ number: 56, label: '56', section: '冻结短答记录', kind: 'short', verified: true, maxWords: 10 }]
    const oldAnswers = { '56': { text: 'A', hasQuestionImage: true } }
    const fixture = { id, paperId: 'english-2024', startedAt: now - 60000, endsAt: now + 600000, submittedAt: now - 1000, current: 56,
      marks: [], answers: oldAnswers, questionMap: questions, answerSchema: 2, paperStructureVersion: 'english-2024-036-v1', legacyChoiceNumbers: [56] }
    await seed(legacyMetadata.page, [fixture]); await legacyMetadata.page.reload({ waitUntil: 'domcontentloaded' })
    await legacyMetadata.page.getByRole('button').filter({ hasText: /2024.*查看答卷/ }).click()
    await check('submitted legacy letter with feedback metadata displays its original A without rewriting or counting it', async () => {
      await legacyMetadata.page.getByTestId('exam-answer-input').waitFor()
      const notice = await legacyMetadata.page.getByText(/旧记录为字母/).textContent()
      assert.match(notice, /旧记录为字母[“"]A[”"]/, 'object-form legacy letter must remain visible in the warning')
      assert.equal(await legacyMetadata.page.getByTestId('exam-answer-input').inputValue(), '')
      assert.equal(await legacyMetadata.page.getByTestId('exam-answer-input').isDisabled(), true)
      assert.match(await legacyMetadata.page.getByTestId('exam-question-56').getAttribute('aria-label'), /未作答/)
      await saved(legacyMetadata.page)
      const restored = await attempt(legacyMetadata.page, id)
      assert.deepEqual(restored.answers, oldAnswers); assert.deepEqual(restored.questionMap, questions)
      assert.deepEqual(restored.legacyChoiceNumbers, [56]); assert.equal(restored.paperStructureVersion, fixture.paperStructureVersion)
      assert.equal(restored.answers['56'].hasQuestionImage, true); assert.equal(restored.submittedAt, fixture.submittedAt)
    })
  } finally { await legacyMetadata.context.close() }

  const frozen = await device({ account })
  try {
    // This fixture tests the client's frozen-profile contract only. A page
    // route intercepts every GET/PUT; no grading profile is published and no
    // genuine server-scored examination is started in the disposable backend.
    const now = Date.now(), id = '11111111-1111-4111-8111-111111110036'
    const questions = [
      { number: 1, label: '冻结选项甲', section: '已发布旧结构', kind: 'choice', options: ['A', 'B', 'C', 'D'], verified: true },
      { number: 80, label: '冻结写作乙', section: '已发布旧结构', kind: 'writing', options: ['A', 'B'], verified: true },
    ]
    const remote = { id, profile: { paperId: 'english-2024', title: '隔离冻结结构夹具', subject: 'english', year: 2024, version: 5, totalScore: 150, durationMinutes: 150, choicePoints: 30, rubricPoints: 120, questions },
      revision: 3, startedAt: now - 60000, endsAt: now + 600000, submittedAt: null, current: 80, marks: ['80'], assets: [], answers: { '1': { choice: 'A', text: '', steps: [] }, '80': { choice: '', text: 'Frozen profile writing draft.', steps: [] } }, report: null }
    await frozen.page.route(origin + `/api/exams/attempts/${id}`, async route => {
      const request = route.request(); frozenProfileRequests.push(request.method())
      if (request.method() === 'PUT') {
        const payload = request.postDataJSON()
        assert.deepEqual(Object.keys(payload.answers).sort(), ['1', '80'])
        assert.deepEqual(payload.assets, []); remote.revision++; remote.answers = payload.answers
      } else assert.equal(request.method(), 'GET')
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, attempt: remote }) })
    })
    await frozen.page.route(origin + '/api/exams/attempts', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true,
      items: [{ id, paperId: remote.profile.paperId, title: remote.profile.title, startedAt: remote.startedAt, endsAt: remote.endsAt, submittedAt: null, report: null }] }) }))
    await frozen.page.reload({ waitUntil: 'domcontentloaded' })
    await frozen.page.getByTestId('exam-server-history').waitFor()
    const extraScratch = { id: `${id}:84:scratch`, attemptId: id, questionNo: 84, role: 'scratch', dataUrl: await syntheticPng(frozen.page), mime: 'image/png', updatedAt: now }
    await seed(frozen.page, [], [extraScratch])
    await frozen.page.getByTestId('exam-server-history').locator('button').filter({ hasText: remote.profile.title }).click()
    await check('server frozen-profile UI fixture is not replaced by the newer local manifest', async () => {
      await frozen.page.getByTestId('exam-answer-input').waitFor()
      assert.deepEqual(await questionIds(frozen.page), [1, 80])
      assert.equal(await frozen.page.getByTestId('exam-answer-input').inputValue(), 'Frozen profile writing draft.')
      assert.equal(await editor(frozen.page).locator('legend').filter({ hasText: '选择本题答案' }).count(), 0, 'subjective public-profile optionIds must not render buttons')
      await until(async () => frozenProfileRequests.includes('PUT'), 'fixture draft received without unknown manifest slots')
      assert.deepEqual((await attempt(frozen.page, id)).questionMap, questions)
      assert.equal((await attempt(frozen.page, id)).paperStructureVersion, undefined)
      assert.deepEqual((await readRows(frozen.page, 'examAssets')).find(asset => asset.id === extraScratch.id), extraScratch, 'extra local scratch must be preserved but not become a server-profile question')
    })
  } finally { await frozen.context.close() }

  await check('isolated exact build identity, no browser exceptions and no paid/external model calls', async () => {
    assert.deepEqual(await (await fetch(origin + '/release-info.json')).json(), buildInfo)
    assert.deepEqual(errors, []); assert.deepEqual(aiRequests, []); assert.deepEqual(externalRequests, [])
  })
} catch (error) {
  failure = String(error.stack || error)
  await lastPage?.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'ui-validation.json'), JSON.stringify({ ok: !failure, buildInfo, checks, failure, browserErrors: errors, aiRequests, externalRequests, geometry, frozenProfileRequests, isolatedAccountData: true, logs }, null, 2) + '\n')
  await browser?.close()
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill()
    await Promise.race([stopped, new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-english036-qa-'), 'unsafe cleanup target')
  fs.rmSync(resolved, { recursive: true, force: true })
}
