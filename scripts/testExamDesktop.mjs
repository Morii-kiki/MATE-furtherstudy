import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

// Run only after the root agent's build has settled. Disposable account,
// browser profiles and DATA_DIR; never call any real model or production API.
const root = path.resolve(import.meta.dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-exam-031-'))
const output = process.env.EXAM_DESKTOP_OUTPUT_DIR ? path.resolve(process.env.EXAM_DESKTOP_OUTPUT_DIR) : path.join(root, 'design', 'exam-031-qa')
const releaseInfo = JSON.parse(fs.readFileSync(path.join(root,'dist','release-info.json'),'utf8'))
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync)
const port = await new Promise(resolve => { const probe = http.createServer(); probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) }) })
const origin = `http://127.0.0.1:${port}`
const child = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, DATA_DIR: temp, HOST: '127.0.0.1', PORT: String(port), ADMIN_COOKIE_SECURE: 'false' } })
let logs = '', browser
for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs = `${logs}${chunk}`.slice(-20000) })
const errors = [], aiRequests = [], checks = []
const api = async (pathname, token, body) => {
  const response = await fetch(origin + pathname, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { status: response.status, data: await response.json() }
}
const until = async (fn, label) => { for (let i = 0; i < 150; i++) { if (await fn()) return; await new Promise(resolve => setTimeout(resolve, 100)) } throw new Error(`Timed out: ${label}`) }
const check = async (label, fn) => { await fn(); checks.push(label); console.log(`PASS ${label}`) }
const readRows = (page, table) => page.evaluate(table => new Promise((resolve, reject) => {
  const user = localStorage.getItem('mate_cloud_user'), request = indexedDB.open(user ? `mate-account:${encodeURIComponent(user)}` : 'mate-guest-v2')
  request.onerror = () => reject(request.error)
  request.onsuccess = () => { const database = request.result, transaction = database.transaction(table), get = transaction.objectStore(table).getAll(); get.onsuccess = () => resolve(get.result); get.onerror = () => reject(get.error); transaction.oncomplete = () => database.close() }
}), table)
const seed = (page, values) => page.evaluate(values => new Promise((resolve, reject) => {
  const request = indexedDB.open('mate-guest-v2'); request.onerror = () => reject(request.error)
  request.onsuccess = () => { const database = request.result, transaction = database.transaction('examAttempts','readwrite'); values.forEach(value => transaction.objectStore('examAttempts').put(value)); transaction.oncomplete = () => { database.close(); resolve() }; transaction.onerror = () => reject(transaction.error) }
}), values)
const device = async ({ account, width = 1440, height = 900 } = {}) => {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' })
  await context.route('**/api/grade', route => { aiRequests.push(route.request().url()); return route.abort() })
  await context.route('**/api/ai/*chat', route => { aiRequests.push(route.request().url()); return route.abort() })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => dialog.accept())
  await page.goto(origin + '/exam', { waitUntil: 'networkidle' })
  if (account) {
    await page.evaluate(value => { localStorage.setItem('mate_cloud_token', value.token); localStorage.setItem('mate_cloud_user', value.username) }, account)
    await page.reload({ waitUntil: 'networkidle' })
  }
  await page.getByRole('heading', { name: '历年真题模拟考场', exact: true }).waitFor()
  return { context, page }
}
const start = async (page, subject = 'english') => {
  if (subject === 'math') await page.getByRole('button', { name: '高等数学', exact: true }).click()
  await page.getByRole('button', { name: '查看须知并进入考场', exact: true }).click()
  await page.getByTestId('exam-start').click()
  await page.getByTestId('exam-workspace').waitFor()
}
const selectQuestion = async (page, number) => page.getByTestId(`exam-question-${number}`).click()
const saved = async page => page.getByTestId('exam-save-status').filter({ hasText: /已保存到服务器|已暂存本机/ }).waitFor({ timeout: 15000 })
const remote = async token => (await api('/api/sync/snapshot', token)).data.snapshot?.data
try {
  assert.ok(executablePath, 'Microsoft Edge required')
  assert.ok(fs.existsSync(path.join(root,'dist/index.html')), 'Build before testing')
  fs.mkdirSync(output, { recursive: true })
  await until(async () => { try { return (await fetch(origin + '/api/auth/me')).status !== 0 } catch { return false } }, 'server')
  browser = await chromium.launch({ executablePath, headless: true })
  const registered = await api('/api/auth/register', null, { username: 'exam-031-user', password: 'Exam-Test-123456' })
  assert.equal(registered.status, 200)
  const account = registered.data
  let first = await device({ account })
  await start(first.page)
  await check('desktop original PDF and widened answer pane remain side by side', async () => {
    const left = await first.page.getByTestId('exam-paper-pane').boundingBox(), right = await first.page.getByTestId('exam-answer-pane').boundingBox()
    assert.ok(left.width > 500 && right.width >= 440 && left.x + left.width <= right.x + 2)
    await first.page.waitForLoadState('networkidle'); await new Promise(resolve=>setTimeout(resolve,1800))
    await first.page.screenshot({path:path.join(output,'english-default-pdf-width.png')})
    const frameBefore = first.page.frames().find(frame=>frame.url().includes('/papers/english/paper/2025.pdf'))
    await first.page.getByRole('button', { name: '加宽答题区', exact: true }).click()
    assert.ok((await first.page.getByTestId('exam-answer-pane').boundingBox()).width > right.width)
    await new Promise(resolve=>setTimeout(resolve,600))
    await first.page.screenshot({path:path.join(output,'english-widened-pdf-width.png')})
    assert.equal(first.page.frames().find(frame=>frame.url().includes('/papers/english/paper/2025.pdf')),frameBefore,'pane width must not remount/reset the current PDF viewer')
    await first.page.getByText('分屏宽度改变后，如原卷横向裁切，',{exact:false}).waitFor()
  })
  await check('English A-D, A-G, A-O, cloze, short-answer, translations and writing accept computer answers', async () => {
    await first.page.getByRole('button',{name:'B',exact:true}).click()
    await first.page.getByRole('button',{name:'标记复查',exact:true}).click()
    await selectQuestion(first.page,21); await first.page.getByRole('button',{name:'G',exact:true}).click()
    await selectQuestion(first.page,26); await first.page.getByRole('button',{name:'O',exact:true}).click()
    await selectQuestion(first.page,27); assert.equal(await first.page.getByRole('button',{name:'O',exact:true}).isDisabled(),true)
    await first.page.getByRole('button',{name:'N',exact:true}).click()
    await selectQuestion(first.page,36); await first.page.getByRole('button',{name:'D',exact:true}).click()
    await selectQuestion(first.page,56); await first.page.getByTestId('exam-answer-input').fill('At the school library.')
    await selectQuestion(first.page,57); await first.page.getByTestId('exam-answer-input').fill('A')
    await selectQuestion(first.page,61); await first.page.getByTestId('exam-answer-input').fill('Reading helps us understand the world.')
    await selectQuestion(first.page,66); await first.page.getByTestId('exam-answer-input').fill('阅读帮助我们理解世界。')
    await selectQuestion(first.page,71); await first.page.getByTestId('exam-answer-input').fill('Learning English on a computer helps me practice every day.')
    await first.page.getByText('10 个英文词', { exact: false }).waitFor()
    await saved(first.page)
    const rows = await readRows(first.page,'examAttempts'), attempt = rows[0]
    assert.equal(attempt.questionMap.length,71); assert.equal(attempt.answers['1'],'B'); assert.equal(attempt.answers['21'],'G'); assert.equal(attempt.answers['26'],'O')
    assert.equal(attempt.answers['71'],'Learning English on a computer helps me practice every day.')
    assert.ok(attempt.marks.includes('1'))
    await first.page.screenshot({path:path.join(output,'english-writing-desktop.png')})
  })
  await check('cancel submission leaves editable answers, then saved refresh restores unchanged deadline', async () => {
    await first.page.getByTestId('exam-submit').click(); await first.page.getByRole('button',{name:'返回继续检查',exact:true}).click()
    assert.equal(await first.page.getByTestId('exam-answer-input').isDisabled(),false)
    await saved(first.page)
    const before = (await readRows(first.page,'examAttempts'))[0]
    await first.page.reload({waitUntil:'networkidle'}); await first.page.getByTestId('exam-continue').click()
    const after = (await readRows(first.page,'examAttempts'))[0]
    assert.equal(after.endsAt,before.endsAt); assert.equal(await first.page.getByTestId('exam-answer-input').inputValue(),before.answers['71'])
    await selectQuestion(first.page,57); assert.equal(await first.page.getByTestId('exam-answer-input').inputValue(),'A'); await selectQuestion(first.page,71)
    await saved(first.page)
  })
  await first.context.close()
  const second = await device({account})
  await check('another clean browser receives electronic answer and original timer from server', async () => {
    await second.page.getByTestId('exam-continue').click()
    assert.equal(await second.page.getByTestId('exam-answer-input').inputValue(),'Learning English on a computer helps me practice every day.')
    assert.equal((await readRows(second.page,'examAttempts'))[0].questionMap.length,71)
  })
  await check('submitted answer is locked; result explicitly stores self-assessed score', async () => {
    await second.page.getByTestId('exam-submit').click(); await second.page.getByTestId('exam-confirm-submit').click()
    await second.page.getByRole('heading',{name:'自评成绩（非官方成绩）',exact:true}).waitFor()
    assert.equal(await second.page.getByTestId('exam-answer-input').isDisabled(),true)
    await second.page.getByLabel('本卷自评总分').fill('106')
    await second.page.getByRole('button',{name:'确认自评并保存成绩',exact:true}).click()
    await second.page.getByRole('button',{name:'成绩已保存',exact:true}).waitFor(); await saved(second.page)
    await until(async()=> (await remote(account.token))?.examResults.some(value=>value.score===106 && value.scoreSource==='self'),'self score on server')
    assert.equal((await readRows(second.page,'examAttempts'))[0].answers['71'],'Learning English on a computer helps me practice every day.')
  })
  await second.context.close()
  const math = await device()
  await start(math.page,'math')
  await check('Math calculation works with typed steps only, no paper/photo/drawing requirement', async () => {
    await selectQuestion(math.page,16)
    await math.page.getByTestId('exam-answer-input').fill('Let u = x. Apply integration by parts.')
    await math.page.getByRole('button',{name:'＋ 添加步骤',exact:true}).click()
    await math.page.getByTestId('exam-step-2').fill('The final result is x*sin(x)+cos(x)+C.')
    await math.page.getByRole('button',{name:'积分',exact:true}).click()
    await saved(math.page)
    const attempt = (await readRows(math.page,'examAttempts'))[0]
    assert.equal(attempt.answers['16'].steps.length,2); assert.ok(attempt.answers['16'].steps[1].includes('∫'))
    assert.equal(attempt.answers['16'].hasPhoto,undefined); assert.equal(attempt.answers['16'].hasDrawing,undefined)
    assert.ok((await math.page.getByTestId('exam-question-16').getAttribute('aria-label')).includes('已作答'))
    // Native PDF frames can retain navigation lifecycle bookkeeping even when
    // the PDF is already painted and no page requests are pending. Verify the
    // actual frame, PDF bytes and saved answer rather than global networkidle.
    const frame = math.page.getByTestId('exam-paper-pane').locator('iframe')
    await frame.waitFor({ state: 'visible' })
    const pdf = await fetch(new URL((await frame.getAttribute('src')).split('#')[0], origin), { headers: { Range: 'bytes=0-63' } })
    assert.ok([200, 206].includes(pdf.status)); assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-')
    await saved(math.page)
    await new Promise(resolve=>setTimeout(resolve,1800))
    await math.page.screenshot({path:path.join(output,'math-typed-steps-desktop.png')})
    await math.page.reload({waitUntil:'networkidle'}); await math.page.getByTestId('exam-continue').click()
    assert.equal(await math.page.getByTestId('exam-step-2').inputValue(),attempt.answers['16'].steps[1])
  })
  await check('two same-account tabs lock submitted raw answers against a stale delayed draft', async () => {
    const finalStep = await math.page.getByTestId('exam-answer-input').inputValue()
    const other = await math.context.newPage()
    other.on('pageerror', error => errors.push(error.message)); other.on('dialog', dialog => dialog.accept())
    await other.goto(origin + '/exam', {waitUntil:'networkidle'}); await other.getByTestId('exam-continue').click()
    await other.getByTestId('exam-answer-input').fill('STALE TAB process must not replace the submitted answer.')
    await math.page.getByTestId('exam-submit').click(); await math.page.getByTestId('exam-confirm-submit').click()
    await math.page.getByRole('heading',{name:'自评成绩（非官方成绩）',exact:true}).waitFor()
    await other.getByRole('heading',{name:'自评成绩（非官方成绩）',exact:true}).waitFor()
    await saved(math.page); await saved(other)
    assert.equal(await other.getByTestId('exam-answer-input').isDisabled(),true)
    assert.equal((await readRows(other,'examAttempts'))[0].answers['16'].steps[0],finalStep)
    assert.equal(await other.getByTestId('exam-answer-input').inputValue(),finalStep)
    await other.close()
  })
  await math.context.close()
  for (const width of [390,320]) {
    const mobile = await device({width,height:844}); await start(mobile.page)
    await mobile.page.getByRole('button',{name:/答题卡 · 第/}).click()
    await selectQuestion(mobile.page,71); await mobile.page.getByTestId('exam-answer-input').fill('Mobile answer remains accessible without horizontal scrolling.')
    await check(`${width}px mobile answer pane scrolls and footer remains visible`, async()=>{
      const geometry = await mobile.page.evaluate(()=>{
        const pane=document.querySelector('[data-testid=exam-answer-pane]'), footer=pane.querySelector('footer'), rect=footer.getBoundingClientRect()
        return {viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,paneWidth:pane.getBoundingClientRect().width,footerBottom:rect.bottom,footerHeight:rect.height,height:innerHeight,headerHeight:document.querySelector('[data-testid=exam-workspace] > header').getBoundingClientRect().height}
      })
      assert.ok(geometry.documentWidth<=width+1); assert.ok(geometry.paneWidth<=width+1); assert.ok(geometry.footerBottom<=geometry.height+1 && geometry.footerHeight>0)
      assert.ok(geometry.headerHeight<145,'mobile header must use two compact rows, not squeeze subtitle into a vertical column')
      await saved(mobile.page); await mobile.page.screenshot({path:path.join(output,`english-writing-${width}.png`)})
    })
    await mobile.context.close()
  }
  const legacy=await device()
  await seed(legacy.page,[{id:'old-english-60',paperId:'english-2025',startedAt:Date.now()-60000,endsAt:Date.now()+600000,answers:{'1':'B','60':'已作答'},marks:['1'],current:60}])
  await legacy.page.reload({waitUntil:'networkidle'}); await legacy.page.getByTestId('exam-continue').click()
  await check('old 60-slot answers restore with missing translation/writing slots added, no answer deleted',async()=>{
    await legacy.page.getByText('旧版记录：已在纸上作答', {exact:false}).waitFor()
    await saved(legacy.page)
    const attempt=(await readRows(legacy.page,'examAttempts'))[0]
    assert.equal(attempt.questionMap.length,71); assert.equal(attempt.answers['1'],'B'); assert.equal(attempt.answers['60'],'已作答')
  })
  await legacy.context.close()
  const custom = await device()
  await custom.page.getByRole('button').filter({hasText:/^2012/}).click()
  await custom.page.getByRole('button',{name:'查看须知并进入考场',exact:true}).click()
  await custom.page.getByText('调整答题卡（高级）',{exact:true}).click()
  await check('older scanned paper can be configured before timer starts with ranges and a separate writing record',async()=>{
    await custom.page.getByTestId('exam-map-count').fill('71'); await custom.page.getByTestId('exam-map-resize').click()
    await custom.page.getByTestId('exam-map-from').fill('1'); await custom.page.getByTestId('exam-map-to').fill('20'); await custom.page.getByTestId('exam-map-kind').selectOption('choice'); await custom.page.getByTestId('exam-map-apply-range').click()
    await custom.page.getByTestId('exam-map-from').fill('71'); await custom.page.getByTestId('exam-map-to').fill('71'); await custom.page.getByTestId('exam-map-kind').selectOption('writing'); await custom.page.getByTestId('exam-map-apply-range').click()
    assert.equal((await readRows(custom.page,'examAttempts')).length,0,'configuration must not start timer')
    await custom.page.getByTestId('exam-start').click(); await selectQuestion(custom.page,70)
    await custom.page.getByRole('button',{name:'标记复查',exact:true}).click(); await selectQuestion(custom.page,71)
    await custom.page.getByTestId('exam-answer-input').fill('Preserve this custom writing answer.')
    await saved(custom.page)
    const beforeResize=(await readRows(custom.page,'examAttempts'))[0]
    await custom.page.evaluate(attemptId=>new Promise((resolve,reject)=>{
      const image=document.createElement('canvas');image.width=image.height=10
      const request=indexedDB.open('mate-guest-v2');request.onerror=()=>reject(request.error)
      request.onsuccess=()=>{const database=request.result,transaction=database.transaction('examAssets','readwrite');transaction.objectStore('examAssets').put({id:'legacy-attachment-only',attemptId,questionNo:80,role:'answer-photo',dataUrl:image.toDataURL('image/png'),mime:'image/png',updatedAt:Date.now()});transaction.oncomplete=()=>{database.close();resolve()};transaction.onerror=()=>reject(transaction.error)}
    }),beforeResize.id)
    // Native IDB fixture writes do not dispatch Dexie's mutation channel.
    // Reload exercises the actual persisted legacy-attachment restore path.
    await custom.page.reload({waitUntil:'networkidle'}); await custom.page.getByTestId('exam-continue').click()
    await custom.page.getByTestId('exam-question-80').waitFor({state:'attached'})
    await custom.page.getByRole('button',{name:'确认 / 调整本题题型',exact:true}).click()
    await custom.page.getByText('批量配置题型 / 记录数量',{exact:true}).click()
    await custom.page.getByTestId('exam-map-count').fill('50'); await custom.page.getByTestId('exam-map-resize').click(); await saved(custom.page)
    const attempt=(await readRows(custom.page,'examAttempts'))[0]
    assert.equal(attempt.paperId,'english-2012'); assert.equal(attempt.questionMap.length,53)
    assert.equal(attempt.questionMap.find(question=>question.number===71).label,'作文')
    assert.equal(attempt.answers['71'],'Preserve this custom writing answer.')
    assert.ok(attempt.questionMap.some(question=>question.number===70));assert.ok(attempt.questionMap.some(question=>question.number===80))
    assert.equal(attempt.answers['80'],undefined);assert.equal((await readRows(custom.page,'examAssets'))[0].id,'legacy-attachment-only')
    assert.ok(attempt.questionMap.every(question=>question.verified===false))
  })
  await check('SPA route departure flushes the last debounced answer instead of discarding cleanup',async()=>{
    await custom.page.getByTestId('exam-answer-input').fill('Final SPA departure answer.')
    // Use the application's real Router link (which creates its history key),
    // not a synthetic null-key history state that RouteMotion does not own.
    await custom.page.locator('.app-navigation a[href="/lessons"]').evaluate(link=>link.click())
    await custom.page.waitForFunction(()=>document.querySelector('#app-route-surface')?.dataset.route==='/lessons' && document.querySelector('#app-route-surface')?.dataset.motionState==='idle')
    await until(async()=> (await readRows(custom.page,'examAttempts'))[0]?.answers['71']==='Final SPA departure answer.','SPA flush')
  })
  await custom.context.close()
  const timed=await device()
  const clock=Date.now()
  await seed(timed.page,[{id:'timeout-save-test',paperId:'math-2025',startedAt:clock-60000,endsAt:clock+1400,answers:{'16':{steps:['Frozen answer']}},marks:[],current:16}])
  await timed.page.reload({waitUntil:'networkidle'})
  await timed.page.evaluate(()=>{
    window.__examOriginalPut=IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put=function(value,...rest){if(this.name==='examAttempts' && value.submittedAt) throw new DOMException('Isolated save failure','QuotaExceededError');return window.__examOriginalPut.call(this,value,...rest)}
  })
  await timed.page.getByTestId('exam-continue').click()
  await check('timeout locks inputs even when submission storage fails, retry preserves the same raw answer',async()=>{
    await timed.page.getByText('考试时间已到 · 答案锁定，等待交卷保存',{exact:true}).waitFor()
    assert.equal(await timed.page.getByTestId('exam-answer-input').isDisabled(),true)
    await timed.page.getByText('答卷未能保存，尚未交卷。',{exact:false}).waitFor()
    assert.equal((await readRows(timed.page,'examAttempts'))[0].submittedAt,undefined)
    await timed.page.evaluate(()=>{IDBObjectStore.prototype.put=window.__examOriginalPut;delete window.__examOriginalPut})
    await timed.page.getByRole('heading',{name:'自评成绩（非官方成绩）',exact:true}).waitFor({timeout:8000})
    const attempt=(await readRows(timed.page,'examAttempts'))[0]
    assert.equal(attempt.submissionReason,'timeout'); assert.equal(attempt.answers['16'].steps[0],'Frozen answer')
  })
  await timed.context.close()
  assert.deepEqual(errors,[]); assert.deepEqual(aiRequests,[])
  const servedRelease=await (await fetch(origin+'/release-info.json')).json()
  assert.deepEqual(servedRelease,releaseInfo,'server must serve the exact QA build identity')
  const evidence={ok:true,releaseInfo,checks,browserErrors:errors,aiRequests,isolatedAccountData:true,output}
  fs.writeFileSync(path.join(output,'exam-evidence.json'),JSON.stringify(evidence,null,2)+'\n')
  console.log(JSON.stringify(evidence,null,2))
} finally {
  await browser?.close(); if(child.exitCode===null){child.kill();await Promise.race([new Promise(resolve=>child.once('exit',resolve)),new Promise(resolve=>setTimeout(resolve,3000))])}
  const resolved=path.resolve(temp)
  assert.ok(resolved.startsWith(path.resolve(os.tmpdir())+path.sep) && path.basename(resolved).startsWith('mate-exam-031-'),'unsafe cleanup')
  fs.rmSync(resolved,{recursive:true,force:true})
}
