import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright-core'
import { vocabList, vocabInScope, vocabScopes, VOCABULARY_SCOPES } from '../src/data/vocabulary.ts'
import { vocabList as legacyVocabList } from '../src/data/generated/vocab.ts'

// Settled 037 build only: disposable server DATA_DIR, synthetic UI account,
// independent headless Edge contexts, no real users or external/paid services.
const root = path.resolve(import.meta.dirname, '..')
const output = path.join(root, 'design', 'vocab-037', 'ui')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-vocabulary037-qa-'))
const buildInfo = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'release-info.json'), 'utf8'))
const cet6Source = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'generated', 'cet6Source.json'), 'utf8'))
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(file => fs.existsSync(file))
const port = await new Promise(resolve => {
  const probe = http.createServer()
  probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) })
})
const origin = `http://127.0.0.1:${port}`
const username = `vocab037qa${Math.random().toString(36).slice(2, 10)}`
const password = 'Vocabulary037SyntheticPassword'
const progressKey = 'vocabularyLibraryProgress'
const labels = new Map(VOCABULARY_SCOPES.map(item => [item.value, item.label]))
const legacyKeys = new Set(legacyVocabList.map(item => item.word.trim().toLowerCase()))
const newWord = vocabList.find(item => vocabInScope(item, 'cet6') && !legacyKeys.has(item.word.trim().toLowerCase()) && !item.exampleEn)
const overlapping = vocabList.find(item => vocabInScope(item, 'cet6') && vocabScopes(item).some(scope => scope !== 'cet6'))
const oldFavorite = legacyVocabList.find(item => item.word === 'abandon') || legacyVocabList[0]
const oldStage = legacyVocabList.find(item => item.word !== oldFavorite.word && item.word !== newWord?.word)
const cet6Words = new Set(vocabList.filter(item => vocabInScope(item, 'cet6')).map(item => item.word))
const checks = [], errors = [], aiRequests = [], externalRequests = [], geometry = [], sampledWords = []
let child, browser, lastPage, logs = '', failure
const check = async (name, run) => { await run(); checks.push(name); console.log(`PASS ${name}`) }
const until = async (test, name, attempts = 200) => {
  for (let i = 0; i < attempts; i++) { if (await test()) return; await new Promise(resolve => setTimeout(resolve, 100)) }
  throw new Error(`Timed out: ${name}`)
}
const goto = async (page, route) => {
  await page.goto(origin + route, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(pathname => {
    const surface = document.querySelector('#app-route-surface')
    return location.pathname === pathname && surface?.dataset.motionState === 'idle' && !surface.inert
  }, route.split('?')[0])
}
const snapshot = page => page.evaluate(async () => {
  const response = await fetch('/api/sync/snapshot', { cache: 'no-store', headers: { Authorization: `Bearer ${localStorage.getItem('mate_cloud_token')}` } })
  if (!response.ok) throw new Error(`Snapshot status ${response.status}`)
  return (await response.json()).snapshot
})
const progress = state => {
  const value = state?.data?.settings?.find(item => item.key === progressKey)?.value
  return value ? JSON.parse(value) : { favorites: [], stages: {} }
}
const waitProgress = async (page, test, name) => {
  await until(async () => test(progress(await snapshot(page))), name)
  return progress(await snapshot(page))
}
const device = async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Asia/Hong_Kong' })
  await context.route('**/*', route => {
    const url = route.request().url()
    if (/\/api\/grade(?:\?|$)|\/api\/ai\/.*(?:chat|vision)/.test(url)) { aiRequests.push(url); return route.abort() }
    if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue()
    externalRequests.push(url); return route.abort()
  })
  const page = await context.newPage(); lastPage = page
  page.on('pageerror', error => errors.push(error.message))
  return { context, page }
}
const login = async (page, register = false) => {
  await goto(page, '/login')
  if (register) await page.getByRole('button', { name: '注册', exact: true }).click()
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码', { exact: true }).fill(password)
  if (register) await page.getByLabel('确认密码').fill(password)
  await page.getByRole('button', { name: register ? '注册并登录' : '登录', exact: true }).last().click()
  await page.waitForURL(origin + '/')
}
const detail = page => page.locator('#app-main aside')
const searchWord = async (page, word) => {
  await page.getByRole('textbox', { name: '搜索单词' }).fill(word)
  const row = page.getByRole('button').filter({ has: page.getByText(word, { exact: true }) }).first()
  await row.click()
  await detail(page).getByRole('heading', { name: word, exact: true }).waitFor()
}
const scopeButton = (page, scope) => page.getByRole('button').filter({ hasText: labels.get(scope) }).filter({ has: page.locator('strong') }).first()
const assertLayout = async (page, width, route) => {
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 })
  await goto(page, route)
  await page.getByRole('heading', { name: route.startsWith('/dictation') ? '英语默写' : '单词表', exact: true }).waitFor()
  if (route.startsWith('/dictation')) await scopeButton(page, 'cet6').waitFor()
  else await page.getByLabel('词库范围', { exact: true }).waitFor()
  await page.waitForTimeout(200)
  const value = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, main: document.querySelector('#app-main').scrollWidth, mainWidth: document.querySelector('#app-main').clientWidth }))
  geometry.push({ route, ...value })
  assert.ok(value.document <= width + 1 && value.main <= value.mainWidth + 1, JSON.stringify({ route, ...value }))
  await page.screenshot({ path: path.join(output, `${route.startsWith('/dictation') ? 'dictation' : 'vocabulary'}-${width}.png`), fullPage: false })
}

