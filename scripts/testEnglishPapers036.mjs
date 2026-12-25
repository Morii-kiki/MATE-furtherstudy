import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { ENGLISH_PAPER_STRUCTURES, englishPaperQuestionMap } from '../src/data/englishPaperStructure.ts'
import { HISTORICAL_PAPERS } from '../src/data/papers.ts'
import {
  attemptQuestionMap, defaultQuestionMap, legacyChoiceNumbersForAttempt,
  optionsForQuestion, questionResponseAnswered, shouldUpgradeLegacyEnglish,
  unansweredQuestions,
} from '../src/utils/examAttempt.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const readJson = path => JSON.parse(readFileSync(resolve(root, path), 'utf8').replace(/^\uFEFF/, ''))
const earlyAudit = readJson('design/exam-036/english-2012-2018.json')
const recentAudit = readJson('design/exam-036/english-2019-2024.json')
const years = Array.from({ length: 14 }, (_, index) => 2012 + index)
const paper = (year, subject = 'english') => HISTORICAL_PAPERS.find(value => value.id === `${subject}-${year}`)
const letters = count => Array.from({ length: count }, (_, index) => String.fromCharCode(65 + index))
const question = (number, year = 2025) => englishPaperQuestionMap(year).find(value => value.number === number)
const oldMap = () => Array.from({ length: 60 }, (_, index) => ({
  number: index + 1, label: String(index + 1), section: '待按原卷确认', kind: 'unverified', verified: false,
}))

// Normalize the two independently recorded audit formats, without filling in
// source omissions (especially 2016 short-answer directions).
const audits = new Map([
  ...earlyAudit.papers.map(value => [value.year, {
    sourcePath: value.sourcePath, sha256: value.sourceSha256, pages: value.physicalPdfPages,
    reviewed: value.allPhysicalPagesVisuallyInspected, answerCount: value.answerItemCount,
    objectiveCount: value.objectiveItemCount, subjectiveCount: value.subjectiveItemCount,
    printedWritingNumber: value.sections.find(section => section.type === 'writing').start,
    evidence: value.allPageEvidence,
    sections: value.sections.map(section => ({
      from: section.type === 'writing' ? 71 : section.start,
      to: section.type === 'writing' ? 71 : section.end,
      kind: section.type, options: section.optionRange,
      maxWords: section.wordRequirement?.kind === 'maximum' ? section.wordRequirement.words : undefined,
      suggestedWords: section.wordRequirement?.kind === 'approximately' ? section.wordRequirement.words : undefined,
    })),
  }]),
  ...recentAudit.years.map(value => [value.year, {
    sourcePath: value.sourcePdf, sha256: value.sha256, pages: value.pdfPageCount,
    reviewed: value.allPdfPagesVisuallyReviewed, answerCount: value.answerItemCount,
    objectiveCount: value.objectiveAnswerCount, subjectiveCount: value.subjectiveAnswerCount,
    printedWritingNumber: value.sections.find(section => section.type === 'writing').printedQuestionNumber,
    evidence: [...new Set(value.sections.flatMap(section => section.evidence))],
    sections: value.sections.map(section => ({
      from: section.type === 'writing' ? section.internalSuggestedId : section.printedStart,
      to: section.type === 'writing' ? section.internalSuggestedId : section.printedEnd,
      kind: section.type, options: section.optionLetters,
      maxWords: section.wordLimit?.kind === 'maximum' ? section.wordLimit.words : undefined,
      suggestedWords: section.wordLimit?.kind === 'approximately' ? section.wordLimit.words : undefined,
    })),
  }]),
])

test('manifest contains only the 14 individually reviewed English years', () => {
  assert.deepEqual(Object.keys(ENGLISH_PAPER_STRUCTURES).map(Number), years)
  assert.equal(audits.size, 13)
  assert.equal(englishPaperQuestionMap(2011), undefined)
  assert.equal(englishPaperQuestionMap(2026), undefined)
})

