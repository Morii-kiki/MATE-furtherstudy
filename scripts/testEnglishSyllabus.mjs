import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const expectedReadingIds = Array.from({ length: 20 }, (_, index) => `hist-en-2025-q${String(index + 1).padStart(2, '0')}`)
const expectedSimulationIds = ['sleep', 'repair'].flatMap((passage) => Array.from({ length: 5 }, (_, index) => `sim-en-reading-${passage}-${index + 1}`))
const expectedBankedIds = [
  ...Array.from({ length: 10 }, (_, index) => `hist-en-2025-q${26 + index}`),
  ...Array.from({ length: 10 }, (_, index) => `sim-en-banked-${index + 1}`),
]

const checkReadingScore = (questions, label) => {
  const reading = questions.filter((question) => question.subject === 'english'
    && question.source === 'historical'
    && question.sourceYear === 2025
    && question.practiceType === 'english-reading-choice')
  assert.deepEqual(reading.map((question) => question.id).sort(), expectedReadingIds, `${label} 的 2025 阅读题号不完整`)
  assert.ok(reading.every((question) => question.points === 2), `${label} 的 2025 阅读单题应为 2 分`)
  assert.equal(reading.reduce((total, question) => total + question.points, 0), 40, `${label} 的 2025 阅读四选一应合计 40 分`)
  return reading.length
}

const checkSimulationReadingScore = (questions, label) => {
  const reading = questions.filter((question) => question.subject === 'english'
    && question.source === 'simulation'
    && question.practiceType === 'english-reading-choice')
  assert.deepEqual(reading.map((question) => question.id).sort(), [...expectedSimulationIds].sort(), `${label} 的模拟阅读题号不完整`)
  assert.ok(reading.every((question) => question.points === 2), `${label} 的模拟阅读单题应为 2 分`)
  return reading.length
}

const checkHistoricalEnglishPaper = (questions, label) => {
  const paper = questions.filter((question) => question.subject === 'english'
    && question.source === 'historical'
    && question.sourceYear === 2025)
  assert.equal(paper.length, 71, `${label} 的 2025 英语真题题目数不完整`)
  assert.equal(paper.reduce((total, question) => total + question.points, 0), 150, `${label} 的 2025 英语真题分值应合计 150 分`)
}

const checkBankedSections = (questions, label) => {
  const banked = questions.filter((question) => expectedBankedIds.includes(question.id))
  assert.deepEqual(banked.map((question) => question.id).sort(), [...expectedBankedIds].sort(), `${label} 的选词填空题号不完整`)
  assert.ok(banked.every((question) => question.practiceType === 'english-banked-cloze' && question.section === '篇章词汇理解·选词填空'), `${label} 的选词填空章节分类错误`)
  return banked.length
}

const seed = JSON.parse(fs.readFileSync(path.join(root, 'server', 'question-seed.json'), 'utf8'))
const seedCount = checkReadingScore(seed.questions, '服务器题库种子')
const seedSimulationCount = checkSimulationReadingScore(seed.questions, '服务器题库种子')
checkHistoricalEnglishPaper(seed.questions, '服务器题库种子')
const seedBankedCount = checkBankedSections(seed.questions, '服务器题库种子')

const server = await createServer({ root, server: { middlewareMode: true }, appType: 'custom' })
try {
  const { PRACTICE_TYPES, ALL_QUESTIONS } = await server.ssrLoadModule('/src/data/questions.ts')
  const { LEARNING_PATH_NODES } = await server.ssrLoadModule('/src/utils/learningPath.ts')

  const englishTypes = PRACTICE_TYPES.filter((item) => item.subject === 'english')
  assert.equal(englishTypes.reduce((total, item) => total + item.officialPoints, 0), 150, '英语题型分值总和应为 150 分')
  for (const [id, count, points] of [
    ['english-reading-choice', 20, 40],
    ['english-reading-match', 5, 10],
    ['english-banked-cloze', 10, 10],
    ['english-cloze', 20, 20],
    ['english-short-answer', 5, 10],
    ['english-cn-en', 5, 15],
    ['english-en-cn', 5, 15],
    ['english-writing', 1, 30],
  ]) {
    const type = englishTypes.find((item) => item.id === id)
    assert.ok(type, `缺少英语题型 ${id}`)
    assert.equal(type.officialCount, count, `${id} 题数错误`)
    assert.equal(type.officialPoints, points, `${id} 分值错误`)
  }

  const fallbackCount = checkReadingScore(ALL_QUESTIONS, '前端离线兜底题库')
  const fallbackSimulationCount = checkSimulationReadingScore(ALL_QUESTIONS, '前端离线兜底题库')
  checkHistoricalEnglishPaper(ALL_QUESTIONS, '前端离线兜底题库')
  const fallbackBankedCount = checkBankedSections(ALL_QUESTIONS, '前端离线兜底题库')
  for (const [nodeId, practiceType] of [
    ['english-reading', 'english-reading-choice'],
    ['english-match', 'english-reading-match'],
    ['english-banked', 'english-banked-cloze'],
    ['english-cloze', 'english-cloze'],
    ['english-short-answer', 'english-short-answer'],
  ]) {
    const node = LEARNING_PATH_NODES.english.find((item) => item.id === nodeId)
    assert.ok(node, `英语学习路径缺少 ${nodeId}`)
    assert.deepEqual(node.practiceTypes, [practiceType], `${nodeId} 不应混入其他题型`)
    const url = new URL(node.route, 'https://example.invalid')
    assert.equal(url.pathname, '/practice', `${nodeId} 练习路径错误`)
    assert.equal(url.searchParams.get('subject'), 'english', `${nodeId} 应进入英语练习`)
    assert.equal(url.searchParams.get('types'), practiceType, `${nodeId} 练习题型参数错误`)
  }

  const bankIndex = process.argv.indexOf('--bank')
  let activeRelease = null
  if (bankIndex !== -1) {
    const bankPath = process.argv[bankIndex + 1]
    assert.ok(bankPath, '--bank 后需提供只读的 question-bank.json 路径')
    const bank = JSON.parse(fs.readFileSync(path.resolve(bankPath), 'utf8'))
    activeRelease = bank.releases?.find((release) => release.id === bank.activeReleaseId)
    assert.ok(activeRelease, '找不到活动发布快照')
    checkReadingScore(activeRelease.questions, `活动发布快照 ${activeRelease.id}`)
    checkSimulationReadingScore(activeRelease.questions, `活动发布快照 ${activeRelease.id}`)
    checkHistoricalEnglishPaper(activeRelease.questions, `活动发布快照 ${activeRelease.id}`)
    checkBankedSections(activeRelease.questions, `活动发布快照 ${activeRelease.id}`)
  }

  console.log(JSON.stringify({ ok: true, officialEnglishPoints: 150, seedReading: seedCount, seedSimulationReading: seedSimulationCount, seedBanked: seedBankedCount, fallbackReading: fallbackCount, fallbackSimulationReading: fallbackSimulationCount, fallbackBanked: fallbackBankedCount, activeRelease: activeRelease?.id || 'not-checked' }))
} finally {
  await server.close()
}