try {
  assert.ok(executablePath, 'Microsoft Edge required')
  assert.match(buildInfo.release, /^MATE-\d{8}-037$/, 'Do not test an older build')
  assert.equal(buildInfo.snapshotSchema, 7)
  assert.ok(newWord && overlapping && oldFavorite && oldStage, 'New, overlapping, and legacy sample words required')
  fs.mkdirSync(output, { recursive: true })
  child = spawn(process.execPath, ['server/server.mjs'], {
    cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DATA_DIR: temp, HOST: '127.0.0.1', PORT: String(port), ADMIN_COOKIE_SECURE: 'false' },
  })
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs = `${logs}${chunk}`.slice(-16000) })
  await until(async () => { try { return (await fetch(origin + '/api/auth/me')).status === 401 } catch { return false } }, 'isolated server ready')
  browser = await chromium.launch({ executablePath, headless: true })
  const current = await device(), page = current.page
  await login(page, true)
  await goto(page, '/vocabulary')

  await check('legacy favorite and mastery records use unchanged word keys before CET6 actions', async () => {
    assert.equal(await page.getByLabel('词库范围', { exact: true }).inputValue(), 'all')
    await searchWord(page, oldFavorite.word)
    await detail(page).getByRole('button', { name: '☆ 加入收藏', exact: true }).click()
    await waitProgress(page, state => state.favorites.includes(oldFavorite.word), 'old favorite saved by server')
    await searchWord(page, oldStage.word)
    await detail(page).getByRole('button', { name: '已掌握', exact: true }).click()
    await waitProgress(page, state => state.favorites.includes(oldFavorite.word) && state.stages[oldStage.word] === 'mastered', 'old mastery saved by server')
  })
  await check('CET6 URL selects the real scope and new words have translations without invented examples', async () => {
    await goto(page, '/vocabulary?scope=cet6')
    assert.equal(await page.getByLabel('词库范围', { exact: true }).inputValue(), 'cet6')
    await searchWord(page, newWord.word)
    assert.ok((await detail(page).textContent()).includes(newWord.meaning))
    await detail(page).getByText('当前词库没有提供可靠例句，暂不自动编造。', { exact: false }).waitFor()
    await detail(page).getByText(labels.get('cet6'), { exact: true }).waitFor()
    assert.match(await page.locator('#app-main').textContent(), /不代表完整官方六级考纲/)
    await page.screenshot({ path: path.join(output, 'cet6-new-word-reference.png') })
  })
  await check('overlapping words are reachable in each membership and show multiple reference labels', async () => {
    for (const scope of vocabScopes(overlapping)) {
      await page.getByLabel('词库范围', { exact: true }).selectOption(scope)
      await searchWord(page, overlapping.word)
      for (const membership of vocabScopes(overlapping)) await detail(page).getByText(labels.get(membership), { exact: true }).waitFor()
    }
    await page.getByLabel('词库范围', { exact: true }).selectOption('cet6')
    await searchWord(page, overlapping.word)
    assert.equal(await detail(page).getByRole('link', { name: '去默写这个词库 →', exact: true }).getAttribute('href'), '/dictation?scope=cet6')
    await detail(page).getByRole('link', { name: '去默写这个词库 →', exact: true }).click()
    await scopeButton(page, 'cet6').waitFor()
    assert.equal(await scopeButton(page, 'cet6').getAttribute('aria-pressed'), 'true')
    assert.equal(await scopeButton(page, 'cet4').getAttribute('aria-pressed'), 'false')
    assert.equal(await page.getByRole('link', { name: '先查看单词表', exact: true }).getAttribute('href'), '/vocabulary?scope=cet6')
  })
  await check('all original scope controls and the CET6 deep link work in Dictation', async () => {
    await goto(page, '/dictation?scope=cet6')
    assert.equal(await scopeButton(page, 'cet6').getAttribute('aria-pressed'), 'true')
    for (const scope of ['cet4', 'kaoyan', 'all', 'cet6']) {
      await scopeButton(page, scope).click()
      assert.equal(await scopeButton(page, scope).getAttribute('aria-pressed'), 'true')
      for (const other of VOCABULARY_SCOPES.filter(item => item.value !== scope)) assert.equal(await scopeButton(page, other.value).getAttribute('aria-pressed'), 'false')
    }
  })
  await check('ten actual English-to-Chinese training words are all CET6 members', async () => {
    await page.getByRole('button').filter({ hasText: '看词写义' }).first().click()
    await page.getByRole('button').filter({ hasText: '开始本组训练' }).click()
    for (let index = 1; index <= 10; index++) {
      await page.getByRole('button', { name: `第 ${index} 词`, exact: true }).click()
      const word = (await page.locator('#app-main main div.text-4xl.font-bold').textContent()).trim()
      assert.ok(cet6Words.has(word), `Out-of-scope drawn word ${word}`)
      sampledWords.push(word)
    }
    assert.equal(new Set(sampledWords).size, 10, 'Each drawn word remains a single record')
    await page.screenshot({ path: path.join(output, 'cet6-active-training.png') })
  })
  await check('a wrong spelling retains dict_originalWord identity in the server wrongbook', async () => {
    await goto(page, '/dictation?scope=cet6')
    await page.getByRole('button').filter({ hasText: '开始本组训练' }).click()
    await page.getByLabel('你的答案', { exact: true }).fill('qa037-intentionally-wrong-answer')
    await page.getByRole('button').filter({ hasText: '提交答案' }).click()
    await page.getByRole('heading', { name: '这次没有写对', exact: true }).waitFor()
    const word = (await page.locator('#app-main main strong.text-base').first().textContent()).trim()
    assert.ok(cet6Words.has(word))
    await page.getByRole('button', { name: '结束训练', exact: true }).click()
    await page.getByRole('heading', { name: '本组错词', exact: true }).waitFor()
    await until(async () => (await snapshot(page))?.data.wrongQuestions.some(row => row.sourceId === `dict_${word}` && row.answer === word && row.lastWrongAnswer === 'qa037-intentionally-wrong-answer'), 'legacy dict word identity saved to server')
  })
  await check('new CET6 favorite and learning status do not erase legacy progress', async () => {
    await goto(page, '/vocabulary?scope=cet6')
    await searchWord(page, newWord.word)
    await detail(page).getByRole('button', { name: '☆ 加入收藏', exact: true }).click()
    await waitProgress(page, state => state.favorites.includes(newWord.word) && state.favorites.includes(oldFavorite.word), 'both favorites saved')
    await detail(page).getByRole('button', { name: '学习中', exact: true }).click()
    await waitProgress(page, state => state.favorites.includes(oldFavorite.word) && state.favorites.includes(newWord.word) && state.stages[newWord.word] === 'learning' && state.stages[oldStage.word] === 'mastered', 'new and old mastery states saved together')
  })
  await check('a clean browser context recovers CET6 and legacy progress via UI login and server save', async () => {
    const fresh = await device()
    try {
      await login(fresh.page)
      await goto(fresh.page, '/vocabulary?scope=cet6')
      await searchWord(fresh.page, newWord.word)
      await detail(fresh.page).getByRole('button', { name: '★ 已加入收藏', exact: true }).waitFor()
      assert.equal(await detail(fresh.page).getByRole('button', { name: '学习中', exact: true }).getAttribute('aria-pressed'), 'true')
      await fresh.page.getByLabel('词库范围', { exact: true }).selectOption('all')
      await searchWord(fresh.page, oldFavorite.word)
      await detail(fresh.page).getByRole('button', { name: '★ 已加入收藏', exact: true }).waitFor()
      await searchWord(fresh.page, oldStage.word)
      assert.equal(await detail(fresh.page).getByRole('button', { name: '已掌握', exact: true }).getAttribute('aria-pressed'), 'true')
      await fresh.page.screenshot({ path: path.join(output, 'server-restored-legacy-progress.png') })
    } finally { await fresh.context.close(); lastPage = page }
  })
  await check('Vocabulary CET4 and graduate-exam legacy ranges still resolve their original words', async () => {
    for (const scope of ['cet4', 'kaoyan']) {
      await page.getByLabel('词库范围', { exact: true }).selectOption(scope)
      const word = legacyVocabList.find(item => item.tag === (scope === 'cet4' ? '四级词汇' : '考研词汇')).word
      await searchWord(page, word)
      assert.ok(vocabList.some(item => item.word === word && vocabInScope(item, scope)))
    }
  })
  await check('both CET6 pages fit desktop, 390px and 320px without horizontal overflow', async () => {
    for (const width of [1440, 390, 320]) for (const route of ['/vocabulary?scope=cet6', '/dictation?scope=cet6']) await assertLayout(page, width, route)
  })
  await check('Settings identifies the added CET6 source and serves the original MIT license with its pinned hash', async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await goto(page, '/settings')
    const sourceInfo = page.getByTestId('cet6-source-info')
    await sourceInfo.waitFor()
    const text = await sourceInfo.textContent()
    assert.ok(text.includes('ECDICT'))
    assert.ok(text.includes(cet6Source.uniqueWords.toLocaleString()))
    assert.ok(text.includes(`核对日期 ${cet6Source.checkedOn}`))
    assert.ok(text.includes('公开词典标签不等同官方完整考纲'))
    await page.getByText('基础题库来源：kajweb/dict 四级考研词库、GitHub 浙江专升本学习资料整理 · 原始生成时间', { exact: false }).waitFor()
    assert.equal(await sourceInfo.getByRole('link', { name: 'MIT 许可说明', exact: true }).getAttribute('href'), '/licenses/ECDICT-MIT.txt')
    const response = await fetch(origin + '/licenses/ECDICT-MIT.txt')
    assert.equal(response.status, 200)
    const bytes = Buffer.from(await response.arrayBuffer())
    assert.equal(createHash('sha256').update(bytes).digest('hex'), cet6Source.licenseSha256)
    assert.match(bytes.toString('utf8'), /Permission is hereby granted, free of charge/)
    assert.deepEqual(await (await fetch(origin + '/release-info.json')).json(), buildInfo)
    await sourceInfo.scrollIntoViewIfNeeded()
    await page.screenshot({ path: path.join(output, 'settings-cet6-source-license.png') })
  })
  await check('there are no application exceptions or paid/external API requests', async () => {
    assert.deepEqual(errors, [])
    assert.deepEqual(aiRequests, [])
    assert.deepEqual(externalRequests, [])
  })
  console.log(JSON.stringify({ checks: checks.length, buildInfo, isolatedData: true, sampledWords, newWord: newWord.word, overlapping: overlapping.word, errors }))
} catch (error) {
  failure = error.stack
  await lastPage?.screenshot({ path: path.join(output, 'ui-failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'ui-validation.json'), JSON.stringify({ checks, failure, errors, aiRequests, externalRequests, geometry, sampledWords, samples: { newWord: newWord?.word, overlapping: overlapping?.word, oldFavorite: oldFavorite?.word, oldStage: oldStage?.word }, buildInfo, isolatedData: true, logs }, null, 2))
  await browser?.close()
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill()
    await Promise.race([stopped, new Promise(resolve => setTimeout(resolve, 3000))])
  }
  const resolved = path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('mate-vocabulary037-qa-'))
  fs.rmSync(resolved, { recursive: true, force: true })
}
