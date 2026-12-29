import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { units, type StudyStep } from '../data/studyUnits'
import { db } from '../db/db'
import { recordUnitMiss } from '../db/studyCenter'
import { recordWrongAnswer } from '../utils/wrongbook'
import { todayStr } from '../utils/date'
import { pushToast } from '../store/toastStore'
import clsx from 'clsx'
import { Button, Dialog } from '../components/ui'
import './chineseExam.css'
import './companion.css'
import {
  papers, paperOf, paperFullScore, paperQuestions, loadQuestionMap, saveQuestionMap,
  questionPoints, isMissingStem, isEssay, hasVerifiedAnswer, hasOptions, answerOrPending, EXAM_DURATION_MINUTES,
  loadNavMemory, saveNavMemory, loadDraft, saveDraft, clearDraft, emptyDraft,
  loadRecords, addRecord, loadUnfinishedDrafts, visibleQuestions,
  type ExamDraft, type ExamMode, type ExamQuestion, type NavMemory, type NavPosition, type EssayMethod,
} from './zhExamStore'

const EMPTY_ASSETS: never[] = []

const MATH_TABLES: [string, string, string][] = [
  ['极限', '变量趋近某值时的变化趋势', '例：x 趋近 2 时，3x + 1 的极限为 7。'],
  ['左极限', '从小于 a 的一侧趋近 a', '比较两侧极限时，先限定 x < a，再用对应表达式。'],
  ['右极限', '从大于 a 的一侧趋近 a', '若左右极限存在但不相等，则该点的双侧极限不存在。'],
  ['等价无穷小', '两无穷小之比趋于 1', 'x → 0 时，sin x 与 x 等价。相加、相减时不能随意替换。'],
  ['连续', '极限等于函数值', '函数在 a 有定义，且 x → a 时 f(x) → f(a)。'],
  ['可去间断点', '极限存在但函数未定义或取值不同', '例如 f(x) = sin(x) / x 在 0 处未定义，补充 f(0) = 1 即可连续。'],
  ['导数', '差商的极限', 'f′(x) = lim (f(x+h) − f(x)) / h，其中 h → 0。'],
]

type ChineseItem = { step: StudyStep; stage: 'initial' | 'delayed' }
type ChineseAnswer = { pick: number; correct: boolean }

function shuffle<T>(list: T[]): T[] {
  const next = [...list]
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const temp = next[i]
    next[i] = next[j]
    next[j] = temp
  }
  return next
}

function createChineseItems(focusStepId?: string): ChineseItem[] {
  const steps = units.chinese.steps
  const focused = steps.find((step) => step.id === focusStepId)
  const ordered = focused ? [focused, ...shuffle(steps.filter((step) => step.id !== focused.id))] : shuffle(steps)
  return ordered.map((step) => {
    const stage: ChineseItem['stage'] = step.id === focused?.id ? 'initial' : Math.random() < 0.5 ? 'delayed' : 'initial'
    return { step, stage }
  })
}

function nextUnanswered(answers: Record<number, ChineseAnswer>, current: number, total: number) {
  for (let offset = 1; offset < total; offset++) {
    const candidate = (current + offset) % total
    if (!answers[candidate]) return candidate
  }
  return -1
}

function ChinesePractice() {
  const [params] = useSearchParams()
  const focusStep = params.get('step') ?? undefined
  const [items, setItems] = useState<ChineseItem[]>(() => createChineseItems(focusStep))
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<number, ChineseAnswer>>({})
  const [busy, setBusy] = useState(false)
  const [finished, setFinished] = useState(false)
  const [showResults, setShowResults] = useState(false)
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const lastFocus = useRef(focusStep)
  const finalizing = useRef(false)

  useEffect(() => {
    if (lastFocus.current === focusStep) return
    lastFocus.current = focusStep
    setItems(createChineseItems(focusStep))
    setIndex(0)
    setAnswers({})
    setBusy(false)
    setFinished(false)
    setShowResults(false)
    setStartedAt(Date.now())
  }, [focusStep])

  const item = items[index] ?? items[0]
  if (!item) return <div className="mx-auto w-full max-w-[1100px] px-[clamp(24px,4vw,65px)] py-10 text-sm text-[#506078]">暂无可练习的语文题目。</div>

  const { step, stage } = item
  const question = step[stage]
  const answer = answers[index] as ChineseAnswer | undefined
  const answeredCount = Object.keys(answers).length
  const score = items.reduce((count, _, itemIndex) => count + (answers[itemIndex]?.correct ? 1 : 0), 0)
  const wrongCount = items.length - score

  const finalize = async (finalAnswers: Record<number, ChineseAnswer>) => {
    if (busy || finished || finalizing.current) return
    finalizing.current = true
    setBusy(true)
    try {
      await db.transaction('rw', db.sessions, db.wrongQuestions, async () => {
        for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
          const selected = finalAnswers[itemIndex]
          if (!selected || selected.correct) continue
          const entry = items[itemIndex]
          await recordUnitMiss(units.chinese, entry.step.id, entry.stage, entry.step[entry.stage], selected.pick)
        }
        await db.sessions.add({ category: 'practice', subject: 'chinese', date: todayStr(), minutes: Math.max(1, Math.round((Date.now() - startedAt) / 60000)), createdAt: Date.now() })
      })
      setAnswers(finalAnswers)
      setFinished(true)
      setShowResults(true)
    } catch {
      pushToast({ icon: '!', title: '保存失败，请重试' })
    } finally {
      finalizing.current = false
      setBusy(false)
    }
  }

  const choose = async (optionIndex: number) => {
    if (busy || finished || finalizing.current) return
    if (answer?.pick === optionIndex) return
    const nextAnswer = { pick: optionIndex, correct: optionIndex === question.correct }
    const updated = { ...answers, [index]: nextAnswer }
    const next = nextUnanswered(updated, index, items.length)
    if (next === -1) {
      await finalize(updated)
      return
    }
    setAnswers(updated)
    setIndex(next)
  }

  const switchTo = (next: number) => {
    if (busy || next === index) return
    setIndex(next)
  }

  const reset = () => {
    setItems(createChineseItems(focusStep))
    setIndex(0)
    setAnswers({})
    setBusy(false)
    setFinished(false)
    setShowResults(false)
    setStartedAt(Date.now())
  }

  return <div className="mx-auto w-full max-w-[1100px] px-[clamp(24px,4vw,65px)] py-[clamp(24px,4vw,65px)]">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <h2 className="text-[clamp(24px,2vw,42px)] font-bold leading-tight text-slate-950">随机练习</h2>
      <Link to="/lessons?subject=chinese" className="shrink-0 rounded-lg border border-[#d8e3e8] bg-white px-4 py-2 text-sm text-[#245476] transition-colors hover:bg-[#e8f2f5]">← 返回讲课</Link>
    </div>

    {finished && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b6dfd5] bg-[#edf8f5] px-5 py-4">
      <div>
        <p className="text-sm font-semibold text-[#116454]">本轮练习已完成</p>
        <p className="mt-0.5 text-xs leading-5 text-[#3d6b61]">答对 {score} / {items.length} 题{wrongCount > 0 ? '，' + wrongCount + ' 题已记录到语文错题本' : '，全部答对'}。</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setShowResults(true)}>查看答案解析</Button>
        {wrongCount > 0 && <Link to="/wrongbook?subject=chinese" className="rounded-lg border border-[#9ad6c6] bg-white px-4 py-2 text-sm text-[#116454] transition-colors hover:bg-[#f3fbf8]">去语文错题本 →</Link>}
        <button type="button" className="academy-action" onClick={reset}>再练一轮 →</button>
      </div>
    </div>}

    <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
      <section className="rounded-2xl border border-[#d8e3e8] bg-white p-5 shadow-[var(--shadow-card)] sm:p-7">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md bg-[#e3eef2] px-2 py-0.5 font-semibold text-[#245476]">{step.kind}</span>
          <span className="text-[#506078]">{step.title}</span>
          <span className="text-[#506078]">· 第 {index + 1} / {items.length} 题</span>
        </div>
        <h3 className="mt-4 text-[clamp(20px,1.65vw,28px)] font-bold leading-snug text-slate-950">{question.prompt}</h3>
        <div className="academy-options" role="group" aria-label="答案选项">
          {question.options.map((option, optionIndex) => <button key={optionIndex} type="button" disabled={busy || finished} aria-pressed={(answer?.pick ?? -1) === optionIndex} onClick={() => void choose(optionIndex)}>{'ABCD'[optionIndex]}　{option}</button>)}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <button type="button" disabled={index === 0 || busy} onClick={() => switchTo(index - 1)} className="rounded-lg border border-[#d8e3e8] bg-white px-4 py-2 text-sm text-[#245476] transition-colors hover:bg-[#e8f2f5] disabled:cursor-not-allowed disabled:opacity-40">← 返回上一题</button>
          <span className="text-xs leading-5 text-[#506078]">{busy ? '正在保存本轮结果…' : finished ? '本轮已完成，可查看答案与解析。' : '选择答案后自动进入下一题，全部完成后查看答案与解析。'}</span>
        </div>
      </section>

      <aside className="rounded-2xl border border-[#d8e3e8] bg-white p-4 shadow-[var(--shadow-card)] lg:sticky lg:top-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-950">题目切换</h3>
          <span className="text-xs text-[#506078]">已答 {answeredCount} / {items.length}</span>
        </div>
        <div className="mt-3 grid gap-2">
          {items.map((entry, itemIndex) => {
            const state = answers[itemIndex] as ChineseAnswer | undefined
            const active = itemIndex === index
            return <button key={entry.step.id} type="button" disabled={busy} aria-current={active ? 'step' : undefined} onClick={() => switchTo(itemIndex)} className={clsx('flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed', active ? 'border-[#245476] bg-[#e3eef2]' : state ? 'border-[#d8e3e8] bg-[#f7fafb]' : 'border-transparent hover:bg-[#f2f7f8]')}>
              <span className={clsx('grid h-6 w-6 shrink-0 place-items-center rounded-md text-[11px] font-semibold', active ? 'bg-[#245476] text-white' : state ? 'bg-[#e3eef2] text-[#245476]' : 'bg-[#eef2f5] text-[#506078]')}>{itemIndex + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium text-[#182c45]">{entry.step.title}</span>
                <span className="block text-[10px] text-[#6b7c8d]">{state ? '已作答' : '未作答'}</span>
              </span>
            </button>
          })}
        </div>
      </aside>
    </div>

    {finished && showResults && <Dialog
      title="练习结果"
      description={`答对 ${score} / ${items.length} 题${wrongCount > 0 ? '，' + wrongCount + ' 题已记录到语文错题本' : '，全部答对'}。`}
      onClose={() => setShowResults(false)}
      footer={<>
        {wrongCount > 0 && <Link to="/wrongbook?subject=chinese" className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">去语文错题本</Link>}
        <Button variant="secondary" onClick={() => setShowResults(false)}>关闭</Button>
        <Button onClick={reset}>再练一轮</Button>
      </>}
    >
      <div className="chinese-practice-results grid gap-3">
        {items.map((entry, itemIndex) => {
          const selected = answers[itemIndex] as ChineseAnswer | undefined
          const entryQuestion = entry.step[entry.stage]
          return <article key={entry.step.id} className="rounded-xl border border-[#d8e3e8] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#245476]">第 {itemIndex + 1} 题 · {entry.step.title}</span>
              <span className={clsx('rounded-full px-2 py-0.5 text-[11px] font-semibold', selected?.correct ? 'bg-[#e6f6f1] text-[#116454]' : 'bg-[#fff2e3] text-[#934713]')}>{selected?.correct ? '答对' : '答错'}</span>
            </div>
            <p className="mt-2 text-sm font-semibold leading-6 text-slate-950">{entryQuestion.prompt}</p>
            <div className="mt-3 grid gap-1 text-sm leading-6 text-[#182c45]">
              <p><span className="text-[#506078]">你的答案：</span>{selected ? `${'ABCD'[selected.pick]}. ${entryQuestion.options[selected.pick]}` : '未作答'}</p>
              <p><span className="text-[#506078]">正确答案：</span>{'ABCD'[entryQuestion.correct]}. {entryQuestion.options[entryQuestion.correct]}</p>
            </div>
            <p className="mt-2 rounded-lg bg-[#f2f7f8] px-3 py-2 text-sm leading-6 text-[#182c45]"><span className="font-medium text-[#245476]">解析：</span>{entryQuestion.why}</p>
          </article>
        })}
      </div>
    </Dialog>}
  </div>
}

const btn = 'min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 hover:border-blue-300 disabled:opacity-40'
const primary = 'min-h-11 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40'
const paperTitle = (year: number) => `${year} 年浙江省普通高校专升本《大学语文》真题`
const modeLabel = (mode: ExamMode) => mode === 'exam' ? '考试模式' : '练习模式'
const modeNoun = (mode: ExamMode) => mode === 'exam' ? '考试' : '练习'
const enterLabel = (mode: ExamMode, hasUnfinished = false) =>
  hasUnfinished ? `继续${modeNoun(mode)}` : (mode === 'exam' ? '进入考场并开始计时' : '开始练习')
const formatClock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return [Math.floor(total / 3600), Math.floor(total % 3600 / 60), total % 60].map(part => String(part).padStart(2, '0')).join(':')
}
const answeredCountOf = (draft: ExamDraft) => Object.keys(draft.answers).filter(no => Boolean(draft.answers[Number(no)]?.trim())).length
const remainOf = (draft: ExamDraft | null) => draft?.mode === 'exam' && draft.deadlineAt ? Math.max(0, draft.deadlineAt - Date.now()) : 0
const ProgressBar = ({ value, max, tone = 'blue' }: { value: number; max: number; tone?: 'blue' | 'amber' }) =>
  <div className={`mt-2 h-1 overflow-hidden rounded-full ${tone === 'amber' ? 'bg-amber-100' : 'bg-blue-100'}`}>
    <span className={`block h-full rounded-full ${tone === 'amber' ? 'bg-amber-500' : 'bg-blue-500'}`} style={{ width: `${max > 0 ? Math.min(100, Math.round(value / max * 100)) : 0}%` }} />
  </div>
const assetAttemptId = (year: number) => `zh-${year}`
type PdfState = 'checking' | 'ready' | 'missing'
/** 与数学 Exam.tsx 一致：用 HEAD 探测原卷 PDF 是否真的挂载，缺卷时显示红字并禁止开始计时。 */
const probePdf = async (url: string): Promise<boolean> => {
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' })
    return res.ok && /pdf/i.test(res.headers.get('content-type') || '')
  } catch { return false }
}

/** 拍照/图片先压缩再入库，避免本机存储被大图占满。 */
async function fileToDataUrl(file: File): Promise<string> {
  if (file.type === 'application/pdf') {
    if (file.size > 8 * 1024 * 1024) throw new Error('PDF 文件不能超过 8MB')
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('文件读取失败'))
      reader.readAsDataURL(file)
    })
  }
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法处理图片')
    ctx.drawImage(bitmap, 0, 0, width, height)
    return canvas.toDataURL('image/jpeg', 0.72)
  } finally {
    bitmap.close()
  }
}

