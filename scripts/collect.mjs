import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url))
const RAW = join(ROOT, 'raw')
const OUT = join(ROOT, '..', 'src', 'data', 'generated')

mkdirSync(OUT, { recursive: true })

// ============ 1. 词库 → 英译中选择题 ============
function loadJsonLines(dir) {
  const file = readdirSync(dir).find((f) => f.endsWith('.json'))
  if (!file) return []
  const text = readFileSync(join(dir, file), 'utf8')
  const items = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try { items.push(JSON.parse(line)) } catch { /* skip broken line */ }
  }
  return items
}

function extractWord(entry) {
  const word = entry.content?.word
  const content = word?.content || {}
  const trans = content.trans || []
  const transArr = Array.isArray(trans) ? trans : [trans]
  const first = transArr.find((t) => t && t.tranCn) || transArr[0]
  const meaning = first ? `${first.pos || ''} ${first.tranCn}`.trim() : ''
  const phones = [content.usphone, content.ukphone].filter(Boolean)
  const sentence = content.sentence?.sentences?.[0]
  return {
    word: entry.headWord,
    meaning,
    phonetics: phones.join(' / '),
    exampleEn: sentence?.sContent ? sentence.sContent.replace(/<b>/g, '').replace(/<\/b>/g, '') : '',
    exampleCn: sentence?.sCn || '',
    tag: String(entry.bookId || '').split('_')[0] || 'dict',
  }
}

function buildVocabQuestions() {
  const wordBank = new Map() // word -> {meaning, phonetics, tag}
  const add = (w) => {
    if (!w.word || !w.meaning || wordBank.has(w.word.toLowerCase())) return
    wordBank.set(w.word.toLowerCase(), w)
  }
  const vocabDirs = ['CET4_1', 'CET4_2', 'CET4_3', 'KaoYan_1', 'KaoYan_2', 'KaoYan_3']
  for (const d of vocabDirs) {
    const dir = join(RAW, 'vocab', d)
    if (!existsSync(dir)) { console.log('  [warn] missing vocab dir:', d); continue }
    const entries = loadJsonLines(dir)
    for (const e of entries) add(extractWord(e))
    console.log(`  [vocab] ${d}: ${entries.length} raw -> bank ${wordBank.size}`)
  }
  const all = [...wordBank.values()]
  const meaningPool = all.map((w) => w.meaning)
  const questions = all.map((w, i) => {
    const distractorPool = meaningPool.filter((m) => m !== w.meaning)
    const distractors = new Set()
    let guard = 0
    while (distractors.size < 3 && guard < 500) {
      guard++
      distractors.add(distractorPool[Math.floor(Math.random() * distractorPool.length)])
    }
    const options = [w.meaning, ...distractors]
      .sort(() => Math.random() - 0.5)
    const ansIdx = options.indexOf(w.meaning)
    return {
      id: `en_vocab_${i + 1}`,
      subject: 'english',
      type: 'single',
      question: `请选择单词 "${w.word}" 的正确中文释义`,
      options: options,
      answer: String.fromCharCode(65 + ansIdx),
      analysis: `${w.word}：${w.meaning}${w.phonetics ? `（音标 ${w.phonetics}）` : ''}`,
      tag: w.tag === 'KaoYan' ? '考研词汇' : '四级词汇',
    }
  })
  console.log(`  [english] 词汇选择题生成: ${questions.length}`)
  return questions
}

// ============ 2. 数学错题/作业题 → 练习 ============
function loadMathJson(fileName) {
  const p = join(RAW, fileName)
  if (!existsSync(p)) { console.log('  [warn] missing math file:', fileName); return [] }
  return JSON.parse(readFileSync(p, 'utf8'))
}

