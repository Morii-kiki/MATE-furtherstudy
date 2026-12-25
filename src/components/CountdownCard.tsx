import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { parseISO, format } from 'date-fns'

const fmtDate = (s: string) => {
  try {
    return format(parseISO(s), 'yyyy年M月d日')
  } catch {
    return s
  }
}

type Stage = 'far' | 'mid' | 'near' | 'expired' | 'none'

export default function CountdownCard({
  examDate,
  targetSchool,
  planStart,
}: {
  examDate?: string
  targetSchool?: string
  planStart?: string
}) {
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  if (!examDate) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 flex items-center justify-between">
        <div>
          <div className="text-slate-500 text-sm">还没有设定考试倒计时</div>
          <div className="text-xs text-slate-400 mt-1">在设置中填写考试日期，倒计时将出现在这里</div>
        </div>
        <Link to="/settings" className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm hover:bg-slate-700 shrink-0">
          去设置 →
        </Link>
      </div>
    )
  }

  const end = parseISO(examDate).getTime()
  const diff = end - now
  const expired = diff <= 0
  const abs = Math.abs(diff)

  const days = Math.floor(abs / 86400000)
  const hours = Math.floor((abs % 86400000) / 3600000)
  const minutes = Math.floor((abs % 3600000) / 60000)
  const seconds = Math.floor((abs % 60000) / 1000)

  const stage: Stage = expired ? 'expired' : diff > 60 * 86400000 ? 'far' : diff > 30 * 86400000 ? 'mid' : 'near'

  const stageMeta: Record<Stage, { label: string; icon: string; badge: string }> = {
    far: { label: '稳步备战中', icon: '🌱', badge: 'bg-emerald-400/20 text-emerald-200' },
    mid: { label: '强化冲刺期', icon: '🔥', badge: 'bg-amber-400/20 text-amber-200' },
    near: { label: '决战时刻', icon: '⚡', badge: 'bg-rose-500/30 text-rose-200 animate-pulse' },
    expired: { label: '考试已结束', icon: '🎉', badge: 'bg-white/20 text-white' },
    none: { label: '', icon: '', badge: '' },
  }
  const meta = stageMeta[stage]

  const start = planStart ? parseISO(planStart).getTime() : 0
  const total = start > 0 && end > start ? end - start : 0
  const progress = total > 0 ? Math.max(0, Math.min(1, (now - start) / total)) : 0
  const pct = Math.round(progress * 100)

  const pad = (n: number) => String(n).padStart(2, '0')

  return (
    <div className={`relative overflow-hidden rounded-2xl p-6 text-white shadow-lg ${
      expired
        ? 'bg-gradient-to-r from-slate-700 via-slate-800 to-slate-700'
        : stage === 'near'
          ? 'bg-gradient-to-r from-rose-700 via-red-800 to-rose-900 shadow-rose-200'
          : stage === 'mid'
            ? 'bg-gradient-to-r from-amber-600 via-orange-700 to-amber-800 shadow-amber-200'
            : 'bg-gradient-to-r from-indigo-950 via-blue-900 to-indigo-900 shadow-blue-200'
    }`}>
      <div className="absolute -top-16 -right-16 w-64 h-64 rounded-full bg-white/10 pointer-events-none" />
      <div className="absolute -bottom-24 -left-10 w-72 h-72 rounded-full bg-white/5 pointer-events-none" />

      <div className="relative flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm opacity-90">
            <span>⏳ {expired ? '本场考试已完成' : `距离上岸${targetSchool ? ` ${targetSchool}` : ''} 还有`}</span>
            <span className={`px-2 py-0.5 rounded-full text-xs ${meta.badge}`}>{meta.icon} {meta.label}</span>
          </div>

          <div className="flex items-baseline gap-1.5 mt-3 font-mono">
            <span className={`font-bold ${expired ? 'text-4xl' : 'text-6xl'} leading-none`}>{days}</span>
            <span className="text-sm opacity-80 mr-3">天</span>
            {!expired && (
              <>
                <span className="text-3xl font-bold leading-none tabular-nums text-white/90">{pad(hours)}</span>
                <span className="text-xs opacity-70 mr-2">时</span>
                <span className="text-3xl font-bold leading-none tabular-nums text-white/90">{pad(minutes)}</span>
                <span className="text-xs opacity-70 mr-2">分</span>
                <span className="text-3xl font-bold leading-none tabular-nums text-white/90">{pad(seconds)}</span>
                <span className="text-xs opacity-70">秒</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-4">
            <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-xs backdrop-blur">
              📅 考试日 {fmtDate(examDate)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-xs backdrop-blur">
              🏁 目标 {targetSchool || '专升本上岸'}
            </span>
            {total > 0 && !expired && pct > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-xs backdrop-blur">
                🎯 备考进度 {pct}%
              </span>
            )}
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-5xl">{meta.icon}</div>
        </div>
      </div>

      {start > 0 && total > 0 && (
        <div className="relative mt-5 rounded-xl bg-white/5 border border-white/10 p-3">
          <div className="h-2.5 bg-white/15 rounded-full overflow-hidden">
            <div className={`h-full rounded-full transition-all duration-1000 ${expired ? 'bg-white/60' : stage === 'near' ? 'bg-rose-300' : stage === 'mid' ? 'bg-amber-300' : 'bg-emerald-300'}`} style={{ width: `${Math.min(100, progress * 100)}%` }} />
          </div>
          <div className="flex items-center justify-between text-[11px] text-white/70 mt-2">
            <span>备考开始 {fmtDate(planStart || '')}</span>
            <span className="w-1 h-1 rounded-full bg-white/30" />
            <span className="opacity-70">今日 {format(now, 'M月d日')}</span>
            <span className="w-1 h-1 rounded-full bg-white/30" />
            <span>考试日 {fmtDate(examDate)}</span>
          </div>
        </div>
      )}
    </div>
  )
}
