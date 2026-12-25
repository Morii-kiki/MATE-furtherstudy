import { chromium } from 'playwright-core'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('console', (msg) => { if (msg.type() === 'error') errors.push('[console] ' + msg.text()) })
page.on('pageerror', (err) => errors.push('[pageerror] ' + err.message))

const step = async (name, fn) => {
  try {
    await fn()
    console.log('PASS:', name)
    if (errors.length) {
      console.log('  !!! errors so far:', errors.length)
      console.log('  ' + errors.join('\n  ').slice(0, 600))
    }
  } catch (e) {
    console.log('FAIL:', name, '-', e.message.slice(0, 200))
  }
}

await step('首页加载', async () => {
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle', timeout: 60000 })
  await page.waitForSelector('text=今日还未打卡', { timeout: 20000 })
  await page.waitForSelector('text=当前成绩', { timeout: 10000 })
})

await step('打卡', async () => {
  await page.click('text=立即打卡')
  await page.waitForSelector('text=已打卡 +20XP', { timeout: 10000 })
})

await step('进入练习页', async () => {
  await page.click('text=随机练习')
  await page.waitForSelector('text=开始练习', { timeout: 15000 })
})

const currentQ = async (p) => {
  const t = await p.textContent('body')
  const m = t.match(/第 (\d+) \/ (\d+) 题/)
  return m ? Number(m[1]) : 0
}

await step('开始英语练习并答题', async () => {
  await page.click('text=开始练习')
  await page.waitForSelector('text=第 1 /', { timeout: 15000 })
  await page.waitForTimeout(300)
  const optBtns = page.locator('div.space-y-2 button')
  const n = await optBtns.count()
  if (n < 4) throw new Error('选项不足: ' + n)
  await optBtns.nth(0).click()
  await page.waitForTimeout(500)
  const q = await currentQ(page)
  if (q === 2) {
    console.log('  第1题答对自动跳转 OK')
  } else if (q === 1) {
    console.log('  第1题答错停留 OK')
    await page.click('button:has-text("下一题")')
    await page.waitForTimeout(300)
  } else {
    throw new Error('异常题号 ' + q)
  }
})

await step('上一题后能回到下一题（bug回归）', async () => {
  await page.click('text=上一题')
  await page.waitForTimeout(300)
  if ((await currentQ(page)) !== 1) throw new Error('未能回到第 1 题')
  const btn = page.locator('button:has-text("下一题")')
  if ((await btn.count()) === 0) throw new Error('回到上一题后找不到下一题按钮')
  await btn.click()
  await page.waitForTimeout(300)
  if ((await currentQ(page)) !== 2) throw new Error('未能回到第 2 题')
  console.log('  往返导航 OK')
})

await step('一键加入错题本', async () => {
  const btn = page.locator('button:has-text("加入错题本")')
  const n = await btn.count()
  if (n === 0) throw new Error('做题界面找不到"加入错题本"按钮')
  await btn.first().click()
  await page.waitForSelector('text=已加入错题本', { timeout: 5000 })
  const addedState = await page.locator('button:has-text("已加入")').count()
  if (addedState === 0) throw new Error('按钮未变为已加入状态')
  console.log('  加入错题本按钮 + toast OK')
})

await step('完成练习并查看结果', async () => {
  for (let i = 0; i < 15; i++) {
    if (await page.locator('button:has-text("完成练习")').count()) {
      await page.click('button:has-text("完成练习")')
      break
    }
    const before = await currentQ(page)
    const optBtns = page.locator('div.space-y-2 button')
    if (await optBtns.count()) await optBtns.nth(0).click()
    await page.waitForTimeout(450)
    if ((await currentQ(page)) === before) {
      const next = page.locator('button:has-text("下一题")')
      if (await next.count()) await next.click()
      await page.waitForTimeout(300)
    }
  }
  await page.waitForTimeout(800)
  const hasResult = await page.locator('text=再来一组').count()
  console.log('  结果页:', hasResult ? 'OK' : 'MISSING')
  if (!hasResult) throw new Error('练习结果页未出现')
})