function buildMathQuestions() {
  const questions = []
  const seen = new Set()
  const files = [
    ['_M001-M004_169_.json', '作业错题'],
    ['M005_Word_.json', '浙江高数Word'],
    ['M006_Word_.json', '浙江高数Word'],
  ]
  for (const [fileName, srcLabel] of files) {
    const list = loadMathJson(fileName)
    for (const q of list) {
      const text = (q.question || '').trim()
      const isImage = !text || /图片|为准|拍照|截图/.test(text)
      if (isImage) continue
      const key = text.slice(0, 40)
      if (seen.has(key)) continue
      seen.add(key)
      const hasAnswer = !!(q.correctAnswer && String(q.correctAnswer).trim())
      const answer = hasAnswer ? String(q.correctAnswer).trim() : ''
      const analysis = [q.analysis, q.reason].filter(Boolean).join('\n')
      questions.push({
        id: `math_${String(q.id).replace(/[^\w-]/g, '_')}_${questions.length + 1}`,
        subject: 'math',
        type: hasAnswer ? 'blank' : 'blank',
        question: text,
        answer,
        analysis: analysis || `${q.chapter || ''} 相关练习`,
        tag: `${q.chapter || '综合'}（${srcLabel}）`,
      })
    }
    console.log(`  [math] ${fileName}: ${list.length} -> text ${questions.length} kept`)
  }
  return questions
}

const english = buildVocabQuestions()
const math = buildMathQuestions()
const vocab = writeVocabTs()
const { cloze, trans } = buildSectionEnglish(vocab)
writeSectionEnglishTs(english, cloze, trans)
writeSectionMathTs(math)

writeFileSync(
  join(OUT, 'meta.json'),
  JSON.stringify({
    generatedAt: new Date().toISOString(),
    englishCount: english.length + cloze.length + trans.length,
    mathCount: math.length,
    sources: [
      'kajweb/dict: CET4_1~3, KaoYan_1~3（四级/考研官方词汇库）',
      'GitHub Cyrus329/zhuanshengben-cuotiben: 浙江专升本高数作业题与Word导入题',
    ],
  }, null, 2),
)
console.log('DONE. english:', english.length + cloze.length + trans.length, 'math:', math.length)

// ============ 4. 词汇默写数据（含例句） ============
function writeVocabTs() {
  const vocabDirs = ['CET4_1', 'CET4_2', 'CET4_3', 'KaoYan_1', 'KaoYan_2', 'KaoYan_3']
  const seen = new Map()
  for (const d of vocabDirs) {
    const dir = join(RAW, 'vocab', d)
    if (!existsSync(dir)) continue
    for (const e of loadJsonLines(dir)) {
      const w = extractWord(e)
      if (!w.word || !w.meaning || seen.has(w.word.toLowerCase())) continue
      seen.set(w.word.toLowerCase(), w)
    }
  }
  const list = [...seen.values()].sort((a, b) => a.word.localeCompare(b.word))
  const rows = list
    .map(
      (w) =>
        `  {\n    word: ${JSON.stringify(w.word)},\n    meaning: ${JSON.stringify(w.meaning)},\n    phonetics: ${JSON.stringify(w.phonetics)},\n    exampleEn: ${JSON.stringify(w.exampleEn)},\n    exampleCn: ${JSON.stringify(w.exampleCn)},\n    tag: ${JSON.stringify(w.tag === 'KaoYan' ? '考研词汇' : '四级词汇')},\n  }`,
    )
    .join(',\n')
  const header = `// 本文件由 scripts/collect.mjs 自动生成，请勿手动修改
// 数据来源：kajweb/dict（四级/考研官方词库）
// 生成时间：${new Date().toISOString()}  词数：${list.length}
export interface VocabItem {
  word: string
  meaning: string
  phonetics: string
  exampleEn: string
  exampleCn: string
  tag: '四级词汇' | '考研词汇'
}

export const vocabList: VocabItem[] = [
${rows},
]
`
  writeFileSync(join(OUT, 'vocab.ts'), header, 'utf8')
  console.log(`  [vocab] 默写词库生成: ${list.length}`)
  return list
}