for (const year of years) {
  test(`${year} source PDF SHA256 and audit metadata match the runtime manifest`, () => {
    const structure = ENGLISH_PAPER_STRUCTURES[year]
    assert.equal(structure.year, year)
    assert.equal(structure.version, `english-${year}-036-v1`)
    assert.match(structure.sourceSha256, /^[a-f0-9]{64}$/)
    assert.ok(existsSync(resolve(root, structure.sourceEvidence)))
    const actualHash = createHash('sha256').update(readFileSync(resolve(root, structure.sourcePath))).digest('hex')
    assert.equal(actualHash, structure.sourceSha256, 'source PDF changed: recheck its answer-card structure before updating the hash')
    const audit = audits.get(year)
    if (!audit) {
      assert.equal(year, 2025)
      assert.equal(structure.sourcePath, '浙江专升本英语真题12-25/2025浙江专升本英语真题.pdf')
      assert.equal(structure.sourceSha256, 'dee3bbf994f151eddb4038bc9398431204a8201b109e64923863a821922377e1')
      assert.equal(structure.physicalPdfPages, 9)
      assert.equal(structure.printedWritingNumber, null)
      return
    }
    assert.equal(audit.reviewed, true)
    assert.equal(structure.sourcePath, audit.sourcePath)
    assert.equal(structure.sourceSha256, audit.sha256)
    assert.equal(structure.physicalPdfPages, audit.pages)
    assert.equal(structure.printedWritingNumber, audit.printedWritingNumber)
    assert.equal(audit.answerCount, 71)
    assert.equal(audit.objectiveCount, 55)
    assert.equal(audit.subjectiveCount, 16)
    for (const evidence of audit.evidence) assert.ok(existsSync(resolve(root, evidence)), evidence)
    assert.deepEqual(structure.sections.map(section => ({
      from: section.from, to: section.to, kind: section.kind,
      options: section.options ? `${section.options[0]}-${section.options.at(-1)}` : null,
      maxWords: section.maxWords, suggestedWords: section.suggestedWords,
    })), audit.sections)
  })

  test(`${year} answer card has all 71 unique items and correct option/text boundaries`, () => {
    const map = englishPaperQuestionMap(year)
    assert.equal(paper(year).answerSlots, 71)
    assert.deepEqual(defaultQuestionMap(paper(year)), map)
    assert.deepEqual(map.map(value => value.number), Array.from({ length: 71 }, (_, index) => index + 1))
    assert.ok(map.every(value => value.verified === true))
    const ranges = [[1,20,'choice',4], [21,25,'seven',7], [26,35,'word-bank',15], [36,55,'cloze',4],
      [56,60,'short'], [61,65,'translation'], [66,70,'translation'], [71,71,'writing']]
    for (const [from, to, kind, optionCount] of ranges) for (let number = from; number <= to; number += 1) {
      const value = map[number - 1]
      assert.equal(value.kind, kind, `question ${number}`)
      assert.equal(value.label, kind === 'writing' ? '作文' : String(number))
      assert.deepEqual(optionsForQuestion(value), optionCount ? letters(optionCount) : undefined)
    }
    assert.equal(map.filter(value => optionsForQuestion(value)).length, 55)
    assert.equal(map.filter(value => !optionsForQuestion(value)).length, 16)
    assert.equal(map[60].section, '中译英')
    assert.equal(map[65].section, '英译中')
    for (let number = 56; number <= 60; number += 1) assert.equal(map[number - 1].maxWords, year === 2016 ? undefined : 10)
    assert.equal(map[70].suggestedWords, 120)
    assert.equal(ENGLISH_PAPER_STRUCTURES[year].suggestedWritingWords, 120)
    assert.equal(ENGLISH_PAPER_STRUCTURES[year].shortAnswerMaxWords, year === 2016 ? undefined : 10)
    assert.equal(unansweredQuestions(map, {}).length, 71)
  })
}

