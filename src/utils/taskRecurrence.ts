import type { StudyTask, Course, TaskType } from '../db/types.ts'

export const RECURRING_TASKS_KEY = 'taskRecurrenceRules:v1'
export const MAX_RECURRING_RULES = 64
export const MAX_PREVIEW_DAYS = 90

export type TaskFrequency = 'daily' | 'weekdays' | 'custom'
export interface RecurringTaskRule {
  id: string
  title: string
  subject: Course
  type: TaskType
  duration: number
  frequency: TaskFrequency
  weekdays: number[]
  startDate: string
  endDate?: string
  /** An edit becomes effective tomorrow; today's absent task is not invented. */
  effectiveFromDate?: string
  state: 'active' | 'paused' | 'ended'
  excludedDates: string[]
  createdAt: number
  updatedAt: number
}
export type RecurringTaskInput = Omit<RecurringTaskRule, 'id' | 'state' | 'excludedDates' | 'createdAt' | 'updatedAt' | 'effectiveFromDate'>

// Calendar-only dates never use an implicit UTC parse, so east/west timezone
// offsets and daylight-saving changes cannot shift an occurrence to another day.
export function validTaskDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (year < 1900 || year > 2199) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function shiftTaskDate(value: string, days: number): string {
  if (!validTaskDate(value) || !Number.isInteger(days)) throw new Error('任务日期无效')
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  const next = date.toISOString().slice(0, 10)
  if (!validTaskDate(next)) throw new Error('任务日期超出支持范围')
  return next
}

export function taskWeekday(value: string): number {
  if (!validTaskDate(value)) return -1
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

const taskTypes: TaskType[] = ['vocab', 'grammar', 'reading', 'math', 'exam', 'review', 'other']
export function validateRecurringInput(input: RecurringTaskInput): string | null {
  if (!input.title.trim() || input.title.trim().length > 160) return '任务内容须为 1–160 个字符'
  if (!['english', 'math', 'chinese'].includes(input.subject) || !taskTypes.includes(input.type)) return '请选择有效的科目和任务类型'
  if (!Number.isInteger(input.duration) || input.duration < 5 || input.duration > 480) return '预计时长须为 5–480 分钟的整数'
  if (!validTaskDate(input.startDate) || (input.endDate && !validTaskDate(input.endDate))) return '请选择有效的开始/结束日期'
  if (input.endDate && input.endDate < input.startDate) return '结束日期不能早于开始日期'
  if (!['daily', 'weekdays', 'custom'].includes(input.frequency)) return '请选择有效的重复方式'
  if (input.frequency === 'custom' && (!input.weekdays.length || input.weekdays.some(day => !Number.isInteger(day) || day < 0 || day > 6))) return '请至少选择一个有效星期'
  return null
}

export function parseRecurringRules(raw?: string): RecurringTaskRule[] {
  if (!raw) return []
  try {
    const rows: unknown = JSON.parse(raw)
    if (!Array.isArray(rows)) return []
    const ids = new Set<string>()
    return rows.filter((row): row is RecurringTaskRule => {
      if (!row || typeof row !== 'object') return false
      const r = row as RecurringTaskRule
      if (typeof r.id !== 'string' || !r.id || r.id.length > 100 || ids.has(r.id) || typeof r.title !== 'string' || !Array.isArray(r.weekdays) || !Array.isArray(r.excludedDates)) return false
      if (validateRecurringInput(r) || (r.effectiveFromDate && !validTaskDate(r.effectiveFromDate)) || !['active', 'paused', 'ended'].includes(r.state) || !Number.isFinite(r.createdAt) || !Number.isFinite(r.updatedAt) || r.excludedDates.some(date => !validTaskDate(date))) return false
      ids.add(r.id)
      return true
    }).slice(0, MAX_RECURRING_RULES)
  } catch { return [] }
}

export function ruleOccursOn(rule: RecurringTaskRule, date: string): boolean {
  if (!validTaskDate(date) || rule.state !== 'active' || date < rule.startDate || (rule.effectiveFromDate && date < rule.effectiveFromDate) || (rule.endDate && date > rule.endDate) || rule.excludedDates.includes(date)) return false
  const day = taskWeekday(date)
  return rule.frequency === 'daily' || (rule.frequency === 'weekdays' ? day >= 1 && day <= 5 : rule.weekdays.includes(day))
}

// Only explicitly requested, bounded future dates are materialized. Missed days
// are not invented as overdue tasks when a learner returns after a long break.
export function boundedTaskDates(dates: string[], today: string): string[] {
  if (!validTaskDate(today)) return []
  const lastDate = shiftTaskDate(today, MAX_PREVIEW_DAYS)
  return [...new Set(dates.filter(date => validTaskDate(date) && date >= today && date <= lastDate))].sort().slice(0, MAX_PREVIEW_DAYS)
}

export const taskOccurrenceKey = (ruleId: string, date: string) => `${ruleId}:${date}`

export function createRecurringInstance(rule: RecurringTaskRule, date: string, now: number): StudyTask {
  return { date, title: rule.title, subject: rule.subject, type: rule.type, duration: rule.duration, status: 'todo', recurrenceId: rule.id, occurrenceDate: date, createdAt: now }
}

export function planRecurringInstances(rules: RecurringTaskRule[], dates: string[], existing: StudyTask[], today: string, now: number): StudyTask[] {
  const seen = new Set(existing.filter(task => task.recurrenceId).map(task => taskOccurrenceKey(task.recurrenceId!, task.occurrenceDate || task.date)))
  const result: StudyTask[] = []
  for (const rule of rules) for (const date of boundedTaskDates(dates, today)) {
    const key = taskOccurrenceKey(rule.id, date)
    if (!ruleOccursOn(rule, date) || seen.has(key)) continue
    result.push(createRecurringInstance(rule, date, now))
    seen.add(key)
  }
  return result
}

export function recurringLabel(rule: Pick<RecurringTaskRule, 'frequency' | 'weekdays'>): string {
  if (rule.frequency === 'daily') return '每天'
  if (rule.frequency === 'weekdays') return '工作日（周一至周五）'
  return [...new Set(rule.weekdays)].sort((a, b) => (a || 7) - (b || 7)).map(day => `周${['日', '一', '二', '三', '四', '五', '六'][day]}`).join('、')
}
