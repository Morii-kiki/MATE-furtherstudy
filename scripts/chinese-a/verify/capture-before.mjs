import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..', '..', '..')
const outDir = path.join(import.meta.dirname, 'before')
fs.mkdirSync(outDir, { recursive: true })
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-chinese-a-'))
const executablePath = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find((file) => fs.existsSync(file))
if (!executablePath) throw new Error('Edge not found')
const port = await new Promise((resolve) => {
  const probe = http.createServer()
  probe.listen(0, '127.0.0.1', () => {
    const value = probe.address().port
    probe.close(() => resolve(value))
  })
})
const origin = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['server/server.mjs'], {
  cwd: root,
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temp },
})
let logs = ''
server.stderr.on('data', (chunk) => { logs += String(chunk) })
let browser
const routes = [
  ['study', '/study?subject=chinese', '文言文阅读'],
  ['lessons', '/lessons?subject=chinese', '文言文阅读'],
  ['practice', '/practice?subject=chinese', '提交答案'],
  ['vocabulary', '/vocabulary?subject=chinese', '文言字词'],
]
try {
  for (let n = 0; n < 100; n++) {
    try { if ((await fetch(`${origin}/lessons`)).ok) break } catch { /* wait */ }
    if (n === 99) throw new Error(`Server failed: ${logs}`)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  browser = await chromium.launch({ executablePath, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 835 } })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  for (const [width, height] of [[1440, 835], [1366, 768], [390, 844]]) {
    await page.setViewportSize({ width, height })
    for (const [name, route, marker] of routes) {
      await page.goto(origin + route, { waitUntil: 'networkidle' })
      await page.getByText(marker, { exact: true }).first().waitFor()
      await page.waitForTimeout(750)
      await page.screenshot({ path: path.join(outDir, `${name}-${width}.png`) })
      const overflow = await page.evaluate(() => ({
        viewport: innerWidth,
        document: document.documentElement.scrollWidth,
        main: document.querySelector('.app-main')?.scrollWidth ?? 0,
      }))
      console.log(`${name}-${width}:`, JSON.stringify(overflow))
    }
  }
  console.log('pageerrors:', JSON.stringify(errors))
} finally {
  await browser?.close()
  server.kill()
  await new Promise((resolve) => {
    if (server.exitCode !== null) resolve()
    else { server.once('exit', resolve); setTimeout(resolve, 3000) }
  })
  fs.rmSync(temp, { recursive: true, force: true })
}
