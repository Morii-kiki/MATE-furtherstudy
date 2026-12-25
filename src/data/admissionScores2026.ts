import admissions from './generated/admissions2026.json'
import evidenceRaw from './generated/admissionEvidence2026.json'
import { LEGACY_ADMISSION_SCORES_2026, CONTROL_LINES_2026, CONTROL_LINE_SOURCE } from './admissionScoresLegacy2026'

export { CONTROL_LINES_2026, CONTROL_LINE_SOURCE }
export const ADMISSION_CHECKED_AT = evidenceRaw.checkedAt
export type AdmissionVerification = 'verified' | 'community' | 'legacy' | 'ambiguous' | 'quarantined' | 'missing'
export interface AdmissionScore {
  year: number
  institution: string
  major: string
  category: string
  institutionCode?: string
  majorCode?: string
  planId?: string
  score: number | null
  kind: string
  batch: 'first_parallel' | 'unspecified'
  applicantGroup: 'ordinary'
  verification: AdmissionVerification
  source?: string
  sourceLabel: string
  publishedAt: string
  checkedAt: string
  notes?: string
  campus?: string
}
interface EvidenceSource {
  authority: string; url: string; publisher: string; publishedAt: string; status: string; notes?: string
}
export const ADMISSION_SOURCES: Record<string, EvidenceSource> = evidenceRaw.sources
export interface AdmissionPlanIdentity {
  category: string; institutionCode: string; majorCode: string
}
export const admissionPlanId = (plan: AdmissionPlanIdentity) => `${plan.category}|${plan.institutionCode}|${plan.majorCode}`

function record(institution: string, major: string, category: string, score: number | null,
  verification: AdmissionVerification, sourceId?: string, majorCode?: string, notes?: string,
  metric = 'unspecified'): AdmissionScore {
  const plans = admissions.plans.filter(plan => plan.institutionName === institution && plan.majorName === major
    && plan.category === category && (!majorCode || plan.majorCode === majorCode))
  // A shared name is not an identity. Unbound observations stay out of per-plan references.
  const plan = plans.length === 1 ? plans[0] : undefined
  const source = sourceId ? ADMISSION_SOURCES[sourceId] : undefined
  const first = verification === 'verified'
  return {
    year: 2026, institution, major, category, score, verification,
    institutionCode: plan?.institutionCode, majorCode: plan?.majorCode, planId: plan && admissionPlanId(plan),
    applicantGroup: 'ordinary', batch: first ? 'first_parallel' : 'unspecified',
    kind: metric === 'filing_min' ? '首轮投档最低分' : metric === 'provisional_admission_min' ? '首轮拟录取最低分' : '汇总参考分（口径未明）',
    source: source?.url, sourceLabel: source?.publisher || '旧版用户汇总图（原始出处未核实）',
    publishedAt: source?.publishedAt || '2026-08', checkedAt: ADMISSION_CHECKED_AT,
    notes, campus: plan?.notes.match(/在[^。]+就读/)?.[0],
  }
}

