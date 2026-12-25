import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const paperPath = path.join(ROOT, '浙江专升本英语真题12-25', '2025浙江专升本英语真题.pdf')
const answerPath = path.join(ROOT, '浙江专升本英语真题12-25', '2025浙江专升本英语真题答案.pdf')

const extract = async (file) => {
  const document = await getDocument({ url: pathToFileURL(file).href }).promise
  const pages = []
  for (let pageNo = 1; pageNo <= document.numPages; pageNo++) {
    const content = await (await document.getPage(pageNo)).getTextContent()
    const rows = new Map()
    for (const item of content.items) {
      const y = Math.round(item.transform[5])
      if (!rows.has(y)) rows.set(y, [])
      rows.get(y).push(item)
    }
    pages.push([...rows].sort((a, b) => b[0] - a[0]).map(([, items]) => items.sort((a, b) => a.transform[4] - b.transform[4]).map((item) => item.str).join(' ')).join(' '))
  }
  return pages.join('\n').replace(/\s+/g, ' ').trim()
}

const parseAnswerKey = (text) => {
  const answers = new Map()
  for (const match of text.matchAll(/(\d+)\s*-\s*(\d+)\s+([A-Z]+)/g)) {
    const start = Number(match[1]); const end = Number(match[2]); const letters = match[3]
    if (letters.length !== end - start + 1) continue
    for (let number = start; number <= end; number++) answers.set(number, letters[number - start])
  }
  return answers
}

const parseReadingQuestions = (text, answers) => {
  const sectionStart = text.indexOf('Passage one Questions 1 to 5')
  const sectionEnd = text.indexOf('Format Ⅱ')
  if (sectionStart < 0 || sectionEnd < 0) throw new Error('Unable to locate 2025 reading section')
  const section = text.slice(sectionStart, sectionEnd)
  const passageMarkers = [...section.matchAll(/Passage\s+(?:one|Two|Three|Four)\s+Questions\s+\d+\s+to\s+\d+\s+are based on the following passage:/g)]
  const passages = passageMarkers.map((marker, index) => {
    const afterMarker = marker.index + marker[0].length
    const nextQuestion = new RegExp(`(?:^|\\s)${index * 5 + 1}\\.\\s*(?=[A-Z])`, 'g')
    nextQuestion.lastIndex = afterMarker
    const question = nextQuestion.exec(section)
    return section.slice(afterMarker, question?.index ?? afterMarker).trim()
  })
  const starts = [...section.matchAll(/(?:^|\s)([1-9]|1\d|20)\.\s*(?=[A-Z])/g)]
    .map((match) => ({ number: Number(match[1]), index: match.index + match[0].indexOf(match[1]) }))
    .filter((item, index, list) => item.number >= 1 && item.number <= 20 && !list.slice(0, index).some((prior) => prior.number === item.number))
    .sort((a, b) => a.index - b.index)
  const questions = []
  const rejected = []
  for (let index = 0; index < starts.length; index++) {
    const current = starts[index]
    const next = starts[index + 1]
    const block = section.slice(current.index, next?.index ?? section.length).trim()
    const optionMatch = block.match(/^\d+\.\s*([\s\S]*?)\s+A\.\s*([\s\S]*?)\s+B\.\s*([\s\S]*?)\s+C\.\s*([\s\S]*?)\s+D\.\s*([\s\S]*)$/)
    const answer = answers.get(current.number)
    if (!optionMatch || !answer || optionMatch[1].trim().length > 240) { rejected.push({ number: current.number, hasOptions: Boolean(optionMatch), hasAnswer: Boolean(answer), block: block.slice(0, 180) }); continue }
    questions.push({
      id: `hist-en-2025-q${String(current.number).padStart(2, '0')}`,
      subject: 'english', type: 'single', question: optionMatch[1].trim(),
      options: optionMatch.slice(2, 6).map((option) => option.trim()), answer,
      analysis: `2025 年浙江省普通专升本英语真题第 ${current.number} 题。答案来自配套参考答案，详细解析请在“历年真题”中查看原答案卷。`,
      tag: '2025真题', section: '阅读理解', source: 'historical', sourceYear: 2025,
      sourceQuestionNo: String(current.number), sourcePaperUrl: '/papers/english/paper/2025.pdf', sourceAnswerUrl: '/papers/english/answer/2025.pdf',
      passage: passages[Math.floor((current.number - 1) / 5)],
    })
  }
  return { questions, rejected, starts: starts.map((item) => item.number) }
}

const main = async () => {
  const [paper, answer] = await Promise.all([extract(paperPath), extract(answerPath)])
  const parsed = parseReadingQuestions(paper, parseAnswerKey(answer))
  const questions = parsed.questions
  if (questions.length !== 20) throw new Error(`Expected 20 clean verified reading questions, received ${questions.length}. Starts: ${parsed.starts.join(',')}. Rejected: ${JSON.stringify(parsed.rejected)}`)
  const output = `import type { Question } from '../../db/types'\n\nexport const historicalQuestions: Question[] = ${JSON.stringify(questions, null, 2)}\n`
  const outDir = path.join(ROOT, 'src', 'data', 'generated')
  await mkdir(outDir, { recursive: true })
  await writeFile(path.join(outDir, 'historical.ts'), output)
  console.log(`Collected ${questions.length} verified historical questions from the 2025 English paper.`)
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
