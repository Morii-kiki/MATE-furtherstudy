import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAppStore } from '../store/appStore'
import { todayStr } from '../utils/date'
import { Card } from './ui'

function favoriteCount(raw?: string) {
  if (!raw) return 0
  try {
    const parsed = JSON.parse(raw) as { favorites?: unknown }
    return Array.isArray(parsed.favorites)
      ? parsed.favorites.filter((item) => typeof item === 'string').length
      : 0
  } catch {
    return 0
  }
}

export default function TodayLearningStatus() {
  const [refreshKey, setRefreshKey] = useState(0)
  const [updatedAt, setUpdatedAt] = useState(() => new Date())
  const settings = useAppStore((state) => state.settings)
  const today = todayStr()
  const sessions = useLiveQuery(() => db.sessions.toArray(), [refreshKey], [])
  const tasks = useLiveQuery(
    () => db.tasks.where('date').equals(today).toArray(),
    [today, refreshKey],
    [],
  )

  const doneCount = tasks.filter((task) => task.status === 'done').length
  const totalCount = tasks.length
  const percent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0
  const effectiveDays = new Set(
    sessions.filter((session) => session.minutes > 0).map((session) => session.date),
  ).size
  const practiceRecords = sessions.filter(
    (session) => session.category === 'practice',
  ).length
  const favorites = favoriteCount(settings.vocabularyLibraryProgress)
  const updatedLabel = updatedAt.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

  const refresh = () => {
    setRefreshKey((value) => value + 1)
    setUpdatedAt(new Date())
  }

  return (
    <Card
      title="今日学习状态"
      action={
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span>更新于 {updatedLabel}</span>
          <button
            type="button"
            aria-label="刷新今日学习状态"
            onClick={refresh}
            className="font-medium text-blue-600 hover:text-blue-700"
          >
            刷新
          </button>
        </div>
      }
    >
      <div className="flex items-center gap-5">
        <div
          role="img"
          aria-label={`今日计划完成度 ${percent}%`}
          className="relative grid h-20 w-20 shrink-0 place-items-center rounded-full"
          style={{
            background: `conic-gradient(#2563eb ${percent}%, #e2e8f0 0)`,
          }}
        >
          <div className="grid h-[62px] w-[62px] place-items-center rounded-full bg-white text-lg font-bold text-blue-700">
            {percent}%
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-800">
            今日计划完成情况
          </p>
          <p className="mt-1 text-sm text-slate-500">
            已完成{' '}
            <strong className="text-blue-700">{doneCount}</strong> / {totalCount}{' '}
            项
          </p>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-100 pt-4 text-center">
        {[
          ['有效学习日', effectiveDays],
          ['收藏词条', favorites],
          ['练习记录', practiceRecords],
        ].map(([label, value]) => (
          <div key={label}>
            <div className="text-2xl font-semibold tabular-nums text-blue-700">
              {value}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{label}</div>
          </div>
        ))}
      </div>
    </Card>
  )
}
