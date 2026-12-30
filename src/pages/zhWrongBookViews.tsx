import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { format } from 'date-fns'
import clsx from 'clsx'
import type { WrongQuestion, WrongReview, WrongReviewRating } from '../db/types'
import { getMasteryScore, isStableQuestion, wrongOriginOf } from '../utils/wrongbook'
import { isUiMotionReduced } from '../utils/uiMotion'
import {
  ZH_TYPES, ZH_PENDING, ZH_TYPE_STYLE, RATING_LABEL,
  zhQuestionTypeOf, zhCategoriesOf, zhScorableQuestions, zhAverageMastery,
  isZhPendingQuestion, isZhPendingModule, ZhDualLineChart, ZhReviewHistory, ZhWrongHistory, zhDaySeries,
  type ZhType,
} from './zhWrongBookExtras'

const DAY = 24 * 3600 * 1000

export type ZhViewProps = {
  questions: WrongQuestion[]
  reviews: WrongReview[]
  now: number
  daySeries: { label: string; total: number; recovered: number }[]
  outcomeCounts: { rating: WrongReviewRating; count: number }[]
  weekLabel: string
  stableQuestions: WrongQuestion[]
  todayReviewsCount: number
  startSession: (questions: WrongQuestion[], originModule?: ZhType | null) => void
  removeQuestion: (question: WrongQuestion) => void
  removeConfirmId: number | null
  /** 与其他学科共用同一套行内展开 */
  renderQuestionRow: (question: WrongQuestion, originModule?: ZhType | null) => ReactNode
  /** 从今日复习跳转到全部错题的指定模块 */
  onOpenModule?: (type: ZhType) => void
  initialModule?: ZhType | null
}

const typeStyle = (type: ZhType) => ZH_TYPE_STYLE[type] || ZH_TYPE_STYLE[ZH_PENDING]

// 切换视图或模块时让主滚动容器缓慢回到顶部，避免内容瞬间跳位
const scrollMainToTop = () => {
  const scroller = document.querySelector<HTMLElement>('.app-main') || document.scrollingElement as HTMLElement | null
  if (scroller && scroller.scrollTop > 0) scroller.scrollTo({ top: 0, behavior: isUiMotionReduced() ? 'auto' : 'smooth' })
}

function MasteryMini({ question, compact = false }: { question: WrongQuestion; compact?: boolean }) {
  if (isZhPendingQuestion(question)) return <span className="rounded-md bg-[#edf3f7] px-2 py-0.5 text-[11px] font-medium text-[#6c899a]">待 AI 判分</span>
  const score = getMasteryScore(question)
  return <div className={clsx('min-w-0', compact ? 'w-24' : 'w-full')}>
    <div className="mb-1 flex items-center justify-between gap-2 text-[11px]"><span className="text-[#7b95a4]">{isStableQuestion(question) ? '稳定掌握' : score >= 55 ? '正在巩固' : score >= 25 ? '仍需复习' : '待补漏'}</span><strong className="tabular-nums text-[#245476]">{score}%</strong></div>
    <div className="h-1.5 overflow-hidden rounded-full bg-[#e3edf2]"><div className={clsx('h-full rounded-full', score >= 80 ? 'bg-[#2c7a8c]' : score >= 55 ? 'bg-[#3b83a8]' : score >= 25 ? 'bg-[#6ba9c4]' : 'bg-[#c2697a]')} style={{ width: `${score}%` }} /></div>
  </div>
}

function MasteryValue({ mastery, pending }: { mastery: number | null; pending: boolean }) {
  if (pending || mastery === null) return <div className="flex items-center gap-2"><span className="text-base font-semibold text-[#7b95a4]">—</span><span className="rounded-md bg-[#edf3f7] px-2 py-0.5 text-[11px] font-medium text-[#6c899a]">待 AI 判分</span></div>
  return <div className="flex items-center gap-2"><div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#e3edf2]"><div className="h-full rounded-full bg-[#245476]" style={{ width: `${mastery}%` }} /></div><strong className="text-sm tabular-nums text-[#245476]">{mastery}%</strong></div>
}

const sourceLabel = (q: WrongQuestion) => wrongOriginOf(q) === 'exam'
  ? `${q.sourceYear || ''} 真题${q.sourceQuestionNo ? ` · 第 ${q.sourceQuestionNo} 题` : ''}`
  : '随机练习'

function aiTeacherLink(question: WrongQuestion) {
  const lines = ['请按语文答题思路讲解这道题，先讲思路，不要直接给答案。', `题目：${question.question}`]
  if (question.passage) lines.push(`原文：${question.passage}`)
  if (question.options?.length) lines.push(`选项：${question.options.map((option, index) => `${'ABCD'[index]}. ${option}`).join('；')}`)
  if (question.lastWrongAnswer) lines.push(`我的错答：${question.lastWrongAnswer}`)
  lines.push(`正确答案：${question.answer || '待 AI 判分'}`)
  if (question.sourceYear) lines.push(`来源：${question.sourceYear} 真题 · 第 ${question.sourceQuestionNo} 题`)
  const topicKey = question.id !== undefined ? `q-${question.id}` : `q-${question.sourceYear || ''}-${question.sourceQuestionNo || ''}-${question.question.slice(0, 60)}`
  return `/ai-teacher?subject=chinese&topic=${encodeURIComponent(topicKey)}&q=${encodeURIComponent(lines.join('\n'))}`
}

