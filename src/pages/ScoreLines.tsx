import { useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { Badge, Card, Page, PageHeader } from '../components/ui'
import {
  SCIENCE_AMBIGUOUS_GROUP_COUNT,
  SCIENCE_CONTROL_HISTORY,
  SCIENCE_CONTROL_LINE_2026,
  SCIENCE_GENERAL_PLAN_2026,
  SCIENCE_RANKING_2026,
  SCIENCE_RANKING_2026_TOTAL,
  SCIENCE_RECENT_LINES,
  SCORE_LINE_CATEGORIES,
} from '../data/scoreLines'

const ACTIVE_CATEGORY = '理工类'
const RANK_PREVIEW = 20
const MEDALS = ['🥇', '🥈', '🥉']

function ScoreBar({ label, value, tone }: { label: string; value: number; tone: 'control' | 'public' }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-8 shrink-0 text-xs font-medium text-slate-500">{label}</span>
      <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div
          className={clsx('h-full rounded-full', tone === 'public' ? 'bg-blue-600' : 'bg-blue-300')}
          style={{ width: `${Math.min(100, (value / 300) * 100)}%` }}
        />
      </div>
      <span className={clsx('w-10 shrink-0 text-right text-lg font-bold tabular-nums', tone === 'public' ? 'text-blue-700' : 'text-slate-500')}>{value}</span>
    </div>
  )
}