// ============ 5. 多题型英语题（完形填空/翻译，基于词库真实例句） ============
function buildSectionEnglish(vocab) {
  const withExample = vocab.filter((w) => w.exampleEn && w.exampleCn && w.meaning)
  console.log(`  [english] 含例句词条: ${withExample.length}`)
  const cloze = []
  const trans = []
  const seenQ = new Set()
  for (const w of withExample) {
    if (seenQ.has(w.word)) continue
    seenQ.add(w.word)
    const word = w.word
    const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`\\b${esc}\\b`, 'i')
    const en = w.exampleEn
    const blanked = en.replace(re, '____')
    if (blanked === en) continue

    // 完形填空：目标词 + 3 个干扰词
    const distractors = []
    const pool = withExample.filter((x) => x.word !== word)
    let guard = 0
    while (distractors.length < 3 && guard < 300) {
      guard++
      const d = pool[Math.floor(Math.random() * pool.length)].word
      if (!distractors.includes(d) && d !== word) distractors.push(d)
    }
    const options = [word, ...distractors].sort(() => Math.random() - 0.5)
    cloze.push({
      id: `en_cloze_${cloze.length + 1}`,
      subject: 'english',
      type: 'single',
      section: '完形填空',
      question: `选择正确的单词填入空格：\n"${blanked}"\n（${w.exampleCn}）`,
      options,
      answer: String.fromCharCode(65 + options.indexOf(word)),
      analysis: `正确答案：${word} ${w.meaning}\n例句原文：${en}`,
      tag: w.tag,
    })

    // 翻译：英译汉（真实例句）
    trans.push({
      id: `en_trans_${trans.length + 1}`,
      subject: 'english',
      type: 'blank',
      section: '翻译',
      question: `将下列句子翻译成中文：\n${en}`,
      answer: w.exampleCn,
      analysis: `参考译文：${w.exampleCn}\n关键词：${word} ${w.meaning}`,
      tag: w.tag,
    })
  }
  console.log(`  [english] 完形填空: ${cloze.length}, 翻译: ${trans.length}`)
  return { cloze, trans }
}

function writeSectionEnglishTs(english, cloze, trans) {
  const all = [...english, ...cloze, ...trans].map((q) => ({
    ...q,
    section: q.section || '词汇与语法',
  }))
  const json = JSON.stringify(all)
  const header = `// 本文件由 scripts/collect.mjs 自动生成，请勿手动修改
// 数据来源：kajweb/dict（四级/考研官方词库）
// 生成时间：${new Date().toISOString()}  题量：${all.length}
import type { Question } from '../../db/types'

export const englishQuestions: Question[] = JSON.parse(${JSON.stringify(json)})
`
  writeFileSync(join(OUT, 'english.ts'), header, 'utf8')
  console.log(`  [english] 输出: ${all.length}`)
}

// ============ 6. 数学题题型分段（计算题/综合题） ============
function sectionOfMath(q) {
  const s = `${q.chapter || ''} ${q.question || ''}`
  if (/证明|零点|罗尔|拉格朗日|综合|应用题/.test(s)) return '综合题'
  return '计算题'
}

function writeSectionMathTs(math) {
  const rows = math
    .map(
      (q) =>
        `  {\n    id: ${JSON.stringify(q.id)},\n    subject: 'math',\n    type: 'blank',\n    section: ${JSON.stringify(sectionOfMath(q))},\n    question: ${JSON.stringify(q.question)},\n    answer: ${JSON.stringify(q.answer)},\n    analysis: ${JSON.stringify(q.analysis)},\n    tag: ${JSON.stringify(q.tag || '')},\n  }`,
    )
    .join(',\n')
  const header = `// 本文件由 scripts/collect.mjs 自动生成，请勿手动修改
// 数据来源：GitHub 浙江专升本高数学习资料整理
// 生成时间：${new Date().toISOString()}  题量：${math.length}
import type { Question } from '../../db/types'

export const mathQuestions: Question[] = [
${rows},
]
`
  writeFileSync(join(OUT, 'math.ts'), header, 'utf8')
  console.log(`  [math] 输出: ${math.length}`)
}