await step('错题本页', async () => {
  await page.goto('http://localhost:5173/wrongbook', { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const has = await page.locator('text=待复习').count()
  console.log('  错题数显示:', has > 0 ? 'OK' : 'empty')
})

await step('数学题上传手写答案入口', async () => {
  await page.goto('http://localhost:5173/practice', { waitUntil: 'networkidle' })
  await page.click('button:has-text("数学练习")')
  await page.click('button:has-text("开始练习")')
  await page.waitForSelector('text=上传手写答案照片', { timeout: 15000 })
  console.log('  数学题上传手写答案入口 OK')
})

await step('画板手写入口', async () => {
  await page.click('button:has-text("画板手写")')
  await page.waitForSelector('canvas', { timeout: 10000 })
  const genBtn = await page.locator('button:has-text("生成图片并批改")').count()
  if (!genBtn) throw new Error('画板缺少生成图片按钮')
  // 在画板上画一笔
  const canvas = page.locator('canvas')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('找不到画板位置')
  await page.mouse.move(box.x + 100, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + 200, box.y + 150, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(300)
  const genEnabled = await page.locator('button:has-text("生成图片并批改")').isEnabled()
  if (!genEnabled) throw new Error('画完笔迹后生成按钮未启用')
  await page.click('button:has-text("生成图片并批改")')
  await page.waitForSelector('text=AI 批改', { timeout: 5000 })
  console.log('  画板书写 + 生成图片 OK')
})

await step('英语默写模式', async () => {
  await page.goto('http://localhost:5173/dictation', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=开始默写', { timeout: 15000 })
  await page.click('button:has-text("开始默写")')
  await page.waitForSelector('text=第 1 / 10 词', { timeout: 15000 })
  await page.fill('input', 'wronganswer')
  await page.click('button:has-text("提交")')
  await page.waitForSelector('text=正确答案', { timeout: 10000 })
  console.log('  看义拼词 + 判分 OK')
  for (let i = 0; i < 12; i++) {
    if (await page.locator('button:has-text("完成默写")').count()) {
      await page.click('button:has-text("完成默写")')
      break
    }
    const next = page.locator('button:has-text("下一个")')
    if (await next.count()) await next.click()
    await page.waitForTimeout(150)
    await page.fill('input', 'zzzzzz')
    await page.click('button:has-text("提交")')
    await page.waitForTimeout(250)
  }
  await page.waitForTimeout(800)
  const hasResult =
    (await page.locator('text=默写达人').count()) ||
    (await page.locator('text=不错，继续积累').count()) ||
    (await page.locator('text=别灰心').count())
  console.log('  默写结果页:', hasResult ? 'OK' : 'MISSING')
  if (!hasResult) throw new Error('默写结果页未出现')
})

await step('考试：真实考场体验', async () => {
  await page.goto('http://localhost:5173/exam', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=历年真题模拟考场', { timeout: 15000 })
  await page.click('button:has-text("查看须知并进入考场")')
  await page.waitForSelector('text=考生须知')
  await page.click('button:has-text("进入考场并开始计时")')
  await page.waitForSelector('text=数字答题卡', { timeout: 15000 })
  await page.click('button:has-text("A")')
  await page.click('button:has-text("标记复查")')
  await page.click('button:has-text("交卷")')
  await page.waitForSelector('text=交卷前最后检查', { timeout: 5000 })
  await page.click('button:has-text("确认提交试卷")')
  await page.waitForSelector('text=对照核分', { timeout: 10000 })
  console.log('  真题入场 + 作答保存 + 交卷核分 OK')
})

await step('统计页', async () => {
  await page.goto('http://localhost:5173/stats', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=数据统计', { timeout: 15000 })
  await page.waitForTimeout(1500)
})

await step('成就页', async () => {
  await page.goto('http://localhost:5173/achievements', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=成就殿堂', { timeout: 15000 })
  const hasToast = await page.locator('text=成就解锁').count()
  console.log('  成就弹窗:', hasToast ? 'OK' : '未出现（可能已全部解锁）')
  if (hasToast) await page.waitForTimeout(2500)
  await page.waitForTimeout(800)
})

await step('计划面板：添加任务到主区域', async () => {
  await page.goto('http://localhost:5173/planner', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=计划任务', { timeout: 15000 })
  // 选中今天卡片
  await page.click('button:has-text("今天")')
  await page.waitForSelector('text=的任务', { timeout: 10000 })
  // 添加任务
  await page.locator('button:has-text("+ 添加任务")').first().click()
  await page.waitForSelector('input[placeholder^="如：背完"]', { timeout: 10000 })
  const taskTitle = '测试任务' + Date.now().toString().slice(-5)
  await page.fill('input[placeholder^="如：背完"]', taskTitle)
  await page.locator('.fixed .rounded-2xl button:has-text("添加")').click()
  await page.waitForSelector('text=' + taskTitle, { timeout: 10000 })
  console.log('  计划面板任务区 OK')
})

await step('注册 + 云同步', async () => {
  await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle' })
  await page.waitForSelector('input[placeholder="2-24 位字符"]', { timeout: 15000 })
  await page.click('button:has-text("注册")')
  await page.waitForSelector('text=注册并登录', { timeout: 10000 })
  const uname = 'smoke' + Date.now().toString().slice(-8)
  await page.fill('input[placeholder="2-24 位字符"]', uname)
  await page.fill('input[placeholder="至少 6 位"]', 'test123456')
  await page.fill('input[placeholder="再次输入密码"]', 'test123456')
  await page.click('button:has-text("注册并登录")')
  await page.waitForTimeout(1200)
  // 首次注册强制进入教程
  await page.waitForSelector('text=快速上手教程', { timeout: 10000 })
  console.log('  首次注册强制教程 OK')
  await page.click('button:has-text("跳过教程")')
  await page.waitForSelector('text=今日还未打卡', { timeout: 10000 })
  await page.waitForSelector('text=☁️ ' + uname, { timeout: 10000 })
  await page.click('button:has-text("↑ 上传")')
  await page.waitForSelector('text=已同步到云端', { timeout: 10000 })
  console.log('  注册 + 登录 + 上传同步 OK')
})

await step('教程页可随时查看', async () => {
  await page.goto('http://localhost:5173/tutorial', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=快速上手教程', { timeout: 10000 })
  await page.click('button:has-text("下一步")')
  await page.waitForTimeout(200)
  await page.click('button:has-text("下一步")')
  await page.waitForTimeout(200)
  console.log('  教程步骤导航 OK')
})

await step('录入真实成绩', async () => {
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.click('button:has-text("+ 录入成绩")')
  await page.waitForSelector('text=录入真实成绩', { timeout: 10000 })
  await page.fill('input[placeholder="如：118"]', '120')
  await page.click('button:has-text("保存成绩")')
  await page.waitForSelector('text=120', { timeout: 5000 })
  await page.click('button:has-text("+ 录入")')
  await page.waitForSelector('text=录入真实成绩', { timeout: 10000 })
  await page.click('button:has-text("📐 数学")')
  await page.fill('input[placeholder="如：118"]', '100')
  await page.click('button:has-text("保存成绩")')
  await page.waitForSelector('text=100', { timeout: 5000 })
  await page.waitForSelector('text=220', { timeout: 5000 })
  console.log('  真实成绩录入 + 总分联动 OK')
})

await step('设置页 + 考试倒计时', async () => {
  await page.goto('http://localhost:5173/settings', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=我的目标', { timeout: 15000 })
  // 设置考试日期：45 天后（强化冲刺期）+ 目标分数线
  const d = new Date(Date.now() + 45 * 86400000)
  const dateStr = d.toISOString().slice(0, 10)
  await page.locator('input[type="date"]').nth(0).fill(dateStr)
  await page.locator('input[placeholder="如：220"]').fill('220')
  await page.locator('button:has-text("保存")').first().click()
  await page.waitForSelector('text=已保存', { timeout: 5000 })
  await page.waitForSelector('text=AI 批改配置', { timeout: 15000 })
  const hasTest = await page.locator('button:has-text("测试连接")').count()
  if (!hasTest) throw new Error('缺少测试连接按钮')
  // 回首页验证大倒计时 + 成绩面板
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=还有', { timeout: 10000 })
  await page.waitForSelector('text=强化冲刺期', { timeout: 5000 })
  const bigNum = await page.locator('.text-6xl').count()
  if (!bigNum) throw new Error('缺少大数字倒计时')
  await page.waitForSelector('text=目标 220', { timeout: 5000 })
  await page.waitForSelector('text=/ 150 分', { timeout: 5000 })
  console.log('  大倒计时 + 成绩面板 OK')
})

console.log('\n=== JS 错误 ===')
if (errors.length === 0) console.log('无')
else errors.slice(0, 10).forEach((e) => console.log(e))

await browser.close()
