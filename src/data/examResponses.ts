import type { GradeResult } from '../utils/grade'
import { mathQuestionKind } from './papers.ts'

export interface MathResponse {
  choice?: string
  text?: string
  hasPhoto?: boolean
  hasDrawing?: boolean
  hasQuestionImage?: boolean
  grade?: GradeResult
  steps?: string[]
  legacyNote?: string
}

export const mathResponseAnswered = (number: number, response?: MathResponse) => {
  const kind = mathQuestionKind(number)
  if (kind === 'choice') return Boolean(response?.choice)
  if (kind === 'fill') return Boolean(response?.text?.trim() || response?.hasPhoto)
  return Boolean(response?.text?.trim() || response?.steps?.some(step => step.trim()) || response?.hasPhoto || response?.hasDrawing)
}

export type ExamQuestionKind = 'unverified' | 'choice' | 'seven' | 'word-bank' | 'cloze' | 'translation' | 'writing' | 'short' | 'fill' | 'calculation' | 'comprehensive' | 'reading' | 'practical' | 'essay'
export interface ExamQuestionSpec {
  number: number
  label: string
  section: string
  kind: ExamQuestionKind
  options?: string[]
  verified?: boolean
  maxWords?: number
  suggestedWords?: number
  note?: string
}
export type ExamResponse = string | MathResponse
export const QUESTION_KIND_LABELS: Record<ExamQuestionKind, string> = {
  unverified: '待确认题型', choice: '选择题', seven: '七选五', 'word-bank': '选词填空', cloze: '完形填空',
  translation: '翻译', writing: '写作', short: '简答 / 文本', fill: '填空题', calculation: '计算题', comprehensive: '综合题',
  reading: '阅读分析题', practical: '应用文写作', essay: '作文',
}
export const examResponse = (value?: ExamResponse, kind?: ExamQuestionKind): MathResponse => {
  if (typeof value !== 'string') return value || {}
  if (value === '已作答') return { legacyNote: '旧版记录：已在纸上作答（没有电子答案）' }
  if (/^[A-O]$/.test(value) && (!kind || ['unverified', 'choice', 'seven', 'word-bank', 'cloze'].includes(kind))) return { choice: value }
  return { text: value }
}
export const responseAnswered = (value?: ExamResponse) => {
  const response = examResponse(value)
  return Boolean(response.choice || response.text?.trim() || response.steps?.some(step => step.trim()) || response.hasPhoto || response.hasDrawing || response.legacyNote)
}
export const countEnglishWords = (value: string) => (value.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) || []).length
export const responseText = (value?: ExamResponse, kind?: ExamQuestionKind) => {
  const response = examResponse(value, kind)
  return [response.text, ...(response.steps || []).map((step, index) => step.trim() ? `步骤 ${index + 1}: ${step}` : '')].filter(Boolean).join('\n')
}