function QuestionDetailCard({ question, reviews, onStart, onRemove, removeConfirmId }: {
  question: WrongQuestion | null
  reviews: WrongReview[]
  onStart: (q: WrongQuestion) => void
  onRemove: (q: WrongQuestion) => void
  removeConfirmId: number | null
}) {
  if (!question) return <section data-testid="zh-detail-placeholder" className="zh-wb-card flex min-h-[210px] flex-col items-center justify-center rounded-2xl border border-[#d6e5ec] p-5 text-center">
    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#eaf1f6] text-base font-bold text-[#245476]">选</span>
    <p className="mt-3 text-sm font-semibold text-[#1c3b4d]">选择一道题目查看详情</p>
  </section>
  const type = zhQuestionTypeOf(question)
  const style = typeStyle(type)
  const pending = isZhPendingQuestion(question)
  return <section className="zh-wb-card rounded-2xl border border-[#d6e5ec] p-5">
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex min-h-6 items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: style.tone }}><span className="flex h-4 w-4 items-center justify-center rounded text-[10px]">{style.glyph}</span>{type}</span>
      <span className="rounded-md bg-[#eaf1f6] px-2 py-0.5 text-[11px] font-medium text-[#245476]">{sourceLabel(question)}</span>
    </div>
    <div className="mt-4 flex items-center justify-between gap-2">
      <span className="text-xs text-[#7b95a4]">掌握度</span>
      {pending ? <span className="rounded-md bg-[#edf3f7] px-2 py-0.5 text-[11px] font-medium text-[#6c899a]">待 AI 判分</span> : <div className="w-32"><MasteryMini question={question} /></div>}
    </div>
    <h3 className="mt-4 whitespace-pre-line text-sm font-semibold leading-6 text-[#1c3b4d]">{question.question}</h3>
    {question.passage && <details open className="mt-4 rounded-xl border border-[#dce9ef] bg-[#f6fafc]">
      <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-[#245476]">原文</summary>
      <div className="max-h-44 overflow-y-auto border-t border-[#dce9ef] px-3 py-2.5 text-xs leading-6 whitespace-pre-line text-[#466476]">{question.passage}</div>
    </details>}
    <div className={clsx('mt-4 grid gap-2', question.lastWrongAnswer && 'grid-cols-2')}>
      {question.lastWrongAnswer && <div className="rounded-xl border border-[#f0d6dc] bg-[#fdf4f6] p-3"><span className="text-[11px] font-semibold text-[#a84f66]">最近错答</span><p className="mt-1 whitespace-pre-line break-words text-xs leading-5 text-[#884156]">{question.lastWrongAnswer}</p></div>}
      <div className="rounded-xl border border-[#cfe4df] bg-[#f0f8f6] p-3"><span className="text-[11px] font-semibold text-[#2b7367]">参考答案</span><p className="mt-1 whitespace-pre-line break-words text-xs leading-5 text-[#235e55]">{question.answer || (pending ? '待 AI 判分' : '暂无结构化答案')}</p></div>
    </div>
    {question.analysis && <div className="mt-3 rounded-xl bg-[#edf4f8] p-3"><h4 className="text-[11px] font-semibold text-[#245476]">解析</h4><p className="mt-1 whitespace-pre-line text-xs leading-6 text-[#466476]">{question.analysis}</p></div>}
    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[#dce9ef] bg-[#f6fafc] p-3 text-center">
      <div><strong className="block text-sm tabular-nums text-[#1c3b4d]">{question.wrongCount}</strong><span className="text-[10px] text-[#7b95a4]">历史错</span></div>
      <div><strong className="block text-sm tabular-nums text-[#1c3b4d]">{question.reviewCount}</strong><span className="text-[10px] text-[#7b95a4]">复习次数</span></div>
      <div><strong className="block text-sm tabular-nums text-[#a84f66]">{question.lapseCount ?? 0}</strong><span className="text-[10px] text-[#7b95a4]">复习返错</span></div>
    </div>
    <div className="mt-4">
      <h4 className="mb-2 text-xs font-semibold text-[#245476]">做错记录</h4>
      <ZhWrongHistory question={question} />
    </div>
    <div className="mt-4">
      <h4 className="mb-2 text-xs font-semibold text-[#245476]">最近复习记录</h4>
      <ZhReviewHistory reviews={reviews} questionId={question.id} limit={3} />
    </div>
    <div className="mt-5 space-y-2">
      <button type="button" onClick={() => onStart(question)} className="w-full rounded-xl bg-[#245476] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#1b415a]">开始复习</button>
      <Link to={aiTeacherLink(question)} className="flex w-full items-center justify-center rounded-xl border border-[#b9d1dd] bg-white px-4 py-2.5 text-xs font-semibold text-[#245476] transition hover:bg-[#eaf1f6]">问 AI 老师讲这题 →</Link>
      <button type="button" onClick={() => onRemove(question)} className={clsx('w-full rounded-xl px-4 py-2 text-xs font-medium transition', removeConfirmId === question.id ? 'bg-[#b44e63] text-white' : 'text-[#8aa2b0] hover:bg-[#fdf4f6] hover:text-[#a84f66]')}>{removeConfirmId === question.id ? '再次点击确认移除' : '从错题本移除'}</button>
    </div>
  </section>
}

/** 今日复习：四格统计条 + 左栏折线与手风琴 + 右栏详情 */
export function ZhTodayView({ questions, reviews, now, stableQuestions, todayReviewsCount, startSession, removeQuestion, removeConfirmId }: ZhViewProps) {
  const series = zhDaySeries(reviews, now)
  const due = questions.filter(q => q.nextReviewAt <= now).sort((a, b) => a.nextReviewAt - b.nextReviewAt || getMasteryScore(a) - getMasteryScore(b))
  const overdueCount = due.filter(q => q.nextReviewAt < now - DAY).length
  const stable = stableQuestions.filter(q => !isZhPendingQuestion(q))
  const dueCats = zhCategoriesOf(due, now).filter(cat => cat.questions.length > 0)
  const allCats = zhCategoriesOf(questions, now)
  const listCats = ZH_TYPES.map(type => allCats.find(cat => cat.type === type)!)
  const defaultOpen = [...dueCats].filter(cat => !cat.pending && cat.scorable.length > 0)
    .sort((a, b) => (a.mastery ?? 0) - (b.mastery ?? 0) || b.dueCount - a.dueCount)[0]?.type || dueCats[0]?.type || null
  const [openType, setOpenType] = useState<ZhType | null>(defaultOpen)
  const [selectedId, setSelectedId] = useState<number | undefined>(undefined)
  useEffect(() => { scrollMainToTop() }, [])
  const selected = due.find(q => q.id === selectedId) || null
  const toggleModule = (type: ZhType, open: boolean) => {
    setOpenType(open ? null : type)
    // 未选题不显示题：展开不自动选中；折叠后右栏回到占位，唯一选中入口是题目行点击
    if (open) setSelectedId(undefined)
  }
  // 点题型模块卡：留在今日复习，展开对应模块并把这一行滚到视野中间；不自动选中题目
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const openFromOverview = (type: ZhType) => {
    setOpenType(type)
    requestAnimationFrame(() => requestAnimationFrame(() => rowRefs.current[type]?.scrollIntoView({ behavior: isUiMotionReduced() ? 'auto' : 'smooth', block: 'center' })))
  }

  return <div className="zh-wb-swap space-y-5">
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[
        ['今日待复习', due.length, 'text-[#245476]'],
        ['已逾期', overdueCount, 'text-[#b44e63]'],
        ['今日已复习', todayReviewsCount, 'text-[#2f6486]'],
        ['稳定掌握', stable.length, 'text-[#2b7367]'],
      ].map(([label, value, tone]) => <div key={label as string} className="zh-wb-card rounded-xl border border-[#d6e5ec] px-4 py-3">
        <span className="block text-[11px] text-[#7b95a4]">{label}</span>
        <strong className={clsx('mt-1 block text-2xl tabular-nums', tone as string)}>{value}</strong>
      </div>)}
    </div>

    <section className="zh-wb-card rounded-2xl border border-[#d6e5ec] p-4">
      <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-[#1c3b4d]">全部题型模块</h2><span className="text-xs tabular-nums text-[#7b95a4]">点模块定位今日待复习 · 共 {questions.length} 题</span></div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {ZH_TYPES.map(type => {
          const cat = allCats.find(item => item.type === type)
          const style = typeStyle(type)
          const total = cat?.questions.length ?? 0
          const dueCount = cat?.dueCount ?? 0
          return <button type="button" key={type} data-overview-module={type} onClick={() => openFromOverview(type)} className="flex items-center gap-2 rounded-xl border border-[#e0ebf1] bg-[#f8fbfc] px-2.5 py-2 text-left transition hover:border-[#b9d1dd] hover:bg-[#eaf1f6]">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white" style={{ background: style.tone }}>{style.glyph}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-1">
                <strong className="truncate text-xs font-semibold text-[#1c3b4d]">{type}</strong>
                <span className="shrink-0 text-[11px] font-semibold tabular-nums" style={{ color: style.ink }}>{cat?.pending || cat?.mastery === null ? '待判分' : `${cat?.mastery}%`}</span>
              </span>
              <span className="mt-0.5 block text-[11px] tabular-nums text-[#7b95a4]">共 {total} 题 · 到期 {dueCount}</span>
            </span>
          </button>
        })}
      </div>
    </section>

    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_350px]">
      <div className="space-y-5">
        <section className="zh-wb-card rounded-2xl border border-[#d6e5ec] p-5">
          <h2 className="text-sm font-semibold text-[#1c3b4d]">近 7 天错题趋势</h2>
          <div className="mt-3"><ZhDualLineChart series={series} height={130} /></div>
        </section>
        <section className="zh-wb-card overflow-hidden rounded-2xl border border-[#d6e5ec]">
          <div className="flex items-center justify-between border-b border-[#dce9ef] px-5 py-3.5"><h2 className="text-sm font-semibold text-[#1c3b4d]">今日待复习</h2><span className="text-xs tabular-nums text-[#7b95a4]">{due.length} 题</span></div>
          <div className="divide-y divide-[#e6eff3]">
            {listCats.map(cat => {
              const open = openType === cat.type
              const style = typeStyle(cat.type)
              const dueQuestions = cat.questions.filter(q => q.nextReviewAt <= now)
              const hasDue = dueQuestions.length > 0
              const total = cat.questions.length
              const next = total ? [...cat.questions].sort((a, b) => a.nextReviewAt - b.nextReviewAt)[0] : null
              const nextDays = next ? Math.max(1, Math.ceil((next.nextReviewAt - now) / DAY)) : 0
              return <div key={cat.type} ref={el => { rowRefs.current[cat.type] = el }} data-today-module={cat.type}>
                <div className={clsx('flex flex-wrap items-center gap-3 px-5 py-3.5', !hasDue && 'bg-[#fbfdfe]')}>
                  <button type="button" aria-expanded={open} onClick={() => toggleModule(cat.type, open)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white" style={{ background: style.tone }}>{style.glyph}</span>
                    <strong className={clsx('text-sm', hasDue ? 'text-[#1c3b4d]' : 'text-[#7b95a4]')}>{cat.type}</strong>
                    {hasDue ? <span className="rounded-full bg-[#eaf1f6] px-2 py-0.5 text-[11px] font-medium text-[#245476]">{dueQuestions.length} 题</span> : <span className="rounded-full bg-[#eef4f8] px-2 py-0.5 text-[11px] font-medium text-[#7b95a4]">到期 0</span>}
                    {cat.overdueCount > 0 && <span className="rounded-full bg-[#fbeef1] px-2 py-0.5 text-[11px] font-semibold text-[#a84f66]">逾期 {cat.overdueCount}</span>}
                    <span className="ml-auto hidden sm:block">{total ? <MasteryValue mastery={cat.mastery} pending={cat.pending} /> : <span className="text-xs text-[#9bb0bc]">暂无错题</span>}</span>
                    <span className={clsx('zh-wb-chevron text-xs text-[#7b95a4]', open && 'rotate-180')}>⌄</span>
                  </button>
                  {hasDue
                    ? <button type="button" onClick={() => startSession(dueQuestions)} className="shrink-0 rounded-lg border border-[#c1d8e3] bg-white px-3 py-1.5 text-xs font-semibold text-[#245476] transition hover:bg-[#eaf1f6]">复习这一类</button>
                    : <span className="shrink-0 rounded-lg border border-[#e3edf2] bg-[#f8fbfc] px-3 py-1.5 text-xs font-medium text-[#9bb0bc]">今日无到期</span>}
                </div>
                <div className="zh-wb-accordion" data-open={open} aria-hidden={!open}>
                  <div className="zh-wb-accordion-inner">
                    {hasDue ? <div className="divide-y divide-[#edf3f6] border-t border-[#e6eff3] bg-[#f8fbfc]">
                      {dueQuestions.map(q => {
                        const active = selected?.id === q.id
                        return <button type="button" key={q.id} onClick={() => setSelectedId(q.id)} className={clsx('flex w-full items-center gap-3 px-5 py-3 text-left transition', active ? 'bg-[#eaf1f6]' : 'hover:bg-[#f0f6f9]')}>
                          <span className="min-w-0 flex-1"><span className="line-clamp-1 text-xs font-medium text-[#1c3b4d]">{q.question}</span><span className="mt-0.5 block text-[11px] text-[#7b95a4]">{sourceLabel(q)} · {q.nextReviewAt <= now - DAY ? '已逾期' : '今天到期'}</span></span>
                          <MasteryMini question={q} compact />
                        </button>
                      })}
                    </div> : <p className="border-t border-[#e6eff3] bg-[#f8fbfc] px-5 py-4 text-xs leading-5 text-[#7b95a4]">{total ? `${cat.type} 今天没有到期错题，下一次复习在 ${nextDays} 天后（共 ${total} 题）` : `${cat.type} 暂无错题`}</p>}
                  </div>
                </div>
              </div>
            })}
          </div>
        </section>
      </div>
      <div className="xl:sticky xl:top-6" data-testid="zh-today-detail">
        <div key={selected?.id ?? 'empty'} className="zh-wb-soft-swap">
          <QuestionDetailCard question={selected} reviews={reviews} onStart={q => startSession([q])} onRemove={removeQuestion} removeConfirmId={removeConfirmId} />
        </div>
      </div>
    </div>
  </div>
}