test('source numbering defects and independent writing labels are explicit, not silently invented', () => {
  const map2016 = englishPaperQuestionMap(2016)
  assert.equal(map2016[23].label, '24')
  assert.equal(map2016[24].label, '25')
  assert.match(map2016[24].note, /误印.*24/)
  assert.match(map2016[24].note, /不.*合并/)
  assert.equal(map2016.filter(value => value.kind === 'seven').length, 5)
  assert.match(map2016[55].note, /未印.*字数要求/)
  assert.doesNotMatch(map2016[55].section, /不超过/)
  for (const year of years) {
    const structure = ENGLISH_PAPER_STRUCTURES[year]
    const writing = question(71, year)
    assert.equal(writing.label, '作文')
    if (structure.printedWritingNumber === 71) {
      assert.match(writing.section, /原卷第 71 题/)
      assert.match(writing.note, /编号 71/)
    } else {
      assert.equal(structure.printedWritingNumber, null)
      assert.match(writing.note, /未编号/)
      assert.match(writing.note, /不代表原卷印有/)
    }
  }
  assert.match(question(71, 2020).note, /英文标题与中文提纲.*矛盾/)
})

test('question maps clone option arrays and never mutate other years or source sections', () => {
  const map = englishPaperQuestionMap(2012)
  map[0].options.push('Z')
  map[20].options[0] = 'Z'
  assert.deepEqual(englishPaperQuestionMap(2012)[0].options, letters(4))
  assert.deepEqual(englishPaperQuestionMap(2013)[20].options, letters(7))
  assert.deepEqual(ENGLISH_PAPER_STRUCTURES[2012].sections[0].options, letters(4))
})

test('each verified year upgrades only an unsubmitted old default draft, preserving answers and marks', () => {
  for (const year of years) for (const questionMap of [undefined, [], oldMap()]) {
    const attempt = { answers: { 1: 'B', 56: 'A', 60: 'ten words', 82: { text: 'extra answer' } },
      marks: ['60', '83', '83', '0', '-1', 'not-a-number'], current: 54, questionMap }
    const before = structuredClone(attempt)
    assert.equal(shouldUpgradeLegacyEnglish(paper(year), attempt), true)
    const map = attemptQuestionMap(paper(year), attempt)
    assert.equal(map.length, 73)
    assert.equal(map[55].kind, 'short')
    assert.equal(map[70].kind, 'writing')
    assert.equal(map.find(value => value.number === 82).section, '保留的历史记录')
    assert.equal(map.find(value => value.number === 83).section, '保留的历史记录')
    assert.deepEqual(legacyChoiceNumbersForAttempt(paper(year), attempt), [56])
    assert.deepEqual(attempt, before)
  }
})

test('submitted, server-owned, versioned, or custom maps never undergo automatic legacy upgrade', () => {
  const verifiedMap = englishPaperQuestionMap(2025)
  const cases = [
    { submittedAt: 100, questionMap: oldMap() },
    { serverExamId: 'server-exam', questionMap: oldMap() },
    { paperStructureVersion: 'already-stamped', questionMap: oldMap() },
    { questionMap: verifiedMap },
    { questionMap: [{ number: 1, label: '1(a)', section: '自定义', kind: 'short', verified: false }] },
    { questionMap: oldMap().map((value, index) => index === 0 ? { ...value, options: ['A', 'B'] } : value) },
    { questionMap: oldMap().map((value, index) => index === 0 ? { ...value, section: '自定义章节' } : value) },
    { questionMap: oldMap().map((value, index) => index === 0 ? { ...value, label: '1(a)' } : value) },
    { questionMap: oldMap().slice(0, 59) },
  ]
  assert.equal(shouldUpgradeLegacyEnglish(paper(2025)), false)
  assert.equal(shouldUpgradeLegacyEnglish(paper(2025, 'math'), { questionMap: oldMap() }), false)
  for (const draft of cases) {
    const attempt = { ...draft, answers: { 56: 'A' }, marks: ['84'], legacyChoiceNumbers: [60] }
    const before = structuredClone(attempt)
    assert.equal(shouldUpgradeLegacyEnglish(paper(2025), attempt), false)
    assert.deepEqual(legacyChoiceNumbersForAttempt(paper(2025), attempt), [60])
    const map = attemptQuestionMap(paper(2025), attempt)
    for (const value of draft.questionMap) assert.deepEqual(map.find(item => item.number === value.number), value)
    assert.ok(map.some(value => value.number === 84))
    assert.deepEqual(attempt, before)
  }
  const frozen = attemptQuestionMap(paper(2025), { submittedAt: 100, answers: { 71: '已作答' }, marks: ['85'] })
  assert.equal(frozen.length, 62)
  assert.ok(frozen.every(value => value.kind === 'unverified' && value.verified === false))
  assert.equal(frozen.find(value => value.number === 71).section, '保留的历史记录')
})

