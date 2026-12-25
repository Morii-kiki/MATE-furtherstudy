// Data-only, pinned-source vocabulary preparation. Never runs downloaded code
// or regenerates the existing vocabulary, random questions, seed, or accounts.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { vocabList as legacy } from '../src/data/generated/vocab.ts'

export const SOURCE_COMMIT = 'bc015ed2e24a7abef49fc6dbbb7fe32c1dadaf8b'
export const SOURCE_CSV_GIT_SHA = 'c4ade63ea08cf39d9c3475e96929036d64d94c94'
export const SOURCE_ROOT = `https://raw.githubusercontent.com/skywind3000/ECDICT/${SOURCE_COMMIT}`
const root = path.resolve(import.meta.dirname, '..')
const key = word => word.trim().toLowerCase()
export function parseCsv(text, onRow) {
  let row = [], field = '', quoted = false, closedQuote = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++ }
      else if (quoted) { quoted = false; closedQuote = true }
      else if (!field && !closedQuote) quoted = true
      else throw new Error('Unexpected quote in CSV field')
    } else if (ch === ',' && !quoted) { row.push(field); field = ''; closedQuote = false }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field); if (row.some(value => value !== '')) onRow(row)
      row = []; field = ''; closedQuote = false
    } else {
      if (closedQuote) throw new Error('Unexpected data after closed CSV quote')
      field += ch
    }
  }
  if (quoted) throw new Error('Unclosed CSV quote')
  if (field || row.length) { row.push(field); onRow(row) }
}
export function extractCet6(text) {
  let columns, columnCount = 0, sourceRows = 0, taggedRows = 0
  const entries = new Map(), duplicates = []
  parseCsv(text, row => {
    if (!columns) {
      columns = Object.fromEntries(row.map((value, index) => [value.replace(/^\uFEFF/, ''), index]))
      columnCount = row.length
      if (Object.keys(columns).length !== columnCount) throw new Error('Duplicate CSV columns')
      for (const name of ['word', 'translation', 'phonetic', 'tag']) if (columns[name] === undefined) throw new Error(`Missing CSV column ${name}`)
      return
    }
    sourceRows++
    if (row.length !== columnCount) throw new Error(`CSV column count mismatch at data row ${sourceRows}`)
    if (!(row[columns.tag] || '').split(/\s+/).includes('cet6')) return
    taggedRows++
    const word = (row[columns.word] || '').trim(), meaning = (row[columns.translation] || '').replace(/\\n/g, '\n').trim()
    const phonetics = (row[columns.phonetic] || '').trim()
    if (!word || !meaning || !/[A-Za-z]/.test(word) || /[<>]/.test(word) || [...word].some(char => char.charCodeAt(0) < 32)) throw new Error(`Invalid CET6 word at row ${sourceRows}`)
    const entry = { word, meaning, phonetics }, normalized = key(word)
    if (entries.has(normalized)) { duplicates.push(word); return }
    entries.set(normalized, entry)
  })
  if (!columns || !sourceRows) throw new Error('CSV source is empty or incomplete')
  return { entries: [...entries.values()].sort((a, b) => key(a.word) < key(b.word) ? -1 : key(a.word) > key(b.word) ? 1 : 0), sourceRows, taggedRows, duplicates }
}
async function download(relative, maxBytes) {
  // Same immutable file via the documented raw contents API; no token required.
  const response = await fetch(`https://api.github.com/repos/skywind3000/ECDICT/contents/${relative}?ref=${SOURCE_COMMIT}`, {
    headers: { Accept: 'application/vnd.github.raw+json', 'User-Agent': 'MATE-vocabulary-preparation' }, signal: AbortSignal.timeout(120000),
  })
  if (!response.ok) throw new Error(`${relative}: HTTP ${response.status}`)
  const chunks = [], hash = createHash('sha256'); let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > maxBytes) throw new Error(`${relative}: download size exceeds safe limit`)
    chunks.push(chunk); hash.update(chunk)
  }
  const buffer = Buffer.concat(chunks)
  return { text: buffer.toString('utf8'), sha256: hash.digest('hex'), bytes,
    gitSha: createHash('sha1').update(`blob ${bytes}\0`).update(buffer).digest('hex') }
}
function cachedCsv(filename) {
  const buffer = fs.readFileSync(filename), bytes = buffer.length
  if (bytes > 80 * 1024 * 1024) throw new Error('Cached CSV exceeds safe size')
  return { text: buffer.toString('utf8'), bytes, sha256: createHash('sha256').update(buffer).digest('hex'),
    gitSha: createHash('sha1').update(`blob ${bytes}\0`).update(buffer).digest('hex') }
}
export async function prepare(filename) {
  const [csv, license] = await Promise.all([filename ? cachedCsv(filename) : download('ecdict.csv', 80 * 1024 * 1024), download('LICENSE', 10000)])
  if (csv.gitSha !== SOURCE_CSV_GIT_SHA) throw new Error('CSV identity does not match the pinned repository blob; no output written')
  if (!license.text.startsWith('MIT License')) throw new Error('Pinned source license changed; review before importing')
  const result = extractCet6(csv.text)
  if (result.entries.length < 1000 || result.duplicates.length) throw new Error('Unexpected incomplete or duplicate CET6 source')
  const old = new Set(legacy.map(item => key(item.word)))
  const overlap = result.entries.filter(item => old.has(key(item.word))).length
  const data = {
    source: { repository: 'skywind3000/ECDICT', commit: SOURCE_COMMIT, url: `${SOURCE_ROOT}/ecdict.csv`, license: 'MIT',
      licenseUrl: `${SOURCE_ROOT}/LICENSE`, licenseSha256: license.sha256, csvSha256: csv.sha256, csvGitSha: csv.gitSha, csvBytes: csv.bytes, sourceRows: result.sourceRows,
      selection: 'Exact space-delimited cet6 tag in the pinned full CSV; not a certified official or latest exam syllabus',
      taggedRows: result.taggedRows, uniqueWords: result.entries.length, checkedOn: '2026-10-13',
      legacyWords: legacy.length, overlapWithLegacy: overlap, newWords: result.entries.length - overlap },
    entries: result.entries,
  }
  // Generated data and attribution only: source/code edits use apply_patch.
  const output = path.join(root, 'src/data/generated/cet6.json')
  const runtime = path.join(root, 'src/data/generated/cet6Runtime.json')
  const source = path.join(root, 'src/data/generated/cet6Source.json')
  const notice = path.join(root, 'public/licenses/ECDICT-MIT.txt')
  fs.mkdirSync(path.dirname(notice), { recursive: true })
  fs.writeFileSync(output, JSON.stringify(data, null, 2) + '\n')
  // Avoid shipping 4370 duplicate definitions that the runtime must not use.
  fs.writeFileSync(runtime, JSON.stringify({ source: data.source, words: result.entries.map(item => item.word),
    additions: result.entries.filter(item => !old.has(key(item.word))) }, null, 2) + '\n')
  fs.writeFileSync(source, JSON.stringify(data.source, null, 2) + '\n')
  fs.writeFileSync(notice, license.text)
  console.log(JSON.stringify({ ...data.source, output, runtime, source, notice }))
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.argv[2] !== '--prepare') throw new Error('Explicit --prepare required; writes only CET6 data, source metadata, and license notice')
  await prepare(process.argv[3])
}
