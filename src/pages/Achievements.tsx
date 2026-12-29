import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { ACHIEVEMENTS, findAchievement } from '../utils/achievements'
import { calcStreak, daysBetween, todayStr } from '../utils/date'
import { getLevel } from '../utils/xp'
import { useAppStore } from '../store/appStore'
import { Card, Page, ProgressBar } from '../components/ui'
import { pushToast } from '../store/toastStore'

const LEVEL_COLORS = [
  'from-slate-400 to-slate-500', 'from-blue-400 to-blue-600', 'from-emerald-400 to-emerald-600',
  'from-cyan-400 to-cyan-600', 'from-violet-400 to-violet-600', 'from-fuchsia-400 to-fuchsia-600',
  'from-rose-400 to-rose-600', 'from-orange-400 to-orange-600', 'from-amber-400 to-amber-600',
  'from-yellow-400 to-yellow-600',
]

export default function Achievements() {
  const xp = useAppStore((s) => s.xp)
  const unlocked = useLiveQuery(() => db.achievements.toArray(), [], [])
  const checkins = useLiveQuery(() => db.checkins.toArray(), [], [])
  const tasks = useLiveQuery(() => db.tasks.toArray(), [], [])
  const examResults = useLiveQuery(() => db.examResults.toArray(), [], [])
  const wrongQs = useLiveQuery(() => db.wrongQuestions.toArray(), [], [])
  const sessions = useLiveQuery(() => db.sessions.toArray(), [], [])

  const unlockedKeys = new Set(unlocked.map((a) => a.key))

  useEffect(() => {
    const check = async () => {
      const streak = calcStreak(new Set(checkins.map((c) => c.date)))
      const doneTasks = tasks.filter((t) => t.status === 'done').length
      const skippedTasks = tasks.filter((t) => t.status === 'skipped').length
      const totalMinutes = sessions.reduce((a, s) => a + s.minutes, 0)
      const vocabDone = Number((await db.settings.get('vocabDone'))?.value || 0)
      const mathDone = Number((await db.settings.get('mathDone'))?.value || 0)
      const chineseDone = Number((await db.settings.get('chineseDone'))?.value || 0)
      const wrongTotal = Number((await db.settings.get('wrongTotal'))?.value || 0)
      const reviewCount = wrongQs.reduce((a, q) => a + q.reviewCount, 0)
      const overdue = wrongQs.filter(
        (w) => !w.lastReviewAt && w.nextReviewAt < Date.now() - 2 * 86400000,
      ).length
      const dayMap: Record<string, number> = {}
      for (const s of sessions) dayMap[s.date] = (dayMap[s.date] || 0) + s.minutes
      const maxDayMinutes = Math.max(0, ...Object.values(dayMap))
      const weekCheckins = checkins.filter((c) => {
        const days = daysBetween(c.date, todayStr())
        return days >= 0 && days <= 6
      }).length
      const fullTaskDay = tasks.some((t) => {
        const list = tasks.filter((x) => x.date === t.date)
        return list.length >= 3 && list.every((x) => x.status === 'done')
      })
      const nightCheckin = checkins.some((c) => {
        const h = new Date(c.createdAt).getHours()
        return h >= 23 || h < 5
      })
      const cond: [string, boolean][] = [
        ['first_checkin', checkins.length > 0],
        ['streak_3', streak >= 3], ['streak_7', streak >= 7], ['streak_14', streak >= 14],
        ['streak_30', streak >= 30], ['streak_60', streak >= 60], ['streak_100', streak >= 100],
        ['first_task', doneTasks >= 1], ['task_50', doneTasks >= 50], ['task_200', doneTasks >= 200],
        ['first_exam', examResults.length > 0], ['exam_10', examResults.length >= 10],
        ['exam_70', examResults.some((h) => h.score / h.total >= 0.7)],
        ['exam_low', examResults.some((h) => h.score / h.total < 0.4)],
        ['wrong_10', wrongQs.length >= 10],
        ['wrong_review_10', reviewCount >= 10], ['wrong_review_50', reviewCount >= 50],
        ['practice_100', vocabDone + mathDone + chineseDone >= 100],
        ['all_tasks_today', fullTaskDay],
        ['week_5days', weekCheckins >= 5],
        ['minutes_600', totalMinutes >= 600], ['minutes_1500', totalMinutes >= 1500], ['minutes_3000', totalMinutes >= 3000],
        ['vocab_50', vocabDone >= 50], ['vocab_200', vocabDone >= 200],
        ['math_50', mathDone >= 50], ['math_200', mathDone >= 200],
        ['wrong_50', wrongTotal >= 50], ['wrong_100', wrongTotal >= 100],
        ['night_owl', nightCheckin],
        ['first_skip', skippedTasks >= 1], ['all_skipped', skippedTasks >= 5],
        ['overdue_5', overdue >= 5],
        ['grind_240', maxDayMinutes >= 240],
      ]
      const newly: string[] = []
      for (const [key, ok] of cond) {
        if (ok) {
          const existing = await db.achievements.get(key)
          if (!existing) {
            await db.achievements.put({ key, unlockedAt: Date.now() })
            newly.push(key)
          }
        }
      }
      if (newly.length > 0) {
        const defs = newly.map((k) => findAchievement(k)).filter((d): d is (typeof ACHIEVEMENTS)[number] => !!d)
        pushToast({
          icon: '🏅',
          title: `成就解锁 ×${newly.length}`,
          desc: defs.slice(0, 3).map((d) => d.name).join('、') + (defs.length > 3 ? ' 等' : ''),
        })
      }
    }
    check()
  }, [unlocked, checkins, tasks, examResults, wrongQs, sessions])

  const level = getLevel(xp)
  const unlockedCount = unlocked.length
  const recent = [...unlocked].sort((a, b) => b.unlockedAt - a.unlockedAt)

  return (
    <Page width="standard" className="space-y-6">

      <Card>
        <div className="flex flex-wrap items-center gap-4 py-3 sm:gap-6">
          <div className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${LEVEL_COLORS[level.level - 1]} text-3xl sm:h-20 sm:w-20 sm:text-4xl`}>🎓</div>
          <div className="min-w-0 flex-1"><div className="text-xs font-semibold uppercase tracking-[0.12em] text-blue-600">已解锁 {unlockedCount} / {ACHIEVEMENTS.length} 项成就</div><div className="mt-1 text-xl font-bold text-slate-950 sm:text-2xl">Lv.{level.level} {level.name}</div><div className="mt-1 text-xs leading-6 text-slate-500 sm:text-sm">累计 {xp} XP · 距离下一级还差 {Math.max(0, level.next - xp)} XP</div>
        <div className="mt-4">
          <ProgressBar value={level.current - level.min} max={Math.max(1, level.next - level.min)} color="bg-blue-600" />
        </div></div><div className="rounded-xl bg-slate-50 px-5 py-4 text-right"><div className="text-xs text-slate-400">下一等级门槛</div><div className="mt-1 text-xl font-bold text-slate-900">{level.next} XP</div></div></div>
      </Card>

      {recent.length > 0 && (
        <Card title="最近解锁">
          <div className="flex flex-wrap gap-3">
            {recent.slice(0, 8).map((a) => {
              const def = findAchievement(a.key)
              if (!def) return null
              return (
                <div key={a.key} className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  <span className="text-2xl">{def.icon}</span>
                  <div>
                    <div className="text-sm font-medium text-slate-800">{def.name}</div>
                    <div className="text-[10px] text-amber-600">{(a.unlockedAt ? new Date(a.unlockedAt) : new Date()).toLocaleDateString('zh-CN')} 解锁</div>
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ACHIEVEMENTS.map((a) => {
          const got = unlockedKeys.has(a.key)
          return (
            <div
              key={a.key}
              className={`min-h-32 rounded-xl border p-4 flex items-start gap-4 ${got ? 'bg-white border-amber-200 shadow-[inset_0_3px_0_#f59e0b]' : 'bg-slate-50/70 border-slate-200'}`}
            >
              <span className="text-3xl">{a.icon}</span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-800 text-sm">{a.name}</div>
                <div className="text-xs text-slate-500 mt-0.5">{a.desc}</div>
              </div>
              {got ? (
                <span className="text-amber-500 text-lg">🏅</span>
              ) : (
                <span className="text-slate-400 text-lg">🔒</span>
              )}
            </div>
          )
        })}
      </div>
    </Page>
  )
}
