import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import ts from 'typescript'

const root = path.resolve(import.meta.dirname, '..')
const cached = new Map()
function load(file) {
  if (cached.has(file)) return cached.get(file)
  if (file.endsWith('.json')) return JSON.parse(fs.readFileSync(file, 'utf8'))
  const exports = {}
  cached.set(file, exports)
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  vm.runInNewContext(source, { exports, require: name => load(path.resolve(path.dirname(file), name.endsWith('.json') ? name : name + '.ts')) })
  return exports
}
const scores = load(path.join(root, 'src/data/admissionScores2026.ts'))
const old = load(path.join(root, 'src/data/admissionScoresLegacy2026.ts'))
const evidence = load(path.join(root, 'src/data/generated/admissionEvidence2026.json'))
const admissions = load(path.join(root, 'src/data/generated/admissions2026.json'))
const checks = []
const check = (name, run) => { run(); checks.push(name); console.log(`PASS ${name}`) }
const plan = (school, major, category = '理工类', code) => {
  const matches = admissions.plans.filter(p => p.institutionName === school && p.majorName === major && p.category === category && (!code || p.majorCode === code))
  assert.equal(matches.length, 1, `Test identity must be precise: ${school}/${major}/${category}/${code}`)
  return matches[0]
}

check('pre-035 input retained intact and verified coverage is not fabricated', () => {
  assert.equal(old.LEGACY_ADMISSION_SCORES_2026.length, 220)
  assert.equal(scores.ADMISSION_COVERAGE_2026.plans, 559)
  assert.equal(scores.ADMISSION_COVERAGE_2026.verified, 49)
  for (const row of scores.ADMISSION_OBSERVATIONS_2026.filter(item => item.verification === 'verified')) {
    assert.ok(row.planId && row.institutionCode && row.majorCode)
    assert.equal(row.year, 2026); assert.equal(row.batch, 'first_parallel')
    assert.equal(row.applicantGroup, 'ordinary'); assert.equal(row.checkedAt, '2026-10-12')
    assert.ok(Number.isInteger(row.score) && row.score >= scores.CONTROL_LINES_2026[row.category] && row.score <= 300)
    assert.ok(Object.values(evidence.sources).some(source => source.status === 'verified' && source.authority === 'official' && source.url === row.source))
  }
  assert.equal(new Set(scores.ADMISSION_SCORES_2026.map(item => item.planId)).size, scores.ADMISSION_SCORES_2026.length)
})
check('official major codes keep equal-name music courses and campuses separate', () => {
  const main = scores.getAdmissionScore(plan('浙江外国语学院', '音乐学（师范）', '艺术类', '009'))
  const joint = scores.getAdmissionScore(plan('浙江外国语学院', '音乐学（师范）', '艺术类', '011'))
  assert.equal(main.score, 237); assert.equal(joint.score, 234)
  assert.match(joint.campus, /浙江艺术职业学院/)
  assert.equal(scores.getTargetAdmissionScore(main.institution, main.major), undefined)
  assert.equal(scores.getTargetAdmissionScore(main.institution, main.major, joint.planId).score, 234)
})
check('same major across categories cannot share a score or be used as verified target', () => {
  const science = scores.getAdmissionScore(plan('中国计量大学', '知识产权'))
  const economics = scores.getAdmissionScore(plan('中国计量大学', '知识产权', '经管类'))
  assert.equal(science.score, 262); assert.equal(economics.score, 267)
  assert.equal(scores.getTargetAdmissionScore(science.institution, science.major), undefined)
  assert.equal(scores.canUseAdmissionReference(science), false)
  assert.equal(scores.canUseAdmissionReference(economics), false)
})
check('2025 Jinhua values are quarantined, never 2026 references', () => {
  for (const entry of evidence.quarantined) {
    const item = scores.getAdmissionScore(plan(entry.institution, entry.major))
    assert.equal(item.score, null); assert.equal(item.verification, 'quarantined')
    assert.equal(scores.canUseAdmissionReference(item), false)
    assert.match(item.notes, /2025/); assert.match(scores.admissionScoreText(item), /隔离/)
  }
})
check('shared Water campus names fail closed instead of assigning table order or minimum', () => {
  for (const entry of evidence.ambiguousScience) {
    const matches = admissions.plans.filter(p => p.institutionName === entry.institution && p.majorName === entry.major && p.category === '理工类')
    assert.equal(matches.length, 2)
    for (const candidate of matches) {
      const item = scores.getAdmissionScore(candidate)
      assert.equal(item.verification, 'ambiguous'); assert.equal(item.score, null)
      assert.equal(scores.canUseAdmissionReference(item), false)
    }
  }
})
check('unknown, missing and inaccessible sources are not zero or official verification', () => {
  assert.equal(scores.getAdmissionScore({ category: '理工类', institutionCode: '0000', majorCode: '999' }), undefined)
  const missing = scores.getAdmissionScore(plan('温州商学院', '计算机科学与技术'))
  assert.equal(missing.score, null); assert.equal(scores.canUseAdmissionReference(missing), false)
  const unreachable = scores.getAdmissionScore(plan('杭州医学院', '药学'))
  assert.equal(unreachable.verification, 'legacy'); assert.equal(scores.canUseAdmissionReference(unreachable), false)
  assert.doesNotMatch(scores.admissionScoreText(unreachable), /官网核验/)
})
check('solicitation does not inherit first-round minima and special disability score is not generalized', () => {
  const modern = plan('中国计量大学现代科技学院', '质量管理工程')
  assert.equal(scores.getAdmissionScore(modern).score, 182)
  assert.equal(scores.getAdmissionScore(modern, 'solicitation'), undefined)
  assert.ok(!scores.ADMISSION_SCORES_2026.some(item => item.institution === '浙江中医药大学' && item.score === 166))
})
check('community and official observation overlaps keep provenance but use official only as reference', () => {
  const hdu = scores.getAdmissionScore(plan('杭州电子科技大学', '软件工程'))
  assert.equal(hdu.score, 265); assert.equal(scores.canUseAdmissionReference(hdu), true)
  assert.match(scores.admissionScoreText(hdu), /拟录取最低分.*官网核验/)
  assert.ok(scores.ADMISSION_OBSERVATIONS_2026.some(item => item.planId === hdu.planId && item.verification === 'community'))
  assert.equal(scores.getTargetAdmissionScore('杭州电子科技大学', '软件工程', '经管类|0006|002'), undefined)
})

