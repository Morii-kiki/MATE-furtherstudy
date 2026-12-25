import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const seed = JSON.parse(fs.readFileSync(path.join(root, 'server', 'question-seed.json'), 'utf8'))
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-english-scoring-test-'))
const script = path.join(root, 'scripts', 'correct2025EnglishReadingPoints.mjs')
const syllabusScript = path.join(root, 'scripts', 'testEnglishSyllabus.mjs')
const scoreTargets = new Set([
  ...Array.from({ length: 20 }, (_, index) => `hist-en-2025-q${String(index + 1).padStart(2, '0')}`),
  ...['sleep', 'repair'].flatMap((passage) => Array.from({ length: 5 }, (_, index) => `sim-en-reading-${passage}-${index + 1}`)),
])
const sectionTargets = new Set([
  ...Array.from({ length: 10 }, (_, index) => `hist-en-2025-q${26 + index}`),
  ...Array.from({ length: 10 }, (_, index) => `sim-en-banked-${index + 1}`),
])
const targets = new Set([...scoreTargets, ...sectionTargets])

const fixture = () => {
  const questions = seed.questions.map((question) => ({
    ...question,
    ...(scoreTargets.has(question.id) ? { points: 2.5 } : {}),
    ...(sectionTargets.has(question.id) ? { section: '词库完形' } : {}),
  }))
  const activeReleaseId = 'test-baseline-191'
  return {
    schemaVersion: 1,
    activeReleaseId,
    releaseSequence: 1,
    questions: Object.fromEntries(questions.map((question) => [question.id, {
      ...question,
      status: 'published',
      version: 1,
      publishedReleaseId: activeReleaseId,
      versions: [{ version: 1, snapshot: { ...question } }],
    }])),
    releases: [{ id: activeReleaseId, sequence: 1, itemCount: questions.length, questions }],
  }
}

const run = (dataDir, ...args) => spawnSync(process.execPath, [script, '--data-dir', dataDir, ...args], { cwd: root, encoding: 'utf8' })
const readBank = (dataDir) => JSON.parse(fs.readFileSync(path.join(dataDir, 'question-bank.json'), 'utf8'))
const score = (release) => release.questions.filter((question) => scoreTargets.has(question.id)).map((question) => question.points)
const section = (release) => release.questions.filter((question) => sectionTargets.has(question.id)).map((question) => question.section)

