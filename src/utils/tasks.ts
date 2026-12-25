import { db } from '../db/db'
import type { StudyTask } from '../db/types'
import { XP } from './xp'
import { unlockAchievement } from './achievements'
import { syncQuiet } from './sync'
import { todayStr } from './date'
import { initXp } from '../store/appStore'
import { boundedTaskDates, MAX_RECURRING_RULES, parseRecurringRules, planRecurringInstances, RECURRING_TASKS_KEY, ruleOccursOn, shiftTaskDate, taskOccurrenceKey, validateRecurringInput, type RecurringTaskInput, type RecurringTaskRule } from './taskRecurrence'

async function readRulesForWrite() {
  const raw = (await db.settings.get(RECURRING_TASKS_KEY))?.value
  const rules = parseRecurringRules(raw)
  // Do not silently destroy an invalid/imported rule row while adding another.
  if (raw) {
    let rows: unknown
    try { rows = JSON.parse(raw) } catch { throw new Error('周期任务规则记录异常，请先检查存档，原数据未被覆盖') }
    if (!Array.isArray(rows) || rows.length !== rules.length) throw new Error('周期任务规则记录异常，请先检查存档，原数据未被覆盖')
  }
  return rules
}

export async function ensureRecurringTasks(requestedDates: string[] = [todayStr()], today = todayStr()): Promise<number> {
  const dates = boundedTaskDates(requestedDates, today)
  if (!dates.length) return 0
  let added = 0
  // IndexedDB rw transactions serialize across tabs for this account database.
  // Rules and instances must be read in the SAME transaction before insertion.
  await db.transaction('rw', db.tasks, db.settings, async () => {
    const rules = parseRecurringRules((await db.settings.get(RECURRING_TASKS_KEY))?.value)
    const existing = await db.tasks.where('date').anyOf(dates).toArray()
    const planned = planRecurringInstances(rules, dates, existing, today, Date.now())
    if (planned.length) await db.tasks.bulkAdd(planned)
    added = planned.length
  })
  return added
}

export async function saveRecurringRule(input: RecurringTaskInput, id?: string): Promise<RecurringTaskRule> {
  const error = validateRecurringInput(input)
  if (error) throw new Error(error)
  const today = todayStr()
  let saved!: RecurringTaskRule
  await db.transaction('rw', db.tasks, db.settings, async () => {
    const rules = await readRulesForWrite()
    const existing = id ? rules.find(rule => rule.id === id) : undefined
    if (id && (!existing || existing.state === 'ended')) throw new Error('周期规则已结束或不存在，请新建规则')
    if (!id && rules.length >= MAX_RECURRING_RULES) throw new Error(`最多保留 ${MAX_RECURRING_RULES} 条周期规则，请复用已有规则`)
    const now = Date.now()
    saved = { ...input, title: input.title.trim(), weekdays: [...new Set(input.weekdays)].sort(), id: existing?.id || crypto.randomUUID(), state: existing?.state || 'active', effectiveFromDate: existing ? shiftTaskDate(today, 1) : undefined, excludedDates: existing?.excludedDates || [], createdAt: existing?.createdAt || now, updatedAt: now }
    await db.settings.put({ key: RECURRING_TASKS_KEY, value: JSON.stringify(existing ? rules.map(rule => rule.id === saved.id ? saved : rule) : [...rules, saved]) })
    // Editing affects tomorrow onward only. Never rewrite today's plan or
    // completed/skipped history; incompatible preview todos disappear safely.
    if (existing) {
      const future = (await db.tasks.where('date').above(today).toArray()).filter(task => task.recurrenceId === id && task.status === 'todo')
      for (const task of future) {
        if (ruleOccursOn(saved, task.date)) await db.tasks.update(task.id!, { title: saved.title, subject: saved.subject, type: saved.type, duration: saved.duration })
        else await db.tasks.delete(task.id!)
      }
    }
  })
  await ensureRecurringTasks()
  syncQuiet()
  return saved
}

export async function setRecurringRuleState(id: string, state: RecurringTaskRule['state']) {
  const today = todayStr()
  await db.transaction('rw', db.tasks, db.settings, async () => {
    const rules = await readRulesForWrite()
    const rule = rules.find(row => row.id === id)
    if (!rule || rule.state === 'ended') throw new Error('周期规则已结束或不存在')
    await db.settings.put({ key: RECURRING_TASKS_KEY, value: JSON.stringify(rules.map(row => row.id === id ? { ...row, state, updatedAt: Date.now() } : row)) })
    if (state !== 'active') {
      const future = (await db.tasks.where('date').above(today).toArray()).filter(task => task.recurrenceId === id && task.status === 'todo')
      await db.tasks.bulkDelete(future.map(task => task.id!))
    }
  })
  // Resuming never fills past days, even after a long pause.
  if (state === 'active') await ensureRecurringTasks()
  syncQuiet()
}

export async function removeTaskOccurrence(task: StudyTask) {
  if (!task.id) return
  await db.transaction('rw', db.tasks, db.settings, async () => {
    const latest = await db.tasks.get(task.id!)
    if (!latest) return
    if (latest.recurrenceId) {
      if (latest.status !== 'todo') throw new Error('已完成/已跳过的周期任务保留为学习历史')
      const rules = await readRulesForWrite()
      const rule = rules.find(row => row.id === latest.recurrenceId)
      if (!rule) throw new Error('找不到对应周期规则，请先检查存档')
      const date = latest.occurrenceDate || latest.date
      await db.settings.put({ key: RECURRING_TASKS_KEY, value: JSON.stringify(rules.map(row => row.id === rule.id ? { ...row, excludedDates: [...new Set([...row.excludedDates, date])].sort(), updatedAt: Date.now() } : row)) })
    }
    await db.tasks.delete(task.id!)
  })
  syncQuiet()
}

export const completeTask = async (task: StudyTask, _addXp: (amount: number) => Promise<void>) => {
  if (!task.id || task.status !== 'todo' || task.date > todayStr()) return
  const rewardKey = task.recurrenceId ? `taskRewarded:recurring:${taskOccurrenceKey(task.recurrenceId, task.occurrenceDate || task.date)}` : `taskRewarded:${task.id}`
  let shouldReward = false
  await db.transaction('rw', db.tasks, db.sessions, db.settings, async () => {
    const latest = await db.tasks.get(task.id!)
    if (!latest || latest.status !== 'todo' || latest.date > todayStr()) return
    const rewarded = await db.settings.get(rewardKey) || await db.settings.get(`taskRewarded:${task.id}`)
    await db.tasks.update(task.id!, { status: 'done', completedAt: Date.now() })
    if (!rewarded) {
      shouldReward = true
      await db.settings.put({ key: rewardKey, value: String(Date.now()) })
      const xp = Number((await db.settings.get('xp'))?.value) || 0
      // The marker, study minutes and XP increment are one durable transaction.
      // Closing the page after commit can no longer lose a promised reward.
      await db.settings.put({ key: 'xp', value: String(xp + XP.taskDone) })
      await db.sessions.add({
        date: latest.date,
        subject: latest.subject,
        minutes: latest.duration,
        category: 'study',
        createdAt: Date.now(),
      })
    }
  })
  if (shouldReward) {
    await initXp()
    await unlockAchievement('first_task')
  }
  syncQuiet()
}

export const reopenTask = async (task: StudyTask) => {
  if (!task.id || task.status !== 'done') return
  await db.tasks.update(task.id, { status: 'todo', completedAt: undefined })
  syncQuiet()
}
