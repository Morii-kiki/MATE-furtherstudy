import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { todayStr } from './date'
import { RECURRING_TASKS_KEY } from './taskRecurrence'
import { ensureRecurringTasks } from './tasks'

/** Low-frequency calendar check, not an always-running animation or server job. */
export function useRecurringCalendar(previewDates: string[] = []) {
  const [today, setToday] = useState(todayStr)
  const [error, setError] = useState('')
  const ruleValue = useLiveQuery(async () => (await db.settings.get(RECURRING_TASKS_KEY))?.value, [])
  const dateKey = previewDates.join('|')
  useEffect(() => {
    const check = () => setToday(todayStr())
    const timer = window.setInterval(check, 60_000)
    const visible = () => { if (!document.hidden) check() }
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', visible)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', visible) }
  }, [])
  useEffect(() => {
    let active = true
    void ensureRecurringTasks([today, ...dateKey.split('|').filter(Boolean)], today)
      .then(() => { if (active) setError('') })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : '周期任务生成失败，请刷新后重试') })
    return () => { active = false }
  }, [today, dateKey, ruleValue])
  return { today, error }
}
