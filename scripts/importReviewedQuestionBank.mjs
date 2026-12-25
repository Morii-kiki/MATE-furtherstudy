import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'


const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const args = process.argv.slice(2)
const valueAfter = (name, fallback = '') => {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}
const sourceFile = path.resolve(ROOT, valueAfter('--file', '题库待分类/处理结果/question-reviewed.json'))
const actor = valueAfter('--actor', 'question-review-20260915')
const reason = valueAfter('--reason', '865 道候选题完成答案、结构与原卷版面审核；仅导入审核通过题目')
const label = valueAfter('--label', '授权题库审核上线 2026-09-15')
const dryRun = args.includes('--dry-run')
const publish = args.includes('--publish')

const configuredDataDir = String(process.env.DATA_DIR || '').trim()
if (!dryRun && !configuredDataDir) {
  throw new Error('正式导入必须显式设置 DATA_DIR；生产环境应使用 DATA_DIR=/var/lib/mate-lec')
}

let temporaryDataDir = ''
if (!configuredDataDir) {
  temporaryDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-reviewed-dry-run-'))
  process.env.DATA_DIR = temporaryDataDir
}

const {
  importApprovedQuestions,
  publishApprovedQuestions,
  questionBankStats,
  validateQuestion,
} = await import('../server/questionBankStore.mjs')

const payload = JSON.parse(fs.readFileSync(sourceFile, 'utf8'))
const questions = Array.isArray(payload) ? payload : payload.questions
if (!Array.isArray(questions) || !questions.length) throw new Error('审核包没有可导入题目')

const validation = questions.map((question) => ({ id: question.id, ...validateQuestion(question) }))
const errors = validation.flatMap((item) => item.issues.filter((issue) => issue.level === 'error').map((issue) => ({ id: item.id, ...issue })))
const warnings = validation.flatMap((item) => item.issues.filter((issue) => issue.level === 'warning').map((issue) => ({ id: item.id, ...issue })))
if (errors.length) throw new Error(`审核包存在 ${errors.length} 个阻断错误：${JSON.stringify(errors.slice(0, 5))}`)

if (dryRun) {
  console.log(JSON.stringify({ ok: true, dryRun: true, questions: questions.length, errors: 0, warnings: warnings.length, sourceFile }, null, 2))
  if (temporaryDataDir) fs.rmSync(temporaryDataDir, { recursive: true, force: true })
  process.exit(0)
}

const imported = importApprovedQuestions({ questions, actor, reason })
if (!imported.ok) throw new Error(`${imported.code}: ${imported.error}`)
let release = null
if (publish) {
  const result = publishApprovedQuestions({ actor, label, reason })
  if (!result.ok) throw new Error(`${result.code}: ${result.error}`)
  release = result.release
}

console.log(JSON.stringify({ ok: true, imported, release, stats: questionBankStats(), sourceFile }, null, 2))
