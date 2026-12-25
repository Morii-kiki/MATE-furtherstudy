import type { WrongQuestion, WrongReviewRating } from '../db/types'

// Only unambiguous option keys can be scored. Never compare free text to a
// reference translation or a single expression as if it were a unique key.
export function reviewMatch(question: Pick<WrongQuestion, 'options' | 'answer'>, choice: string) {
  const key = question.answer?.trim().toUpperCase()
  if (!question.options?.length || !/^[A-Z]$/.test(key) || key.charCodeAt(0) - 65 >= question.options.length) return undefined
  return choice.trim().toUpperCase() === key
}

export function reviewRating(match: boolean | undefined, requested: WrongReviewRating): WrongReviewRating {
  return match === false ? 'again' : requested
}

export const reviewRate = (rows: { responseMatched?: boolean }[]) => {
  const checked = rows.filter(row => typeof row.responseMatched === 'boolean')
  const right = checked.filter(row => row.responseMatched).length
  return { right, total: checked.length, label: checked.length ? Math.round(right / checked.length * 100) + '%' : '—' }
}
