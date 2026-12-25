import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'


const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-reviewed-question-bank-'))
try {
  const protectedFiles = {
    'users.json': '{"users":[{"id":"preserve-user"}]}\n',
    'saves/preserve-user.json': '{"progress":{"answerCount":42}}\n',
    'saves-v2/preserve-user/profile.json': '{"schemaVersion":2,"answerCount":42}\n',
  }
  for (const [relativePath, content] of Object.entries(protectedFiles)) {
    const target = path.join(temporary, relativePath)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content, 'utf8')
  }

  const run = spawnSync(
    process.execPath,
    [path.join(ROOT, 'scripts', 'importReviewedQuestionBank.mjs'), '--publish'],
    { cwd: ROOT, env: { ...process.env, DATA_DIR: temporary }, encoding: 'utf8' },
  )
  assert.equal(run.status, 0, run.stderr || run.stdout)
  const result = JSON.parse(run.stdout)
  assert.equal(result.imported.imported, 795)
  assert.equal(result.imported.errors, 0)
  assert.equal(result.stats.published, 986)
  assert.equal(result.stats.total, 986)
  assert.equal(result.stats.issues, 0)

  const bank = JSON.parse(fs.readFileSync(path.join(temporary, 'question-bank.json'), 'utf8'))
  const release = bank.releases.find((item) => item.id === bank.activeReleaseId)
  assert.equal(bank.releases.length, 2)
  assert.equal(release.itemCount, 986)
  assert.equal(release.questions.filter((item) => item.questionImageUrl).length, 343)
  assert.equal(release.questions.filter((item) => item.answerImageUrl).length, 330)
  assert.equal(Object.values(bank.questions).filter((item) => item.status === 'published').length, 986)
  assert.equal(Object.values(bank.questions).filter((item) => item.qualityIssues.some((issue) => issue.level === 'error')).length, 0)
  for (const [relativePath, content] of Object.entries(protectedFiles)) {
    assert.equal(fs.readFileSync(path.join(temporary, relativePath), 'utf8'), content)
  }
  console.log(JSON.stringify({ ok: true, imported: 795, published: release.itemCount, questionImages: 343, answerImages: 330, protectedUserFilesUnchanged: Object.keys(protectedFiles).length }))
} finally {
  fs.rmSync(temporary, { recursive: true, force: true })
}
