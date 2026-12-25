import { useExamEvidence } from '../utils/useExamEvidence'
import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { format, subDays, startOfDay } from 'date-fns'
import { db } from '../db/db'
import { Card, EmptyState, Page, PageHeader, StatCard } from '../components/ui'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart, Pie, Cell, Legend, LineChart, Line,
} from 'recharts'

const COLORS = ['#2563eb', '#059669']
const tooltipStyle = { borderRadius: 10, border: '1px solid #e2e8f0', boxShadow: '0 8px 24px rgb(15 23 42 / 0.10)', fontSize: 12 }

export default function Stats() {
  const sessions = useLiveQuery(() => db.sessions.toArray(), [], [])
  const tasks = useLiveQuery(() => db.tasks.toArray(), [], [])
  const { examResults, pending, unavailable } = useExamEvidence()
  const checkins = useLiveQuery(() => db.checkins.toArray(), [], [])
  const wrongQs = useLiveQuery(() => db.wrongQuestions.toArray(), [], [])

  const last30 = useMemo(() => {
    const days = Array.from({ length: 30 }, (_, i) => format(subDays(startOfDay(new Date()), 29 - i), 'yyyy-MM-dd'))
    return days.map((d) => ({
      name: d.slice(5),
      minutes: sessions.filter((s) => s.date === d).reduce((a, s) => a + s.minutes, 0),
      tasks: tasks.filter((t) => t.date === d).length,
      done: tasks.filter((t) => t.date === d && t.status === 'done').length,
    }))
  }, [sessions, tasks])

  const subjectPie = useMemo(() => {
    const map: Record<string, number> = {}
    for (const s of sessions) map[s.subject] = (map[s.subject] || 0) + s.minutes
    return Object.entries(map).map(([name, value]) => ({ name: name === 'english' ? '英语' : '数学', value }))
  }, [sessions])

  const examChart = useMemo(
    () => [...examResults].sort((a, b) => a.createdAt - b.createdAt)
      .map((h) => ({ name: h.date.slice(5), source: h.source, [h.subject]: Math.round(h.score / h.total * 1500) / 10 })),
    [examResults],
  )

  const totalMinutes = sessions.reduce((a, s) => a + s.minutes, 0)
  const today = format(new Date(), 'yyyy-MM-dd')
  const dueTasks = tasks.filter((task) => task.date <= today)
  const totalTasks = dueTasks.length
  const doneTasks = dueTasks.filter((t) => t.status === 'done').length
  const weekMinutes = sessions.filter((s) => s.date >= format(subDays(new Date(), 6), 'yyyy-MM-dd')).reduce((a, s) => a + s.minutes, 0)

  return (
    <Page width="wide" className="space-y-6">
      <PageHeader eyebrow="LEARNING ANALYTICS" title="数据统计" description="从学习时长、任务执行、错题复习和考试表现观察备考节奏。" actions={<span className="rounded-full bg-white px-3 py-1.5 text-xs text-slate-500 shadow-[var(--shadow-card)]">更新至今天</span>} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon="⏱️" label="累计学习" value={`${Math.round(totalMinutes / 60)} 小时`} sub={`${totalMinutes} 分钟`} color="blue" />
        <StatCard icon="📊" label="本周学习" value={`${weekMinutes} 分钟`} sub="近 7 天" color="green" />
        <StatCard icon="✅" label="任务完成" value={`${doneTasks} / ${totalTasks}`} sub={`截至今天 · ${totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0}% 完成率`} color="violet" />
        <StatCard icon="📕" label="错题复习" value={`${wrongQs.reduce((a, q) => a + q.reviewCount, 0)} 次`} sub={`收录 ${wrongQs.length} 题`} color="amber" />
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <Card title="每日学习时长（近30天）" className="lg:col-span-2">
          {last30.every((d) => d.minutes === 0) ? (
            <EmptyState icon="📊" text="还没有学习记录，去做几道题吧" to="/practice" />
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={last30} margin={{ top: 5, right: 5, bottom: 0, left: -25 }}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} interval={4} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar isAnimationActive={false} dataKey="minutes" name="分钟" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="科目时长占比">
          {subjectPie.length === 0 ? (
            <EmptyState icon="🥧" text="暂无数据" />
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie isAnimationActive={false} data={subjectPie} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3}>
                    {subjectPie.map((_, i) => <Cell key={i} fill={COLORS[i]} />)}
                  </Pie>
                   <Tooltip contentStyle={tooltipStyle} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="考试成绩趋势">
          <p className="mb-3 text-xs leading-5 text-slate-600">按单科 150 分折算 · 自主核分及服务器已阅试卷{pending > 0 && ` · ${pending} 份待阅卷`}{unavailable && ' · 服务器成绩暂不可用'}</p>
          {examChart.length === 0 ? (
            <EmptyState icon="📈" text="还没有模拟考成绩" to="/exam" />
          ) : (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={examChart} margin={{ top: 5, right: 10, bottom: 0, left: -20 }}>
                   <CartesianGrid vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis domain={[0, 150]} tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <Tooltip contentStyle={tooltipStyle} labelFormatter={(label, rows) => `${label} · ${rows[0]?.payload?.source || ''}`} />
                  <Legend />
                  <Line isAnimationActive={false} connectNulls dataKey="math" name="高数" stroke="#2666BD" strokeWidth={2} dot={{ r: 3 }} />
                  <Line isAnimationActive={false} connectNulls dataKey="english" name="英语" stroke="#078676" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="任务完成率（近14天）">
          {last30.slice(16).every((d) => d.tasks === 0) ? (
            <EmptyState icon="🗓️" text="最近没有任务安排" to="/planner" />
          ) : (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={last30.slice(16)} margin={{ top: 5, right: 5, bottom: 0, left: -25 }}>
                   <CartesianGrid vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" allowDecimals={false} />
                   <Tooltip contentStyle={tooltipStyle} />
                  <Bar isAnimationActive={false} dataKey="tasks" name="计划" fill="#cbd5e1" radius={[3, 3, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="done" name="完成" fill="#10b981" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <Card title="打卡记录">
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 90 }, (_, i) => format(subDays(new Date(), 89 - i), 'yyyy-MM-dd')).map((d) => {
            const on = checkins.some((c) => c.date === d)
            return (
              <div
                key={d}
                title={`${d} ${on ? '已打卡' : ''}`}
                className={`w-5 h-5 rounded-sm ${on ? 'bg-blue-500' : 'bg-slate-100'}`}
              />
            )
          })}
        </div>
        <div className="text-xs text-slate-400 mt-2">近 90 天 · 共打卡 {checkins.filter((c) => c.date >= format(subDays(new Date(), 89), 'yyyy-MM-dd')).length} 天</div>
      </Card>
    </Page>
  )
}
