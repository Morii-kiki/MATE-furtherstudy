import { DEFAULT_APP_VERSION } from '../src/data/releaseDefaults.ts'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { spawn } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..')
const output = path.join(root, 'tmp/qa-052/media')
fs.mkdirSync(output, { recursive: true })
const temporary = fs.mkdtempSync(path.join(root, 'tmp', 'lesson-media-'))
const build = JSON.parse(fs.readFileSync(path.join(root, 'dist/release-info.json'), 'utf8'))
assert.equal(build.release, DEFAULT_APP_VERSION)
const port = await new Promise(resolve => { const probe = http.createServer(); probe.listen(0, '127.0.0.1', () => { const value = probe.address().port; probe.close(() => resolve(value)) }) })
const origin = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, windowsHide: true, stdio: 'ignore', env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: temporary } })
const results = []
const check = async (name, task) => { await task(); results.push(name); console.log(`PASS ${name}`) }
try {
  let ready = false
  for (let i = 0; i < 80; i++) { try { if ((await fetch(origin + '/api/auth/me')).status === 401) { ready = true; break } } catch {} await new Promise(resolve => setTimeout(resolve, 100)) }
  assert.ok(ready)
  for (const id of ['math-domain-constraints', 'english-sentence-core']) {
    const media = fs.readFileSync(path.join(root, 'dist/lesson-videos/051', `${id}.mp4`))
    const url = origin + `/lesson-videos/051/${id}.mp4`
    await check(`${id}: MP4 HEAD is seekable and has no body`, async () => {
      const response = await fetch(url, { method: 'HEAD' })
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('content-type'), 'video/mp4')
      assert.equal(Number(response.headers.get('content-length')), media.length)
      assert.equal(response.headers.get('accept-ranges'), 'bytes')
      assert.equal((await response.arrayBuffer()).byteLength, 0)
    })
    for (const [range, start, end] of [['bytes=0-1023', 0, 1023], ['bytes=1024-', 1024, media.length - 1], ['bytes=-256', media.length - 256, media.length - 1]]) {
      await check(`${id}: exact range ${range}`, async () => {
        const response = await fetch(url, { headers: { Range: range } })
        assert.equal(response.status, 206)
        assert.equal(response.headers.get('content-range'), `bytes ${start}-${end}/${media.length}`)
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), media.subarray(start, end + 1))
      })
    }
    await check(`${id}: ranged HEAD reports 206 without streaming`, async () => {
      const response = await fetch(url, { method: 'HEAD', headers: { Range: 'bytes=32-63' } })
      assert.equal(response.status, 206)
      assert.equal(Number(response.headers.get('content-length')), 32)
      assert.equal((await response.arrayBuffer()).byteLength, 0)
    })
    await check(`${id}: malformed, empty, unsafe and unsatisfiable ranges are rejected`, async () => {
      for (const range of ['bytes=-', 'bytes=-0', 'bytes=8-2', `bytes=${media.length}-`, 'bytes=900719925474099999999-', 'bytes=0-2,4-6']) assert.equal((await fetch(url, { headers: { Range: range } })).status, 416, range)
    })
    await check(`${id}: captions and chapter track have the correct MIME and monotonic cues`, async () => {
      for (const ext of ['vtt', 'chapters.vtt']) {
        const response = await fetch(origin + `/lesson-videos/051/${id}.${ext}`)
        assert.equal(response.status, 200)
        assert.match(response.headers.get('content-type'), /^text\/vtt/)
        const text = await response.text()
        assert.match(text, /^WEBVTT\r?\n/)
        const cues = [...text.matchAll(/(\d{2}:\d{2}:\d{2}\.\d{3}) --> (\d{2}:\d{2}:\d{2}\.\d{3})/g)]
        assert.ok(cues.length >= 7)
        for (let i = 0; i < cues.length; i++) { assert.ok(cues[i][1] < cues[i][2]); if (i) assert.ok(cues[i][1] >= cues[i - 1][2]) }
      }
    })
  }
  await check('missing media returns 404 rather than an HTML app shell', async () => {
    const response = await fetch(origin + '/lesson-videos/051/missing.mp4')
    assert.equal(response.status, 404)
    assert.ok(!(await response.text()).includes('<!doctype'))
  })
  await check('video endpoints reject writes', async () => {
    assert.equal((await fetch(origin + '/lesson-videos/051/math-domain-constraints.mp4', { method: 'POST' })).status, 405)
  })
  await check('aborted media streams leave the server available for later seek requests', async () => {
    for (let i = 0; i < 6; i++) {
      const controller = new AbortController()
      const response = await fetch(origin + '/lesson-videos/051/math-domain-constraints.mp4', { signal: controller.signal })
      const reader = response.body.getReader()
      await reader.read()
      controller.abort()
      await reader.cancel().catch(() => {})
    }
    const response = await fetch(origin + '/lesson-videos/051/math-domain-constraints.mp4', { headers: { Range: 'bytes=4096-8191' } })
    assert.equal(response.status, 206)
    assert.equal((await response.arrayBuffer()).byteLength, 4096)
  })
  await check('shared PDF range serving preserves suffix-byte semantics', async () => {
    const response = await fetch(origin + '/papers/math/paper/2025.pdf', { headers: { Range: 'bytes=-128' } })
    assert.equal(response.status, 206)
    assert.equal(Number(response.headers.get('content-length')), 128)
    assert.equal((await response.arrayBuffer()).byteLength, 128)
  })
  fs.writeFileSync(path.join(output, 'media-validation.json'), JSON.stringify({ build, checks: results, count: results.length, isolatedDataOnly: true }, null, 2))
} finally { server.kill() }
