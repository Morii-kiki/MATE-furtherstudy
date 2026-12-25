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

export const HISTORICAL_PAPERS: HistoricalPaper[] = (['english', 'math'] as Subject[])
  .flatMap((subject) => years.map((year) => ({
    id: `${subject}-${year}`,
    subject,
    year,
    title: `${year} 年浙江省普通高校专升本《${subject === 'english' ? '英语' : '高等数学'}》真题`,
    durationMinutes: 150,
    totalScore: 150,
    // English counts come from year-specific PDF checks; older Math slots remain unverified.
    answerSlots: subject === 'english' ? ENGLISH_PAPER_STRUCTURES[year]?.sections.reduce((count, section) => count + section.to - section.from + 1, 0) ?? 60 : 26,
    paperUrl: `/papers/${subject}/paper/${year}.pdf`,
    answerUrl: `/papers/${subject}/answer/${year}.pdf`,
  })))

export const papersBySubject = (subject: Subject) =>
  HISTORICAL_PAPERS.filter((paper) => paper.subject === subject)