const observations: AdmissionScore[] = []
for (const group of evidenceRaw.officialGroups) {
  for (const row of group.rows) {
    const [code, category, major, score] = row
    observations.push(record(group.institution, String(major), String(category), Number(score), 'verified', group.sourceId, String(code), undefined, group.metric))
  }
}
for (const old of LEGACY_ADMISSION_SCORES_2026) {
  if (old.institution === '浙大宁波理工学院') continue
  if (old.institution === '金华职业技术大学') continue
  const absent = old.institution === '同济大学浙江学院' || (old.institution === '浙江科技大学' && old.major === '自动化')
  const sourceId = old.institution === '杭州医学院' ? 'hmc-legacy' : absent ? undefined : 'xhs-science'
  observations.push(record(old.institution, old.major, old.category, old.score,
    sourceId === 'xhs-science' ? 'community' : 'legacy', sourceId, undefined,
    old.institution === '杭州医学院' ? '旧官网录入；本次正文无法访问，不能标为本次核验。'
      : absent ? '本次小红书长表未提供该分数，旧值尚无可复核的2026官方依据。' : '小红书长表重新核对一致，仍需院校官方验证批次与分数口径。'))
}
for (const [institution, major, score] of evidenceRaw.scienceSupplement) {
  observations.push(record(String(institution), String(major), '理工类', Number(score), 'community', 'xhs-science'))
}
for (const group of evidenceRaw.economicsGroups) {
  const [institution, rows] = group as [string, Array<[string, number]>]
  for (const [major, score] of rows) observations.push(record(institution, major, '经管类', score, 'community', 'xhs-economics'))
}
for (const group of evidenceRaw.ambiguousScience) {
  for (const plan of admissions.plans.filter(plan => plan.institutionName === group.institution && plan.majorName === group.major && plan.category === '理工类')) {
    observations.push(record(group.institution, group.major, plan.category, null, 'ambiguous', 'xhs-science', plan.majorCode,
      `汇总图有 ${group.scores.join(' / ')} 分参考记录，但未标专业代码和就读点；不得按顺序或最低值猜配。`))
  }
}
for (const group of evidenceRaw.scienceMissingGroups) {
  const [institution, majors] = group as [string, string[]]
  for (const major of majors) observations.push(record(institution, major, '理工类', null, 'missing', 'xhs-science', undefined, '本次汇总图为“-”，不代表零分或省控线。'))
}
for (const item of evidenceRaw.quarantined) {
  observations.push(record(item.institution, item.major, '理工类', null, 'quarantined', item.sourceId, undefined,
    `旧 ${item.legacyScore} 分在官方原表可核实为 ${item.verifiedHistoricalYear} 年；2026 年数值暂缺，已隔离旧年份标注。`))
}
// Keep raw observations available for audit, including overlaps and unbound names.
export const ADMISSION_OBSERVATIONS_2026 = observations
const rank: Record<AdmissionVerification, number> = { verified: 0, community: 1, legacy: 2, ambiguous: 3, quarantined: 4, missing: 5 }
const byPlan = new Map<string, AdmissionScore>()
for (const item of observations) {
  if (!item.planId) continue
  const prior = byPlan.get(item.planId)
  if (!prior || rank[item.verification] < rank[prior.verification]) byPlan.set(item.planId, item)
}
export const ADMISSION_SCORES_2026 = [...byPlan.values()]

export function getAdmissionScore(plan: AdmissionPlanIdentity, batch: 'first_parallel' | 'solicitation' = 'first_parallel') {
  // No first-round score is repurposed as a solicitation/final admission score.
  return batch === 'solicitation' ? undefined : byPlan.get(admissionPlanId(plan))
}
export function getTargetAdmissionScore(institution: string, major: string, planId?: string) {
  const plans = admissions.plans.filter(plan => plan.institutionName === institution && plan.majorName === major)
  const plan = planId ? plans.find(plan => admissionPlanId(plan) === planId) : plans.length === 1 ? plans[0] : undefined
  return plan ? getAdmissionScore(plan) : undefined
}
export const canUseAdmissionReference = (score?: AdmissionScore): score is AdmissionScore & { score: number } =>
  Boolean(score && score.year === 2026 && score.applicantGroup === 'ordinary' && score.batch === 'first_parallel'
    && score.verification === 'verified' && score.planId && score.score !== null)

export function admissionScoreText(item?: AdmissionScore) {
  if (!item) return '2026 院校线暂缺'
  if (item.verification === 'quarantined') return '2026 院校线暂缺 · 旧年份数据已隔离'
  if (item.verification === 'ambiguous') return '2026 同名专业分数待匹配 · 请核对就读点'
  if (item.score === null) return '2026 汇总未提供分数 · 待补官方数据'
  const status = item.verification === 'verified' ? '官网核验'
    : item.verification === 'community' ? '小红书待核验 · 批次未明' : '旧记录待核验'
  return `${item.year} ${item.kind} ${item.score} 分 · ${status}`
}
export const ADMISSION_COVERAGE_2026 = {
  plans: admissions.plans.length,
  verified: ADMISSION_SCORES_2026.filter(canUseAdmissionReference).length,
  pending: ADMISSION_SCORES_2026.filter(item => item.score !== null && !canUseAdmissionReference(item)).length,
  checkedAt: ADMISSION_CHECKED_AT,
}
