import type { Subject } from '../db/types'
import { ENGLISH_PAPER_STRUCTURES } from './englishPaperStructure.ts'

export interface HistoricalPaper {
  id: string
  subject: Subject
  year: number
  title: string
  durationMinutes: number
  totalScore: number
  answerSlots: number
  paperUrl: string
  answerUrl: string
}

export type MathQuestionKind = 'choice' | 'fill' | 'calculation' | 'comprehensive'

export const mathQuestionKind = (number: number): MathQuestionKind => {
  if (number <= 5) return 'choice'
  if (number <= 15) return 'fill'
  if (number <= 23) return 'calculation'
  return 'comprehensive'
}

export const mathQuestionLabel = (number: number) => ({
  choice: '选择题',
  fill: '填空题',
  calculation: '计算题',
  comprehensive: '综合题',
})[mathQuestionKind(number)]

const years = Array.from({ length: 14 }, (_, index) => 2025 - index)
// 高数真题原卷目前只挂了 2020–2025（public/papers/math），其余年份没有可交付的卷面。
const mathYears = [2025, 2024, 2023, 2022, 2021, 2020]

export const HISTORICAL_PAPERS: HistoricalPaper[] = [
  ...years.map((year) => ({
    id: `english-${year}`,
    subject: 'english' as Subject,
    year,
    title: `${year} 年浙江省普通高校专升本《英语》真题`,
    durationMinutes: 150,
    totalScore: 150,
    // English counts come from year-specific PDF checks.
    answerSlots: ENGLISH_PAPER_STRUCTURES[year]?.sections.reduce((count, section) => count + section.to - section.from + 1, 0) ?? 60,
    paperUrl: `/papers/english/paper/${year}.pdf`,
    answerUrl: `/papers/english/answer/${year}.pdf`,
  })),
  ...mathYears.map((year) => ({
    id: `math-${year}`,
    subject: 'math' as Subject,
    year,
    title: `${year} 年浙江省普通高校专升本《高等数学》真题`,
    durationMinutes: 150,
    totalScore: 150,
    // Math papers have 26 answer slots (5 choice, 10 fill, 8 calculation, 3 comprehensive).
    answerSlots: 26,
    paperUrl: `/papers/math/paper/${year}.pdf`,
    answerUrl: `/papers/math/answer/${year}.pdf`,
  })),
]

export const papersBySubject = (subject: Subject) =>
  HISTORICAL_PAPERS.filter((paper) => paper.subject === subject)
