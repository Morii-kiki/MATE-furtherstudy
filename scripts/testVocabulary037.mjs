import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import cet6 from '../src/data/generated/cet6.json' with { type: 'json' }
import runtimeCet6 from '../src/data/generated/cet6Runtime.json' with { type: 'json' }
import sourceMetadata from '../src/data/generated/cet6Source.json' with { type: 'json' }
import { vocabList as legacyVocabList } from '../src/data/generated/vocab.ts'
import {
  CET6_SOURCE, VOCABULARY_SCOPES, vocabInScope, vocabList, vocabScopeFor, vocabScopes,
} from '../src/data/vocabulary.ts'
import {
  extractCet6, parseCsv, SOURCE_COMMIT, SOURCE_CSV_GIT_SHA, SOURCE_ROOT,
} from './prepareCet6Vocabulary037.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const normalize = value => value.trim().toLowerCase()
const hash = relative => createHash('sha256').update(readFileSync(root + relative)).digest('hex')
const legacyByWord = new Map(legacyVocabList.map(item => [normalize(item.word), item]))
const mergedByWord = new Map(vocabList.map(item => [normalize(item.word), item]))
const sourceByWord = new Map(cet6.entries.map(item => [normalize(item.word), item]))
const source = cet6.source
const overlap = cet6.entries.filter(item => legacyByWord.has(normalize(item.word)))
const additions = cet6.entries.filter(item => !legacyByWord.has(normalize(item.word)))
const scopeCounts = Object.fromEntries(VOCABULARY_SCOPES.map(item => [item.value, item.count]))
const csvHeader = 'word,translation,phonetic,tag\r\n'
const cachedCsvPath = root + 'scripts/raw/ecdict-037/ecdict-bc015ed.csv'
const csvSha256 = '1a6947e04785db63613a92e14903cdae7954f7e84860b10e68e5c7cbb3f9c3cf'
const csvGitSha = 'c4ade63ea08cf39d9c3475e96929036d64d94c94'
const licenseSha256 = 'f8552dd246f61a4e064569eae6194a01c6b3d63b03bf27c6ca863593c549ed0f'

test('CET6 source is pinned, openly licensed, and explicitly not an official current syllabus', () => {
  assert.equal(SOURCE_COMMIT, 'bc015ed2e24a7abef49fc6dbbb7fe32c1dadaf8b')
  assert.equal(source.repository, 'skywind3000/ECDICT')
  assert.equal(source.commit, SOURCE_COMMIT)
  assert.equal(source.url, `${SOURCE_ROOT}/ecdict.csv`)
  assert.equal(source.license, 'MIT')
  assert.equal(source.licenseUrl, `${SOURCE_ROOT}/LICENSE`)
  assert.equal(source.checkedOn, '2026-10-13')
  assert.match(source.selection, /exact.*cet6/i)
  assert.match(source.selection, /not.*official.*latest.*syllabus/i)
  assert.equal(source.csvSha256, csvSha256)
  assert.equal(source.csvGitSha, csvGitSha)
  assert.equal(SOURCE_CSV_GIT_SHA, csvGitSha)
  assert.equal(source.csvBytes, 65933428)
  assert.equal(source.sourceRows, 770611)
  assert.deepEqual(CET6_SOURCE, source)
  assert.deepEqual(sourceMetadata, source)
})

test('distributed license notice matches the recorded SHA256 and retains attribution', () => {
  const notice = readFileSync(root + 'public/licenses/ECDICT-MIT.txt', 'utf8')
  assert.ok(notice.startsWith('MIT License'))
  assert.match(notice, /Copyright/)
  assert.match(notice, /Permission is hereby granted/)
  assert.equal(source.licenseSha256, licenseSha256)
  assert.equal(hash('public/licenses/ECDICT-MIT.txt'), source.licenseSha256)
})