const coverage = Object.keys(scores.CONTROL_LINES_2026).map(category => {
  const rows = admissions.plans.filter(p => p.category === category)
  const verified = rows.filter(p => scores.canUseAdmissionReference(scores.getAdmissionScore(p))).length
  const pending = rows.filter(p => { const row = scores.getAdmissionScore(p); return row?.score != null && !scores.canUseAdmissionReference(row) }).length
  return { category, plans: rows.length, verified, pending, missingOrUnmatched: rows.length - verified - pending }
})
const unbound = scores.ADMISSION_OBSERVATIONS_2026.filter(item => !item.planId).map(({ institution, major, category, score, verification }) => ({ institution, major, category, score, verification }))
assert.equal(unbound.filter(item => item.verification === 'verified').length, 0)
const out = path.join(root, 'design/admissions-035')
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'data-validation.json'), JSON.stringify({ checks, coverage, total: scores.ADMISSION_COVERAGE_2026, observations: scores.ADMISSION_OBSERVATIONS_2026.length, economicsCollected: evidence.economicsGroups.reduce((count, [, rows]) => count + rows.length, 0), unbound, gaps: admissions.plans.filter(p => !scores.canUseAdmissionReference(scores.getAdmissionScore(p))).map(p => ({ planId: scores.admissionPlanId(p), institution: p.institutionName, major: p.majorName, campus: p.notes.match(/在[^。]+就读/)?.[0], status: scores.getAdmissionScore(p)?.verification || 'missing' })) }, null, 2))
console.log(JSON.stringify({ checks: checks.length, coverage, observations: scores.ADMISSION_OBSERVATIONS_2026.length, unbound }))
