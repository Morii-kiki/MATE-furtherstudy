import admissionsRaw from './generated/admissions2026.json'
import evidenceRaw from './generated/admissionEvidence2026.json'
import { ADMISSION_SCORES_2026, type AdmissionVerification } from './admissionScores2026'
import { CONTROL_LINES_2026 } from './admissionScoresLegacy2026'

export interface ScoreLineCategory {
  key: string
  label: string
  subjects: string[]
  available: boolean
}

export const SCORE_LINE_CATEGORIES: readonly ScoreLineCategory[] = [
  { key: '理工类', label: '理工类', subjects: ['高等数学', '英语'], available: true },
  { key: '文史类', label: '文史类', subjects: ['大学语文', '英语'], available: false },
  { key: '经管类', label: '经管类', subjects: ['高等数学', '英语'], available: false },
  { key: '法学类', label: '法学类', subjects: ['大学语文', '英语'], available: false },
  { key: '教育类', label: '教育类', subjects: ['大学语文', '英语'], available: false },
  { key: '艺术类', label: '艺术类', subjects: ['大学语文', '英语'], available: false },
  { key: '农学类', label: '农学类', subjects: ['高等数学', '英语'], available: false },
  { key: '医学类', label: '医学类', subjects: ['高等数学', '英语'], available: false },
]

export const SCIENCE_CONTROL_LINE_2026 = CONTROL_LINES_2026['理工类']

export interface ScienceYearLine {
  year: number
  control: number
  publicLine: number
}

/** 2026 省控线沿用项目内考试院来源；往年数据先按参考小程序整理。 */
export const SCIENCE_RECENT_LINES: readonly ScienceYearLine[] = [
  { year: 2026, control: SCIENCE_CONTROL_LINE_2026, publicLine: 217 },
  { year: 2025, control: 187, publicLine: 222 },
  { year: 2024, control: 171, publicLine: 205 },
  { year: 2023, control: 182, publicLine: 217 },
]

export interface ControlLineYear {
  year: number
  control: number
}

export const SCIENCE_CONTROL_HISTORY: readonly ControlLineYear[] = [
  { year: 2026, control: SCIENCE_CONTROL_LINE_2026 },
  { year: 2025, control: 187 },
  { year: 2024, control: 171 },
  { year: 2023, control: 182 },
  { year: 2022, control: 183 },
  { year: 2021, control: 156 },
  { year: 2020, control: 104 },
  { year: 2019, control: 171 },
  { year: 2018, control: 151 },
  { year: 2017, control: 150 },
]

const admissionPlans = (admissionsRaw as unknown as { plans: Array<{ category: string; generalPlan: number }> }).plans
export const SCIENCE_GENERAL_PLAN_2026 = admissionPlans
  .filter((plan) => plan.category === '理工类')
  .reduce((sum, plan) => sum + plan.generalPlan, 0)

export interface ScienceRankingRow {
  rank: number
  institution: string
  major: string
  score: number
  overLine: number
  verification: AdmissionVerification
  note?: string
}

interface AmbiguousScienceGroup {
  institution: string
  major: string
  scores: number[]
}

const ambiguousGroups = (evidenceRaw as unknown as { ambiguousScience: AmbiguousScienceGroup[] }).ambiguousScience
const scoredRows = ADMISSION_SCORES_2026
  .filter((item) => item.category === '理工类' && item.score !== null)
  .map((item) => ({
    institution: item.institution,
    major: item.major,
    score: item.score as number,
    verification: item.verification,
    note: item.notes,
  }))

// A single reference value can be shown as a major-level ranking row without
// assigning it to one of several same-name plans. Multi-value groups stay out
// of the ranking and remain visible in the volunteer-desk verification UI.
const ambiguousRankingRows = ambiguousGroups
  .filter((group) => group.scores.length === 1)
  .filter((group) => !scoredRows.some((row) => row.institution === group.institution && row.major === group.major))
  .map((group) => ({
    institution: group.institution,
    major: group.major,
    score: group.scores[0],
    verification: 'ambiguous' as const,
    note: '同名专业有多个招生计划，当前分数为汇总参考值，具体计划待院校官方区分。',
  }))

const sortedRows = [...scoredRows, ...ambiguousRankingRows].sort((a, b) => b.score - a.score)

export const SCIENCE_RANKING_2026: readonly ScienceRankingRow[] = sortedRows.map((row, index) => ({
  ...row,
  rank: index + 1,
  overLine: row.score - SCIENCE_CONTROL_LINE_2026,
}))

export const SCIENCE_RANKING_2026_TOTAL = SCIENCE_RANKING_2026.length
export const SCIENCE_AMBIGUOUS_GROUP_COUNT = ambiguousGroups.length