test('legacy vocabulary, generated random questions, and server question seed remain byte-identical', () => {
  assert.equal(hash('src/data/generated/vocab.ts'), 'fd462c789153fd30f0264848d36e9a7535522ffd47568fc6afe04d5e65fab551')
  assert.equal(hash('src/data/generated/english.ts'), '09b3a6fb5e1ab7b20a1dfa3e565cb6038f88a314d9f4fa220a5b27b509e6e2bf')
  assert.equal(hash('server/question-seed.json'), 'd36bf6445feb9bc4c911ca1e15123a24f80d3a8a716b63e34d589c0cbf4a2093')
  assert.equal(legacyVocabList.length, 6063)
})

test('CET6 metadata describes a complete de-duplicated tagged subset, not only its additions', () => {
  assert.equal(cet6.entries.length, 5407)
  assert.equal(source.uniqueWords, cet6.entries.length)
  assert.equal(source.taggedRows, cet6.entries.length)
  assert.equal(source.legacyWords, 6063)
  assert.equal(source.overlapWithLegacy, overlap.length)
  assert.equal(source.newWords, additions.length)
  assert.equal(source.overlapWithLegacy, 4370)
  assert.equal(source.newWords, 1037)
  assert.equal(source.overlapWithLegacy + source.newWords, source.uniqueWords)
  assert.equal(sourceByWord.size, cet6.entries.length)
  assert.ok(overlap.length > 0)
  assert.ok(additions.length > 0)
})

test('compact browser runtime matches the complete source membership and new definitions exactly', () => {
  assert.deepEqual(runtimeCet6.source, source)
  assert.equal(runtimeCet6.words.length, 5407)
  assert.equal(new Set(runtimeCet6.words.map(normalize)).size, 5407)
  assert.equal(runtimeCet6.additions.length, 1037)
  assert.equal(new Set(runtimeCet6.additions.map(item => normalize(item.word))).size, 1037)
  for (let index = 0; index < cet6.entries.length; index++) {
    assert.equal(runtimeCet6.words[index], cet6.entries[index].word, `runtime membership mismatch at ${index}`)
  }
  for (let index = 0; index < additions.length; index++) {
    assert.deepEqual(runtimeCet6.additions[index], additions[index], `runtime definition mismatch at ${index}`)
    assert.equal(legacyByWord.has(normalize(runtimeCet6.additions[index].word)), false)
  }
  assert.ok(readFileSync(root + 'src/data/generated/cet6Runtime.json').length < readFileSync(root + 'src/data/generated/cet6.json').length)
})

test('optional local CSV cache matches the immutable Git blob and reproduces all selected source words', {
  skip: !existsSync(cachedCsvPath) && 'source cache is optional; this test never downloads data',
}, () => {
  const buffer = readFileSync(cachedCsvPath)
  assert.equal(buffer.length, 65933428)
  assert.equal(createHash('sha256').update(buffer).digest('hex'), csvSha256)
  assert.equal(createHash('sha1').update(`blob ${buffer.length}\0`).update(buffer).digest('hex'), csvGitSha)
  const parsed = extractCet6(buffer.toString('utf8'))
  assert.equal(parsed.sourceRows, 770611)
  assert.equal(parsed.taggedRows, 5407)
  assert.deepEqual(parsed.duplicates, [])
  assert.equal(parsed.entries.length, cet6.entries.length)
  for (let index = 0; index < parsed.entries.length; index++) {
    assert.deepEqual(parsed.entries[index], cet6.entries[index], `source definition mismatch at ${index}`)
  }
})

test('merged vocabulary has one canonical entry per word and exact union size', () => {
  assert.equal(mergedByWord.size, vocabList.length)
  assert.equal(vocabList.length, 7100)
  assert.equal(vocabList.length, 6063 + additions.length)
  assert.equal(vocabList.length, 6063 + cet6.entries.length - overlap.length)
  assert.notEqual(vocabList.length, 6063 + cet6.entries.length)
  for (const item of vocabList) {
    assert.ok(item.word && item.meaning)
    assert.equal(item.word, item.word.trim())
    assert.ok(Array.isArray(item.scopes) && item.scopes.length > 0)
    assert.equal(new Set(item.scopes).size, item.scopes.length)
    assert.ok(item.scopes.every(scope => ['cet4', 'cet6', 'kaoyan'].includes(scope)))
  }
})