/** 全部错题：默认六类模块卡网格 + 右侧来源筛选；进入模块后三栏。 */
export function ZhLibraryView({ questions, now, startSession, renderQuestionRow, initialModule }: ZhViewProps) {
  const [activeModule, setActiveModule] = useState<ZhType | null>(initialModule ?? null)
  const [tab, setTab] = useState<'all' | 'exam' | 'random'>('all')
  const [year, setYear] = useState<number | null>(null)
  const [type, setType] = useState<ZhType | null>(null)
  const [date, setDate] = useState<string | null>(null)
  useEffect(() => { scrollMainToTop() }, [activeModule])
  const exam = questions.filter(q => wrongOriginOf(q) === 'exam')
  const random = questions.filter(q => wrongOriginOf(q) !== 'exam')
  const years = [...new Set(exam.map(q => q.sourceYear).filter((y): y is number => typeof y === 'number'))].sort((a, b) => b - a)
  const dates = [...new Set(random.map(q => format(new Date(q.createdAt), 'yyyy-MM-dd')))].sort().reverse()
  // 年份与日期在「全部」tab 也生效；两者互斥，避免同时选中真题年份与随机练日期导致组合条件失真
  const tabPool = questions.filter(q => {
    if (tab === 'exam' && wrongOriginOf(q) !== 'exam') return false
    if (tab === 'random' && wrongOriginOf(q) === 'exam') return false
    if (tab !== 'random' && year && (wrongOriginOf(q) !== 'exam' || q.sourceYear !== year)) return false
    if (tab !== 'exam' && date && (wrongOriginOf(q) === 'exam' || format(new Date(q.createdAt), 'yyyy-MM-dd') !== date)) return false
    return true
  })
  const typeOptions = ZH_TYPES.map(t => ({ type: t, count: tabPool.filter(q => zhQuestionTypeOf(q) === t).length }))
  const filtered = type ? tabPool.filter(q => zhQuestionTypeOf(q) === type) : tabPool
  const allCats = zhCategoriesOf(questions, now)
  const filteredCats = zhCategoriesOf(filtered, now)
  const pendingCat = filteredCats.find(c => c.type === ZH_PENDING && c.questions.length > 0)
  const currentCat = activeModule ? filteredCats.find(c => c.type === activeModule) || null : null
  // 进入/切换模块保留来源/年份/日期筛选；题型筛选由模块本身替代，否则隐藏的题型筛选会把模块列表拦空
  const enterModule = (type: ZhType) => { setType(null); setActiveModule(type) }
  const moduleQuestions = currentCat ? currentCat.questions : []

  const filterPanel = <aside className="zh-wb-card rounded-2xl border border-[#d6e5ec] p-4 xl:sticky xl:top-6">
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#eaf1f6] p-1">
      {([['all', '全部'], ['exam', '真题'], ['random', '随机练']] as const).map(([key, label]) => <button type="button" key={key} onClick={() => { setTab(key); setYear(null); setDate(null); setType(null) }} className={clsx('rounded-lg py-2 text-xs font-semibold transition', tab === key ? 'bg-[#245476] text-white' : 'text-[#5d7c8e] hover:text-[#245476]')}>{label}</button>)}
    </div>
    <p className="mt-3 text-xs font-semibold text-[#245476]">{tab === 'all' ? `全部共 ${questions.length} 题` : tab === 'exam' ? `真题共 ${exam.length} 题` : `随机练共 ${random.length} 题`}</p>
    {/* 年份（真题/全部） */}
    {tab !== 'random' && <div className={clsx('mt-4', !(tab === 'all' && activeModule) && 'border-t border-[#e3edf2] pt-4')}>
      <h3 className="text-[11px] font-semibold text-[#7b95a4]">年份</h3>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setYear(null)} className={clsx('rounded-lg px-2.5 py-1 text-[11px] font-medium', year === null ? 'bg-[#245476] text-white' : 'bg-[#eef4f8] text-[#466476]')}>全部</button>
        {years.map(y => <button type="button" key={y} onClick={() => { setYear(y === year ? null : y); setDate(null) }} className={clsx('rounded-lg px-2.5 py-1 text-[11px] font-medium tabular-nums', year === y ? 'bg-[#245476] text-white' : 'bg-[#eef4f8] text-[#466476]')}>{y} <span className="opacity-65">{exam.filter(q => q.sourceYear === y).length}</span></button>)}
      </div>
    </div>}
    {/* 题型筛选只在网格态显示，模块态由左侧快捷跳转代替以避免点出空列表 */}
    {!activeModule && <div className={clsx('mt-4', tab === 'random' && 'border-t border-[#e3edf2] pt-4')}>
      <h3 className="text-[11px] font-semibold text-[#7b95a4]">题型</h3>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {typeOptions.some(item => item.count > 0) ? typeOptions.filter(item => item.count > 0).map(item => <button type="button" key={item.type} onClick={() => setType(type === item.type ? null : item.type)} className={clsx('rounded-lg px-2.5 py-1 text-[11px] font-medium', type === item.type ? 'bg-[#245476] text-white' : 'bg-[#eef4f8] text-[#466476]')}>{item.type} {item.count}</button>) : <span className="text-[11px] text-[#7b95a4]">暂无题型筛选</span>}
      </div>
    </div>}
    {/* 日期（随机/全部） */}
    {tab !== 'exam' && <div className={clsx('mt-4', (tab === 'random' || activeModule) && 'border-t border-[#e3edf2] pt-4')}>
      <h3 className="text-[11px] font-semibold text-[#7b95a4]">日期</h3>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setDate(null)} className={clsx('rounded-lg px-2.5 py-1 text-[11px] font-medium', date === null ? 'bg-[#245476] text-white' : 'bg-[#eef4f8] text-[#466476]')}>全部</button>
        {dates.map(d => <button type="button" key={d} onClick={() => { setDate(d === date ? null : d); setYear(null) }} className={clsx('rounded-lg px-2.5 py-1 text-[11px] font-medium tabular-nums', date === d ? 'bg-[#245476] text-white' : 'bg-[#eef4f8] text-[#466476]')}>{d.slice(5)} <span className="opacity-65">{random.filter(q => format(new Date(q.createdAt), 'yyyy-MM-dd') === d).length}</span></button>)}
      </div>
    </div>}
  </aside>

  if (!activeModule || !currentCat) return <div key="zh-lib-grid" className="zh-wb-swap grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_270px]">
    <div key={`${tab}-${year ?? 'all'}-${type ?? 'all'}-${date ?? 'all'}`} className="zh-wb-soft-swap space-y-3">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="text-sm font-semibold text-[#1c3b4d]">题型模块</h2>
        <span className="text-xs tabular-nums text-[#7b95a4]">{filtered.length === questions.length ? `共 ${questions.length} 题` : `当前筛选 ${filtered.length} / 全部 ${questions.length} 题`}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="zh-module-grid">
        {ZH_TYPES.map(type => {
          const cat = filteredCats.find(c => c.type === type)!
          const hasAny = (allCats.find(c => c.type === type)?.questions.length ?? 0) > 0
          const style = typeStyle(type)
        const empty = cat.questions.length === 0
        const noMatch = empty && hasAny
        // 应用文 / 作文在 AI 判分前本身没有可评分错题，空类显示「待 AI 判分」且不允许进入空模块
        const subjectiveEmpty = empty && !noMatch && isZhPendingModule(cat.type)
        return <button type="button" key={cat.type} data-module={cat.type} disabled={subjectiveEmpty} onClick={() => enterModule(cat.type)} className={clsx('zh-wb-cat-card flex flex-col rounded-2xl border border-[#d6e5ec] p-4 text-left', subjectiveEmpty && 'cursor-not-allowed opacity-75')} style={{ borderLeftColor: style.tone }}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ background: style.tone }}>{style.glyph}</span>
              <strong className="truncate text-sm text-[#1c3b4d]">{cat.type}</strong>
            </div>
            {noMatch ? <span className="shrink-0 whitespace-nowrap rounded-md bg-[#edf3f7] px-2 py-0.5 text-[11px] font-medium text-[#6c899a]">无匹配题</span> : subjectiveEmpty ? <span className="shrink-0 whitespace-nowrap rounded-md bg-[#edf3f7] px-2 py-0.5 text-[11px] font-medium text-[#6c899a]">待 AI 判分</span> : empty ? <span className="shrink-0 whitespace-nowrap rounded-md bg-[#edf3f7] px-2 py-0.5 text-[11px] font-medium text-[#6c899a]">暂无错题</span> : cat.pending ? <span className="shrink-0 whitespace-nowrap rounded-md bg-[#edf3f7] px-2 py-0.5 text-[11px] font-medium text-[#6c899a]">待 AI 判分</span> : <strong className="shrink-0 text-lg tabular-nums text-[#245476]">{cat.mastery}%</strong>}
          </div>
          <p className="mt-2 text-[11px] text-[#7b95a4]">{noMatch ? '当前筛选下暂无题目' : subjectiveEmpty ? '主观题待 AI 判分后计入' : `${cat.questions.length} 道错题 · 真题 ${cat.examCount} / 随机练 ${cat.randomCount}`}</p>
          <div className="mt-3 flex items-center gap-2">{noMatch ? <span className="text-[11px] text-[#7b95a4]">调整右侧筛选查看</span> : subjectiveEmpty ? <span className="text-[11px] text-[#7b95a4]">主观题判分后计入掌握度</span> : empty ? <span className="text-[11px] text-[#7b95a4]">暂无掌握度数据</span> : cat.pending ? <span className="text-[11px] text-[#7b95a4]">主观题判分后计入掌握度</span> : <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e3edf2]"><div className="h-full rounded-full" style={{ width: `${cat.mastery ?? 0}%`, background: style.tone }} /></div>}</div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {noMatch ? <span className="rounded-md bg-[#eaf1f6] px-2 py-0.5 text-[11px] font-medium text-[#466476]">筛选 0 题</span> : subjectiveEmpty ? <span className="rounded-md bg-[#eaf1f6] px-2 py-0.5 text-[11px] font-medium text-[#466476]">待 AI 判分</span> : empty ? <span className="rounded-md bg-[#eaf1f6] px-2 py-0.5 text-[11px] font-medium text-[#466476]">暂无错题</span> : <>
              {cat.pending ? <span className="rounded-md bg-[#eaf1f6] px-2 py-0.5 text-[11px] font-medium text-[#466476]">待判分 {cat.questions.length}</span> : <span className="rounded-md bg-[#eaf1f6] px-2 py-0.5 text-[11px] font-medium text-[#466476]">薄弱 {cat.weakCount}</span>}
              <span className="rounded-md bg-[#eaf1f6] px-2 py-0.5 text-[11px] font-medium text-[#466476]">到期 {cat.dueCount}</span>
            </>}
          </div>
          <div className="mt-auto flex items-center justify-between border-t border-[#e6eff3] pt-2.5 text-xs font-semibold" style={{ color: style.ink }}>{subjectiveEmpty ? <><span>待 AI 判分</span><span>暂不可进入</span></> : <><span>进入模块</span><span>→</span></>}</div>
        </button>
        })}
      </div>
      {pendingCat && <button type="button" onClick={() => enterModule(ZH_PENDING)} className="zh-wb-card flex w-full items-center justify-between rounded-xl border border-[#d6e5ec] px-4 py-2.5 text-left text-xs font-medium text-[#466476] transition hover:bg-[#eaf1f6]">
        <span>待 AI 判分 · {pendingCat.questions.length} 题（暂无法归类）</span><span className="font-semibold text-[#245476]">查看 →</span>
      </button>}
    </div>
    {filterPanel}
  </div>

  const style = typeStyle(currentCat.type)
  return <div key={activeModule} className="zh-wb-swap grid items-start gap-4 xl:grid-cols-[200px_minmax(0,1fr)_260px]">
    <nav className="zh-wb-card rounded-2xl border border-[#d6e5ec] p-4 xl:sticky xl:top-6">
      <button type="button" onClick={() => setActiveModule(null)} className="text-xs font-semibold text-[#245476] hover:underline">← 返回全部模块</button>
      <div className="mt-4 flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold text-white" style={{ background: style.tone }}>{style.glyph}</span><h2 className="text-sm font-semibold text-[#1c3b4d]">{currentCat.type}</h2></div>
      <div className="mt-3 space-y-1 text-xs text-[#5d7c8e]"><p>{currentCat.questions.length} 题 · 真题 {currentCat.examCount} / 随机练 {currentCat.randomCount}</p><p>{currentCat.pending || currentCat.mastery === null ? '待 AI 判分' : `掌握度 ${currentCat.mastery}%`}</p><p>{currentCat.pending ? `到期 ${currentCat.dueCount}` : `薄弱 ${currentCat.weakCount} · 到期 ${currentCat.dueCount}`}</p></div>
      <button type="button" disabled={moduleQuestions.length === 0} onClick={() => startSession(moduleQuestions, activeModule)} className="mt-4 w-full rounded-xl bg-[#245476] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#1b415a] disabled:cursor-not-allowed disabled:opacity-45">复习这一类</button>
      <h3 className="mt-5 border-t border-[#e3edf2] pt-4 text-[11px] font-semibold text-[#7b95a4]">模块快捷跳转</h3>
      <div className="mt-2 space-y-1">
        {[...ZH_TYPES, ...(filteredCats.find(item => item.type === ZH_PENDING && item.questions.length > 0) ? [ZH_PENDING] : [])].map(t => {
          const c = filteredCats.find(item => item.type === t)
          const s = typeStyle(t)
          return <button type="button" key={t} onClick={() => enterModule(t)} className={clsx('flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition', t === currentCat.type ? 'bg-[#eaf1f6] font-semibold text-[#245476]' : 'text-[#5d7c8e] hover:bg-[#f2f7fa]')}>
            <span className="flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold text-white" style={{ background: s.tone }}>{s.glyph}</span>
            <span className="flex-1">{t}</span><span className="tabular-nums opacity-70">{c?.questions.length ?? 0}</span>
          </button>
        })}
      </div>
    </nav>
    <section className="zh-wb-card flex min-h-[460px] flex-col overflow-hidden rounded-2xl border border-[#d6e5ec]">
      <div className="flex items-center justify-between border-b border-[#dce9ef] px-5 py-3.5"><h2 className="text-sm font-semibold text-[#1c3b4d]">{currentCat.type}</h2><span className="text-xs tabular-nums text-[#7b95a4]">{moduleQuestions.length} 题</span></div>
      <div key={`${tab}-${year ?? 'all'}-${date ?? 'all'}`} className="zh-wb-soft-swap flex-1 divide-y divide-[#e6eff3]" data-testid="zh-module-questions">{moduleQuestions.length ? moduleQuestions.map(question => renderQuestionRow(question, activeModule)) : <p className="px-5 py-10 text-center text-xs text-[#7b95a4]">当前筛选下暂无题目</p>}</div>
    </section>
    {filterPanel}
  </div>
}

