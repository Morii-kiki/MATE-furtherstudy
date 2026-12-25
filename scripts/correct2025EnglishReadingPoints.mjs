import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const args = process.argv.slice(2)
const valueAfter = (flag) => {
  const index = args.indexOf(flag)
  const value = index === -1 ? '' : args[index + 1] || ''
  if (index !== -1 && (!value || value.startsWith('--'))) throw new Error(`${flag} 后必须提供值`)
  return value
}
const allowed = new Set(['--data-dir', '--expected-release', '--actor', '--reason', '--apply', '--dry-run', '--offline-confirm'])
for (let index = 0; index < args.length; index++) {
  if (!allowed.has(args[index])) throw new Error(`未知参数：${args[index]}`)
  if (!['--apply', '--dry-run', '--offline-confirm'].includes(args[index])) index += 1
}

const apply = args.includes('--apply')
if (apply && args.includes('--dry-run')) throw new Error('--apply 与 --dry-run 不能同时使用')
const inputDir = valueAfter('--data-dir')
if (!inputDir) throw new Error('必须用 --data-dir 显式指定题库数据目录；默认仅预检，不操作生产题库')
const dataDir = fs.realpathSync(path.resolve(inputDir))
const bankFile = path.join(dataDir, 'question-bank.json')
if (!fs.existsSync(bankFile) || fs.realpathSync(bankFile) !== bankFile || !fs.statSync(bankFile).isFile()) {
  throw new Error('指定目录必须已有普通文件 question-bank.json，且不能通过文件符号链接指向其他位置')
}

const expectedReleaseId = valueAfter('--expected-release')
const actor = valueAfter('--actor').trim().slice(0, 80)
const reason = valueAfter('--reason').trim().slice(0, 200)
if (apply && (!args.includes('--offline-confirm') || !expectedReleaseId || !actor || !reason)) {
  throw new Error('正式更正需停服备份后同时提供 --apply --offline-confirm --expected-release --actor --reason')
}

// 设置环境变量后再加载 store，确保只读预检/写入都限定在显式指定的数据目录。
process.env.DATA_DIR = dataDir
const { correct2025EnglishReadingPoints } = await import('../server/questionBankStore.mjs')
const preview = correct2025EnglishReadingPoints({ expectedReleaseId, dryRun: true })
if (!preview.ok) throw new Error(`${preview.code}: ${preview.error}`)
if (!apply || !preview.changed) {
  console.log(JSON.stringify({ ...preview, mode: apply ? 'already-correct' : 'dry-run' }))
  process.exit(0)
}

const backupFile = path.join(dataDir, `question-bank.pre-english-classification-${Date.now()}.json`)
fs.copyFileSync(bankFile, backupFile, fs.constants.COPYFILE_EXCL)
fs.chmodSync(backupFile, 0o600)

const result = correct2025EnglishReadingPoints({ actor, reason, expectedReleaseId, dryRun: false })
if (!result.ok) throw new Error(`${result.code}: ${result.error}；备份位于 ${backupFile}`)

const { appendAdminAudit } = await import('../server/adminStore.mjs')
appendAdminAudit({
  actor,
  action: 'question.release.english-classification-correction',
  targetType: 'release',
  targetId: result.releaseId,
  result: 'success',
  details: {
    reason,
    baseReleaseId: result.baseReleaseId,
    releaseSequence: result.releaseSequence,
    scoreCorrectionIds: result.scoreCorrectionIds,
    sectionCorrectionIds: result.sectionCorrectionIds,
    scoreChange: { from: 2.5, to: 2 },
    sectionChange: { from: '词库完形', to: '篇章词汇理解·选词填空' },
    backupFile: path.basename(backupFile),
  },
})
console.log(JSON.stringify({ ...result, mode: 'applied', backupFile }))