test('all 6063 original word keys, meanings, examples, phonetics, and primary tags stay intact', () => {
  for (const old of legacyVocabList) {
    const merged = mergedByWord.get(normalize(old.word))
    assert.ok(merged, `missing legacy word ${old.word}`)
    const { scopes, ...payload } = merged
    assert.deepEqual(payload, old, `changed legacy payload ${old.word}`)
    assert.equal(scopes[0], old.tag === '四级词汇' ? 'cet4' : 'kaoyan')
    assert.equal(vocabInScope(merged, 'cet6'), sourceByWord.has(normalize(old.word)))
  }
})

test('every source word, including overlaps, is available in the CET6 learning and dictation scope', () => {
  const members = vocabList.filter(item => vocabInScope(item, 'cet6'))
  assert.equal(members.length, cet6.entries.length)
  assert.deepEqual(
    members.map(item => normalize(item.word)).sort(),
    cet6.entries.map(item => normalize(item.word)).sort(),
  )
  for (const sourceItem of overlap) {
    const item = mergedByWord.get(normalize(sourceItem.word))
    assert.ok(vocabScopes(item).includes('cet6'))
    assert.notEqual(item.tag, '六级词汇', 'overlap must not be relabelled or duplicated')
  }
})

test('new entries retain source definitions and phonetics without invented example sentences', () => {
  for (const sourceItem of additions) {
    const item = mergedByWord.get(normalize(sourceItem.word))
    assert.deepEqual(item, {
      word: sourceItem.word,
      meaning: sourceItem.meaning,
      phonetics: sourceItem.phonetics,
      exampleEn: '', exampleCn: '', tag: '六级词汇', scopes: ['cet6'],
    })
    assert.ok(item.meaning.trim())
    assert.equal(typeof item.phonetics, 'string')
    assert.ok(!/[<>]/.test(item.word) && [...item.word].every(char => char.charCodeAt(0) >= 32))
  }
})

test('four-level scope counts preserve original groups and count all as the union', () => {
  assert.deepEqual(VOCABULARY_SCOPES.map(item => item.value), ['cet4', 'cet6', 'kaoyan', 'all'])
  assert.equal(scopeCounts.cet4, 4544)
  assert.equal(scopeCounts.kaoyan, 1519)
  assert.equal(scopeCounts.cet6, source.uniqueWords)
  assert.equal(scopeCounts.all, vocabList.length)
  assert.equal(scopeCounts.cet4 + scopeCounts.kaoyan + scopeCounts.cet6 - overlap.length, scopeCounts.all)
  assert.ok(scopeCounts.all < scopeCounts.cet4 + scopeCounts.kaoyan + scopeCounts.cet6)
  for (const scope of VOCABULARY_SCOPES) {
    assert.equal(scope.count, vocabList.filter(item => vocabInScope(item, scope.value)).length)
  }
})

test('scope helpers prefer the active CET6 scope for links even on overlapping legacy words', () => {
  const overlapping = mergedByWord.get(normalize(overlap[0].word))
  const added = mergedByWord.get(normalize(additions[0].word))
  assert.equal(vocabScopeFor(overlapping, 'cet6'), 'cet6')
  assert.equal(`/dictation?scope=${vocabScopeFor(overlapping, 'cet6')}`, '/dictation?scope=cet6')
  assert.equal(vocabScopeFor(overlapping), overlapping.scopes[0])
  assert.equal(vocabScopeFor(overlapping, 'all'), overlapping.scopes[0])
  assert.equal(vocabScopeFor(added), 'cet6')
  assert.equal(vocabScopeFor(added, 'cet4'), 'cet6')
  assert.equal(vocabInScope(added, 'all'), true)
  assert.equal(vocabInScope(added, 'cet4'), false)
  assert.equal(vocabInScope(added, 'kaoyan'), false)
})

