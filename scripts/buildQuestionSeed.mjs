import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'

const root = path.resolve(import.meta.dirname, '..')
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-question-seed-'))
const outputFile = path.join(root, 'server', 'question-seed.json')

try {
  await build({
    configFile: false,
    logLevel: 'warn',
    build: {
      ssr: path.join(root, 'src', 'data', 'questions.ts'),
      outDir: tempDir,
      emptyOutDir: true,
      rollupOptions: { output: { entryFileNames: 'questions.mjs' } },
    },
  })
  const source = await import(`${pathToFileURL(path.join(tempDir, 'questions.mjs')).href}?t=${Date.now()}`)
  const questions = source.ALL_QUESTIONS
  if (!Array.isArray(questions) || questions.length === 0) throw new Error('没有读取到题库数据')
  const ids = new Set()
  for (const question of questions) {
    if (!question?.id || ids.has(question.id)) throw new Error(`题库 ID 缺失或重复：${question?.id || 'unknown'}`)
    ids.add(question.id)
  }
  const payload = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    count: questions.length,
    questions,
  }
  const temporaryOutput = `${outputFile}.tmp`
  fs.writeFileSync(temporaryOutput, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  fs.renameSync(temporaryOutput, outputFile)
  console.log(`题库种子已生成：${questions.length} 题 -> ${outputFile}`)
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true })
}