test('only newly reclassified raw A-O subjective answers require legacy reconfirmation', () => {
  const draft = { questionMap: oldMap(), legacyChoiceNumbers: [69], answers: {
    25: 'G', 35: 'O', 55: 'D', 56: 'A', 57: { choice: 'B' }, 58: 'I am fine.',
    59: '已作答', 60: 'O', 61: { text: 'A' }, 71: 'I', 82: 'N',
  } }
  const before = structuredClone(draft)
  assert.deepEqual(legacyChoiceNumbersForAttempt(paper(2025), draft), [69, 56, 60, 71])
  assert.deepEqual(draft, before)
  assert.equal(questionResponseAnswered(question(56), draft.answers[56], false, true), false)
  assert.equal(questionResponseAnswered(question(56), 'A'), true, 'an intentional new text answer is not blanket-rejected')
  assert.equal(questionResponseAnswered(question(61), draft.answers[61]), true)
  assert.deepEqual(legacyChoiceNumbersForAttempt(paper(2025), { questionMap: englishPaperQuestionMap(2025), answers: { 56: 'A' } }), [])
})

test('objective answer completion accepts only a selected letter inside that item option range', () => {
  for (const [number, valid, invalid] of [[1, 'D', 'G'], [21, 'G', 'H'], [26, 'O', 'P'], [36, 'D', 'E']]) {
    const value = question(number)
    assert.equal(questionResponseAnswered(value, valid), true)
    assert.equal(questionResponseAnswered(value, { choice: valid }), true)
    assert.equal(questionResponseAnswered(value, invalid), false)
    assert.equal(questionResponseAnswered(value, { choice: invalid }), false)
    assert.equal(questionResponseAnswered(value, { text: valid }), false)
    assert.equal(questionResponseAnswered(value, { hasPhoto: true, hasDrawing: true }, true), false)
    assert.equal(questionResponseAnswered(value, '已作答'), false)
  }
})

test('subjective completion requires actual text, steps, or a formal answer asset; stale choices/flags are not answers', () => {
  for (const number of [56, 61, 66, 71]) {
    const value = { ...question(number), options: letters(4) }
    assert.equal(optionsForQuestion(value), undefined)
    assert.equal(questionResponseAnswered(value, 'My answer.'), true)
    assert.equal(questionResponseAnswered(value, { text: '0' }), true)
    assert.equal(questionResponseAnswered(value, { steps: [' ', 'Reasoning'] }), true)
    for (const response of [undefined, '', ' ', {}, '已作答', { choice: 'A' }, { text: ' ', steps: [''] },
      { hasPhoto: true }, { hasDrawing: true }, { hasQuestionImage: true }, { legacyNote: 'paper done' }]) {
      assert.equal(questionResponseAnswered(value, response), false)
      assert.equal(questionResponseAnswered(value, response, true), true)
    }
    assert.equal(questionResponseAnswered(value, 'A', true, true), true, 'a real formal asset resolves legacy ambiguity')
  }
  const unverified = { number: 82, label: '82', section: '历史', kind: 'unverified' }
  assert.equal(questionResponseAnswered(unverified, '已作答'), true, 'unverified historical semantics remain unchanged')
  assert.equal(questionResponseAnswered(unverified, undefined, true), true)
})

test('unanswered summary combines verified boundaries, legacy ambiguity, and actual formal assets', () => {
  const answers = { 1: 'D', 21: 'G', 26: 'O', 36: 'E', 56: 'A', 57: { hasDrawing: true },
    58: { steps: ['complete'] }, 61: { text: 'Translation.' }, 66: { choice: 'A' }, 71: { hasPhoto: true } }
  const missing = unansweredQuestions(englishPaperQuestionMap(2025), answers, [57, 66, 71], [56])
  assert.equal(missing.length, 63)
  for (const number of [1, 21, 26, 57, 58, 61, 66, 71]) assert.ok(!missing.some(value => value.number === number))
  for (const number of [36, 56, 60, 65, 70]) assert.ok(missing.some(value => value.number === number))
  assert.deepEqual(answers[56], 'A')
})
