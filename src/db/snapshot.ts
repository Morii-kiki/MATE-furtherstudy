export const DATA_TABLES = ['checkins', 'tasks', 'sessions', 'wrongQuestions', 'wrongReviews', 'examResults', 'scoreRecords', 'achievements', 'settings', 'examAssets', 'aiConversations', 'aiMessages', 'examAttempts', 'lessonProgress', 'lessonAttempts'] as const
export type SnapshotData = Record<string, Record<string, unknown>[]>
export const normalizeSnapshot = (data: Record<string, unknown>): SnapshotData => Object.fromEntries(DATA_TABLES.map(key => [key, Array.isArray(data[key]) ? data[key] : []]))
export const canonical = (value: unknown): string => {
  const sort = (v: unknown): unknown => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, item]) => [k, sort(item)])) : v
  return JSON.stringify(sort(value))
}
