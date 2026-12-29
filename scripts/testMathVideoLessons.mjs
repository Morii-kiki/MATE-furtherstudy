import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { LESSON_UNITS } from '../src/data/lessonUnits.ts'
import { getLessonVideo } from '../src/data/lessonVideos.ts'

const root = path.resolve(import.meta.dirname, '..')
const origin = process.env.MATE_ORIGIN || 'http://127.0.0.1:8792'

test('every math lesson has narrated video teaching with selectable voice', () => {
  const math = LESSON_UNITS.filter((unit) => unit.subject === 'math')
  assert.equal(math.length, 14)
  let studioCount = 0
  for (const unit of math) {
    const video = getLessonVideo(unit.id)
    assert.ok(video, `数学课缺少视频教学：${unit.id}`)
    if (video.studio) {
      studioCount += 1
      assert.equal(video.studio.lessonId, unit.id)
      assert.deepEqual(video.studio.voices.map((item) => item.id), ['xiaoxiao', 'yunxi', 'silent'])
      const folder = path.join(root, 'public/lesson-voices/2026', unit.id)
      const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'))
      assert.equal(manifest.scenes.length, unit.scenes.length, `场景配音不完整：${unit.id}`)
      assert.deepEqual(manifest.voices.map((item) => item.id), ['xiaoxiao', 'yunxi'])
      for (let index = 0; index < unit.scenes.length; index += 1) {
        assert.ok(manifest.scenes[index].captions.length >= 1, `字幕缺失：${unit.id} 场景 ${index}`)
        for (const voice of ['xiaoxiao', 'yunxi']) {
          const file = path.join(folder, `${index}-${voice}.mp3`)
          assert.ok(fs.statSync(file).size > 10_000, `配音文件过小：${file}`)
          assert.equal(manifest.scenes[index].audio[voice], `/lesson-voices/2026/${unit.id}/${index}-${voice}.mp3`)
        }
      }
    } else {
      for (const ext of ['mp4', 'jpg', 'vtt', 'chapters.vtt']) {
        assert.ok(fs.statSync(path.join(root, 'public/lesson-videos/051', `${unit.id}.${ext}`)).size > 0)
      }
    }
  }
  assert.equal(studioCount, 13)
})

test('voice tracks are served with audio MIME type and byte ranges', async () => {
  const url = `${origin}/lesson-voices/2026/math-algebra-bridge/0-xiaoxiao.mp3`
  const head = await fetch(url, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.match(head.headers.get('content-type') ?? '', /^audio\/mpeg/)
  assert.equal(head.headers.get('accept-ranges'), 'bytes')
  const range = await fetch(url, { headers: { Range: 'bytes=0-1023' } })
  assert.equal(range.status, 206)
  assert.equal((await range.arrayBuffer()).byteLength, 1024)
})