const recordViewButton = 'min-h-8 shrink-0 rounded-lg border border-[#d8e3e8] bg-white px-3 text-xs font-semibold text-[#245476] transition hover:bg-[#e3eef2]'

function ChineseExamList({ nav, onStart, onResume, onReview, onOpenOverview, updateSettings }: {
  nav: NavMemory
  onStart: (year: number) => void
  onResume: (draft: ExamDraft) => void
  onReview: (year: number) => void
  onOpenOverview: (year: number) => void
  updateSettings: (patch: Partial<NavMemory>) => void
}) {
  const [selectedYear, setSelectedYear] = useState<number>(() => nav.year ?? papers[0]?.year ?? 2025)
  const [modeFilter, setModeFilter] = useState<'all' | ExamMode>('all')
  const [showUnfinished, setShowUnfinished] = useState(false)
  const [pdfStates, setPdfStates] = useState<Record<number, PdfState>>({})
  const selected = paperOf(selectedYear)
  const unfinished = loadUnfinishedDrafts()
  const records = loadRecords()
  useEffect(() => {
    let active = true
    setPdfStates(Object.fromEntries(papers.map(paper => [paper.year, 'checking' as PdfState])))
    for (const paper of papers) void probePdf(paper.paperUrl).then(ready => {
      if (active) setPdfStates(prev => ({ ...prev, [paper.year]: ready ? 'ready' : 'missing' }))
    })
    return () => { active = false }
  }, [])
  const filtered = modeFilter === 'all' ? unfinished : unfinished.filter(draft => draft.mode === modeFilter)
  const resume = filtered[0] || null
  const answeredOf = answeredCountOf
  const selectedDraft = loadDraft(selectedYear)
  const selectedTaking = selectedDraft?.stage === 'taking' ? selectedDraft : null

  return <div className="zh-exam-list min-h-full bg-slate-50 p-4 md:p-6">
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-nowrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold text-slate-900">大学语文历年真题</h2>
        <Link className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-[#d8e3e8] bg-white px-3 text-xs font-semibold text-[#245476] transition hover:bg-[#e3eef2]" to="/study?subject=chinese">← 返回语文学习中心</Link>
      </div>
      {records.length > 0 && <details className="mt-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
        <summary className="cursor-pointer text-xs font-semibold text-[#245476]">历次作答记录（{records.length}）</summary>
        <div className="zh-record-scroll mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto overscroll-contain pr-1">
          {records.map((item, i) => {
            const draft = loadDraft(item.year)
            const latestResult = draft?.stage === 'result' && draft.submittedAt === item.submittedAt
            return <div key={item.id || i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs text-slate-500">
              <span>{paperTitle(item.year)} · {new Date(item.submittedAt).toLocaleString('zh-CN', { hour12: false })} · {modeLabel(item.mode)} · 用时 {item.minutes} 分钟 · 大学语文</span>
              <div className="flex items-center gap-2">
                <b className="text-sm text-slate-900">{item.score} / {paperFullScore(item.year)}</b>
                <button type="button" onClick={() => latestResult ? onReview(item.year) : onOpenOverview(item.year)} className={recordViewButton}>查看</button>
              </div>
            </div>
          })}
        </div>
      </details>}
      {resume && <div className="mt-3 flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-amber-900">有一场未结束的{modeNoun(resume.mode)} · {paperTitle(resume.year)}</h3>
          <p className="mt-1 text-xs text-amber-800">已答 {answeredOf(resume)} / {paperOf(resume.year)?.questions.length ?? 0} 题{resume.mode === 'exam' ? ` · 剩余 ${formatClock(remainOf(resume))}` : ''} · 倒计时按最初截止时间继续，已超时将自动交卷。</p>
          <ProgressBar value={answeredOf(resume)} max={paperOf(resume.year)?.questions.length ?? 0} tone="amber" />
        </div>
        <button type="button" onClick={() => onResume(resume)} className="min-h-11 shrink-0 rounded-xl bg-amber-900 px-5 py-2.5 text-sm font-medium text-white">继续{modeNoun(resume.mode)}</button>
      </div>}
      {unfinished.length > 0 && <section className="mt-2 rounded-xl border border-amber-100 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" aria-expanded={showUnfinished} onClick={() => setShowUnfinished(!showUnfinished)} className="text-xs font-semibold text-amber-900">
            {showUnfinished ? '▼' : '▶'} 查看全部未结束答卷与恢复副本（{filtered.length}）
          </button>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="未结束答卷模式筛选">
            {([['all', '全部'], ['practice', '练习模式'], ['exam', '考试模式']] as const).map(([value, label]) =>
              <button key={value} type="button" aria-pressed={modeFilter === value}
                onClick={() => {
                  setModeFilter(value)
                  if (value !== 'all') updateSettings({ mode: value })
                }}
                className={`min-h-9 rounded-lg px-3 py-1.5 text-xs ${modeFilter === value ? 'bg-amber-900 font-semibold text-white' : 'border border-slate-200 text-slate-600 hover:border-amber-300'}`}>{label}</button>)}
          </div>
        </div>
        {showUnfinished && <div className="mt-2 divide-y divide-slate-100">
          {filtered.map(draft => <div key={draft.year} data-testid="unfinished-row" className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs text-slate-700">
            <span className="min-w-0 flex-1">{paperTitle(draft.year)}
              <span className="mt-0.5 block text-slate-500">{new Date(draft.startedAt).toLocaleString('zh-CN', { hour12: false })} · {modeLabel(draft.mode)} · 已答 {answeredOf(draft)} 题 · 大学语文</span>
            </span>
            <button type="button" onClick={() => onResume(draft)} className={recordViewButton}>查看</button>
          </div>)}
          {!filtered.length && <p className="py-2 text-xs text-slate-400">该模式下暂无未结束答卷</p>}
        </div>}
      </section>}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
        {(['practice', 'exam'] as ExamMode[]).map(mode =>
          <button key={mode} type="button" aria-pressed={nav.mode === mode} onClick={() => updateSettings({ mode })}
            className={`min-h-9 rounded-lg px-3 py-1.5 ${nav.mode === mode ? 'bg-blue-600 font-semibold text-white' : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-300'}`}>{mode === 'exam' ? '模拟考试' : '自由练习'}</button>)}
      </div>
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">选择一套真题</h2>
            <span className="text-xs text-slate-400">{papers.length} 套</span>
          </div>
          {papers.length ? <div className="grid gap-3 sm:grid-cols-2">
            {papers.map(paper => {
            const draft = loadDraft(paper.year)
            const taking = draft?.stage === 'taking' ? draft : null
            const yearRecords = records.filter(item => item.year === paper.year)
            const badge = taking
              ? { label: '进行中', tone: 'bg-blue-50 text-blue-700' }
              : yearRecords.length
                ? { label: `已作答 ${yearRecords.length} 次 · 最高 ${Math.max(...yearRecords.map(item => item.score))} / ${paper.totalScore}`, tone: 'bg-amber-50 text-amber-700' }
                : { label: '未开始', tone: 'bg-slate-100 text-slate-500' }
            const pdfState = pdfStates[paper.year]
            const totalQ = paper.questions.length
            const answeredN = taking ? answeredCountOf(taking) : 0
            return <button type="button" key={paper.paperId} aria-pressed={selectedYear === paper.year}
              onClick={() => setSelectedYear(paper.year)}
              className={`rounded-2xl border bg-white p-4 text-left ${selectedYear === paper.year ? 'border-blue-300 ring-2 ring-blue-100' : 'border-slate-200 hover:border-blue-200'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="text-3xl font-semibold">{paper.year}</div>
                <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold leading-none ${badge.tone}`}><i aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />{badge.label}</span>
              </div>
              <div className="mt-3 text-sm font-semibold">浙江专升本 · 大学语文</div>
              <div className="mt-1.5 text-xs text-slate-400">{paper.durationMinutes} 分钟 · 满分 {paper.totalScore}</div>
              <div className="mt-3 border-t border-dashed border-slate-200 pt-2.5 text-xs">
                {taking ? <div className="text-slate-500">
                  <div>已答 {answeredN} / {totalQ} 题{taking.mode === 'exam' ? ` · 剩余 ${formatClock(remainOf(taking))}` : ' · 自由练习不限时'}</div>
                  <ProgressBar value={answeredN} max={totalQ} />
                </div> : pdfState === 'missing' ? <div className="text-rose-600">原卷 PDF 未挂载，补齐后才能开始计时</div>
                  : <div className="text-slate-500">{pdfState === 'ready' ? '原卷可打开' : '正在检测原卷…'}</div>}
              </div>
            </button>
          })}
          </div> : <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">暂无真题</div>}
        </section>
        <aside>
          <div className="sticky top-6 rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold text-blue-600">当前选择</p>
            <p className="mt-3 text-5xl font-semibold">{selected?.year ?? '—'}</p>
            <h3 className="mt-2 font-semibold">浙江专升本 · 大学语文</h3>
            <p className="mt-4 text-sm leading-6 text-slate-500">{selected?.durationMinutes ?? 150} 分钟 · {selected?.totalScore ?? 150} 分<br />自动保存 · 题号导航 · 电子作答</p>
            {selectedTaking && <div className="mt-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-3 text-xs text-blue-800">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">进行中</span>
                <span className="tabular-nums">{selectedTaking.mode === 'exam' ? `剩余 ${formatClock(remainOf(selectedTaking))}` : modeLabel(selectedTaking.mode)}</span>
              </div>
              <div className="mt-1.5">已答 {answeredCountOf(selectedTaking)} / {selected?.questions.length ?? 0} 题</div>
              <ProgressBar value={answeredCountOf(selectedTaking)} max={selected?.questions.length ?? 0} />
            </div>}
            {pdfStates[selectedYear] === 'missing' && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-[11px] leading-5 text-rose-600">原卷 PDF 未挂载 · 补齐后才能开始计时</p>}
            {selectedTaking ? <button type="button" onClick={() => onResume(selectedTaking)} className={`${primary} mt-5 w-full`}>继续{modeNoun(selectedTaking.mode)}</button>
              : selectedDraft?.stage === 'result' ? <button type="button" onClick={() => onReview(selectedYear)} className={`${primary} mt-5 w-full`}>查看最近答卷</button>
              : <button type="button" disabled={!selected || pdfStates[selectedYear] !== 'ready'} onClick={() => selected && onStart(selected.year)} className={`${primary} mt-5 w-full`}>{pdfStates[selectedYear] === 'checking' ? '正在检测原卷…' : pdfStates[selectedYear] === 'missing' ? '原卷未就绪 · 暂时无法开始' : nav.mode === 'exam' ? '查看须知并进入考场' : '查看须知并开始练习'}</button>}
            {pdfStates[selectedYear] === 'ready' && <a href={selected?.paperUrl} target="_blank" rel="noreferrer" className="mt-3 block text-center text-xs text-slate-500 underline">仅预览原卷</a>}
          </div>
        </aside>
      </div>
    </div>
  </div>
}

/** 高级「调整答题卡」：借鉴数学真题页，按当前题逐条覆盖原卷题号 / 题型 / 分值，仅存本机，不改题库源文件。 */
const zhKindOf = (q: ExamQuestion) => q.subType === 'essay' ? 'essay' : q.subType === 'practical' ? 'practical' : q.subType === 'reading' ? 'reading' : q.type

function ZhQuestionMapEditor({ year }: { year: number }) {
  const [items, setItems] = useState<ExamQuestion[]>(() => loadQuestionMap(year) || paperQuestions(year))
  const [activeIndex, setActiveIndex] = useState(0)
  const [msg, setMsg] = useState('')
  const active = items[Math.min(activeIndex, Math.max(0, items.length - 1))]
  const patch = (patch: Partial<ExamQuestion>) => {
    if (!active) return
    setItems(prev => prev.map(q => q.number === active.number ? { ...q, ...patch } : q))
  }
  const add = () => {
    const nextNo = Math.max(0, ...items.map(q => q.number)) + 1
    setItems(prev => [...prev, { id: `${year}-custom-${nextNo}`, type: 'subjective', subType: 'reading', number: nextNo, section: '阅读分析题', question: '（按原卷补充的答题记录）', answer: '', analysis: '', points: 1, sourceYear: year, sourceQuestionNo: String(nextNo) }])
    setActiveIndex(items.length)
    setMsg(`已添加第 ${nextNo} 条答题记录，请点「保存答题卡」生效。`)
  }
  const removeLast = () => {
    if (items.length <= 1) return
    setItems(prev => prev.slice(0, -1))
    setActiveIndex(prev => Math.max(0, Math.min(prev, items.length - 2)))
    setMsg('已移除末条记录，已有答案不会被清除。')
  }
  const save = () => { saveQuestionMap(year, [...items].sort((a, b) => a.number - b.number)); setMsg('已保存到本机，进入作答后按新答题卡生效。') }
  const reset = () => { saveQuestionMap(year, null); setItems(paperQuestions(year)); setActiveIndex(0); setMsg('已恢复原卷默认答题卡。') }
  return <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
    <p className="text-xs font-semibold text-amber-900">按原卷调整答题卡，不改写原题</p>
    <p className="mt-1 text-[11px] leading-5 text-amber-800">更改题型、题号或分值不会清除已写答案；当前共 {items.length} 条答题记录。选好记录后逐条修改，最后点「保存答题卡」。</p>
    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_1fr]">
      <label className="text-xs text-amber-900">选择答题记录
        <select aria-label="选择答题记录" value={active?.number ?? ''} onChange={e => setActiveIndex(items.findIndex(q => q.number === Number(e.target.value)))} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2">
          {items.map((q, index) => <option key={`${q.id}-${index}`} value={q.number}>第 {q.number} 条 · {q.section}</option>)}
        </select>
      </label>
      <label className="text-xs text-amber-900">原卷题号
        <input aria-label="原卷题号" type="number" min={1} max={200} value={active?.number ?? 1} onChange={e => patch({ number: Math.max(1, Number(e.target.value) || 1) })} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2" />
      </label>
      <label className="text-xs text-amber-900">题型
        <select aria-label="当前题型" value={active ? zhKindOf(active) : 'single'} onChange={e => {
          const v = e.target.value
          if (v === 'single' || v === 'blank') patch({ type: v, subType: undefined, section: v === 'single' ? '选择题' : '填空题' })
          else patch({ type: 'subjective', subType: v as 'reading' | 'practical' | 'essay', section: v === 'essay' ? '作文' : v === 'practical' ? '应用文写作' : '阅读分析题' })
        }} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2">
          <option value="single">选择题</option><option value="blank">填空题</option><option value="reading">阅读分析题</option><option value="practical">应用文写作</option><option value="essay">作文</option>
        </select>
      </label>
      <label className="text-xs text-amber-900">分值
        <input aria-label="本题分值" type="number" min={0} max={100} value={active ? questionPoints(active) : 0} onChange={e => patch({ points: Math.max(0, Number(e.target.value) || 0) })} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2" />
      </label>
    </div>
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" onClick={add} className="min-h-9 rounded-lg bg-white px-3 text-xs font-medium text-blue-700">＋ 添加一个答题记录（保留已有答案）</button>
      <button type="button" onClick={removeLast} className="min-h-9 rounded-lg bg-white px-3 text-xs font-medium text-blue-700">− 移除末条</button>
      <button type="button" onClick={save} className="min-h-9 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white">保存答题卡</button>
      <button type="button" onClick={reset} className="min-h-9 rounded-lg bg-white px-3 text-xs font-medium text-slate-600">恢复原卷默认</button>
    </div>
    {msg && <p role="status" className="mt-2 text-[11px] leading-5 text-amber-800">{msg}</p>}
  </div>
}

function ChineseExamOverview({ year, nav, updateSettings, onEnter, onBack, onResume, onReview }: {
  year: number
  nav: NavMemory
  updateSettings: (patch: Partial<NavMemory>) => void
  onEnter: (year: number) => void
  onBack: () => void
  onResume: (draft: ExamDraft) => void
  onReview: (year: number) => void
}) {
  const paper = paperOf(year)
  const draft = loadDraft(year)
  const records = loadRecords().filter(item => item.year === year)
  const hasUnfinished = draft?.stage === 'taking'
  const fullScore = paperFullScore(year)
  const bestScore = records.length ? Math.max(...records.map(item => item.score)) : null
  const [pdfState, setPdfState] = useState<PdfState>('checking')
  const [pdfNonce, setPdfNonce] = useState(0)
  useEffect(() => {
    if (!paper) return
    let active = true
    setPdfState('checking')
    void probePdf(paper.paperUrl).then(ready => { if (active) setPdfState(ready ? 'ready' : 'missing') })
    return () => { active = false }
  }, [paper, pdfNonce])
  if (!paper) return null

  return <div className="zh-exam-overview min-h-full bg-slate-50 p-4 md:p-6">
    <div className="mx-auto max-w-4xl rounded-3xl border border-slate-200 bg-white p-5 md:p-7">
      <div className="flex flex-nowrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="text-xs text-slate-500">← 返回真题库</button>
        <Link className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-[#d8e3e8] bg-white px-3 text-xs font-semibold text-[#245476] transition hover:bg-[#e3eef2]" to="/study?subject=chinese">← 返回语文学习中心</Link>
      </div>
      {pdfState === 'missing' && <div role="alert" data-testid="zh-exam-missing-alert" className="mt-5 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-6 text-rose-800">
        <span aria-hidden="true" className="mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-rose-500 text-[10px] font-bold text-white">!</span>
        <div className="flex-1">
          <p className="font-semibold text-rose-900">原卷 PDF 暂未挂载，暂时无法开始计时</p>
          <p className="mt-0.5 text-rose-700">{year} 年大学语文原卷没有找到对应文件（404）。把原卷放进资料目录后，点「重新检测原卷」即可开始——缺卷期间不会开始计时。</p>
        </div>
        <button type="button" onClick={() => setPdfNonce(v => v + 1)} className="min-h-9 shrink-0 rounded-lg bg-white px-3 text-xs font-semibold text-rose-800">重新检测原卷</button>
      </div>}
      {records.length > 0 && <details className="mt-3 rounded-xl border border-slate-200 px-4 py-2.5">
        <summary className="cursor-pointer text-xs font-semibold text-[#245476]">历次作答记录（{records.length}）</summary>
        <div className="zh-record-scroll mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto overscroll-contain pr-1">
          {records.map((item, i) => <div key={item.id || i} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs text-slate-500">
            <span>{new Date(item.submittedAt).toLocaleString('zh-CN', { hour12: false })} · {modeLabel(item.mode)} · 用时 {item.minutes} 分钟 · 大学语文</span>
            <div className="flex items-center gap-2">
              <b className="text-sm text-slate-900">{item.score} / {fullScore}</b>
              <button type="button" onClick={() => onReview(year)} className={recordViewButton}>查看</button>
            </div>
          </div>)}
        </div>
      </details>}
      {hasUnfinished && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-2.5 text-xs leading-6 text-[#245476]">
        <span>有一场未结束的{modeNoun(draft?.mode || nav.mode)} · 答卷已恢复，倒计时按最初截止时间继续；已超时的答卷将自动交卷。（已答 {answeredCountOf(draft!)} 题）</span>
        <button type="button" onClick={() => draft && onResume(draft)} className={recordViewButton}>查看</button>
      </div>}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-2.5 text-xs text-slate-600">
        <span className="font-semibold text-blue-700">本卷作答统计</span>
        <span>累计作答 <b className="text-slate-900">{records.length}</b> 次</span>
        <span>最高分（客观题自动分） <b className="text-slate-900">{bestScore ?? '—'}</b> / {fullScore}</span>
        <span>最近得分（客观题自动分） <b className="text-slate-900">{records[0]?.score ?? '—'}</b> / {fullScore}</span>
        <span>最近用时 <b className="text-slate-900">{records[0]?.minutes ?? '—'}</b> 分钟</span>
      </div>
      <p className="mt-4 text-xs font-semibold tracking-widest text-blue-600">电脑端模拟考试</p>
      <h1 className="mt-2 text-2xl font-semibold md:text-3xl">{paperTitle(year)}</h1>
      <div className="mt-5 grid gap-6 md:grid-cols-[1fr_250px]">
        <section>
          <h2 className="font-semibold">完整作答与客观题自动核分</h2>
          <div className="mt-3 space-y-3 rounded-2xl border border-blue-100 bg-blue-50/50 p-4">
            <p className="text-xs font-semibold text-slate-700">选择作答方式</p>
            <label className="flex items-start gap-2 text-xs leading-6 text-slate-600">
              <input type="radio" name="zh-exam-mode" value="practice" checked={nav.mode === 'practice'} onChange={() => updateSettings({ mode: 'practice' })} className="mt-1.5" />
              自由练习 · 可自选「即时对答案」或「自主对答案」（什么时候想看答案都可以），不限时
            </label>
            <label className="flex items-start gap-2 text-xs leading-6 text-slate-600">
              <input type="radio" name="zh-exam-mode" value="exam" checked={nav.mode === 'exam'} onChange={() => updateSettings({ mode: 'exam' })} className="mt-1.5" />
              模拟考试 · 全程不即时判分，150 分钟倒计时，交卷后统一核对
            </label>
            <p className="text-[11px] leading-6 text-slate-500">在线开始，作答自动暂存在本机；刷新或退出后可恢复进度，模拟考试按最初截止时间继续计时。判错且有作答的题目会自动写入语文错题本，带真题来源。</p>
          </div>
          <ol className="mt-4 space-y-3 text-sm leading-7 text-slate-600">
            <li>01 · 左侧保留完整原卷与材料，右侧输入电子答案。</li>
            <li>02 · 选择题点选；填空、阅读、应用文与作文键入，自由练习可即时或自主对答案；客观题自动判分，主观题待 AI 判分。</li>
            <li>03 · 作文支持直接打字，也可自备纸张手写后拍照或上传文件。</li>
            <li>04 · 可标记复查题，题号导航支持左／右切换、显隐与加宽答题区。</li>
            <li>05 · 每次编辑自动暂存，已保存的作答刷新可恢复；模拟考试退出不暂停计时。</li>
            <li>06 · 交卷后按 150 分卷面分值显示客观题自动得分与逐题解析，主观题由 AI 老师判分；客观错题同步到语文错题本。</li>
          </ol>
          <div className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-6 text-amber-800">当前答题卡结构已逐页对照本地原卷核验，题干仍以原卷为准；客观题 40 分、阅读分析 40 分、写作 70 分（应用文 20 + 作文 50），合计 150 分。主观题（阅读分析、应用文、作文）正误与得分后续由 AI 老师判定，本页不计入自动得分。</div>
          <details className="mt-4">
            <summary className="cursor-pointer text-xs text-slate-500">调整答题卡（高级）</summary>
            <div className="mt-3"><ZhQuestionMapEditor year={year} /></div>
          </details>
        </section>
        <aside className="rounded-2xl bg-slate-50 p-5">
          <p className="text-xs text-slate-400">试卷信息</p>
          <p className="mt-4 text-lg font-semibold">大学语文</p>
          <p className="mt-3 text-sm text-slate-500">{paper.durationMinutes} 分钟 · {fullScore} 分</p>
          <p className="mt-3 text-xs leading-6 text-slate-500">自动保存 · 题号导航 · 电子作答</p>
          {hasUnfinished && draft?.stage === 'taking' && <div className="mt-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-3 text-xs text-blue-800">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">进行中</span>
              <span className="tabular-nums">{draft.mode === 'exam' ? `剩余 ${formatClock(remainOf(draft))}` : modeLabel(draft.mode)}</span>
            </div>
            <div className="mt-1.5">已答 {answeredCountOf(draft)} / {paper.questions.length} 题</div>
            <ProgressBar value={answeredCountOf(draft)} max={paper.questions.length} />
          </div>}
          {pdfState === 'missing' && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-[11px] leading-5 text-rose-600">原卷 PDF 未挂载 · 补齐后才能开始计时</p>}
          <button type="button" disabled={pdfState !== 'ready'} onClick={() => onEnter(year)} className={`${primary} mt-6 w-full`}>{pdfState === 'checking' ? '正在检测原卷…' : pdfState === 'missing' ? '原卷未就绪 · 暂时无法开始' : enterLabel(nav.mode, hasUnfinished)}</button>
          {pdfState === 'ready' && <a href={paper.paperUrl} target="_blank" rel="noreferrer" className="mt-3 block text-center text-xs text-slate-500 underline">仅预览原卷</a>}
        </aside>
      </div>
    </div>
  </div>
}

function ChineseExamTaking({ year, nav, updateNav, onBack, backLabel }: {
  year: number
  nav: NavMemory
  updateNav: (patch: Partial<NavMemory>) => void
  onBack: () => void
  backLabel: string
}) {
  const [draft, setDraft] = useState<ExamDraft>(() => {
    const existing = loadDraft(year)
    if (existing?.stage === 'result') return existing
    if (existing && existing.stage === 'taking') {
      if (existing.mode === 'exam' && !existing.deadlineAt) {
        const next = { ...existing, deadlineAt: Date.now() + EXAM_DURATION_MINUTES * 60000 }
        saveDraft(next)
        return next
      }
      return { ...existing, marks: Array.isArray(existing.marks) ? existing.marks : [] }
    }
    const fresh = emptyDraft(year, nav.mode, nav.scope, nav.section, nav.answerMode)
    saveDraft(fresh)
    return fresh
  })
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [showReview, setShowReview] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [navFilter, setNavFilter] = useState<'all' | 'unanswered' | 'marked'>('all')
  const [mobileTab, setMobileTab] = useState<'paper' | 'answer'>('paper')
  const [wideNav, setWideNav] = useState(false)
  const [showTimer, setShowTimer] = useState(true)
  const [pdfState, setPdfState] = useState<PdfState>('checking')
  const [pdfNonce, setPdfNonce] = useState(0)
  const [focusedQuestion, setFocusedQuestion] = useState<number | null>(null)
  const [uploadBusy, setUploadBusy] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const paper = paperOf(year)
  const assets = useLiveQuery(() => db.examAssets.where('attemptId').equals(assetAttemptId(year)).toArray(), [year]) ?? EMPTY_ASSETS
  const assetCounts: Record<number, number> = {}
  for (const asset of assets) assetCounts[asset.questionNo] = (assetCounts[asset.questionNo] || 0) + 1
  const questions = visibleQuestions(year, draft.scope, draft.section)
  const scorable = questions.filter(q => !isMissingStem(q))
  const allScorable = paperQuestions(year).filter(q => !isMissingStem(q))
  const fullScore = paperFullScore(year)
  /** 前端只自动判客观题（选择 / 填空）；主观题与作文留待 AI 老师判分，不计入自动得分与错题本。 */
  const scoreOf = (q: ExamQuestion, ratings: Record<number, boolean>, answers: Record<number, string>) => {
    if (q.type === 'subjective' || !hasVerifiedAnswer(q)) return 0
    return q.type === 'single'
      ? (answers[q.number] === q.answer ? questionPoints(q) : 0)
      : (ratings[q.number] === true ? questionPoints(q) : 0)
  }
  const current = questions[Math.min(draft.index, Math.max(0, questions.length - 1))]
  const marks = Array.isArray(draft.marks) ? draft.marks : []
  const essayMethods = draft.essayMethods || {}
  const submittingRef = useRef(false)

  const update = (patch: Partial<ExamDraft>) => {
    setDraft(currentDraft => {
      const next = { ...currentDraft, ...patch }
      saveDraft(next)
      return next
    })
  }
  const toggleMark = (number: number) => {
    update({ marks: marks.includes(number) ? marks.filter(item => item !== number) : [...marks, number] })
  }
  const submit = async (auto = false) => {
    if (!paper || saving || submittingRef.current || draft.stage === 'result') return
    submittingRef.current = true
    setSaving(true)
    try {
      const ratings = { ...draft.ratings }
      if (draft.mode === 'practice' && (draft.answerMode || 'instant') === 'instant' && !auto) {
        for (const q of scorable) {
          // 仅对有已核实参考答案的填空题自动核对；主观题/作文留待 AI 判分，缺答案题一律不自动判错。
          if (q.type === 'blank' && hasVerifiedAnswer(q) && ratings[q.number] === undefined && draft.answers[q.number]?.trim()) {
            ratings[q.number] = draft.answers[q.number].trim() === q.answer.trim()
          }
        }
      }
      // 主观题不写 ratings，也不计入自动得分与错题本；后续由 AI 老师判正误。
      let wrongCount = 0
      if (!draft.recorded) {
        const recordedWrong = loadDraft(year)?.wrongRecorded || draft.wrongRecorded || []
        for (const q of allScorable) {
          if (q.type === 'subjective' || !hasVerifiedAnswer(q)) continue
          const mine = draft.answers[q.number] || ''
          const isWrong = q.type === 'single' ? mine !== q.answer : ratings[q.number] === false
          if (isWrong && mine.trim() && !recordedWrong.includes(q.number)) {
            wrongCount += 1
            await recordWrongAnswer({
              id: q.id, subject: 'chinese', type: q.type, question: q.question,
              options: q.options, answer: q.answer, analysis: q.analysis, tag: q.tag,
              sourceYear: q.sourceYear, sourceQuestionNo: q.sourceQuestionNo, origin: 'exam',
              sourcePaperUrl: q.sourcePaperUrl, sourceAnswerUrl: q.sourceAnswerUrl,
            }, mine)
          }
        }
        await db.sessions.add({ category: 'exam', subject: 'chinese', date: todayStr(), minutes: Math.max(1, Math.round((Date.now() - draft.startedAt) / 60000)), createdAt: Date.now() })
      }
      /** 记录分值为客观题自动得分；卷面满分固定按 150 分，主观题得分后续由 AI 判定。 */
      const score = allScorable.reduce((sum, q) => sum + scoreOf(q, ratings, draft.answers), 0)
      const total = fullScore
      const submittedAt = Date.now()
      addRecord({
        id: `${paper.paperId}-${submittedAt}`, year, mode: draft.mode, scope: draft.scope, section: draft.section,
        score, total,
        minutes: Math.max(1, Math.round((submittedAt - draft.startedAt) / 60000)), submittedAt,
      })
      update({ ratings, stage: 'result', submittedAt, recorded: true })
      updateNav({ level: 'result', index: draft.index })
      const doneWord = draft.mode === 'exam' ? '已交卷' : '已完成练习'
      setNotice(auto ? '考试时间到，已自动交卷。' : wrongCount ? `${doneWord}：${wrongCount} 道错题已写入语文错题本（带真题来源）。` : `${doneWord}：没有需要写入错题本的错题。`)
    } catch {
      pushToast({ icon: '!', title: '成绩与错题保存失败，请重试' })
    } finally {
      submittingRef.current = false
      setSaving(false)
    }
  }

  const submitRef = useRef(submit)
  submitRef.current = submit
  useEffect(() => {
    if (draft.stage !== 'taking') return
    const checkDeadline = () => {
      const tick = Date.now()
      setNow(tick)
      if (draft.mode === 'exam' && draft.deadlineAt && tick >= draft.deadlineAt) void submitRef.current(true)
    }
    checkDeadline()
    const timer = setInterval(checkDeadline, 1000)
    return () => clearInterval(timer)
  }, [draft.stage, draft.mode, draft.deadlineAt])
  useEffect(() => {
    if (!paper) return
    let active = true
    setPdfState('checking')
    void probePdf(paper.paperUrl).then(ready => { if (active) setPdfState(ready ? 'ready' : 'missing') })
    return () => { active = false }
  }, [paper, pdfNonce])
  useEffect(() => {
    if (draft.stage !== 'taking') return
    const persist = () => { saveDraft(draft) }
    const beforeUnload = () => { persist() }
    document.addEventListener('visibilitychange', persist)
    window.addEventListener('pagehide', persist)
    window.addEventListener('beforeunload', beforeUnload)
    return () => {
      document.removeEventListener('visibilitychange', persist)
      window.removeEventListener('pagehide', persist)
      window.removeEventListener('beforeunload', beforeUnload)
    }
  }, [draft, draft.stage])
  const updateNavRef = useRef(updateNav)
  updateNavRef.current = updateNav
  useEffect(() => { updateNavRef.current({ index: draft.index, mode: draft.mode, scope: draft.scope, section: draft.section }) }, [draft.index, draft.mode, draft.scope, draft.section])

  if (!paper) return null

  const answerMode = draft.answerMode || 'instant'
  const revealed = draft.revealed || []
  const canJudgeNow = (q: ExamQuestion) => answerMode === 'instant' || revealed.includes(q.number)
  const toggleReveal = (questionNumber: number) => {
    update({ revealed: revealed.includes(questionNumber) ? revealed.filter(item => item !== questionNumber) : [...revealed, questionNumber] })
  }
  const setAnswerMode = (mode: 'instant' | 'manual') => {
    update({ answerMode: mode })
    updateNav({ answerMode: mode })
  }
  const isAnswered = (q: ExamQuestion) => q.type === 'single'
    ? Boolean(draft.answers[q.number])
    : q.subType === 'essay'
      ? Boolean(draft.answers[q.number]?.trim()) || (assetCounts[q.number] || 0) > 0
      : Boolean(draft.answers[q.number]?.trim()) || draft.ratings[q.number] !== undefined
  const isQuestionWrong = (q: ExamQuestion) => draft.mode === 'practice' && canJudgeNow(q) && !isMissingStem(q) && hasVerifiedAnswer(q) && q.type !== 'subjective'
    && (q.type === 'single' ? Boolean(draft.answers[q.number]) && draft.answers[q.number] !== q.answer : draft.ratings[q.number] === false)
  const scoreParts = [
    { label: '选择题', list: allScorable.filter(q => q.type === 'single') },
    { label: '填空题', list: allScorable.filter(q => q.type === 'blank') },
    { label: '阅读分析', list: allScorable.filter(q => q.subType === 'reading') },
    { label: '应用文', list: allScorable.filter(q => q.subType === 'practical') },
    { label: '作文', list: allScorable.filter(q => q.subType === 'essay') },
  ].filter(part => part.list.length > 0)
  const objectiveList = allScorable.filter(q => q.type !== 'subjective')
  const subjectiveList = allScorable.filter(q => q.type === 'subjective')
  const objectiveScore = objectiveList.reduce((sum, q) => sum + scoreOf(q, draft.ratings, draft.answers), 0)
  const objectiveMax = objectiveList.reduce((sum, q) => sum + questionPoints(q), 0)
  const subjectiveMax = subjectiveList.reduce((sum, q) => sum + questionPoints(q), 0)
  const wrongQuestions = allScorable.filter(q => q.type !== 'subjective' && hasVerifiedAnswer(q) && (q.type === 'single'
    ? Boolean(draft.answers[q.number]?.trim()) && draft.answers[q.number] !== q.answer
    : Boolean(draft.answers[q.number]?.trim()) && draft.ratings[q.number] === false))
  const unanswered = allScorable.filter(q => !isAnswered(q)).length
  const answeredCount = scorable.filter(isAnswered).length
  const remain = draft.mode === 'exam' && draft.deadlineAt ? Math.max(0, draft.deadlineAt - now) : 0
  const remainSeconds = Math.ceil(remain / 1000)
  const requestBack = () => onBack()

  const setEssayMethod = (number: number, method: EssayMethod) => update({ essayMethods: { ...essayMethods, [number]: method } })
  const uploadEssayFiles = async (number: number, fileList: FileList | null) => {
    if (!fileList?.length) return
    setUploadError('')
    setUploadBusy(true)
    try {
      for (const file of Array.from(fileList)) {
        const dataUrl = await fileToDataUrl(file)
        await db.examAssets.add({
          id: `${assetAttemptId(year)}-${number}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          attemptId: assetAttemptId(year), questionNo: number, role: 'answer-photo',
          dataUrl, mime: file.type || 'image/jpeg', updatedAt: Date.now(),
        })
      }
      update({ essayMethods: { ...essayMethods, [number]: 'paper' } })
    } catch (cause) {
      setUploadError(cause instanceof Error ? cause.message : '上传失败，请重试')
    } finally {
      setUploadBusy(false)
    }
  }
  const renderEssayAssets = (number: number) => {
    const mine = assets.filter(asset => asset.questionNo === number)
    if (!mine.length) return null
    return <div className="mt-3 flex flex-wrap gap-3">
      {mine.map(asset => <div key={asset.id} className="relative w-28 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {asset.mime === 'application/pdf'
          ? <a href={asset.dataUrl} target="_blank" rel="noreferrer" className="flex h-24 items-center justify-center px-2 text-center text-[11px] text-blue-700">查看 PDF 文件</a>
          : <a href={asset.dataUrl} target="_blank" rel="noreferrer" className="block"><img src={asset.dataUrl} alt={`第 ${number} 题作答照片`} className="h-24 w-full object-cover" /></a>}
        <button type="button" aria-label="删除这张作答附件" onClick={() => void db.examAssets.delete(asset.id)} className="absolute right-1 top-1 rounded-full bg-slate-900/70 px-1.5 py-0.5 text-[10px] text-white">删除</button>
      </div>)}
    </div>
  }

  const recordWrongOnce = async (q: ExamQuestion, mine: string) => {
    if (!mine.trim() || q.type === 'subjective' || !hasVerifiedAnswer(q)) return
    if ((loadDraft(year)?.wrongRecorded || draft.wrongRecorded || []).includes(q.number)) return
    try {
      await recordWrongAnswer({
        id: q.id, subject: 'chinese', type: q.type, question: q.question,
        options: q.options, answer: q.answer, analysis: q.analysis, tag: q.tag,
        sourceYear: q.sourceYear, sourceQuestionNo: q.sourceQuestionNo, origin: 'exam',
        sourcePaperUrl: q.sourcePaperUrl, sourceAnswerUrl: q.sourceAnswerUrl,
      }, mine)
      update({ wrongRecorded: [...new Set([...(loadDraft(year)?.wrongRecorded || draft.wrongRecorded || []), q.number])] })
    } catch { pushToast({ icon: '!', title: '错题保存失败，请重试' }) }
  }
  const rateBlank = async (questionNumber: number, isRight: boolean) => {
    const q = allScorable.find(item => item.number === questionNumber)
    if (q?.type !== 'blank') return
    const mine = draft.answers[questionNumber] || ''
    update({ ratings: { ...draft.ratings, [questionNumber]: isRight } })
    if (!isRight && mine.trim()) await recordWrongOnce(q, mine)
  }
  const restart = () => {
    clearDraft(year)
    const fresh = emptyDraft(year, draft.mode, draft.scope, draft.section, draft.answerMode || nav.answerMode)
    saveDraft(fresh)
    setDraft(fresh)
    setNotice('')
    updateNav({ level: 'taking', year, index: 0, scrollTop: 0 })
  }

  if (draft.stage === 'result') {
    const resultList = paper.questions.filter(q => !isMissingStem(q))
    const resultCorrect = (q: ExamQuestion) => {
      if (!hasVerifiedAnswer(q)) return false
      const mine = draft.answers[q.number] || ''
      const rating = draft.ratings[q.number]
      return q.type === 'single' ? Boolean(mine) && mine === q.answer : rating === true
    }
    const resultWrong = (q: ExamQuestion) => {
      if (!hasVerifiedAnswer(q)) return false
      const mine = draft.answers[q.number] || ''
      const rating = draft.ratings[q.number]
      return q.type === 'single' ? Boolean(mine) && mine !== q.answer : rating === false
    }
    return <div className="zh-exam min-h-full bg-slate-50 p-5 md:p-9">
      <div className="mx-auto max-w-4xl">
        <button type="button" className="text-xs text-slate-500" onClick={onBack}>{backLabel}</button>
        <h1 className="mt-5 text-2xl font-semibold md:text-3xl">{paperTitle(year)}</h1>
        <div className="mt-6 rounded-2xl border border-blue-100 bg-blue-50/60 p-5">
          <h2 className="text-base font-semibold">{draft.mode === 'exam' ? '模拟考试成绩（客观题自动判分，主观题待 AI 判分）' : '练习结果（客观题自动判分，主观题待 AI 判分）'}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-blue-100 bg-white p-3">
              <p className="text-xs font-semibold text-[#245476]">客观题自动得分</p>
              <p className="mt-1 text-2xl font-semibold text-blue-600">{objectiveScore}<span className="ml-1 text-xs font-normal text-slate-400">/ {objectiveMax} 分</span></p>
              <p className="mt-1 text-[11px] leading-5 text-slate-500">仅按已核实参考答案自动判分；缺答案题不计对错。</p>
            </div>
            <div className="rounded-xl border border-amber-100 bg-white p-3">
              <p className="text-xs font-semibold text-amber-800">主观题待 AI 判分</p>
              <p className="mt-1 text-2xl font-semibold text-amber-700">待判<span className="ml-1 text-xs font-normal text-slate-400">· 共 {subjectiveList.length} 题 / {subjectiveMax} 分</span></p>
              <p className="mt-1 text-[11px] leading-5 text-slate-500">阅读分析、应用文与作文仅展示参考答案与评分要点，正误与得分后续由 AI 老师判定，不计入自动统计。</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-2"><span className="text-xs text-slate-500">客观题自动得分 / 150 分卷面</span><span className="text-3xl font-semibold text-slate-900">{objectiveScore}</span><span className="text-sm text-slate-400">/ {fullScore} 分（主观题 {subjectiveMax} 分待 AI 判分）</span></div>
          <p className="mt-2 text-xs leading-6 text-slate-500">分项明细：{scoreParts.map((part, i) => <span key={part.label}>{i > 0 ? '　' : ''}{part.label}：{part.list.some(q => q.type === 'subjective')
            ? <b>待 AI 判分（{part.list.reduce((sum, q) => sum + questionPoints(q), 0)} 分）</b>
            : <b>{part.list.reduce((sum, q) => sum + scoreOf(q, draft.ratings, draft.answers), 0)} / {part.list.reduce((sum, q) => sum + questionPoints(q), 0)}</b>}</span>)}</p>
          <p className="mt-1 text-xs leading-6 text-slate-500">未作答 {unanswered} 题 · 错题 {wrongQuestions.length} 题{notice ? ` · ${notice}` : ''}。主观题（阅读分析、应用文、作文）由 AI 老师判分，本页不计入自动得分与错题本；只有有作答、有已核实参考答案且判错的客观题才同步到语文错题本。</p>
        </div>
        <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">逐题回顾</h2>
            <span className="text-xs text-slate-400">点题号展开该题答案与解析 · 绿=答对，红=答错，灰=未答</span>
          </div>
          <div className="zh-result-map grid grid-cols-8 gap-1.5 sm:grid-cols-12">
            {resultList.map(q => {
              const right = resultCorrect(q), wrong = resultWrong(q)
              return <button type="button" key={q.id} aria-label={`第 ${q.number} 题${right ? '，答对' : wrong ? '，答错' : '，未评'}`}
                aria-pressed={focusedQuestion === q.number}
                onClick={() => setFocusedQuestion(prev => prev === q.number ? null : q.number)}
                className={`min-h-9 rounded-lg border text-xs font-semibold ${focusedQuestion === q.number ? 'ring-2 ring-blue-500 ring-offset-1' : ''} ${right ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : wrong ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-200 bg-white text-slate-500'}`}>{q.number}</button>
            })}
          </div>
          {focusedQuestion !== null && (() => {
            const q = resultList.find(item => item.number === focusedQuestion)
            if (!q) return null
            const mine = draft.answers[q.number] || ''
            const rating = draft.ratings[q.number]
            const isEssayQuestion = isEssay(q)
            const right = resultCorrect(q), wrong = resultWrong(q)
            return <div className={`mt-4 rounded-2xl border p-4 ${right ? 'border-emerald-200 bg-emerald-50/40' : wrong ? 'border-red-200 bg-red-50/40' : 'border-slate-200 bg-slate-50/60'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold leading-7"><span className="mr-2 text-blue-600">第 {q.number} 题 · {q.section}</span><span className={right ? 'text-emerald-700' : wrong ? 'text-red-700' : q.type === 'subjective' ? 'text-amber-700' : 'text-slate-500'}>{right ? '答对' : wrong ? '答错' : q.type === 'subjective' ? '待 AI 判分' : !hasVerifiedAnswer(q) && rating === undefined ? '待核对' : '待自评 / 未答'}</span></h4>
                <button type="button" onClick={() => setFocusedQuestion(null)} className="text-xs text-slate-500">收起</button>
              </div>
              <p className="mt-2 text-sm leading-7 text-slate-800">{q.question}</p>
              <div className="mt-2 grid gap-2 text-xs leading-6 text-slate-500 sm:grid-cols-2">
                <p>我的答案：<b className={wrong ? 'text-red-600' : 'text-slate-900'}>{mine.trim() || (isEssayQuestion && assetCounts[q.number] ? `已上传 ${assetCounts[q.number]} 份手写附件` : '（未作答）')}</b></p>
                <p>参考答案：<b className={hasVerifiedAnswer(q) ? 'text-emerald-700' : 'text-slate-500'}>{answerOrPending(q)}</b></p>
              </div>
              {renderEssayAssets(q.number)}
              {q.analysis?.trim() && <p className="mt-1 text-xs leading-6 text-slate-500">解析：{q.analysis}</p>}
              {q.type === 'subjective' && <p className="mt-2 text-xs leading-6 text-slate-500">{isEssayQuestion ? '作文正误与得分后续由 AI 老师判定，本页不计入自动统计；参考答案与评分要点供对照。' : '主观题正误与得分后续由 AI 老师判定，本页不计入自动统计；参考答案与评分要点供对照。'}</p>}
              {q.type !== 'subjective' && !hasVerifiedAnswer(q) && <p className="mt-2 text-xs leading-6 text-slate-500">参考答案待补，不自动判错，请对照原卷 PDF 自行核对。</p>}
              {q.type === 'blank' && hasVerifiedAnswer(q) && <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-400">自评：</span>
                <button type="button" aria-pressed={rating === true} className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600" onClick={() => void rateBlank(q.number, true)}>答对了</button>
                <button type="button" aria-pressed={rating === false} className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600" onClick={() => void rateBlank(q.number, false)}>答错了{mine.trim() ? '（加入错题本）' : ''}</button>
              </div>}
            </div>
          })()}
        </div>
        {wrongQuestions.length > 0 && <details className="mt-5 rounded-2xl border border-red-200 bg-red-50/60 p-5">
          <summary className="cursor-pointer text-sm font-semibold text-red-800">本次错题清单（{wrongQuestions.length}）· 点击展开</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-6 text-red-900">{wrongQuestions.map(q => <li key={q.id}>第 {q.number} 题 · {q.type === 'single' ? '选择题' : '填空题'}　参考答案：{q.answer}</li>)}</ul>
          <Link className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white" to="/wrongbook?subject=chinese">去语文错题本复习 →</Link>
        </details>}
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className={btn} onClick={restart}>重做本套</button>
          <button type="button" className={primary} onClick={onBack}>{backLabel.replace('← ', '')}</button>
        </div>
      </div>
    </div>
  }

  const picked = current ? draft.answers[current.number] : undefined
  const choiceGraded = draft.mode === 'practice' && answerMode === 'instant' && current?.type === 'single' && Boolean(picked) && hasVerifiedAnswer(current)
  const manualRevealed = draft.mode === 'practice' && answerMode === 'manual' && current?.type === 'single' && revealed.includes(current.number)
  const selfRevealed = draft.mode === 'practice' && current && current.type !== 'single' && !isEssay(current) && (draft.ratings[current.number] !== undefined || (answerMode === 'manual' && revealed.includes(current.number)))
  const currentWrong = draft.mode === 'practice' && current && isQuestionWrong(current)
  const filtered = questions.filter(q => navFilter === 'all'
    || (navFilter === 'marked' ? marks.includes(q.number) : !isAnswered(q)))
  const sections = [...new Set(filtered.map(q => q.section))]
  const isQuestionCorrect = (q: ExamQuestion) => draft.mode === 'practice' && canJudgeNow(q) && !isMissingStem(q) && hasVerifiedAnswer(q) && q.type !== 'subjective'
    && (q.type === 'single' ? Boolean(draft.answers[q.number]) && draft.answers[q.number] === q.answer : draft.ratings[q.number] === true)
  const jumpTo = (questionNumber: number) => {
    const index = questions.findIndex(item => item.number === questionNumber)
    if (index >= 0) update({ index })
    setMobileTab('answer')
    updateNav({ panelCollapsed: false, fullWidth: false })
  }
  const renderNavigation = () => <div className="zh-nav-map rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-1.5">
        {([['all', '全部'], ['unanswered', `未答 ${unanswered}`], ['marked', `标记 ${marks.length}`]] as const).map(([filter, label]) =>
          <button key={filter} type="button" onClick={() => setNavFilter(filter)} className={`min-h-9 rounded-lg px-2.5 py-1 text-xs ${navFilter === filter ? 'bg-white font-semibold text-blue-700 shadow-sm' : 'text-slate-500'}`}>{label}</button>)}
      </div>
    </div>
    <div className="zh-nav-scroll max-h-[calc(100vh-230px)] space-y-3 overflow-y-auto overscroll-contain pr-1">
      {sections.map(section => <div key={section}>
        <div className="mb-1.5 text-[11px] text-slate-500">{section}</div>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
          {filtered.filter(q => q.section === section).map(q => {
            const index = questions.findIndex(item => item.id === q.id)
            const missing = isMissingStem(q)
            const answered = isAnswered(q)
            const marked = marks.includes(q.number)
            const wrong = isQuestionWrong(q)
            const right = isQuestionCorrect(q)
            const tone = index === draft.index ? 'border-blue-600 bg-blue-600 font-semibold text-white'
              : wrong ? 'border-red-300 bg-red-50 text-red-700'
              : right ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : answered ? 'border-blue-200 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-white text-slate-500'
            return <button type="button" key={q.id} aria-current={index === draft.index ? 'true' : undefined}
              aria-label={`第 ${q.number} 题${missing ? '，题干缺失' : right ? '，答对' : wrong ? '，答错' : answered ? '，已作答' : '，未作答'}${marked ? '，已标记' : ''}`}
              onClick={() => jumpTo(q.number)}
              className={`relative min-h-9 rounded-lg border px-1 text-[11px] ${tone} ${missing ? 'opacity-70' : ''}`}>
              {q.number}{marked && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-white" />}
            </button>
          })}
        </div>
      </div>)}
      {!filtered.length && <p className="py-3 text-center text-xs text-slate-400">此分类没有答题记录</p>}
    </div>
  </div>

  return <div className="exam-workspace zh-workspace fixed inset-0 z-50 flex min-w-0 flex-col bg-slate-100 text-slate-900">
    <header className="exam-workspace-header zh-header flex shrink-0 flex-nowrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 py-0.5 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button type="button" onClick={requestBack} title={backLabel} className="min-h-11 shrink-0 px-1 text-xs text-slate-500">{backLabel.replace('← ', '保存并退出 · ')}</button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{paperTitle(year)}</h1>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {draft.mode === 'exam' ? <button type="button" aria-label="显示或隐藏倒计时"
          onMouseEnter={() => setShowTimer(true)} onMouseLeave={() => setShowTimer(false)}
          onFocus={() => setShowTimer(true)} onBlur={() => setShowTimer(false)}
          onClick={() => setShowTimer(!showTimer)}
          className={`min-h-11 rounded-xl px-3 py-2 font-mono text-sm tabular-nums ${remainSeconds <= 300 ? 'bg-red-50 text-red-700' : 'bg-slate-50 text-slate-600'}`}>{showTimer || remainSeconds <= 300 ? formatClock(remain) : '显示时间'}</button>
          : <span className="hidden text-xs text-slate-400 sm:inline">自由练习 · 不限时</span>}
        <button type="button" disabled={saving} onClick={() => setShowReview(true)} className={primary}>{saving ? '正在保存…' : draft.mode === 'exam' ? '检查并交卷' : '检查并完成练习'}</button>
      </div>
    </header>
    <div className="exam-mobile-tabs flex shrink-0 gap-2 border-b border-slate-200 bg-white p-2 lg:hidden" role="group" aria-label="考试工作区">
      <button type="button" aria-pressed={mobileTab === 'paper'} onClick={() => setMobileTab('paper')} className={`min-h-11 min-w-0 flex-1 rounded-lg p-2 text-xs ${mobileTab === 'paper' ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-500'}`}>原卷 / 材料</button>
      <button type="button" aria-pressed={mobileTab === 'answer'} onClick={() => setMobileTab('answer')} className={`min-h-11 min-w-0 flex-1 rounded-lg p-2 text-xs ${mobileTab === 'answer' ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-500'}`}>答题卡 · 第 {current?.number ?? 1} 题</button>
    </div>
    {nav.panelCollapsed && <button type="button" onClick={() => updateNav({ panelCollapsed: false })} className="zh-panel-reopen">展开答题区 »</button>}
    <div className={`zh-taking-layout flex min-h-0 flex-1 ${nav.navPosition === 'left' ? 'flex-row-reverse' : ''}`} data-pos={nav.navPosition} data-wide={wideNav ? 'true' : 'false'} data-nav-hidden={nav.navHidden ? 'true' : 'false'} data-full-width={nav.fullWidth ? 'true' : 'false'} data-panel-collapsed={nav.panelCollapsed ? 'true' : 'false'}>
      <section id="exam-paper-panel" aria-label="原卷与材料" data-active={mobileTab === 'paper'} className={`${mobileTab === 'paper' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-1 flex-col bg-slate-200/70 p-1.5 lg:flex lg:p-2`}>
        <div className="zh-paper-float">
          <span className="zh-paper-label">原卷 PDF
            <span className="zh-paper-tip" tabIndex={0} role="note" aria-label="原卷 PDF 使用提示" title="分屏宽度改变后，如原卷横向裁切，请在 PDF 工具栏选择“适应宽度”或缩小；手机内嵌 PDF 无法翻页时请用“新窗口打开 PDF”。切换不会清空答案。">?</span>
          </span>
          <a href={paper.paperUrl} target="_blank" rel="noreferrer" className="font-medium text-blue-600">新窗口打开</a>
          <button type="button" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})} className="hidden text-slate-600 sm:inline">专注全屏</button>
        </div>
        {pdfState === 'checking' ? <div role="status" className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-3 rounded-xl bg-white text-xs text-slate-500"><span aria-hidden="true" className="h-6 w-6 animate-spin rounded-full border-[3px] border-slate-200 border-t-blue-600" />正在检查原卷 PDF…</div>
          : pdfState === 'ready' ? <iframe title={`${year} 年大学语文真题原卷`} src={`${paper.paperUrl}#toolbar=1&navpanes=0&view=FitH`} className="min-h-0 w-full flex-1 rounded-xl border-0 bg-white" />
          : <div data-testid="exam-pdf-missing" className="min-h-0 w-full flex-1 overflow-y-auto rounded-xl bg-white p-3">
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-800">
              <span aria-hidden="true" className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-rose-500 text-[10px] font-bold text-white">!</span>
              <span><strong className="font-semibold">原卷 PDF 暂未加载成功</strong>　{year} 年大学语文原卷没有找到对应文件（404）。仍可继续填写答案，系统会自动保存。</span>
            </div>
            <div className="mx-auto mt-4 flex max-w-xl flex-col items-center rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center">
              <h3 className="text-base font-semibold text-slate-900">这份原卷 PDF 还没加载出来</h3>
              <p className="mt-2 text-xs leading-6 text-slate-500">{year} 年大学语文原卷 · 没有找到对应文件（404）</p>
              <button type="button" onClick={() => setPdfNonce(v => v + 1)} className={`${primary} mt-4`}>重新检测</button>
              <p className="mt-4 text-[11px] leading-5 text-slate-500">如果一直打不开，请联系管理员把原卷资料挂到资料目录；不影响你先填写答案。</p>
            </div>
          </div>}
      </section>
      <aside id="exam-answer-panel" aria-label="电子答题工作台" data-active={mobileTab === 'answer'} className={`zh-answer-panel ${mobileTab === 'answer' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-col border-l border-slate-200 bg-white lg:flex`}>
        <div className="exam-answer-heading zh-answer-heading flex shrink-0 flex-nowrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-1 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="shrink-0 text-sm font-semibold">电子答题工作台</h2>
            <span role="status" className="hidden truncate text-[11px] text-slate-400 xl:inline">{draft.mode === 'exam' ? '模拟考试' : '自由练习'} · 已答 {answeredCount}/{scorable.length} · 满分 {fullScore} 分 · 已自动暂存</span>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
            {!nav.navHidden && <div className="flex gap-1" role="group" aria-label="题号导航位置">
              {([['left', '左'], ['right', '右']] as [NavPosition, string][]).map(([pos, label]) =>
                <button type="button" key={pos} data-nav-pos={pos} aria-pressed={nav.navPosition === pos}
                  className={`min-h-9 rounded-lg px-2.5 py-1 text-xs ${nav.navPosition === pos ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-500'}`}
                  onClick={() => updateNav({ navPosition: pos })}>{label}</button>)}
            </div>}
            <button type="button" aria-pressed={nav.navHidden} onClick={() => updateNav({ navHidden: !nav.navHidden })} className="min-h-9 px-2 text-xs text-slate-500">{nav.navHidden ? '显示题号' : '隐藏题号'}</button>
            <button type="button" onClick={() => setWideNav(!wideNav)} className="min-h-9 px-2 text-xs text-slate-500">{wideNav ? '标准宽度' : '加宽答题区'}</button>
            <button type="button" aria-pressed={nav.fullWidth} onClick={() => updateNav({ fullWidth: !nav.fullWidth })} className="min-h-9 px-2 text-xs text-blue-700">{nav.fullWidth ? '恢复分屏' : '铺满答题区'}</button>
            {!nav.navHidden && <button type="button" onClick={() => updateNav({ navCollapsed: !nav.navCollapsed })} className="min-h-9 px-2 text-xs text-slate-500">{nav.navCollapsed ? '展开题号 ▾' : '收起题号 ▴'}</button>}
            <button type="button" onClick={() => updateNav({ panelCollapsed: !nav.panelCollapsed })} className="min-h-9 px-2 text-xs text-slate-500">{nav.panelCollapsed ? '展开答题区 »' : '收起答题区 «'}</button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
          {nav.navHidden ? null : nav.navCollapsed ? <button type="button" className="zh-nav-expand" aria-label="展开题号导航" onClick={() => updateNav({ navCollapsed: false })}>展开题号导航 ▾</button> : renderNavigation()}
          <div className={`zh-question-card mt-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 ${nav.navCollapsed ? 'mt-2' : ''}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] text-slate-400">{current.section}</div>
                <h2 className="mt-1 text-xl font-semibold">第 {current.number} 题</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {draft.mode === 'practice' && <div className="flex gap-1" role="group" aria-label="练习模式对答案方式">
                  {([['instant', '即时对答案'], ['manual', '自主对答案']] as const).map(([value, label]) =>
                    <button key={value} type="button" aria-pressed={answerMode === value} onClick={() => setAnswerMode(value)}
                      className={`min-h-9 rounded-lg px-2.5 py-1 text-xs ${answerMode === value ? 'bg-blue-600 font-semibold text-white' : 'border border-slate-200 bg-white text-slate-500'}`}>{label}</button>)}
                </div>}
                <button type="button" onClick={() => toggleMark(current.number)} className={`rounded-lg border px-3 py-2 text-xs ${marks.includes(current.number) ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 text-slate-500'}`}>{marks.includes(current.number) ? '取消标记' : '标记复查'}</button>
              </div>
            </div>
            {isMissingStem(current) ? <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-6 text-amber-800">
              <p className="font-semibold">此题题干暂缺，请对照原卷 PDF 查看完整题面</p>
              {!hasOptions(current) && <p className="mt-1 font-semibold">本题选项见原卷 PDF</p>}
              <p className="mt-1">题干 / 选项缺失的题不计入自动得分，也不写入错题本；{hasVerifiedAnswer(current) ? '参考答案：' + current.answer : '参考答案待补。'}</p>
              <a href={current.sourcePaperUrl || paper?.paperUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-9 items-center rounded-lg border border-amber-300 bg-white px-3 font-semibold text-[#245476]">查看原卷 PDF →</a>
            </div> : <>
              <h3 className="mt-5 text-base font-medium leading-8 text-slate-800 whitespace-pre-line">{current.question}</h3>
              {current.material && <details open={current.material.length <= 1200} className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3">
                <summary className="cursor-pointer text-xs font-semibold text-slate-600">题干材料（点击展开 / 收起）</summary>
                <p className="mt-2 max-h-72 overflow-y-auto whitespace-pre-line text-xs leading-6 text-slate-700">{current.material}</p>
              </details>}
              {current.type === 'single' && (hasOptions(current) ? <div className="mt-5 grid gap-2">
                {(current.options || []).map((option, i) => {
                  const letter = 'ABCD'[i]
                  const isCorrect = letter === current.answer
                  const isPicked = letter === picked
                  const cls = choiceGraded ? (isCorrect ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : isPicked ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 bg-white text-slate-500')
                    : isPicked ? 'border-blue-600 bg-blue-50 text-blue-700 font-medium' : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300'
                  return <button type="button" key={letter} disabled={choiceGraded} aria-pressed={isPicked}
                    className={`flex min-h-11 items-start gap-3 rounded-xl border px-4 py-2.5 text-left text-sm leading-6 ${cls}`}
                    onClick={() => {
                      update({ answers: { ...draft.answers, [current.number]: letter } })
                      if (draft.mode === 'practice' && answerMode === 'instant' && hasVerifiedAnswer(current) && letter !== current.answer) void recordWrongOnce(current, letter)
                    }}>
                    <b className="shrink-0">{letter}</b><span>{option}</span>
                  </button>
                })}
              </div> : <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-6 text-amber-800">
                <p className="font-semibold">本题选项见原卷 PDF</p>
                <p className="mt-1">选项尚未录入题库，不提供空按钮、不计入自动判分与错题本。</p>
                <a href={current.sourcePaperUrl || paper?.paperUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-9 items-center rounded-lg border border-amber-300 bg-white px-3 font-semibold text-[#245476]">查看原卷 PDF →</a>
              </div>)}
              {(current.type === 'blank' || (current.type === 'subjective' && !isEssay(current))) && <>
                <textarea className="mt-5 w-full min-h-24 rounded-xl border border-slate-200 bg-white p-3 text-sm leading-7 text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100" aria-label={`第 ${current.number} 题答案`} value={draft.answers[current.number] || ''}
                  onChange={event => update({ answers: { ...draft.answers, [current.number]: event.target.value } })}
                  placeholder={current.type === 'subjective' ? '按要点写下你的作答……' : '写下你的答案……'} />
                <p className="mt-2 text-[11px] text-slate-400">{!hasVerifiedAnswer(current) ? '参考答案待补：不自动判对错，请对照原卷 PDF 自行核对。' : current.type === 'subjective' ? '主观题正误与得分后续由 AI 老师判定，本页不计入自动统计；参考答案与评分要点供对照。' : draft.mode === 'exam' ? '考试模式不即时判分，交卷后统一核对参考答案并自评。' : answerMode === 'instant' ? '即时对答案：选择题选完即显示参考答案与解析；填空题点「对照参考答案自评」。' : '自主对答案：随时点「对答案」查看本题参考答案与解析，不受作答顺序限制。'}</p>
              </>}
              {isEssay(current) && <div className="mt-5 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-600">作答方式</span>
                  <button type="button" aria-pressed={(essayMethods[current.number] || 'typing') === 'typing'}
                    onClick={() => setEssayMethod(current.number, 'typing')}
                    className={`min-h-9 rounded-lg px-3 py-1.5 text-xs ${(essayMethods[current.number] || 'typing') === 'typing' ? 'bg-blue-600 font-semibold text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>直接打字写</button>
                  <button type="button" aria-pressed={essayMethods[current.number] === 'paper'}
                    onClick={() => setEssayMethod(current.number, 'paper')}
                    className={`min-h-9 rounded-lg px-3 py-1.5 text-xs ${essayMethods[current.number] === 'paper' ? 'bg-blue-600 font-semibold text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>自备纸张 · 拍照 / 上传</button>
                </div>
                {(essayMethods[current.number] || 'typing') === 'typing' ? <>
                  <textarea className="w-full min-h-60 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-8 text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100" aria-label={`第 ${current.number} 题作文`} value={draft.answers[current.number] || ''}
                    onChange={event => update({ answers: { ...draft.answers, [current.number]: event.target.value } })}
                    placeholder="在此直接输入你的文章……（自动暂存在本机）" />
                  <p className="text-[11px] text-slate-400">作文正误与得分后续由 AI 老师判定，本页不计入自动统计；已输入内容自动暂存。</p>
                </> : <div className="rounded-xl border border-dashed border-blue-200 bg-blue-50/40 p-4">
                  <p className="text-xs leading-6 text-slate-600">请自备纸张手写，完成后拍照或选择图片 / PDF 文件上传。附件仅保存在本机，可点击预览或删除。</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700">
                      {uploadBusy ? '处理中…' : '拍照上传'}
                      <input type="file" accept="image/*" capture="environment" multiple disabled={uploadBusy} className="hidden"
                        onChange={event => { void uploadEssayFiles(current.number, event.target.files); event.target.value = '' }} />
                    </label>
                    <label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-blue-300 bg-white px-4 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50">
                      文件上传（图片 / PDF）
                      <input type="file" accept="image/*,application/pdf" multiple disabled={uploadBusy} className="hidden"
                        onChange={event => { void uploadEssayFiles(current.number, event.target.files); event.target.value = '' }} />
                    </label>
                  </div>
                  {uploadError && <p role="alert" className="mt-2 text-xs text-red-600">{uploadError}</p>}
                  {renderEssayAssets(current.number)}
                  {!(assetCounts[current.number] > 0) && <p className="mt-3 text-[11px] text-slate-400">尚未上传手写附件；已答 {answeredCount}/{scorable.length} 题统计不含作文。</p>}
                </div>}
              </div>}
              {choiceGraded && <div className={`mt-5 rounded-2xl border p-4 text-xs leading-6 ${picked === current.answer ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900' : 'border-red-200 bg-red-50/70 text-red-900'}`} role="status">
                <p className="font-semibold">参考答案：{answerOrPending(current)}　{picked === current.answer ? '回答正确' : `你的选择：${picked}（已加入语文错题本）`}</p>
                {current.analysis?.trim() && <p className="mt-1">解析：{current.analysis}</p>}
              </div>}
              {manualRevealed && <div className={`mt-5 rounded-2xl border p-4 text-xs leading-6 ${!hasVerifiedAnswer(current) ? 'border-blue-200 bg-blue-50/70 text-blue-900' : picked === current.answer ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900' : picked ? 'border-red-200 bg-red-50/70 text-red-900' : 'border-blue-200 bg-blue-50/70 text-blue-900'}`} role="status">
                <p className="font-semibold">参考答案：{answerOrPending(current)}　{!hasVerifiedAnswer(current) ? '不自动判错，请对照原卷核对' : picked ? (picked === current.answer ? '回答正确' : `你的选择：${picked}（答错，交卷后计入语文错题本）`) : '尚未作答'}</p>
                {current.analysis?.trim() && <p className="mt-1">解析：{current.analysis}</p>}
              </div>}
              {selfRevealed && (() => {
                const verified = hasVerifiedAnswer(current)
                const subjective = current.type === 'subjective'
                const rated = draft.ratings[current.number] !== undefined
                const tone = subjective || !verified || !rated ? 'border-blue-200 bg-blue-50/70 text-blue-900' : draft.ratings[current.number] ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900' : 'border-red-200 bg-red-50/70 text-red-900'
                return <div className={`mt-5 rounded-2xl border p-4 text-xs leading-6 ${tone}`} role="status">
                  <p className="font-semibold">参考答案：{answerOrPending(current)}　{subjective ? '主观题待 AI 判分，本页不计入自动统计与错题本' : !verified ? '不自动判错，请对照原卷自行核对' : !rated ? '请按要点自评' : draft.ratings[current.number] ? '自评答对' : '自评答错（有作答已加入语文错题本）'}</p>
                  {current.analysis?.trim() && <p className="mt-1">解析：{current.analysis}</p>}
                  {draft.mode === 'practice' && verified && !subjective && <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span>{rated ? '改判：' : '自评：'}</span>
                    <button type="button" aria-pressed={draft.ratings[current.number] === true} className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600" onClick={() => void rateBlank(current.number, true)}>答对了</button>
                    <button type="button" aria-pressed={draft.ratings[current.number] === false} className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600" onClick={() => void rateBlank(current.number, false)}>答错了</button>
                  </div>}
                </div>
              })()}
            </>}
            <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              {currentWrong && <span className="text-xs text-red-600">本题判错</span>}
              <button type="button" disabled={draft.index === 0} onClick={() => update({ index: draft.index - 1 })} className={`${btn} flex-1`}>上一题</button>
              {draft.mode === 'practice' && answerMode === 'instant' && current.type === 'blank' && !isMissingStem(current) && hasVerifiedAnswer(current) && draft.ratings[current.number] === undefined && <button type="button" onClick={() => void rateBlank(current.number, draft.answers[current.number]?.trim() === current.answer.trim())} className={btn}>对照参考答案自评</button>}
              {draft.mode === 'practice' && answerMode === 'manual' && !isEssay(current) && !isMissingStem(current) && <button type="button" onClick={() => toggleReveal(current.number)} className={btn}>{revealed.includes(current.number) ? '收起答案' : '对答案'}</button>}
              <span className="text-xs tabular-nums text-slate-400">{draft.index + 1}/{questions.length}</span>
              {draft.index < questions.length - 1
                ? <button type="button" onClick={() => update({ index: draft.index + 1 })} className={`${primary} flex-1`}>下一题</button>
                : <button type="button" onClick={() => setShowReview(true)} className={`${primary} flex-1`}>检查作答</button>}
            </div>
          </div>
        </div>
      </aside>
    </div>
    {notice && <div role="status" className="shrink-0 border-t border-slate-200 bg-white px-5 py-2 text-xs text-slate-500">{notice}</div>}
    {showReview && <Dialog
      title={draft.mode === 'exam' ? '交卷前检查' : '完成练习前检查'}
      description={`已记录 ${answeredCount}/${scorable.length}，未答 ${unanswered}，标记 ${marks.length}${draft.mode === 'exam' ? ` · 剩余 ${formatClock(remain)}` : ''}。请再核对一遍自己的答案与完成情况；点题号可返回修改。交卷后原始答案锁定。`}
      onClose={() => setShowReview(false)}
      footer={<>
        <button type="button" className={btn} onClick={() => setShowReview(false)}>返回继续检查</button>
        <button type="button" disabled={saving} className={primary} onClick={() => { setShowReview(false); void submit() }}>{saving ? '正在保存…' : draft.mode === 'exam' ? '确认提交试卷' : '确认完成练习'}</button>
      </>}>
      <p className="text-xs leading-6 text-slate-400">这里统计的是答题记录；未答与标记复查的题号可直接点选跳回，修改后再来检查或交卷。</p>
      {(unanswered > 0 || marks.length > 0) && <div className="mt-3 flex flex-wrap gap-2">
        {scorable.filter(q => !isAnswered(q) || marks.includes(q.number)).map(q =>
          <button type="button" key={q.id} onClick={() => { jumpTo(q.number); setShowReview(false) }}
            className={`min-h-9 rounded-lg border px-2.5 text-xs font-semibold ${marks.includes(q.number) ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>第 {q.number} 题{marks.includes(q.number) ? ' · 标记' : ' · 未答'}</button>)}
      </div>}
      <div className="zh-review-list mt-3 max-h-[44vh] space-y-2 overflow-y-auto pr-1">
        {scorable.map(q => {
          const mine = draft.answers[q.number] || ''
          const answered = isAnswered(q)
          const marked = marks.includes(q.number)
          const wrong = isQuestionWrong(q)
          const right = isQuestionCorrect(q)
          return <div key={q.id} className={`flex items-start gap-3 rounded-xl border px-3 py-2 text-xs ${wrong ? 'border-red-200 bg-red-50/60' : right ? 'border-emerald-200 bg-emerald-50/60' : answered ? 'border-slate-200 bg-white' : 'border-amber-200 bg-amber-50/60'}`}>
            <button type="button" onClick={() => { jumpTo(q.number); setShowReview(false) }} className="shrink-0 rounded-lg bg-[#245476] px-2.5 py-1 font-semibold text-white">第 {q.number} 题</button>
            <div className="min-w-0 flex-1 leading-5">
              <div className="flex flex-wrap items-center gap-2 text-slate-500">
                <span>{q.section} · {questionPoints(q)} 分</span>
                {wrong && <span className="rounded bg-red-100 px-1.5 text-[10px] font-semibold text-red-700">答错</span>}
                {right && <span className="rounded bg-emerald-100 px-1.5 text-[10px] font-semibold text-emerald-800">答对</span>}
                {marked && <span className="rounded bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-800">已标记复查</span>}
                {!answered && <span className="rounded bg-rose-100 px-1.5 text-[10px] font-semibold text-rose-700">未作答</span>}
              </div>
              <p className="mt-1 break-words text-slate-800">{answered ? (mine.trim() || (assetCounts[q.number] ? `已上传 ${assetCounts[q.number]} 份手写附件` : '已自评')) : '—'}</p>
            </div>
          </div>
        })}
      </div>
    </Dialog>}
  </div>
}

export default function Companion({subject,section}:{subject:'chinese'|'math';section:string}){
  const [nav, setNav] = useState<NavMemory>(() => loadNavMemory())
  const navRef = useRef(nav)
  navRef.current = nav

  const updateNav = (patch: Partial<NavMemory>) => {
    const next = { ...navRef.current, ...patch }
    navRef.current = next
    saveNavMemory(patch)
    setNav(next)
  }
  const updateSettings = (patch: Partial<NavMemory>) => {
    updateNav(patch)
    const year = navRef.current.year
    if (year === null) return
    const draft = loadDraft(year)
    if (!draft || draft.stage !== 'taking') return
    const next: ExamDraft = {
      ...draft,
      ...(patch.mode ? { mode: patch.mode } : {}),
      ...(patch.scope ? { scope: patch.scope } : {}),
      ...(patch.section ? { section: patch.section } : {}),
      ...(patch.answerMode ? { answerMode: patch.answerMode } : {}),
    }
    if (next.mode === 'exam' && !next.deadlineAt) next.deadlineAt = Date.now() + EXAM_DURATION_MINUTES * 60000
    next.index = Math.min(next.index, Math.max(0, visibleQuestions(year, next.scope, next.section).length - 1))
    saveDraft(next)
  }
  const restoringRef = useRef(nav.scrollTop > 0)
  const navScrollTopRef = useRef(nav.scrollTop)
  navScrollTopRef.current = nav.scrollTop
  const suppressScrollRef = useRef(0)
  useEffect(() => {
    const pane = document.querySelector<HTMLElement>('.app-main')
    if (!pane || navScrollTopRef.current <= 0) { restoringRef.current = false; return }
    const id = requestAnimationFrame(() => {
      pane.scrollTop = navScrollTopRef.current
      window.setTimeout(() => { restoringRef.current = false }, 250)
    })
    return () => cancelAnimationFrame(id)
  }, [])
  useEffect(() => {
    const pane = document.querySelector<HTMLElement>('.app-main')
    if (!pane) return
    let raf = 0
    const onScroll = () => {
      if (raf || restoringRef.current || Date.now() < suppressScrollRef.current) return
      raf = requestAnimationFrame(() => { raf = 0; saveNavMemory({ scrollTop: Math.round(pane.scrollTop) }) })
    }
    const onNavClick = (event: MouseEvent) => {
      const el = event.target as HTMLElement | null
      if (el?.closest('.academy-tabs a')) {
        suppressScrollRef.current = Date.now() + 800
        saveNavMemory({ scrollTop: Math.round(pane.scrollTop) })
      }
    }
    pane.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('click', onNavClick, true)
    return () => { pane.removeEventListener('scroll', onScroll); document.removeEventListener('click', onNavClick, true); if (raf) cancelAnimationFrame(raf) }
  }, [])
  const resetScroll = () => {
    const pane = document.querySelector<HTMLElement>('.app-main')
    if (pane) pane.scrollTop = 0
    window.scrollTo(0, 0)
  }
  const goList = () => { updateNav({ level: 'list', year: null, returnTo: 'list', scrollTop: 0 }); resetScroll() }
  const goOverview = (year: number, returnTo: 'list' | 'overview' = 'list') => { updateNav({ level: 'overview', year, returnTo, scrollTop: 0 }); resetScroll() }
  const goTaking = (year: number) => {
    const draft = loadDraft(year)
    if (draft?.stage === 'result') clearDraft(year)
    updateNav({ level: 'taking', year, index: 0, returnTo: 'overview', scrollTop: 0 })
    resetScroll()
  }
  const goResume = (draft: ExamDraft, returnTo: 'list' | 'overview' = 'list') => {
    updateNav({ level: 'taking', year: draft.year, mode: draft.mode, scope: draft.scope, section: draft.section, index: 0, returnTo, scrollTop: 0 })
    resetScroll()
  }
  const goReview = (year: number, returnTo: 'list' | 'overview' = 'list') => {
    const draft = loadDraft(year)
    if (!draft || draft.stage !== 'result') return
    updateNav({ level: 'taking', year, mode: draft.mode, scope: draft.scope, section: draft.section, index: 0, returnTo, scrollTop: 0 })
    resetScroll()
  }
  /** 从哪进入退出就回哪：列表进 → 回真题库；试卷总览进 → 回该套试卷总览 */
  const backFromExam = () => {
    if (nav.returnTo === 'overview' && nav.year !== null) goOverview(nav.year, 'list')
    else goList()
  }
  const backLabel = nav.returnTo === 'overview' ? '← 返回试卷总览' : '← 返回真题库'

  if (subject === 'chinese' && section === 'practice') return <ChinesePractice />
  if (subject === 'chinese' && section !== 'exam') return <Navigate to="/study?subject=chinese" replace />
  if (subject === 'chinese' && section === 'exam') {
    const level = nav.year === null ? 'list' : nav.level
    return <div className="academy-list">
      {level === 'list' && <ChineseExamList nav={nav} onStart={year => goOverview(year, 'list')}
        onResume={draft => goResume(draft, 'list')} onReview={year => goReview(year, 'list')}
        onOpenOverview={year => goOverview(year, 'list')} updateSettings={updateSettings} />}
      {level === 'overview' && nav.year !== null && <ChineseExamOverview year={nav.year} nav={nav} updateSettings={updateSettings}
        onEnter={goTaking} onBack={goList} onResume={draft => goResume(draft, 'overview')}
        onReview={year => goReview(year, 'overview')} />}
      {(level === 'taking' || level === 'result') && nav.year !== null && <ChineseExamTaking key={`${nav.year}-${nav.mode}-${nav.scope}-${nav.section}`}
        year={nav.year} nav={nav} updateNav={updateNav} onBack={backFromExam} backLabel={backLabel} />}
    </div>
  }
  return <div className="academy-list">
    <h2 className="mb-6">术语与公式</h2>
    {MATH_TABLES.map(([term, meaning, example], index) =>
      <details key={term} open={index === 0}><summary><b>{term}</b>{meaning}</summary><p>{example}</p></details>)}
    <Link className="academy-action mt-8" to="/practice?subject=math">随机练习 →</Link>
  </div>
}
