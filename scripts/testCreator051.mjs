import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import creator from '../src/data/creator.json' with { type: 'json' }
import { DEFAULT_APP_VERSION } from '../src/data/releaseDefaults.ts'
import { getLessonVideo } from '../src/data/lessonVideos.ts'

const root = resolve(import.meta.dirname, '..')
const read = file => readFileSync(resolve(root, file))
const sha = contents => createHash('sha256').update(contents).digest('hex')
test('built HTML and public metadata identify the same original developer without JS', () => {
  assert.equal(creator.signature, '⟡ NAPLEO · MATE')
  assert.deepEqual(JSON.parse(read('dist/authorship.json')), creator)
  const html = read('dist/index.html').toString()
  assert.ok(html.includes('name="creator" content="' + creator.signature + '"'))
  assert.ok(html.includes('name="author" content="NAPLEO"'))
  assert.ok(html.includes('href="/authorship.json"'))
  assert.equal(JSON.parse(read('dist/release-info.json')).release, DEFAULT_APP_VERSION)
  assert.ok(!existsSync(resolve(root, 'dist/lesson-videos/048')), 'Do not ship the unmarked masters')
  assert.ok(read('dist/licenses/ECDICT-MIT.txt').toString().includes('MIT'))
})
for (const id of ['math-domain-constraints', 'english-sentence-core']) {
  test(id + ': built recording, signed poster, narration manifest and captions agree', () => {
    const media = getLessonVideo(id)
    const info = JSON.parse(read('dist' + media.src.replace(/\.mp4$/, '.json')))
    assert.equal(info.creator, creator.signature)
    assert.equal(info.website, creator.website)
    assert.notEqual(info.videoSha256, info.masterSha256)
    const mp4 = read('dist' + media.src)
    assert.ok(mp4.includes(Buffer.from(creator.signature)), 'MP4 must carry author metadata as well as the burnt-in mark')
    assert.equal(sha(mp4), info.videoSha256)
    assert.equal(sha(read('dist' + media.poster)), info.posterSha256)
    for (const track of [media.captions, media.chapters]) assert.match(read('dist' + track).toString(), /^WEBVTT/)
  })
}