test('CSV parser handles quoted commas, escaped quotes, CRLF, and multiline translations', () => {
  const rows = []
  parseCsv('word,translation,phonetic,tag\r\nalpha,"meaning, with ""quotes""",abc,cet6\r\nbeta,"line one\nline two",def,cet6\r\n', row => rows.push(row))
  assert.deepEqual(rows, [
    ['word', 'translation', 'phonetic', 'tag'],
    ['alpha', 'meaning, with "quotes"', 'abc', 'cet6'],
    ['beta', 'line one\nline two', 'def', 'cet6'],
  ])
})

test('CSV extraction accepts a BOM header and preserves translations while decoding literal newlines', () => {
  const result = extractCet6('\uFEFF' + csvHeader + 'alpha,"n. first, primary\\nn. beginning",alfa,"cet4 cet6"\r\n')
  assert.equal(result.sourceRows, 1)
  assert.equal(result.taggedRows, 1)
  assert.deepEqual(result.entries, [{ word: 'alpha', meaning: 'n. first, primary\nn. beginning', phonetics: 'alfa' }])
})

test('CET6 tag selection is an exact token, not a substring or uppercase guess', () => {
  const rows = [
    'first,one,f,cet6',
    'second,two,s,"cet4\tcet6"',
    'wrongprefix,no,w,xcet6',
    'wrongsuffix,no,w,cet60',
    'wrongmixed,no,w,cet6_extra',
    'wrongcase,no,w,CET6',
    'other,no,w,cet4',
  ]
  const result = extractCet6(csvHeader + rows.join('\r\n'))
  assert.equal(result.sourceRows, 7)
  assert.equal(result.taggedRows, 2)
  assert.deepEqual(result.entries.map(item => item.word), ['first', 'second'])
})

test('case-insensitive duplicate source words are reported rather than silently counted twice', () => {
  const result = extractCet6(csvHeader + 'Alpha,first,a,cet6\r\nalpha,second,b,cet6\r\n')
  assert.equal(result.taggedRows, 2)
  assert.deepEqual(result.entries, [{ word: 'Alpha', meaning: 'first', phonetics: 'a' }])
  assert.deepEqual(result.duplicates, ['alpha'])
})

test('CSV parser refuses truncated quotes and unexpected quotes inside unquoted fields', () => {
  assert.throws(() => parseCsv('a,"unfinished', () => {}), /quote/i)
  assert.throws(() => parseCsv('a,b"invalid,c', () => {}), /quote/i)
  assert.throws(() => parseCsv('a,"closed"junk,c', () => {}), /quote|CSV|field/i)
})

test('CSV extraction refuses empty data, header-only data, missing columns, and mismatched row widths', () => {
  assert.throws(() => extractCet6(''), /CSV|header|data|row/i)
  assert.throws(() => extractCet6(csvHeader), /CSV|data|row/i)
  assert.throws(() => extractCet6('word,tag\r\nalpha,cet6'), /column/i)
  assert.throws(() => extractCet6(csvHeader + 'alpha,first,cet6'), /CSV|column|row/i)
  assert.throws(() => extractCet6(csvHeader + 'alpha,first,a,cet6,extra'), /CSV|column|row/i)
})

test('CSV extraction refuses blank meanings and invalid CET6 word keys', () => {
  assert.throws(() => extractCet6(csvHeader + 'alpha,,a,cet6'), /Invalid CET6 word/i)
  assert.throws(() => extractCet6(csvHeader + ',first,a,cet6'), /Invalid CET6 word/i)
  assert.throws(() => extractCet6(csvHeader + '<alpha>,first,a,cet6'), /Invalid CET6 word/i)
})