export default function ScoreLines() {
  const [expanded, setExpanded] = useState(false)
  const activeCategory = SCORE_LINE_CATEGORIES.find((category) => category.key === ACTIVE_CATEGORY) || SCORE_LINE_CATEGORIES[0]
  const visibleRanking = expanded ? SCIENCE_RANKING_2026 : SCIENCE_RANKING_2026.slice(0, RANK_PREVIEW)
  const controlRows: Array<[typeof SCIENCE_CONTROL_HISTORY[number], typeof SCIENCE_CONTROL_HISTORY[number]]> = []
  for (let index = 0; index < SCIENCE_CONTROL_HISTORY.length; index += 2) {
    controlRows.push([SCIENCE_CONTROL_HISTORY[index], SCIENCE_CONTROL_HISTORY[index + 1]])
  }

  return (
    <Page width="standard" className="space-y-5">
      <PageHeader
        eyebrow="ADMISSION REFERENCE"
        title="分数线"
        description="理工类近年省控线、公办线与 2026 专业最低分参考。"
        actions={
          <Link to="/volunteer-goal" className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
            返回志愿目标
          </Link>
        }
      />

      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-800 via-blue-700 to-sky-500 px-6 py-6 text-white shadow-[0_18px_45px_rgb(37_99_235/0.18)]">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -right-2 top-10 h-32 w-32 rounded-full border border-white/20" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-blue-200">Score reference</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight">分数线参考</h2>
            <p className="mt-1 text-sm text-blue-100">理工类近年省控线与公办线</p>
          </div>
          <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur">
            <span className="text-3xl font-bold tabular-nums">300</span>
            <span className="text-xs text-blue-100">满分</span>
          </div>
        </div>
      </section>

      <div>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8" role="tablist" aria-label="考试类别">
          {SCORE_LINE_CATEGORIES.map((category) => (
            <button
              key={category.key}
              type="button"
              role="tab"
              aria-selected={category.available}
              disabled={!category.available}
              title={category.available ? undefined : '后续接入'}
              className={clsx(
                'h-11 rounded-full border text-sm font-semibold transition',
                category.available
                  ? 'border-blue-600 bg-blue-600 text-white shadow-[0_6px_14px_rgb(37_99_235/0.22)]'
                  : 'cursor-not-allowed border-slate-200 bg-white/70 text-slate-400 opacity-70',
              )}
            >
              {category.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-400">当前先开放理工类；文史、经管、法学、教育、艺术、农学、医学后续接入。</p>
      </div>

      <Card title="考试科目">
        <div className="grid grid-cols-2 divide-x divide-slate-200 text-center">
          {activeCategory.subjects.map((subject) => (
            <div key={subject} className="py-2 text-lg font-semibold text-slate-800">{subject}</div>
          ))}
        </div>
      </Card>

      <Card title={`${activeCategory.label} · 近四年分数线`} action={<span className="text-xs text-slate-500">满分 300 分</span>}>
        <div>
          {SCIENCE_RECENT_LINES.map((line) => (
            <div key={line.year} className="grid grid-cols-[52px_minmax(0,1fr)] items-center gap-4 border-b border-slate-100 py-4 last:border-0">
              <div className="text-xl font-bold tabular-nums text-slate-900">{line.year}</div>
              <div className="space-y-2">
                <ScoreBar label="省控" value={line.control} tone="control" />
                <ScoreBar label="公办" value={line.publicLine} tone="public" />
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
          2026 普通计划 <strong className="text-slate-900">{SCIENCE_GENERAL_PLAN_2026.toLocaleString()}</strong> 人
        </p>
      </Card>

      <Card title="近十年省控线">
        <div className="overflow-hidden rounded-xl border border-slate-100">
          <table className="w-full border-collapse text-center text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="py-3 font-medium">年份</th>
                <th className="py-3 font-medium text-blue-700">省控线</th>
                <th className="py-3 font-medium">年份</th>
                <th className="py-3 font-medium text-blue-700">省控线</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {controlRows.map(([left, right]) => (
                <tr key={left.year}>
                  <td className="py-3 text-slate-600">{left.year}</td>
                  <td className="py-3 font-semibold text-blue-700">{left.control}</td>
                  {right ? <>
                    <td className="py-3 text-slate-600">{right.year}</td>
                    <td className="py-3 font-semibold text-blue-700">{right.control}</td>
                  </> : <>
                    <td className="py-3" />
                    <td className="py-3" />
                  </>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="2026 专业最低分排行" action={<span className="text-xs text-slate-500">共 {SCIENCE_RANKING_2026_TOTAL} 个专业</span>} padding="none">
        <div className="divide-y divide-slate-100">
          {visibleRanking.map((row) => (
            <div key={`${row.rank}-${row.institution}-${row.major}`} className="flex items-center gap-4 px-5 py-4">
              <span className={clsx('w-7 shrink-0 text-center', row.rank <= 3 ? 'text-lg' : 'text-xs font-semibold text-slate-400')}>
                {row.rank <= 3 ? MEDALS[row.rank - 1] : `#${row.rank}`}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">{row.institution}</span>
                  {row.verification === 'ambiguous' && <Badge color="bg-amber-100 text-amber-700">参考</Badge>}
                </div>
                <div className="mt-1 text-sm text-slate-500">
                  {row.major} <span className="text-slate-400">· 省控 {SCIENCE_CONTROL_LINE_2026}</span>
                </div>
                {row.verification === 'ambiguous' && row.note && (
                  <p className="mt-1 text-[11px] leading-5 text-amber-700">{row.note}</p>
                )}
              </div>
              <div className="shrink-0 text-right">
                <div className="text-xl font-bold tabular-nums text-blue-700">{row.score}</div>
                <div className="mt-1 inline-flex rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-600">
                  +{row.overLine} 超省控
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="border-t border-slate-100 px-5 py-4 text-center">
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="text-sm font-semibold text-blue-700 hover:text-blue-800"
          >
            {expanded ? '收起排行 ↑' : `展开全部 ${SCIENCE_RANKING_2026_TOTAL} 个专业 ↓`}
          </button>
        </div>
      </Card>

      <p className="px-1 text-[11px] leading-5 text-slate-400">
        数据说明：2026 年分数线与专业排行按 2026 年参考数据整理，含官网核验与公开汇总参考；往年分数线与公办线为备考参考整理。最终以浙江省教育考试院及招生院校公布为准。
        {SCIENCE_AMBIGUOUS_GROUP_COUNT > 1 && `另有 ${SCIENCE_AMBIGUOUS_GROUP_COUNT - 1} 组同名专业有多个参考分，未计入排行。`}
      </p>
    </Page>
  )
}