/** 效果分析：四指标 + 双折线大图与结果分布 + 失分最多模块 / 最需要重学的题 */
export function ZhInsightsView({ questions, reviews, now, outcomeCounts, weekLabel, stableQuestions, startSession }: ZhViewProps) {
  const series = zhDaySeries(reviews, now)
  const againCount = reviews.filter(r => r.rating === 'again').length
  const scorable = zhScorableQuestions(questions)
  const ranked = zhCategoriesOf(questions, now).filter(c => c.questions.length > 0)
    .sort((a, b) => b.lapseTotal - a.lapseTotal || b.wrongTotal - a.wrongTotal).slice(0, 4)
  // 只列真正薄弱的题，82% 这类已进入巩固期的题不算“最需要重学”
  const weak = [...scorable].filter(q => getMasteryScore(q) < 65)
    .sort((a, b) => getMasteryScore(a) - getMasteryScore(b) || (b.lapseCount ?? 0) - (a.lapseCount ?? 0)).slice(0, 4)
  useEffect(() => { scrollMainToTop() }, [])

  return <div key="zh-insights" className="zh-wb-swap space-y-5">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[
        ['累计复习', reviews.length],
        ['客观题正确率', weekLabel],
        ['稳定掌握', stableQuestions.filter(q => !isZhPendingQuestion(q)).length],
        ['复习返错', againCount],
      ].map(([label, value]) => <section key={label as string} className="zh-wb-stat rounded-2xl border border-[#d6e5ec] p-5">
        <span className="inline-flex rounded-lg bg-[#eaf1f6] px-2.5 py-1 text-[11px] font-semibold text-[#245476]">{label}</span>
        <strong className="mt-3 block text-3xl tabular-nums text-[#1c3b4d]">{value}</strong>
      </section>)}
    </div>

    <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <section className="zh-wb-card rounded-2xl border border-[#d6e5ec] p-5">
        <h2 className="text-sm font-semibold text-[#1c3b4d]">近 7 天复习趋势</h2>
        <div className="mt-4"><ZhDualLineChart series={series} height={210} /></div>
      </section>
      <section className="zh-wb-card flex flex-col rounded-2xl border border-[#d6e5ec] p-5">
        <h2 className="text-sm font-semibold text-[#1c3b4d]">复习结果分布</h2>
        <div className="mt-4 flex flex-1 flex-col justify-center gap-5">
          {outcomeCounts.map(({ rating, count }) => {
            const pct = reviews.length ? Math.round(count / reviews.length * 100) : 0
            return <div key={rating}>
              <div className="mb-1 flex items-center justify-between text-xs"><span className="text-[#466476]">{RATING_LABEL[rating]}</span><strong className="tabular-nums text-[#245476]">{count} · {pct}%</strong></div>
              <div className="h-1.5 rounded-full bg-[#e3edf2]"><div className="h-full rounded-full bg-[#245476]" style={{ width: `${pct}%` }} /></div>
            </div>
          })}
        </div>
      </section>
    </div>

    <div className="grid gap-5 lg:grid-cols-2">
      <section className="zh-wb-card overflow-hidden rounded-2xl border border-[#d6e5ec]">
        <div className="border-b border-[#dce9ef] px-5 py-3.5"><h2 className="text-sm font-semibold text-[#1c3b4d]">失分最多的模块</h2></div>
        <div className="divide-y divide-[#e6eff3]">
          {ranked.map((cat, index) => {
            const style = typeStyle(cat.type)
            return <div key={cat.type} className="grid gap-3 px-5 py-3.5 sm:grid-cols-[28px_minmax(0,1fr)_140px] sm:items-center">
              <span className="font-mono text-xs font-bold text-[#8da9b8]">{String(index + 1).padStart(2, '0')}</span>
              <div className="flex min-w-0 items-center gap-2.5"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white" style={{ background: style.tone }}>{style.glyph}</span><div className="min-w-0"><p className="text-sm font-semibold text-[#1c3b4d]">{cat.type}</p><p className="text-[11px] text-[#7b95a4]">返错 {cat.lapseTotal} 次 · 历史错 {cat.wrongTotal} 次</p></div></div>
              <div><div className="mb-1 flex justify-between text-[11px] text-[#7b95a4]"><span>掌握度</span><strong className="tabular-nums text-[#245476]">{cat.pending || cat.mastery === null ? '待 AI 判分' : `${cat.mastery}%`}</strong></div>{cat.pending || cat.mastery === null ? <div className="h-1.5 rounded-full bg-[repeating-linear-gradient(90deg,#d6e5ec_0_6px,transparent_6px_12px)]" /> : <div className="h-1.5 overflow-hidden rounded-full bg-[#e3edf2]"><div className="h-full rounded-full" style={{ width: `${cat.mastery ?? 0}%`, background: style.tone }} /></div>}</div>
            </div>
          })}
          {!ranked.length && <p className="px-5 py-8 text-center text-xs text-[#7b95a4]">暂无错题</p>}
        </div>
      </section>
      <section className="zh-wb-card flex flex-col overflow-hidden rounded-2xl border border-[#d6e5ec]">
        <div className="border-b border-[#dce9ef] px-5 py-3.5"><h2 className="text-sm font-semibold text-[#1c3b4d]">最需要重学的题</h2></div>
        <div className="flex-1 divide-y divide-[#e6eff3]">
          {weak.map(q => <div key={q.id} className="flex items-center gap-3 px-5 py-4">
            <span className="shrink-0 rounded-md bg-[#fbeef1] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#a84f66]">{getMasteryScore(q)}%</span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-[#1c3b4d]">{q.question}</span>
            <button type="button" onClick={() => startSession([q])} className="shrink-0 text-xs font-semibold text-[#245476] hover:underline">复习 →</button>
          </div>)}
          {!weak.length && <p className="px-5 py-8 text-center text-xs text-[#7b95a4]">暂无薄弱题目</p>}
        </div>
      </section>
    </div>
  </div>
}

/** 错题报告：深青建议 callout + 四指标 + 优先类别 + 六模块掌握度横向条 */
export function ZhReportView({ questions, now, startSession }: ZhViewProps) {
  const cats = zhCategoriesOf(questions, now)
  const ranked = [...cats].filter(c => c.questions.length > 0)
    .sort((a, b) => b.weakCount - a.weakCount || b.lapseTotal - a.lapseTotal || (a.mastery ?? 100) - (b.mastery ?? 100))
  const first = ranked[0]
  const second = ranked.find(c => c.type !== first?.type)
  const avg = zhAverageMastery(questions)
  const weakTotal = zhScorableQuestions(questions).filter(q => getMasteryScore(q) < 55).length
  useEffect(() => { scrollMainToTop() }, [])

  return <div key="zh-report" className="zh-wb-swap space-y-5">
    <section className="zh-wb-card flex flex-col gap-3 rounded-2xl border border-[#d6e5ec] p-5 sm:flex-row sm:items-center sm:justify-between md:p-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#245476]">易错模块与复习建议</p>
        <h2 className="mt-1 text-2xl font-bold text-[#1c3b4d]">错题分类报告</h2>
      </div>
      <Link to="/practice?subject=chinese" className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-[#c1d8e3] bg-white px-4 text-sm font-medium text-[#245476] hover:bg-[#eaf1f6]">去练习新题 →</Link>
    </section>

    {questions.length === 0 ? <section className="zh-wb-card rounded-2xl border border-[#d6e5ec] px-6 py-14 text-center text-sm text-[#7b95a4]">暂无错题</section> : <>
      {first && <section className="zh-wb-advice flex flex-col gap-3 rounded-2xl px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-semibold text-white">建议先补 {first.type}{second ? `，其次是 ${second.type}` : ''}</p>
        <button type="button" onClick={() => startSession(first.questions)} className="shrink-0 rounded-xl bg-white/15 px-4 py-2 text-xs font-semibold text-white hover:bg-white/25">复习 {first.type} →</button>
      </section>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['错题总数', questions.length],
          ['累计错误', questions.reduce((sum, q) => sum + q.wrongCount, 0)],
          ['薄弱题', weakTotal],
          ['平均掌握度', avg === null ? '—' : `${avg}%`],
        ].map(([label, value]) => <section key={label as string} className="zh-wb-stat rounded-2xl border border-[#d6e5ec] p-5">
          <span className="inline-flex rounded-lg bg-[#eaf1f6] px-2.5 py-1 text-[11px] font-semibold text-[#245476]">{label}</span>
          <strong className="mt-3 block text-3xl tabular-nums text-[#1c3b4d]">{value}</strong>
        </section>)}
      </div>

      <section>
        <h3 className="text-sm font-semibold text-[#1c3b4d]">优先补漏类别</h3>
        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          {ranked.slice(0, 3).map((cat, index) => {
            const style = typeStyle(cat.type)
            return <article key={cat.type} className="zh-wb-card flex flex-col rounded-2xl border border-[#d6e5ec] p-5" style={{ borderLeftColor: style.tone, borderLeftWidth: 4 }}>
              <div className="flex items-start justify-between gap-2">
                <div><span className="rounded-md bg-[#eaf1f6] px-2 py-0.5 text-[11px] font-semibold text-[#245476]">优先 {String(index + 1).padStart(2, '0')}</span><h4 className="mt-2 text-base font-semibold text-[#1c3b4d]">{cat.type}</h4></div>
                {cat.pending || cat.mastery === null ? <span className="rounded-md bg-[#edf3f7] px-2 py-0.5 text-[11px] font-medium text-[#6c899a]">待 AI 判分</span> : <strong className="text-xl tabular-nums text-[#245476]">{cat.mastery}%</strong>}
              </div>
              {cat.pending || cat.mastery === null
                ? <div className="mt-3 h-1.5 rounded-full bg-[repeating-linear-gradient(90deg,#d6e5ec_0_6px,transparent_6px_12px)]" />
                : <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#e3edf2]"><div className="h-full rounded-full" style={{ width: `${cat.mastery ?? 0}%`, background: style.tone }} /></div>}
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-[#f2f7fa] px-2 py-2"><dt className="text-[11px] text-[#7b95a4]">错题</dt><dd className="text-sm font-semibold tabular-nums text-[#1c3b4d]">{cat.questions.length}</dd></div>
                <div className="rounded-lg bg-[#f2f7fa] px-2 py-2"><dt className="text-[11px] text-[#7b95a4]">薄弱</dt><dd className="text-sm font-semibold tabular-nums text-[#1c3b4d]">{cat.pending ? '—' : cat.weakCount}</dd></div>
                <div className="rounded-lg bg-[#f2f7fa] px-2 py-2"><dt className="text-[11px] text-[#7b95a4]">已到期</dt><dd className="text-sm font-semibold tabular-nums text-[#1c3b4d]">{cat.dueCount}</dd></div>
              </dl>
              <button type="button" onClick={() => startSession(cat.questions)} className="mt-4 rounded-xl border border-[#c1d8e3] bg-white px-3 py-2 text-xs font-semibold text-[#245476] hover:bg-[#eaf1f6]">复习这一类</button>
            </article>
          })}
        </div>
      </section>

      <section className="zh-wb-card overflow-hidden rounded-2xl border border-[#d6e5ec]">
        <div className="border-b border-[#dce9ef] px-5 py-3.5"><h3 className="text-sm font-semibold text-[#1c3b4d]">各模块掌握度对比</h3></div>
        <div className="divide-y divide-[#e6eff3]">
          {cats.map(cat => {
            const style = typeStyle(cat.type)
            return <div key={cat.type} className="grid gap-3 px-5 py-3.5 sm:grid-cols-[110px_minmax(0,1fr)_180px] sm:items-center">
              <div className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold text-white" style={{ background: style.tone }}>{style.glyph}</span><span className="text-xs font-semibold text-[#1c3b4d]">{cat.type}</span></div>
              <div className="flex items-center gap-2">{cat.pending || cat.mastery === null ? <><div className="h-2 flex-1 rounded-full bg-[repeating-linear-gradient(90deg,#d6e5ec_0_6px,transparent_6px_12px)]" /><span className="shrink-0 text-[11px] font-medium text-[#6c899a]">待 AI 判分</span></> : <><div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e3edf2]"><div className="h-full rounded-full" style={{ width: `${cat.mastery}%`, background: style.tone }} /></div><strong className="w-10 text-right text-xs tabular-nums text-[#245476]">{cat.mastery}%</strong></>}</div>
              <span className="text-[11px] tabular-nums text-[#7b95a4]">{cat.pending ? '' : `薄弱 ${cat.weakCount} · `}到期 {cat.dueCount} · 共 {cat.questions.length} 题</span>
            </div>
          })}
        </div>
      </section>
    </>}
  </div>
}

/** 保留给共享行内展开使用的复习记录组件 */
export { ZhReviewHistory }
