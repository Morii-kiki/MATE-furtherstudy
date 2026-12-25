import { DATA_TABLES, normalizeSnapshot, type SnapshotData } from '../db/snapshot'
export const downloadBackup = (data: unknown, name = 'mate-account-backup') => {
  // Older recovery copies may predate lesson tables; exported v7 files must
  // still contain the complete current table set.
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('无法导出无效的存档数据')
  const source = data as Record<string, unknown>
  const unexpected = Object.keys(source).filter(key => !(DATA_TABLES as readonly string[]).includes(key))
  if (unexpected.length) throw new Error(`存档包含未知数据表：${unexpected[0]}，已停止导出以防遗漏`)
  for (const [key, rows] of Object.entries(source)) if (!Array.isArray(rows)) throw new Error(`${key} 不是有效数据表`)
  const complete = normalizeSnapshot(source)
  const url = URL.createObjectURL(new Blob([JSON.stringify({ schemaVersion: 7, exportedAt: new Date().toISOString(), data: complete })], { type: 'application/json' }))
  const link = document.createElement('a'); link.href = url; link.download = `${name}-${Date.now()}.json`; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export const validateBackup = (input: unknown): SnapshotData => {
  if (!input || typeof input !== 'object') throw new Error('备份格式无效')
  const envelope = input as { schemaVersion?: number; data?: Record<string, unknown> }
  const schemaVersion = Number(envelope.schemaVersion)
  if (![5, 6, 7].includes(schemaVersion) || !envelope.data) throw new Error('仅支持完整的 v5/v6/v7 备份，不接受不明格式合并')
  const data = envelope.data
  for (const key of Object.keys(data)) if (!(DATA_TABLES as readonly string[]).includes(key)) throw new Error(`未知数据表：${key}`)
  const requiredTables = schemaVersion === 5 ? DATA_TABLES.slice(0, 9) : schemaVersion === 6 ? DATA_TABLES.slice(0, 13) : DATA_TABLES
  for (const key of requiredTables) if (!Array.isArray(data[key])) throw new Error(`缺少完整数据表 ${key}，已拒绝恢复以保护关联记录`)
  for (const key of Object.keys(data)) if (!Array.isArray(data[key])) throw new Error(`${key} 不是有效数据表`)
  const normalized = normalizeSnapshot(data)
  const required: Record<string, Record<string, string>> = {
    checkins: { date: 'string', createdAt: 'number' }, tasks: { date: 'string', subject: 'string', title: 'string', status: 'string', duration: 'number' },
    sessions: { date: 'string', subject: 'string', minutes: 'number' }, wrongQuestions: { subject: 'string', question: 'string', answer: 'string', wrongCount: 'number', correctCount: 'number', reviewCount: 'number', nextReviewAt: 'number' },
    wrongReviews: { wrongQuestionId: 'number', subject: 'string', rating: 'string', reviewedAt: 'number' }, examResults: { subject: 'string', title: 'string', score: 'number', total: 'number' },
    scoreRecords: { subject: 'string', score: 'number', date: 'string' }, achievements: { unlockedAt: 'number' }, settings: { value: 'string' },
    examAssets: { attemptId: 'string', dataUrl: 'string', mime: 'string', questionNo: 'number' }, aiConversations: { title: 'string', subject: 'string', channel: 'string', updatedAt: 'number' },
    aiMessages: { conversationId: 'string', role: 'string', text: 'string', status: 'string', createdAt: 'number' }, examAttempts: { paperId: 'string', startedAt: 'number', endsAt: 'number', answers: 'object' },
    lessonProgress: { lessonId: 'string', contentVersion: 'string', subject: 'string', status: 'string', completedExerciseIds: 'object', reviewStage: 'number', updatedAt: 'number' },
    lessonAttempts: { id: 'string', lessonId: 'string', contentVersion: 'string', exerciseId: 'string', kind: 'string', response: 'string', createdAt: 'number' },
  }
  for (const [table, rows] of Object.entries(normalized)) {
    const key = table === 'checkins' ? 'date' : ['settings', 'achievements'].includes(table) ? 'key' : table === 'lessonProgress' ? 'lessonId' : 'id'
    const ids = new Set()
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row) || !['string', 'number'].includes(typeof row[key]) || ids.has(row[key])) throw new Error(`${table} 存在非法或重复主键`)
      ids.add(row[key])
      for (const [field, type] of Object.entries(required[table])) if (typeof row[field] !== type || (type === 'number' && !Number.isFinite(row[field]))) throw new Error(`${table}.${field} 类型无效`)
      if (row.options && (!Array.isArray(row.options) || row.options.some(item => typeof item !== 'string'))) throw new Error('题目选项格式无效')
      if (table === 'examAttempts' && (!row.answers || Array.isArray(row.answers) || !Array.isArray(row.marks))) throw new Error('答卷内容格式无效')
      if (table === 'lessonProgress' && (
        !row.contentVersion ||
        !['english', 'math'].includes(String(row.subject)) ||
        !['in-progress', 'awaiting-review', 'needs-practice', 'mastered'].includes(String(row.status)) ||
        !Array.isArray(row.completedExerciseIds) || row.completedExerciseIds.some(item => typeof item !== 'string') ||
        (row.independentRound !== undefined && (!Number.isInteger(row.independentRound) || Number(row.independentRound) < 1)) ||
        !Number.isInteger(row.reviewStage) || Number(row.reviewStage) < 0 || Number(row.reviewStage) > 3 ||
        ['nextReviewAt', 'independentPassedAt', 'completedAt'].some(field => row[field] !== undefined && (typeof row[field] !== 'number' || !Number.isFinite(row[field])))
      )) throw new Error('课程进度格式无效')
      if (table === 'lessonAttempts' && (
        !row.contentVersion ||
        !['checkpoint', 'practice', 'independent', 'review'].includes(String(row.kind)) ||
        !(row.isCorrect === null || typeof row.isCorrect === 'boolean') ||
        (row.round !== undefined && (!Number.isInteger(row.round) || Number(row.round) < 1)) ||
        (row.reviewStage !== undefined && (!Number.isInteger(row.reviewStage) || Number(row.reviewStage) < 0 || Number(row.reviewStage) > 3))
      )) throw new Error('课内作答格式无效')
    }
  }
  const questionIds = new Set(normalized.wrongQuestions.map(r => r.id))
  if (normalized.wrongReviews.some(r => !questionIds.has(r.wrongQuestionId))) throw new Error('备份存在没有对应错题的复习记录')
  const conversations = new Set(normalized.aiConversations.map(r => r.id))
  if (normalized.aiMessages.some(r => !conversations.has(r.conversationId))) throw new Error('备份存在没有对应会话的消息')
  const lessons = new Set(normalized.lessonProgress.map(r => r.lessonId))
  if (normalized.lessonAttempts.some(r => !lessons.has(r.lessonId))) throw new Error('备份存在没有对应课程进度的作答记录')
  return normalized
}