try {
  const validDir = path.join(temporary, 'valid')
  fs.mkdirSync(validDir)
  const bankFile = path.join(validDir, 'question-bank.json')
  fs.writeFileSync(bankFile, JSON.stringify(fixture()), 'utf8')
  const originalBytes = fs.readFileSync(bankFile, 'utf8')

  const preview = run(validDir)
  assert.equal(preview.status, 0, preview.stderr)
  assert.equal(JSON.parse(preview.stdout).correctionIds.length, 50)
  assert.equal(JSON.parse(preview.stdout).scoreCorrectionIds.length, 30)
  assert.equal(JSON.parse(preview.stdout).sectionCorrectionIds.length, 20)
  assert.equal(fs.readFileSync(bankFile, 'utf8'), originalBytes, 'dry-run 不应写入题库')

  const denied = run(validDir, '--apply', '--expected-release', 'test-baseline-191', '--actor', 'qa', '--reason', 'test')
  assert.notEqual(denied.status, 0, '缺少离线确认时必须拒绝正式操作')
  assert.equal(fs.readFileSync(bankFile, 'utf8'), originalBytes)

  const applied = run(validDir, '--apply', '--offline-confirm', '--expected-release', 'test-baseline-191', '--actor', 'qa', '--reason', '2025 原卷分值校正')
  assert.equal(applied.status, 0, applied.stderr)
  const appliedResult = JSON.parse(applied.stdout)
  assert.equal(appliedResult.correctionIds.length, 50)
  const bank = readBank(validDir)
  assert.equal(bank.releases.length, 2, '只应新增一个发布快照')
  assert.equal(bank.activeReleaseId, appliedResult.releaseId)
  assert.ok(score(bank.releases[0]).every((points) => points === 2.5), '旧发布快照应完整保留，可供回退')
  assert.ok(score(bank.releases[1]).every((points) => points === 2), '新发布快照阅读每题应为 2 分')
  assert.ok(section(bank.releases[0]).every((label) => label === '词库完形'), '旧发布的选词填空标签应完整保留')
  assert.ok(section(bank.releases[1]).every((label) => label === '篇章词汇理解·选词填空'), '新发布的选词填空标签应正确')
  for (let index = 0; index < bank.releases[0].questions.length; index++) {
    const oldQuestion = bank.releases[0].questions[index]
    const nextQuestion = bank.releases[1].questions[index]
    assert.deepEqual(nextQuestion, {
      ...oldQuestion,
      ...(scoreTargets.has(oldQuestion.id) ? { points: 2 } : {}),
      ...(sectionTargets.has(oldQuestion.id) ? { section: '篇章词汇理解·选词填空' } : {}),
    }, '新发布不得改变其他题目字段')
  }
  for (const id of targets) {
    if (scoreTargets.has(id)) assert.equal(bank.questions[id].points, 2)
    if (sectionTargets.has(id)) assert.equal(bank.questions[id].section, '篇章词汇理解·选词填空')
    assert.equal(bank.questions[id].version, 2)
    if (scoreTargets.has(id)) assert.equal(bank.questions[id].versions.at(-1).snapshot.points, 2)
    if (sectionTargets.has(id)) assert.equal(bank.questions[id].versions.at(-1).snapshot.section, '篇章词汇理解·选词填空')
  }
  assert.equal(bank.maintenanceEvents.length, 1)
  assert.equal(bank.maintenanceEvents[0].baseReleaseId, 'test-baseline-191')
  const audit = fs.readFileSync(path.join(validDir, 'admin-audit.jsonl'), 'utf8').trim().split(/\r?\n/).map(JSON.parse)
  assert.equal(audit.length, 1)
  assert.equal(audit[0].action, 'question.release.english-classification-correction')
  assert.equal(audit[0].targetId, appliedResult.releaseId)
  assert.ok(fs.existsSync(appliedResult.backupFile), '正式操作必须留下先前题库备份')

  const publishedCheck = spawnSync(process.execPath, [syllabusScript, '--bank', bankFile], { cwd: root, encoding: 'utf8' })
  assert.equal(publishedCheck.status, 0, publishedCheck.stderr)
  assert.equal(JSON.parse(publishedCheck.stdout).activeRelease, appliedResult.releaseId)

  const correctedBytes = fs.readFileSync(bankFile, 'utf8')
  const second = run(validDir, '--apply', '--offline-confirm', '--expected-release', appliedResult.releaseId, '--actor', 'qa', '--reason', '再次执行')
  assert.equal(second.status, 0, second.stderr)
  assert.equal(JSON.parse(second.stdout).mode, 'already-correct')
  assert.equal(fs.readFileSync(bankFile, 'utf8'), correctedBytes, '再次执行应幂等且不生成新发布')

  const invalidDir = path.join(temporary, 'invalid')
  fs.mkdirSync(invalidDir)
  const invalid = fixture()
  invalid.questions['hist-en-2025-q01'].sourceYear = 2024
  const invalidFile = path.join(invalidDir, 'question-bank.json')
  fs.writeFileSync(invalidFile, JSON.stringify(invalid), 'utf8')
  const invalidBytes = fs.readFileSync(invalidFile, 'utf8')
  const rejected = run(invalidDir)
  assert.notEqual(rejected.status, 0, '来源与发布记录不匹配时必须拒绝')
  assert.equal(fs.readFileSync(invalidFile, 'utf8'), invalidBytes)

  const missingDir = path.join(temporary, 'missing-target')
  fs.mkdirSync(missingDir)
  const missing = fixture()
  missing.releases[0].questions = missing.releases[0].questions.filter((question) => question.id !== 'sim-en-banked-10')
  missing.releases[0].itemCount = missing.releases[0].questions.length
  const missingFile = path.join(missingDir, 'question-bank.json')
  fs.writeFileSync(missingFile, JSON.stringify(missing), 'utf8')
  const missingBytes = fs.readFileSync(missingFile, 'utf8')
  const missingResult = run(missingDir)
  assert.notEqual(missingResult.status, 0, '活动快照缺少目标题时必须拒绝')
  assert.equal(fs.readFileSync(missingFile, 'utf8'), missingBytes)

  const sectionDir = path.join(temporary, 'wrong-section')
  fs.mkdirSync(sectionDir)
  const wrongSection = fixture()
  wrongSection.questions['sim-en-banked-1'].section = '其他章节'
  const sectionFile = path.join(sectionDir, 'question-bank.json')
  fs.writeFileSync(sectionFile, JSON.stringify(wrongSection), 'utf8')
  const sectionBytes = fs.readFileSync(sectionFile, 'utf8')
  const sectionResult = run(sectionDir)
  assert.notEqual(sectionResult.status, 0, '章节旧标签不一致时必须拒绝')
  assert.equal(fs.readFileSync(sectionFile, 'utf8'), sectionBytes)

  const fullDir = path.join(temporary, 'full-history')
  fs.mkdirSync(fullDir)
  const full = fixture()
  full.activeReleaseId = 'test-active-10'
  full.releaseSequence = 10
  full.releases = [
    ...Array.from({ length: 9 }, (_, index) => ({ id: `older-${index + 1}`, sequence: index + 1, itemCount: 0, questions: [] })),
    { ...full.releases[0], id: full.activeReleaseId, sequence: 10 },
  ]
  for (const record of Object.values(full.questions)) record.publishedReleaseId = full.activeReleaseId
  fs.writeFileSync(path.join(fullDir, 'question-bank.json'), JSON.stringify(full), 'utf8')
  const fullResult = run(fullDir, '--apply', '--offline-confirm', '--expected-release', full.activeReleaseId, '--actor', 'qa', '--reason', '历史版本保留验证')
  assert.equal(fullResult.status, 0, fullResult.stderr)
  const fullBank = readBank(fullDir)
  assert.equal(fullBank.releases.length, 10)
  assert.ok(fullBank.releases.some((release) => release.id === full.activeReleaseId), '发布历史达到 10 版时仍须保留修复前版本')

  console.log(JSON.stringify({ ok: true, scoreCorrected: 30, sectionCorrected: 20, oldReleaseRetained: true, fullHistoryRetainsBase: true, dryRunReadOnly: true, idempotent: true, invalidPreconditionRejected: true, missingTargetRejected: true, sectionMismatchRejected: true }))
} finally {
  const relative = path.relative(os.tmpdir(), temporary)
  assert.ok(relative.startsWith('mate-english-scoring-test-') && !relative.startsWith('..') && !path.isAbsolute(relative), '临时清理路径必须位于系统临时目录')
  fs.rmSync(temporary, { recursive: true, force: true })
}
