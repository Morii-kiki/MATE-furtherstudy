import type { ExamResult } from '../db/types'
import type { ServerExamHistory } from './examServer'

export function mergeExamEvidence(local: ExamResult[], remote: ServerExamHistory[], date: (ms: number) => string) {
  const ids = new Set(remote.map(item => item.id))
  const examResults = local.filter(row => row.total > 0 && Number.isFinite(row.score) && (!row.attemptId || !ids.has(row.attemptId)))
    .map(row => ({ ...row, source: '自主核分' }))
  let pending = 0
  for (const row of remote) {
    if (!row.submittedAt) continue
    // Older servers only returned a paper ID such as english-2025.
    const subject = row.subject ?? /^(math|english)-\d{4}$/.exec(row.paperId)?.[1]
    const total = row.totalScore ?? 150
    if (!row.report?.complete || row.report.total === null || !Number.isFinite(row.report.total)) { pending++; continue }
    if ((subject !== 'math' && subject !== 'english') || !Number.isFinite(total) || total <= 0) continue
    examResults.push({ attemptId: row.id, title: row.title, subject, score: row.report.total,
      total, source: '服务器阅卷', durationMinutes: Math.round((row.submittedAt - row.startedAt) / 60000),
      date: date(row.submittedAt), createdAt: row.submittedAt })
  }
  return { examResults, pending }
}
