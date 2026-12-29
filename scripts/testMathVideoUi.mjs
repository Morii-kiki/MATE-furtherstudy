import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-math-video-'))
const edgeCandidates = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
]
const executablePath = edgeCandidates.find((candidate) => fs.existsSync(candidate))
assert.ok(executablePath, '需要本机 Edge 浏览器执行数学视频教学验收')

const port = await new Promise((resolve, reject) => {
  const probe = http.createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) })
})
const origin = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['server/server.mjs'], {
  cwd: root, windowsHide: true, stdio: 'ignore',
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp },
})
const browser = await chromium.launch({ executablePath, headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const browserErrors = []
page.on('pageerror', (error) => browserErrors.push(error.message))
page.on('console', (message) => { if (message.type() === 'error') browserErrors.push(message.text()) })

const dismissIntro = async () => {
  const overlay = page.locator('.ui-dialog-overlay')
  try {
    await overlay.waitFor({ state: 'visible', timeout: 6000 })
    const skip = page.getByRole('button', { name: '跳过引导', exact: true })
    if (await skip.count()) await skip.click()
    else {
      const close = overlay.getByRole('button', { name: /关闭|跳过|知道了|开始使用/ }).first()
      if (await close.count()) await close.click()
    }
    await overlay.waitFor({ state: 'hidden', timeout: 5000 })
  } catch { /* 无弹窗 */ }
}

try {
  let ready = false
  for (let index = 0; index < 80; index += 1) {
    try { if ((await fetch(`${origin}/api/auth/me`)).status === 401) { ready = true; break } } catch { /* retry */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.ok(ready, '本地服务未能启动')

  await page.goto(`${origin}/login`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '注册', exact: true }).click()
  const username = `mathvideo${Math.random().toString(36).slice(2, 9)}`
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码', { exact: true }).fill('Pass12345!')
  await page.getByLabel('确认密码').fill('Pass12345!')
  await page.getByRole('button', { name: '注册并登录' }).click()
  await page.waitForURL(`${origin}/`, { timeout: 15_000 })
  await dismissIntro()

  await page.goto(`${origin}/lessons/math-limit-existence`, { waitUntil: 'networkidle' })
  await dismissIntro()
  await page.getByRole('heading', { name: '左右极限、极限存在与连续', exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '视频讲解', exact: true }).getAttribute('aria-pressed'), 'true')
  const studio = page.getByTestId('video-lesson-studio')
  await studio.waitFor()
  const voice = page.getByLabel('讲解声音', { exact: true })
  assert.deepEqual(await voice.locator('option').allTextContents(), ['晓晓 · 女声（默认）', '云希 · 男声', '静音 · 只看字幕'])
  assert.equal(await voice.inputValue(), 'xiaoxiao')
  assert.ok((await studio.locator('audio').getAttribute('src'))?.includes('0-xiaoxiao.mp3'))
  console.log('PASS 数学课默认视频教学并提供声音选择')

  await voice.selectOption('yunxi')
  assert.ok((await studio.locator('audio').getAttribute('src'))?.includes('0-yunxi.mp3'))
  await voice.selectOption('silent')
  assert.equal(await studio.locator('audio').count(), 0)
  assert.match(await studio.innerText(), /静音字幕模式/)
  await voice.selectOption('xiaoxiao')
  console.log('PASS 女声 / 男声 / 静音切换即时生效')

  await studio.getByRole('button', { name: '播放讲解' }).click()
  await page.waitForFunction(() => {
    const element = document.querySelector('[data-testid="video-lesson-studio"] audio')
    return element && element.readyState >= 2 && Number.isFinite(element.duration) && element.duration > 2
  }, undefined, { timeout: 15_000 })
  const firstSceneTitle = await studio.locator('.lesson-video-screen-top b').innerText()
  await studio.getByRole('button', { name: '下一段' }).click()
  assert.notEqual(await studio.locator('.lesson-video-screen-top b').innerText(), firstSceneTitle)
  assert.ok((await studio.locator('audio').getAttribute('src'))?.includes('1-xiaoxiao.mp3'))
  await studio.getByTestId('video-start-independent').click()
  await page.getByText('换一道新题，看看能否独立完成').waitFor()
  console.log('PASS 配音加载、场景推进与课末练习衔接正常')

  await page.goto(`${origin}/lessons/math-domain-constraints`, { waitUntil: 'networkidle' })
  await dismissIntro()
  await page.getByTestId('narrated-lesson-video').waitFor()
  const nativeVoice = page.getByLabel('讲解配音声音', { exact: true })
  assert.deepEqual(await nativeVoice.locator('option').allTextContents(), ['沉稳男声', '温柔女声', '清亮播报', '原版配音', '静音 · 只看字幕'])
  await nativeVoice.selectOption('silent')
  assert.equal(await page.locator('.lesson-narrated-video video').evaluate((element) => element.muted), true)
  await nativeVoice.selectOption('warm')
  assert.equal(await page.locator('.lesson-narrated-video video').evaluate((element) => element.muted), false)
  assert.match(await page.locator('.lesson-narrated-video source').getAttribute('src'), /voices\/warm\//)
  console.log('PASS 原生配音视频同样提供声音选择')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${origin}/lessons/math-limit-existence`, { waitUntil: 'networkidle' })
  await dismissIntro()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(overflow <= 1, `手机视口出现横向溢出：${overflow}px`)
  assert.deepEqual(browserErrors, [], `浏览器报错：${browserErrors.join(' | ')}`)
  console.log('PASS 390px 手机布局与浏览器零报错')
} finally {
  await browser.close()
  server.kill()
  fs.rmSync(temp, { recursive: true, force: true })
}
