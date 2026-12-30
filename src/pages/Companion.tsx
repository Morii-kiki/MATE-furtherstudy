import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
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
import QuestionMapEditor from '../components/exam/QuestionMapEditor'
import PdfPaperScratch from '../components/exam/PdfPaperScratch'
import PdfSinglePageViewer from '../components/exam/PdfSinglePageViewer'
import { openDraftPrintWindow } from '../utils/draftPrint'
import { QUESTION_KIND_LABELS, type ExamQuestionKind, type ExamQuestionSpec, type ExamResponse } from '../data/examResponses'
import './chineseExam.css'
import './examMapToggle.css'
import {
  papers, paperOf, paperFullScore, paperQuestions, saveQuestionMap,
  questionPoints, isMissingStem, isEssay, hasVerifiedAnswer, answerOrPending, EXAM_DURATION_MINUTES,
  loadNavMemory, saveNavMemory, loadDraft, saveDraft, clearDraft, emptyDraft,
  loadRecords, addRecord, loadUnfinishedDrafts, visibleQuestions,
  loadLastChoice, saveLastChoice,
  type ExamDraft, type ExamMode, type ExamQuestion, type NavMemory, type NavPosition, type EssayMethod, type LastPaperChoice,
} from './zhExamStore'

const EMPTY_ASSETS: never[] = []
/** 返回入口统一样式：列表、总览、答题、结果页一致，避免裸文字与胶囊混用 */
const backPillClass = 'inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-[#d8e3e8] bg-white px-3 text-xs font-semibold text-[#245476] transition hover:bg-[#e3eef2]'

/**
 * [特殊处理 · 请勿删除] 语文专属功能隐藏开关
 * 背景：对方要求三科答题页「完全统一」，因此语文 B 区原有专属能力全部以运行时开关隐藏，
 * 而不是删除；相关代码与状态完整保留，待成品验收后再按结论决定是否恢复。
 * 隐藏范围：题号左/右停靠、收起题号、更多菜单、原卷草稿圈画、单页 PDF 阅读器、
 * 语文独有的「即时/自主对答案」切换、题号按对错着色与语文专属底部按钮。
 * 注意：数英通用的「练习模式 · 自主核分」面板（点选即判 + 对照参考答案算对/算错）
 * 属于统一功能，不在隐藏范围内，不能随 ZH_EXTRA_UI_ENABLED 一起关掉。
 * 给后续 AI / 维护者：不要把下面由 ZH_EXTRA_UI_ENABLED 包住的代码当死代码清理，
 * 也不要擅自把 false 改成 true；恢复前须先与负责人确认。
 */
const ZH_EXTRA_UI_ENABLED = false as boolean

/**
 * 真题页右侧详情卡：桌面端改为 fixed 固定悬停，不随滚动晃动。
 * 卡片脱离文档流后由外层 aside 占位，left/width 每次按占位位置同步；移动端不启用。
 */
function useFixedDetailCard() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const card = ref.current
    const slot = card?.parentElement
    if (!card || !slot) return
    const scroller = card.closest<HTMLElement>('.app-main')
    const root = card.closest<HTMLElement>('.zh-exam-list, .zh-exam-overview')
    const desktop = window.matchMedia('(min-width: 1024px)')
    let enabled = false

    const clearStyles = () => {
      card.style.position = ''
      card.style.left = ''
      card.style.top = ''
      card.style.width = ''
      card.style.maxHeight = ''
      card.style.overflowY = ''
      card.style.overscrollBehavior = ''
      card.style.zIndex = ''
      card.style.transform = ''
      card.style.transformOrigin = ''
      card.style.willChange = ''
    }

    const layout = () => {
      if (!desktop.matches) {
        if (enabled) { enabled = false; clearStyles() }
        return
      }
      const slotRect = slot.getBoundingClientRect()
      if (slotRect.width <= 0) return
      const mainTop = scroller ? scroller.getBoundingClientRect().top : 0
      const minTop = mainTop + 24
      const top = Math.max(minTop, slotRect.top)
      const maxHeight = Math.max(220, window.innerHeight - top - 24)
      enabled = true
      card.style.position = 'fixed'
      card.style.left = `${slotRect.left}px`
      card.style.top = `${top}px`
      card.style.width = `${slotRect.width}px`
      card.style.maxHeight = `${Math.round(maxHeight)}px`
      card.style.overflowY = 'auto'
      card.style.overscrollBehavior = 'contain'
      card.style.zIndex = '30'
      card.style.transform = ''
      card.style.transformOrigin = ''
      card.style.willChange = ''
    }

    const onScroll = () => { if (enabled) layout() }
    const refresh = () => { if (desktop.matches) layout() }
    const onDesktopChange = () => {
      if (desktop.matches) layout()
      else { enabled = false; clearStyles() }
    }

    const scrollTarget = scroller ?? window
    scrollTarget.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', refresh)
    desktop.addEventListener('change', onDesktopChange)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(refresh) : null
    ro?.observe(slot)
    if (slot.parentElement) ro?.observe(slot.parentElement)
    if (slot.parentElement?.parentElement) ro?.observe(slot.parentElement.parentElement)
    if (root) ro?.observe(root)
    if (scroller) ro?.observe(scroller)
    layout()
    const boot = requestAnimationFrame(layout)
    const settleTimer = window.setTimeout(refresh, 180)
    let fontsAlive = true
    void document.fonts?.ready.then(() => { if (fontsAlive) refresh() })

    return () => {
      fontsAlive = false
      window.clearTimeout(settleTimer)
      cancelAnimationFrame(boot)
      scrollTarget.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', refresh)
      desktop.removeEventListener('change', onDesktopChange)
      ro?.disconnect()
      clearStyles()
    }
  }, [])
  return ref
}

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
/** 原卷草稿按每一次作答独立留档，整卷与每题笔迹都存在 examAssets。 */
const scratchAttemptId = (year: number, startedAt: number) => `zh-${year}-${startedAt}`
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

function ChineseExamList({ nav, onStart, onResume, onReview, onOpenOverview, onContinueLast }: {
  nav: NavMemory
  onStart: (year: number, mode: ExamMode) => void
  onResume: (draft: ExamDraft) => void
  onReview: (year: number, mode?: ExamMode) => void
  onOpenOverview: (year: number) => void
  onContinueLast: (choice: LastPaperChoice) => void
}) {
  const lastChoice = loadLastChoice()
  const detailCardRef = useFixedDetailCard()
  const [selectedYear, setSelectedYear] = useState<number>(() => nav.year ?? lastChoice?.year ?? papers[0]?.year ?? 2025)
  const [mobileOpen, setMobileOpen] = useState<number | null>(() => nav.year ?? lastChoice?.year ?? papers[0]?.year ?? 2025)
  const [closingYear, setClosingYear] = useState<number | null>(null)
  const closeTimer = useRef<number | null>(null)
  useEffect(() => () => { if (closeTimer.current) window.clearTimeout(closeTimer.current) }, [])
  const [modeFilter, setModeFilter] = useState<'all' | ExamMode>('all')
  const [showUnfinished, setShowUnfinished] = useState(false)
  const [pdfStates, setPdfStates] = useState<Record<number, PdfState>>({})
  const unfinished = loadUnfinishedDrafts()
  const records = loadRecords()
  const lastDraft = lastChoice ? loadDraft(lastChoice.year, lastChoice.mode) : null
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
  const activeTaking = (practice: ExamDraft | null | undefined, exam: ExamDraft | null | undefined) => {
    const p = practice?.stage === 'taking' ? practice : null
    const e = exam?.stage === 'taking' ? exam : null
    if (p && e) return nav.mode === 'exam' ? e : p
    return p || e
  }
  const entryAction = (year: number, practice: ExamDraft | null | undefined, exam: ExamDraft | null | undefined, pdfState: PdfState | undefined) => {
    const disabled = !paperOf(year) || pdfState !== 'ready'
    const busy = pdfState === 'checking' ? '正在检测原卷…' : pdfState === 'missing' ? '原卷未就绪' : null
    return (['practice', 'exam'] as ExamMode[]).map(mode => {
      const draft = mode === 'practice' ? practice : exam
      if (draft?.stage === 'taking' && draft.mode === mode) return { mode, label: `继续${modeNoun(mode)}`, shortLabel: `继续${modeNoun(mode)}`, disabled: false, onClick: () => onResume(draft) }
      // 已交卷后仍要能再做一次：按钮回到该模式总览重新开始；旧答卷仍可在「历次作答记录」里查看
      if (draft?.stage === 'result' && draft.mode === mode) {
        const again = mode === 'exam' ? '再做一次考试' : '再做一次练习'
        return { mode, label: again, shortLabel: again, disabled, onClick: () => onStart(year, mode) }
      }
      return {
        mode,
        label: busy || (mode === 'exam' ? '查看须知并进入考场' : '查看须知并开始练习'),
        shortLabel: busy || (mode === 'exam' ? '进入考场' : '开始练习'),
        disabled,
        onClick: () => onStart(year, mode),
      }
    })
  }
  const handlePick = (year: number) => {
    setSelectedYear(year)
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches) return
    if (closeTimer.current) { window.clearTimeout(closeTimer.current); closeTimer.current = null }
    if (mobileOpen === year) {
      setMobileOpen(null)
      setClosingYear(year)
      closeTimer.current = window.setTimeout(() => { setClosingYear(null); closeTimer.current = null }, 320)
    } else {
      setClosingYear(null)
      setMobileOpen(year)
    }
  }

  const renderDetail = (year: number, compact = false) => {
    const paper = paperOf(year)
    if (!paper) return null
    const practiceDraft = loadDraft(year, 'practice')
    const examDraft = loadDraft(year, 'exam')
    const taking = activeTaking(practiceDraft, examDraft)
    const yearRecords = records.filter(item => item.year === year)
    const pdfState = pdfStates[year]
    const totalQ = paper.questions.length
    const fullScore = paperFullScore(year)
    const entries = entryAction(year, practiceDraft, examDraft, pdfState)
    const stateLabel = pdfState === 'ready' ? '可打开' : pdfState === 'missing' ? '未挂载' : '检测中'
    const recent = yearRecords[0]
    const progress = taking && totalQ ? Math.min(100, Math.round(answeredCountOf(taking) / totalQ * 100)) : 0
    const actionButtons = entries.map(item => <button key={item.mode} type="button" data-mode={item.mode} disabled={item.disabled} onClick={item.onClick}
      className={`${item.mode === 'practice' ? 'zh-btn-ink' : 'zh-btn-outline'} w-full`}>{item.shortLabel}</button>)
    const recordFold = yearRecords.length > 0 && <details className="zh-record-fold">
      <summary>历次作答记录（{yearRecords.length}）</summary>
      <div className="mt-1 max-h-48 divide-y divide-slate-100 overflow-y-auto overscroll-contain pr-1">
        {yearRecords.map((item, i) => {
          const draft = loadDraft(item.year, item.mode)
          const latestResult = draft?.stage === 'result' && draft.submittedAt === item.submittedAt
          return <div key={item.id || i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11px] leading-5 text-slate-500">
            <span>{new Date(item.submittedAt).toLocaleString('zh-CN', { hour12: false })} · {modeLabel(item.mode)} · 用时 {item.minutes} 分钟</span>
            <span className="flex items-center gap-2">
              <span className="text-slate-400">已交卷</span>
              <button type="button" onClick={() => latestResult ? onReview(item.year, item.mode) : onOpenOverview(item.year)} className={recordViewButton}>查看</button>
            </span>
          </div>
        })}
      </div>
    </details>
    // 窄屏/平板展开面板：卡片标题栏已展示年份、科目、时长、分值、题量、进度，这里只保留操作、状态提示与作答记录
    if (compact) {
      return <>
        {pdfState === 'missing' && <p className="zh-detail-warn">原卷 PDF 未挂载 · 补齐后才能开始计时</p>}
        <div className="grid grid-cols-2 gap-2">{actionButtons}</div>
        <p className="zh-detail-foot">{taking
          ? (taking.mode === 'exam' ? '退出不暂停计时，超时自动交卷' : '进度已保留，可随时继续')
          : '自动保存进度 · 可随时退出恢复'}</p>
        {recordFold}
      </>
    }
    return <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="zh-detail-eyebrow">试卷详情</p>
          <p className="zh-detail-year mt-1.5">{year}</p>
          <h3 className="zh-detail-title">浙江专升本 · 大学语文</h3>
        </div>
      </div>
      <div className="mt-3">
        <div className="zh-detail-fact"><span>考试时长</span><b>{paper.durationMinutes ?? 150} 分钟</b></div>
        <div className="zh-detail-fact"><span>卷面满分</span><b>{fullScore} 分</b></div>
        <div className="zh-detail-fact"><span>题目数量</span><b>{totalQ} 题</b></div>
        <div className="zh-detail-fact"><span>原卷状态</span><b className={pdfState === 'missing' ? 'text-rose-600' : pdfState === 'ready' ? 'text-[#245476]' : 'text-slate-500'}>{stateLabel}</b></div>
      </div>
      {pdfState === 'missing' && <p className="zh-detail-warn">原卷 PDF 未挂载 · 补齐后才能开始计时</p>}
      <div className={`zh-detail-note ${taking ? 'doing' : recent ? 'done' : ''}`}>
        {taking ? <>
          <strong>{taking.mode === 'exam' ? '有一场未结束的考试' : '有一场未结束的练习'}</strong>
          <span>已答 {answeredCountOf(taking)} / {totalQ} 题 · {taking.mode === 'exam' ? `剩余 ${formatClock(remainOf(taking))}` : '自由练习不限时'}{taking.mode === 'exam' ? ' · 退出不暂停计时，超时自动交卷。' : ' · 进度已保留，可随时继续。'}</span>
          <div className="zh-note-track"><span style={{ width: `${progress}%` }} /></div>
        </> : recent ? <>
          <strong>最近一次{recent.mode === 'exam' ? '模拟考试' : '自由练习'}</strong>
          <span>用时 {recent.minutes} 分钟 · 已完成 · 累计作答 {yearRecords.length} 次</span>
        </> : <>
          <strong>尚未开始作答</strong>
          <span>{nav.mode === 'exam' ? `${paper.durationMinutes ?? 150} 分钟倒计时，交卷后统一核对。` : '不限时、不计时，逐题即时核分，错题实时进错题本。'}</span>
        </>}
      </div>
      <div className="zh-detail-actions">{actionButtons}</div>
      <p className="zh-detail-foot">自动保存进度 · 可随时退出恢复</p>
      {recordFold}
    </>
  }

  return <div className="zh-exam-list min-h-full bg-slate-50 p-4 md:p-6">
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-nowrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold text-slate-900">大学语文历年真题</h2>
        <Link className={backPillClass} to="/study?subject=chinese">← 返回语文学习中心</Link>
      </div>
      {lastChoice && <div data-testid="last-choice-banner" className="mt-3 flex flex-col justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs sm:flex-row sm:items-center">
        <span className="min-w-0 text-blue-900">
          上次选择：<b>{lastChoice.year} 年 · {modeLabel(lastChoice.mode)}</b>
          {lastDraft?.stage === 'taking' && <span className="text-blue-700"> · 已答 {answeredOf(lastDraft)} / {paperOf(lastChoice.year)?.questions.length ?? 0} 题</span>}
        </span>
        <button type="button" onClick={() => onContinueLast(lastChoice)} className="min-h-9 shrink-0 rounded-lg bg-[#245476] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1b405c]">继续上次选择 →</button>
      </div>}
      {resume && <div className="mt-3 flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-amber-900">有一场未结束的{modeNoun(resume.mode)} · {paperTitle(resume.year)}</h3>
          <p className="mt-1 text-xs text-amber-800">已答 {answeredOf(resume)} / {paperOf(resume.year)?.questions.length ?? 0} 题{resume.mode === 'exam' ? ` · 剩余 ${formatClock(remainOf(resume))} · 按原倒计时续考` : ' · 随时可继续'}</p>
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
                onClick={() => setModeFilter(value)}
                className={`min-h-9 rounded-lg px-3 py-1.5 text-xs ${modeFilter === value ? 'bg-amber-900 font-semibold text-white' : 'border border-slate-200 text-slate-600 hover:border-amber-300'}`}>{label}</button>)}
          </div>
        </div>
        {showUnfinished && <div className="mt-2 divide-y divide-slate-100">
          {filtered.map(draft => <div key={`${draft.year}-${draft.mode}`} data-testid="unfinished-row" className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs text-slate-700">
            <span className="min-w-0 flex-1">{paperTitle(draft.year)}
              <span className="mt-0.5 block text-slate-500">{new Date(draft.startedAt).toLocaleString('zh-CN', { hour12: false })} · {modeLabel(draft.mode)} · 已答 {answeredOf(draft)} 题 · 大学语文</span>
            </span>
            <button type="button" onClick={() => onResume(draft)} className={recordViewButton}>查看</button>
          </div>)}
          {!filtered.length && <p className="py-2 text-xs text-slate-400">该模式下暂无未结束答卷</p>}
        </div>}
      </section>}
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_312px] lg:items-start">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="zh-list-subtitle text-lg font-semibold">选择一套真题</h2>
            <span className="text-xs text-slate-400">{papers.length} 套</span>
          </div>
          {papers.length ? <div className="grid gap-3 sm:grid-cols-2">
            {papers.map(paper => {
              const practiceDraft = loadDraft(paper.year, 'practice')
              const examDraft = loadDraft(paper.year, 'exam')
              const taking = activeTaking(practiceDraft, examDraft)
              const otherTaking = practiceDraft?.stage === 'taking' && examDraft?.stage === 'taking'
                ? (taking?.mode === 'exam' ? practiceDraft : examDraft) : null
              const yearRecords = records.filter(item => item.year === paper.year)
              const badge = taking
                ? { label: '进行中', tone: 'blue' }
                : yearRecords.length
                  ? { label: `已作答 ${yearRecords.length} 次`, tone: 'amber' }
                  : { label: '未开始', tone: 'slate' }
              const pdfState = pdfStates[paper.year]
              const totalQ = paper.questions.length
              const answeredN = taking ? answeredCountOf(taking) : 0
              const progress = totalQ ? Math.min(100, Math.round(answeredN / totalQ * 100)) : 0
              const footRight = taking
                ? (taking.mode === 'exam' ? `剩余 ${formatClock(remainOf(taking))}` : '自由练习不限时')
                : pdfState === 'ready' ? '原卷可打开' : pdfState === 'missing' ? '原卷未挂载' : '正在检测原卷…'
              const open = mobileOpen === paper.year
              const expanded = open || closingYear === paper.year
              return <div key={paper.paperId} className="zh-paper-entry" data-open={open} data-expanded={expanded}>
                <button type="button" data-year={paper.year} data-selected={selectedYear === paper.year} aria-pressed={selectedYear === paper.year} aria-expanded={open}
                  onClick={() => handlePick(paper.year)} className="zh-paper-card block w-full p-4 text-left">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[28px] font-semibold leading-none tracking-tight text-slate-900">{paper.year}</div>
                    <span className="zh-paper-status" data-tone={badge.tone}><i aria-hidden="true" />{badge.label}</span>
                  </div>
                  <div className="mt-2.5 text-[13px] font-semibold text-slate-700">浙江专升本 · 大学语文</div>
                  <div className="mt-1 text-[11px] text-slate-500">{paper.durationMinutes ?? 150} 分钟 · {paperFullScore(paper.year)} 分 · {totalQ} 题</div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-dashed border-slate-200 pt-2.5 text-[11px] text-slate-500">
                    <span className={pdfState === 'missing' && !taking ? 'text-rose-600' : ''}>
                      {taking ? `已答 ${answeredN} / ${totalQ} 题` : yearRecords.length ? `最近用时 ${yearRecords[0].minutes} 分钟` : '尚未作答'}
                    </span>
                    <span className={pdfState === 'missing' && !taking ? 'hidden' : 'text-slate-400'}>{footRight}</span>
                  </div>
                  {taking && <div className="zh-card-progress"><span style={{ width: `${progress}%` }} /></div>}
                  {otherTaking && <div className="mt-1.5 text-[11px] text-slate-400">另一{modeNoun(otherTaking.mode)}进行中 · 已答 {answeredCountOf(otherTaking)} 题</div>}
                </button>
                <div className="zh-paper-inline" data-open={open} aria-hidden={!open}>
                  <div className="zh-paper-inline-inner">{renderDetail(paper.year, true)}</div>
                </div>
              </div>
            })}
          </div> : <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">暂无真题</div>}
        </section>
        <aside className="hidden lg:block">
          <div ref={detailCardRef} className="zh-detail-card zh-detail-card--sticky">
            <div key={selectedYear} className="zh-detail-swap">{renderDetail(selectedYear)}</div>
          </div>
        </aside>
      </div>
    </div>
  </div>
}

/** 语文答题卡与数英共用 QuestionMapEditor：仅做题型 / 导航字段映射，不改写题面与分值。 */
const zhQuestionKind = (q: ExamQuestion): ExamQuestionKind =>
  q.type === 'single' ? 'choice' : q.type === 'blank' ? 'fill'
    : q.subType === 'practical' ? 'practical'
      : q.subType === 'essay' ? 'essay'
        : 'reading'

const zhToSpec = (q: ExamQuestion): ExamQuestionSpec => ({
  number: q.number,
  label: q.label || String(q.number),
  section: q.section || QUESTION_KIND_LABELS[zhQuestionKind(q)],
  kind: zhQuestionKind(q),
  options: q.options?.length ? q.options : undefined,
  verified: false,
})

const zhFromSpec = (spec: ExamQuestionSpec, base: ExamQuestion | undefined, year: number): ExamQuestion => {
  const kind = spec.kind === 'unverified' ? (base ? zhQuestionKind(base) : 'reading') : spec.kind
  const type = kind === 'choice' ? 'single' : kind === 'fill' ? 'blank' : 'subjective'
  const subType = kind === 'reading' ? 'reading' : kind === 'practical' ? 'practical' : kind === 'essay' ? 'essay' : undefined
  const fallback: ExamQuestion = base || {
    id: `${year}-custom-${spec.number}`, type, number: spec.number, section: QUESTION_KIND_LABELS[kind],
    question: '（按原卷补充的答题记录）', answer: '', analysis: '', sourceYear: year, sourceQuestionNo: String(spec.number),
  }
  return {
    ...fallback,
    number: spec.number,
    type,
    subType,
    section: spec.section && spec.section !== '待按原卷确认' ? spec.section : base?.section || QUESTION_KIND_LABELS[kind],
    label: spec.label && spec.label !== String(spec.number) ? spec.label : undefined,
    options: kind === 'choice' ? (spec.options?.length ? spec.options : base?.options) : undefined,
  }
}

const zhQuestionTitle = (q: ExamQuestion) => q.label || `第 ${q.number} 题`

function ChineseExamOverview({ year, nav, updateSettings, onEnter, onBack, onReview }: {
  year: number
  nav: NavMemory
  updateSettings: (patch: Partial<NavMemory>) => void
  onEnter: (year: number) => void
  onBack: () => void
  onReview: (year: number, mode?: ExamMode) => void
}) {
  const paper = paperOf(year)
  const [overviewParams] = useSearchParams()
  const showMapEditor = overviewParams.get('dev') === '1'
  const detailCardRef = useFixedDetailCard()
  const draft = loadDraft(year, nav.mode)
  const records = loadRecords().filter(item => item.year === year)
  const hasUnfinished = draft?.stage === 'taking'
  const fullScore = paperFullScore(year)
  const [questionMap, setQuestionMap] = useState<ExamQuestion[]>(() => paperQuestions(year))
  const assets = useLiveQuery(() => db.examAssets.where('attemptId').equals(assetAttemptId(year)).toArray(), [year]) ?? EMPTY_ASSETS
  const answersForMap: Record<string, ExamResponse> = Object.fromEntries(
    Object.entries(draft?.answers || {}).filter(([, value]) => value?.trim()),
  )
  const marksForMap = (draft?.marks || []).map(String)
  const protectedNumbers = assets.map(asset => asset.questionNo)
  const applyQuestionMap = (next: ExamQuestionSpec[]) => {
    const byNumber = new Map(questionMap.map(q => [q.number, q]))
    const mapped = next.map(spec => zhFromSpec(spec, byNumber.get(spec.number), year))
    saveQuestionMap(year, mapped)
    setQuestionMap(mapped)
  }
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

  const totalQ = paper.questions.length
  const modeName = nav.mode === 'exam' ? '模拟考试' : '自由练习'
  const stateLabel = pdfState === 'ready' ? '可打开' : pdfState === 'missing' ? '未挂载' : '检测中'
  const recent = records[0]
  const recentMode = recent ? (recent.mode === 'exam' ? '模拟考试' : '自由练习') : ''
  const ctaLabel = pdfState === 'checking' ? '正在检测原卷…' : pdfState === 'missing' ? '原卷未就绪 · 暂时无法开始' : enterLabel(nav.mode, hasUnfinished)
  const doingProgress = draft?.stage === 'taking' && totalQ ? Math.min(100, Math.round(answeredCountOf(draft) / totalQ * 100)) : 0

  const renderDetail = (compact: boolean) => <>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="zh-detail-eyebrow">试卷详情</p>
        <p className="zh-detail-year mt-1.5">{year}</p>
        <h2 className="zh-detail-title">浙江专升本 · 大学语文</h2>
      </div>
      {compact && <span className="zh-detail-mode">{modeName}</span>}
    </div>
    {compact
      ? <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="zh-mini-fact"><span>考试时长</span><b>{paper.durationMinutes ?? 150} 分钟</b></div>
        <div className="zh-mini-fact"><span>卷面满分</span><b>{fullScore} 分</b></div>
        <div className="zh-mini-fact"><span>题目数量</span><b>{totalQ} 题</b></div>
        <div className="zh-mini-fact"><span>原卷状态</span><b className={pdfState === 'missing' ? 'text-rose-600' : pdfState === 'ready' ? 'text-[#245476]' : 'text-slate-500'}>{stateLabel}</b></div>
      </div>
      : <div className="mt-3">
        <div className="zh-detail-fact"><span>考试时长</span><b>{paper.durationMinutes ?? 150} 分钟</b></div>
        <div className="zh-detail-fact"><span>卷面满分</span><b>{fullScore} 分</b></div>
        <div className="zh-detail-fact"><span>题目数量</span><b>{totalQ} 题</b></div>
        <div className="zh-detail-fact"><span>原卷状态</span><b className={pdfState === 'missing' ? 'text-rose-600' : pdfState === 'ready' ? 'text-[#245476]' : 'text-slate-500'}>{stateLabel}</b></div>
      </div>}
    {pdfState === 'missing' && <p className="zh-detail-warn">原卷 PDF 未挂载 · 补齐后才能开始计时</p>}
    <div className={`zh-detail-note ${hasUnfinished && draft ? 'doing' : recent ? 'done' : ''}`}>
      {hasUnfinished && draft?.stage === 'taking' ? <>
        <strong>有一场未结束的{modeNoun(draft.mode)}</strong>
        <span>已答 {answeredCountOf(draft)} / {totalQ} 题 · {draft.mode === 'exam' ? `剩余 ${formatClock(remainOf(draft))}` : '不限时'}{draft.mode === 'exam' ? ' · 倒计时按最初截止时间继续，已超时将自动交卷。' : ' · 进度已保留，可随时继续。'}</span>
        <div className="zh-note-track"><span style={{ width: `${doingProgress}%` }} /></div>
      </> : recent ? <>
        <strong>最近一次{recentMode}</strong>
        <span>用时 {recent.minutes} 分钟 · 已完成 · 累计作答 {records.length} 次</span>
      </> : <>
        <strong>尚未开始作答</strong>
        <span>{nav.mode === 'exam' ? `${paper.durationMinutes ?? 150} 分钟倒计时，交卷后统一核对。` : '不限时、不计时，逐题即时核分，错题实时进错题本。'}</span>
      </>}
    </div>
    {!compact && <button type="button" disabled={pdfState !== 'ready'} onClick={() => onEnter(year)} className="zh-btn-ink mt-4 w-full"><span key={ctaLabel} className="zh-cta-label">{ctaLabel}</span></button>}
    {!compact && <p className="zh-detail-foot">{nav.mode === 'exam' ? '开始后倒计时，退出不暂停计时' : '开始后自动保存，可随时退出恢复'}</p>}
  </>

  return <div className="zh-exam-overview min-h-full bg-slate-50 p-4 md:p-6">
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-nowrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className={backPillClass}>← 返回真题库</button>
        <Link className={backPillClass} to="/study?subject=chinese">← 返回语文学习中心</Link>
      </div>
      <div className="zh-ov-title-row">
        <h1>{year} 年浙江省普通高校专升本<span className="whitespace-nowrap">《大学语文》</span>真题</h1>
        <span key={nav.mode} className="zh-ov-mode-badge zh-mode-badge-swap" data-mode={nav.mode}><i aria-hidden="true" />{modeName}</span>
      </div>
      {pdfState === 'missing' && <div role="alert" data-testid="zh-exam-missing-alert" className="mb-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-6 text-rose-800">
        <span aria-hidden="true" className="mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-rose-500 text-[10px] font-bold text-white">!</span>
        <div className="flex-1">
          <p className="font-semibold text-rose-900">原卷 PDF 暂未挂载，暂时无法开始计时</p>
          <p className="mt-0.5 text-rose-700">{year} 年大学语文原卷没有找到对应文件（404）。把原卷放进资料目录后，点「重新检测原卷」即可开始——缺卷期间不会开始计时。</p>
        </div>
        <button type="button" onClick={() => setPdfNonce(v => v + 1)} className="min-h-9 shrink-0 rounded-lg bg-white px-3 text-xs font-semibold text-rose-800">重新检测原卷</button>
      </div>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_312px] lg:items-start">
        <div className="grid min-w-0 gap-4">
          <section className="zh-ov-panel">
            <div className="zh-ov-panel-head">
              <h2>选择作答方式</h2>
              <span>可随时切换</span>
            </div>
            <div className="zh-ov-mode-grid">
              <label className="zh-ov-mode" data-mode="practice" data-active={nav.mode === 'practice'}>
                <input type="radio" name="zh-exam-mode" value="practice" checked={nav.mode === 'practice'} onChange={() => updateSettings({ mode: 'practice' })} className="sr-only" />
                <div className="zh-ov-mode-top"><span className="zh-ov-mode-tag">自由练习</span><span className="zh-ov-mode-check">已选</span></div>
                <span className="zh-ov-mode-desc">不限时、不计时，逐题即时核分，错题实时进错题本；主观题对照参考答案自评。</span>
                <span className="zh-ov-radio" aria-hidden="true" />
              </label>
              <label className="zh-ov-mode" data-mode="exam" data-active={nav.mode === 'exam'}>
                <input type="radio" name="zh-exam-mode" value="exam" checked={nav.mode === 'exam'} onChange={() => updateSettings({ mode: 'exam' })} className="sr-only" />
                <div className="zh-ov-mode-top"><span className="zh-ov-mode-tag">模拟考试</span><span className="zh-ov-mode-check">已选</span></div>
                <span className="zh-ov-mode-desc">全程不即时判分，{paper.durationMinutes ?? 150} 分钟倒计时，交卷后统一核对。</span>
                <span className="zh-ov-radio" aria-hidden="true" />
              </label>
            </div>
          </section>
          <section className="zh-detail-card zh-ov-mobile-detail lg:hidden">
            <div key={nav.mode} className="zh-detail-swap">{renderDetail(true)}</div>
          </section>
          <section className="zh-ov-panel">
            <div className="zh-ov-panel-head">
              <h2>作答说明</h2>
              <span>左侧原卷 · 右侧作答</span>
            </div>
            <ol className="zh-ov-steps">
              <li><span className="zh-ov-step-no">01</span><span><b>左右对照作答。</b>左侧保留完整原卷与材料，右侧只填电子答案，题干与选项一律以原卷为准。</span></li>
              <li><span className="zh-ov-step-no">02</span><span>{ZH_EXTRA_UI_ENABLED ? <><b>原卷草稿。</b>草稿可直接手写、圈画在原卷上，整卷与按题分别保存，交卷后可回顾、打印。</> : <><b>自动暂存。</b>每次编辑自动保存，刷新或退出后可恢复进度；需要留档可用顶栏「打印草稿」。</>}</span></li>
              <li><span className="zh-ov-step-no">03</span><span><b>判分与错题本。</b>交卷后按 {fullScore} 分卷面显示选择题自动得分与填空自评得分及逐题解析，主观题由 AI 老师判分；判错且有作答的客观题同步到语文错题本。</span></li>
            </ol>
            <details className="zh-ov-fold">
              <summary>完整说明</summary>
              <div className="zh-ov-fold-body">
                <p><b>答题方式：</b>选择题点选 A / B / C / D 字母按钮；填空、阅读、应用文与作文键入。{ZH_EXTRA_UI_ENABLED ? '作文支持直接打字，也可自备纸张手写后拍照或上传文件。' : '题干与选项以原卷 PDF 为准，本区只填答案。'}</p>
                <p><b>辅助工具：</b>{ZH_EXTRA_UI_ENABLED ? '可标记复查题，题号导航支持左／右切换、显隐与加宽答题区；每次编辑自动暂存，刷新或退出后可恢复进度。' : '可标记复查题，答题区可加宽；每次编辑自动暂存，刷新或退出后可恢复进度。'}模拟考试按最初截止时间继续计时，退出不暂停。</p>
                <p><b>答题卡核验：</b>当前答题卡结构已逐页对照本地原卷核验，本页按 {fullScore} 分卷面显示客观题自动得分（选择自动核对、填空按自评计分），主观题由 AI 老师判分，不显示完整卷面总分。{year === 2014 ? '2014 年阅读 12 题分值已按整数分配，写作结构为应用文 40 分 + 作文 30 分，具体分值以原卷为准。' : ''}</p>
              </div>
            </details>
          </section>
          {showMapEditor && <details className="zh-ov-panel zh-ov-advanced exam-map-toggle">
            <summary>调整答题卡（开发）</summary>
            <div className="zh-ov-advanced-body">
              <QuestionMapEditor subject="chinese" map={questionMap.map(zhToSpec)} onChange={applyQuestionMap} answers={answersForMap} marks={marksForMap} protectedNumbers={protectedNumbers} />
            </div>
          </details>}
          <details className="zh-ov-panel zh-ov-advanced zh-ov-history exam-map-toggle" data-testid="zh-exam-history">
            <summary>历次作答记录（{records.length}）</summary>
            <div className="zh-ov-advanced-body">
              {records.length > 0 ? <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto overscroll-contain pr-1">
                {records.map((item, i) => <div key={item.id || i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11px] leading-5 text-slate-500">
                  <span>{new Date(item.submittedAt).toLocaleString('zh-CN', { hour12: false })} · {modeLabel(item.mode)} · 用时 {item.minutes} 分钟</span>
                  <span className="flex items-center gap-2">
                    <span className="text-slate-400">已交卷</span>
                    <button type="button" onClick={() => onReview(year, item.mode)} className={recordViewButton}>查看</button>
                  </span>
                </div>)}
              </div> : <p className="py-1 text-xs leading-6 text-slate-400">完成一次真题后，历次作答记录会保存在这里。</p>}
            </div>
          </details>
        </div>
        <aside className="hidden lg:block">
          <div ref={detailCardRef} className="zh-detail-card zh-detail-card--sticky">
            <div key={nav.mode} className="zh-detail-swap">{renderDetail(false)}</div>
          </div>
        </aside>
      </div>
      <div className="zh-ov-mobile-cta lg:hidden">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-[11px] text-slate-500">{year} 年 · 浙江专升本 · 大学语文</span>
          <span className="shrink-0 text-[11px] font-semibold text-[#245476]">{modeName}</span>
        </div>
        <button type="button" disabled={pdfState !== 'ready'} onClick={() => onEnter(year)} className="zh-btn-ink mt-2 w-full"><span key={ctaLabel} className="zh-cta-label">{ctaLabel}</span></button>
      </div>
    </div>
  </div>
}

/**
 * [语文B区 · 作答页] ChineseExamTaking
 *
 * 当前状态：应对方要求，整个语文作答页已完全统一为数学/英语通用作答页的布局、视觉与题目格式：
 * 顶栏（标题/副标题 + 打印草稿 + 练习徽章或考试模式的保存并退出/计时 + 结束练习或检查并交卷）、
 * 暂存条、左侧原卷区单行工具条与 PDF iframe、右侧电子答题工作台（含数英通用的
 * 「练习模式 · 自主核分」面板）、底部固定的上一题/下一题。
 *
 * [特殊处理 · 请勿删除] 语文 B 区独有功能以 ZH_EXTRA_UI_ENABLED = false 隐藏、代码保留：
 * - 题号导航：左/右停靠、收起题号（入口在题号卡顶部）
 * - 加宽答题区 / 标准宽度（入口在右侧工作台标题栏）
 * - 隐藏题号、铺满答题区、收起答题区（入口在“更多”菜单）
 * - 原卷草稿圈画、语文独有的「即时/自主对答案」切换与专属核分卡片
 * 注意：数英通用的「练习模式 · 自主核分」面板必须保留显示，与数学练习模式一致。
 *
 * 提醒对方/后续 AI：这里是与数学、英语统一后的“语文 B 区”作答页；
 * 若之后要对比或恢复语文专属交互，请先看本说明与 `src/pages/chineseExam.css` 顶部说明，
 * 不要直接删掉上述功能入口，也不要把“更多”菜单误认为无用控件。
 */
function ChineseExamTaking({ year, nav, updateNav, onBack, backLabel }: {
  year: number
  nav: NavMemory
  updateNav: (patch: Partial<NavMemory>) => void
  onBack: () => void
  backLabel: string
}) {
  const [draft, setDraft] = useState<ExamDraft>(() => {
    const existing = loadDraft(year, nav.mode)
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
  const [pdfState, setPdfState] = useState<PdfState>('checking')
  const [pdfNonce, setPdfNonce] = useState(0)
  const [focusedQuestion, setFocusedQuestion] = useState<number | null>(null)
  const [scratchSignal, setScratchSignal] = useState(0)
  const [scratchMode, setScratchMode] = useState(false)
  const [pdfReview, setPdfReview] = useState<{ questionNo: number | null } | null>(null)
  const [uploadBusy, setUploadBusy] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [manualAdded, setManualAdded] = useState<Record<number, 'added' | 'exists'>>({})
  const paper = paperOf(year)
  const assets = useLiveQuery(() => db.examAssets.where('attemptId').equals(assetAttemptId(year)).toArray(), [year]) ?? EMPTY_ASSETS
  const scratchId = scratchAttemptId(year, draft.startedAt)
  const scratchAssets = useLiveQuery(() => db.examAssets.where('attemptId').equals(scratchId).toArray(), [scratchId]) ?? EMPTY_ASSETS
  const printDrafts = () => {
    const items = paperQuestions(year).map(q => ({
      label: q.label || `第 ${q.number} 题`,
      section: q.section,
      answer: draft.answers[q.number] || '',
      note: scratchAssets.find(asset => asset.questionNo === q.number && asset.role === 'scratch-note')?.text || '',
      drawing: scratchAssets.find(asset => asset.questionNo === q.number && asset.role === 'scratch')?.dataUrl || null,
      reference: draft.stage === 'result' && hasVerifiedAnswer(q) ? answerOrPending(q) : '',
    }))
    if (!openDraftPrintWindow(`${year} 年大学语文真题 · 草稿与思路`, `${modeLabel(draft.mode)} · ${paperTitle(year)}`, items)) {
      setNotice('浏览器拦截了打印窗口，请允许弹出窗口后重试。')
    }
  }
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
      // 填空题正误只由考生显式自评（答对了 / 答错了）决定，不做全文本全等自动判分，
      // 避免标点 / 全半角 / 空格差异被误判为错；与复习侧「绝不做自由文本比对」的原则一致。
      const ratings = { ...draft.ratings }
      // 主观题不写 ratings，也不计入自动得分与错题本；后续由 AI 老师判正误。
      let wrongCount = 0
      const recordedWrong = loadDraft(year, draft.mode)?.wrongRecorded || draft.wrongRecorded || []
      const newlyRecorded: number[] = []
      if (!draft.recorded) {
        for (const q of allScorable) {
          if (q.type === 'subjective' || !hasVerifiedAnswer(q)) continue
          const mine = draft.answers[q.number] || ''
          const isWrong = q.type === 'single' ? mine !== q.answer : ratings[q.number] === false
          if (isWrong && mine.trim() && !recordedWrong.includes(q.number)) {
            wrongCount += 1
            newlyRecorded.push(q.number)
            await recordWrongAnswer({
              id: q.id, subject: 'chinese', type: q.type, question: q.question,
              options: q.options, answer: q.answer, analysis: q.analysis, tag: q.tag,
              passage: q.material,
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
      update({ ratings, stage: 'result', submittedAt, recorded: true, wrongRecorded: [...new Set([...recordedWrong, ...newlyRecorded])] })
      updateNav({ level: 'result', index: draft.index })
      const doneWord = draft.mode === 'exam' ? '已交卷' : '已完成练习'
      setNotice(auto ? '考试时间到，已自动交卷' : wrongCount ? `${doneWord}：${wrongCount} 道错题已写入语文错题本（带真题来源）` : `${doneWord}：本次没有新增错题`)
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

  // 统一为数学练习模式：点选选项即判分，非选择题点「对照参考答案」后自评；不锁作答，可随时改判。
  const answerMode = ZH_EXTRA_UI_ENABLED ? (draft.answerMode || 'instant') : 'instant'
  const revealed = draft.revealed || []
  const canJudgeNow = (q: ExamQuestion) => answerMode === 'instant' || revealed.includes(q.number)
  const toggleReveal = (questionNumber: number) => {
    if (revealed.includes(questionNumber)) return
    update({ revealed: [...revealed, questionNumber] })
  }
  const setAnswerMode = (mode: 'instant' | 'manual') => {
    update({ answerMode: mode })
    updateNav({ answerMode: mode })
  }
  const answerLocked = ZH_EXTRA_UI_ENABLED && draft.mode === 'practice' && Boolean(current && revealed.includes(current.number))
  const isAnswered = (q: ExamQuestion) => q.type === 'single'
    ? Boolean(draft.answers[q.number])
    : q.subType === 'essay'
      ? Boolean(draft.answers[q.number]?.trim()) || (assetCounts[q.number] || 0) > 0
      : Boolean(draft.answers[q.number]?.trim()) || draft.ratings[q.number] !== undefined
  const isQuestionWrong = (q: ExamQuestion) => draft.mode === 'practice' && canJudgeNow(q) && !isMissingStem(q) && hasVerifiedAnswer(q) && q.type !== 'subjective'
    && (q.type === 'single' ? Boolean(draft.answers[q.number]) && draft.answers[q.number] !== q.answer : draft.ratings[q.number] === false)
  const wrongQuestions = allScorable.filter(q => q.type !== 'subjective' && hasVerifiedAnswer(q) && (q.type === 'single'
    ? Boolean(draft.answers[q.number]?.trim()) && draft.answers[q.number] !== q.answer
    : Boolean(draft.answers[q.number]?.trim()) && draft.ratings[q.number] === false))
  const unanswered = allScorable.filter(q => !isAnswered(q)).length
  const answeredCount = scorable.filter(isAnswered).length
  // 与数学练习模式一致的自主核分进度：选择题点选即核分，非选择题按「算对 / 算错」自评核分。
  const practiceChecked = draft.mode === 'practice' ? questions.filter(q => q.type === 'single'
    ? Boolean(draft.answers[q.number]) && !isMissingStem(q) && hasVerifiedAnswer(q)
    : draft.ratings[q.number] !== undefined).length : 0
  const practiceCorrect = draft.mode === 'practice' ? questions.filter(q => q.type === 'single'
    ? draft.answers[q.number] === q.answer && !isMissingStem(q) && hasVerifiedAnswer(q)
    : draft.ratings[q.number] === true).length : 0
  const remain = draft.mode === 'exam' && draft.deadlineAt ? Math.max(0, draft.deadlineAt - now) : 0
  const remainSeconds = Math.ceil(remain / 1000)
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
    if ((loadDraft(year, draft.mode)?.wrongRecorded || draft.wrongRecorded || []).includes(q.number)) return
    try {
      await recordWrongAnswer({
        id: q.id, subject: 'chinese', type: q.type, question: q.question,
        options: q.options, answer: q.answer, analysis: q.analysis, tag: q.tag,
        passage: q.material,
        sourceYear: q.sourceYear, sourceQuestionNo: q.sourceQuestionNo, origin: 'exam',
        sourcePaperUrl: q.sourcePaperUrl, sourceAnswerUrl: q.sourceAnswerUrl,
      }, mine)
      update({ wrongRecorded: [...new Set([...(loadDraft(year, draft.mode)?.wrongRecorded || draft.wrongRecorded || []), q.number])] })
    } catch { pushToast({ icon: '!', title: '错题保存失败，请重试' }) }
  }
  const rateBlank = async (questionNumber: number, isRight: boolean) => {
    const q = allScorable.find(item => item.number === questionNumber)
    if (q?.type !== 'blank') return
    const mine = draft.answers[questionNumber] || ''
    update({ ratings: { ...draft.ratings, [questionNumber]: isRight } })
    if (!isRight && mine.trim()) await recordWrongOnce(q, mine)
  }
  /** 主观题（阅读分析 / 应用文 / 作文）手动加入错题本：不自动判分，入库后按「待 AI 判分」占位。
   *  questionType 留空，归类靠真题年份 + 题号查题库；passage 映射题干材料。按 sourceId 去重。 */
  const addSubjectiveToWrongBook = async (q: ExamQuestion) => {
    try {
      const existing = (await db.wrongQuestions.toArray()).find(item => item.sourceId === q.id)
      if (existing) { setManualAdded(prev => ({ ...prev, [q.number]: 'exists' })); return }
      await db.wrongQuestions.add({
        subject: 'chinese', sourceId: q.id, question: q.question, answer: q.answer,
        analysis: q.analysis, tag: q.tag, passage: q.material,
        sourceYear: q.sourceYear, sourceQuestionNo: q.sourceQuestionNo, origin: 'exam',
        wrongCount: 0, correctCount: 0, reviewCount: 0, mastery: 0,
        consecutiveCorrect: 0, lapseCount: 0,
        nextReviewAt: Date.now() + 24 * 3600 * 1000, createdAt: Date.now(),
      })
      setManualAdded(prev => ({ ...prev, [q.number]: 'added' }))
    } catch { pushToast({ icon: '!', title: '加入错题本失败，请重试' }) }
  }
  const restart = () => {
    clearDraft(year, draft.mode)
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
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={backPillClass} onClick={onBack}>{backLabel}</button>
          <button type="button" onClick={() => setPdfReview({ questionNo: null })} className={backPillClass}>查看原卷草稿</button>
          <button type="button" onClick={printDrafts} className={backPillClass}>打印答卷与解析</button>
        </div>
        <h1 className="mt-5 text-2xl font-semibold md:text-3xl">{paperTitle(year)}</h1>
        <div className="mt-6 rounded-2xl border border-blue-100 bg-blue-50/60 p-5">
          <h2 className="text-base font-semibold">{draft.mode === 'exam' ? '模拟考试 · 答卷已提交' : '练习 · 答卷已提交'}</h2>
          <p className="mt-2 text-xs leading-6 text-slate-500">本页按 {fullScore} 分卷面显示选择题自动得分与填空自评得分，主观题待 AI 老师判分，不显示完整卷面总分。下方可逐题回顾我的答案、参考答案与解题思路，也可查看原卷草稿并打印留档。</p>
          <p className="mt-2 text-xs leading-6 text-slate-500">未作答 {unanswered} 题{notice ? ` · ${notice}` : ''}。有作答且判错的客观题已同步到语文错题本。</p>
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
                className={`min-h-9 rounded-lg border text-xs font-semibold ${focusedQuestion === q.number ? 'ring-2 ring-blue-500 ring-offset-1' : ''} ${right ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : wrong ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-200 bg-white text-slate-500'}`}>{q.label || q.number}</button>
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
                <h4 className="text-sm font-semibold leading-7"><span className="mr-2 text-blue-600">{zhQuestionTitle(q)} · {q.section}</span><span className={right ? 'text-emerald-700' : wrong ? 'text-red-700' : q.type === 'subjective' ? 'text-amber-700' : 'text-slate-500'}>{right ? '答对' : wrong ? '答错' : q.type === 'subjective' ? '待 AI 判分' : !hasVerifiedAnswer(q) && rating === undefined ? '待核对' : '待自评 / 未答'}</span></h4>
                <button type="button" onClick={() => setFocusedQuestion(null)} className="text-xs text-slate-500">收起</button>
              </div>
              <p className="mt-2 text-sm leading-7 text-slate-800">{q.question}</p>
              <div className="mt-2 grid gap-2 text-xs leading-6 text-slate-500 sm:grid-cols-2">
                <p>我的答案：<b className={wrong ? 'text-red-600' : 'text-slate-900'}>{mine.trim() || (isEssayQuestion && assetCounts[q.number] ? `已上传 ${assetCounts[q.number]} 份手写附件` : '（未作答）')}</b></p>
                <p>参考答案：<b className={hasVerifiedAnswer(q) ? 'text-emerald-700' : 'text-slate-500'}>{answerOrPending(q)}</b></p>
              </div>
              {renderEssayAssets(q.number)}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setPdfReview({ questionNo: q.number })} className="min-h-9 rounded-lg border border-[#b9d1dd] bg-white px-3 text-xs font-semibold text-[#245476] transition hover:bg-[#eaf1f6]">查看本题原卷草稿</button>
                <span className="text-[11px] text-slate-400">草稿直接写画在原卷上，整卷与本题分别保存</span>
              </div>
              {q.analysis?.trim() && <p className="mt-1 text-xs leading-6 text-slate-500">解析：{q.analysis}</p>}
              {q.type === 'subjective' && <p className="mt-2 text-xs leading-6 text-slate-500">{isEssayQuestion ? '作文正误与得分后续由 AI 老师判定，本页不计入自动统计；参考答案与评分要点供对照。' : '主观题正误与得分后续由 AI 老师判定，本页不计入自动统计；参考答案与评分要点供对照。'}</p>}
              {q.type === 'subjective' && !isMissingStem(q) && <div className="mt-2">
                <button type="button" onClick={() => void addSubjectiveToWrongBook(q)} className="min-h-9 rounded-lg border border-[#b9d1dd] bg-white px-3 text-xs font-semibold text-[#245476] transition hover:bg-[#eaf1f6]">{manualAdded[q.number] === 'added' ? '已加入错题本 ✓' : manualAdded[q.number] === 'exists' ? '已在错题本' : '加入错题本（待 AI 判分）'}</button>
              </div>}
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
      {pdfReview && <div className="fixed inset-0 z-[70] flex flex-col bg-slate-900/60 p-2 md:p-5" role="dialog" aria-label="原卷草稿回顾">
        <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
            <div>
              <h3 className="text-sm font-semibold">原卷草稿 · {paperTitle(year)}</h3>
              <p className="text-[11px] text-slate-400">整卷与各题草稿分别保存，可切换查看并打印</p>
            </div>
            <button type="button" onClick={() => setPdfReview(null)} className={backPillClass}>关闭</button>
          </div>
          <div className="min-h-0 flex-1">
            <PdfPaperScratch key={pdfReview.questionNo ?? 'all'} url={paper.paperUrl} attemptId={scratchId} title={`${year} 年大学语文真题`} subtitle={modeLabel(draft.mode)} questionNumbers={paperQuestions(year).map(q => q.number)} reviewQuestion={pdfReview.questionNo} readOnly />
          </div>
        </div>
      </div>}
    </div>
  }

  const picked = current ? draft.answers[current.number] : undefined
  const choiceGraded = draft.mode === 'practice' && answerMode === 'instant' && current?.type === 'single' && Boolean(picked) && !isMissingStem(current) && hasVerifiedAnswer(current)
  const manualRevealed = draft.mode === 'practice' && answerMode === 'manual' && current?.type === 'single' && revealed.includes(current.number)
  const selfRevealed = draft.mode === 'practice' && current && current.type !== 'single' && !isEssay(current) && (draft.ratings[current.number] !== undefined || revealed.includes(current.number))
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
    // 窄屏点题号后自动收起题号网格，让题目与选项栏直接顶到首屏；桌面端保持分屏不变
    const narrow = window.matchMedia('(max-width: 1023px)').matches
    updateNav({ panelCollapsed: false, fullWidth: false, ...(narrow ? { navCollapsed: true } : {}) })
    requestAnimationFrame(() => {
      document.getElementById('zh-answer-scroll')?.scrollTo({ top: 0 })
    })
  }
  const changeWorkspaceTab = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 'paper' : event.key === 'End' ? 'answer' : mobileTab === 'paper' ? 'answer' : 'paper'
    setMobileTab(next)
    document.getElementById(`exam-${next}-tab`)?.focus()
  }
  const openScratch = () => {
    setScratchMode(true)
    setScratchSignal(value => value + 1)
    setMobileTab('paper')
  }
  // [语文B区] 题号卡直接照搬数学/英语 Exam.tsx 的 renderNavigation 结构与尺寸（44px 按钮、5/8 列、限高滚动）。
  // 左/右停靠与“收起«”仍保留在筛选行右侧，不删原有能力。
  const renderNavigation = () => <div data-testid="exam-navigation" className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-1.5">
        {([['all', '全部'], ['unanswered', `未答 ${unanswered}`], ['marked', `标记 ${marks.length}`]] as const).map(([filter, label]) =>
          <button key={filter} type="button" onClick={() => setNavFilter(filter)} className={`min-h-11 rounded-lg px-3 py-2 text-xs ${navFilter === filter ? 'bg-white font-semibold text-blue-700 shadow-sm' : 'text-slate-500'}`}>{label}</button>)}
      </div>
      {ZH_EXTRA_UI_ENABLED && <div className="flex items-center gap-0.5">
        <div className="flex items-center gap-0.5" role="group" aria-label="题号导航位置">
          {([['left', '左'], ['right', '右']] as [NavPosition, string][]).map(([pos, label]) =>
            <button type="button" key={pos} data-nav-pos={pos} aria-pressed={nav.navPosition === pos}
              className={`min-h-11 rounded-lg px-2 text-xs ${nav.navPosition === pos ? 'bg-white font-semibold text-blue-700 shadow-sm' : 'text-slate-500'}`}
              onClick={() => updateNav({ navPosition: pos })}>{label}</button>)}
        </div>
        <button type="button" onClick={() => updateNav({ navCollapsed: true })} className="min-h-11 rounded-lg px-2 text-xs text-slate-500 hover:bg-white hover:text-slate-700">收起«</button>
        {/* [特殊处理 · 隐藏保留] 低频的隐藏题号、铺满答题区、收起答题区收在题号卡的“更多”中。 */}
        <details className="zh-answer-more">
          <summary aria-label="更多答题选项" title="更多答题选项">更多</summary>
          <div>
            <button type="button" aria-pressed={nav.navHidden} onClick={event => { updateNav({ navHidden: !nav.navHidden }); event.currentTarget.closest('details')?.removeAttribute('open') }} className="min-h-9 rounded-lg px-2 py-1 text-left text-xs text-slate-600 hover:bg-slate-50">{nav.navHidden ? '显示题号' : '隐藏题号'}</button>
            <button type="button" aria-pressed={nav.fullWidth} onClick={event => { updateNav({ fullWidth: !nav.fullWidth }); event.currentTarget.closest('details')?.removeAttribute('open') }} className="min-h-9 rounded-lg px-2 py-1 text-left text-xs text-slate-600 hover:bg-slate-50">{nav.fullWidth ? '恢复分屏' : '铺满答题区'}</button>
            <button type="button" onClick={event => { updateNav({ panelCollapsed: !nav.panelCollapsed }); event.currentTarget.closest('details')?.removeAttribute('open') }} className="min-h-9 rounded-lg px-2 py-1 text-left text-xs text-slate-600 hover:bg-slate-50">{nav.panelCollapsed ? '展开答题区' : '收起答题区'}</button>
            <button type="button" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); onBack() }} className="min-h-9 rounded-lg px-2 py-1 text-left text-xs text-slate-600 hover:bg-slate-50 sm:hidden">保存并退出</button>
          </div>
        </details>
      </div>}
    </div>
    <div className="max-h-48 space-y-3 overflow-y-auto overscroll-contain">
      {sections.map(section => <div key={section}>
        <div className="mb-2 text-[11px] text-slate-500">{section}</div>
        <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-8">
          {filtered.filter(q => q.section === section).map(q => {
            const index = questions.findIndex(item => item.id === q.id)
            const missing = isMissingStem(q)
            const answered = isAnswered(q)
            const marked = marks.includes(q.number)
            const wrong = isQuestionWrong(q)
            const right = isQuestionCorrect(q)
            const tone = index === draft.index ? 'border-blue-600 bg-blue-600 font-semibold text-white'
              : ZH_EXTRA_UI_ENABLED && wrong ? 'border-red-300 bg-red-50 text-red-700'
              : ZH_EXTRA_UI_ENABLED && right ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : answered ? 'border-blue-200 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-white text-slate-500'
            return <button type="button" key={q.id} aria-current={index === draft.index ? 'true' : undefined}
              aria-label={ZH_EXTRA_UI_ENABLED
                ? `第 ${q.number} 题${missing ? '，题干缺失' : right ? '，答对' : wrong ? '，答错' : answered ? '，已作答' : '，未作答'}${marked ? '，已标记' : ''}`
                : `第 ${q.number} 题${answered ? '，已作答' : '，未作答'}${marked ? '，已标记' : ''}`}
              onClick={() => jumpTo(q.number)}
              className={`relative min-h-11 rounded-lg border px-1 text-[11px] ${tone} ${ZH_EXTRA_UI_ENABLED && missing ? 'opacity-70' : ''}`}>
              {q.label || q.number}{marked && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-white" />}
            </button>
          })}
        </div>
      </div>)}
      {!filtered.length && <p className="py-3 text-center text-xs text-slate-400">此分类没有答题记录</p>}
    </div>
  </div>

  return <div data-testid="exam-workspace" className="exam-workspace adaptive-fullscreen zh-workspace fixed inset-0 z-50 flex min-w-0 flex-col bg-slate-100 text-slate-900">
    {/* [语文B区] 整段工作台外框、顶栏、暂存条、双栏、原卷区、右侧工作台直接照搬 Exam.tsx 通用作答页；
        仅将语文原有的原卷草稿、左右停靠、更多菜单、对答案方式等能力嵌入对应位置。 */}
    <header className="exam-workspace-header flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 sm:px-5">
      <div className="flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-auto">
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold">{paperTitle(year)}</h1>
          <p className="exam-workspace-subtitle mt-1 text-[11px] text-slate-400">{draft.mode === 'exam' ? `${EXAM_DURATION_MINUTES} 分钟 · 原卷 + 电子答卷` : '练习模式 · 不计时 · 逐题即时核分'}</p>
        </div>
      </div>
      <div className="ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2">
        <button type="button" data-testid="zh-exam-print-drafts" onClick={printDrafts} className={`${btn} inline-flex items-center gap-1.5 font-semibold text-slate-700`}>打印草稿</button>
        {draft.mode === 'practice' && <span data-testid="zh-exam-practice-badge" className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">练习模式 · 不计时</span>}
        {draft.mode === 'exam' && <button type="button" data-testid="zh-exam-save-exit" onClick={onBack} title={backLabel} aria-label={backLabel.replace('← ', '保存并退出 · ')} className={`${btn} inline-flex items-center gap-1.5 font-semibold text-slate-700`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
          保存并退出
        </button>}
        {draft.mode === 'exam' && <span data-testid="zh-exam-timer" aria-label="剩余时间" className={`inline-flex min-h-11 items-center rounded-xl px-3 py-2 font-mono text-sm tabular-nums ${remainSeconds <= 300 ? 'bg-red-50 text-red-700' : 'bg-slate-50 text-slate-600'}`}>{formatClock(remain)}</span>}
        <button type="button" data-testid="zh-exam-finish" disabled={saving} onClick={() => setShowReview(true)} className={primary}>{saving ? '正在保存…' : draft.mode === 'exam' ? '检查并交卷' : '结束练习'}</button>
      </div>
    </header>
    <div className="exam-save-strip flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 text-[11px] sm:px-5">
      <span data-testid="exam-save-status" role="status" className="text-slate-500">访客答卷已暂存本机 · 登录后可云存档</span>
      <div className="flex flex-wrap gap-x-3 gap-y-1"><span className="text-slate-400">已答 {questions.filter(isAnswered).length}/{questions.length} · 标记 {marks.length}{draft.mode === 'practice' && ` · 已核分 ${practiceChecked}/${questions.length} · 自评正确 ${practiceCorrect}`}</span></div>
    </div>
    <div className="exam-mobile-tabs flex shrink-0 gap-2 border-b border-slate-200 bg-white p-2 lg:hidden" role="group" aria-label="考试工作区" onKeyDown={changeWorkspaceTab}>
      <button data-testid="exam-paper-tab" id="exam-paper-tab" type="button" aria-pressed={mobileTab === 'paper'} aria-controls="exam-paper-panel" onClick={() => setMobileTab('paper')} className={`min-h-11 min-w-0 flex-1 rounded-lg p-2 text-xs ${mobileTab === 'paper' ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-500'}`}>原卷 / 材料</button>
      <button data-testid="exam-answer-tab" id="exam-answer-tab" type="button" aria-pressed={mobileTab === 'answer'} aria-controls="exam-answer-panel" onClick={() => setMobileTab('answer')} className={`min-h-11 min-w-0 flex-1 rounded-lg p-2 text-xs ${mobileTab === 'answer' ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-500'}`}>答题卡 · {current && isEssay(current) ? current.section : `第 ${current?.number ?? 1} 题`}</button>
    </div>
    {ZH_EXTRA_UI_ENABLED && nav.panelCollapsed && <button type="button" onClick={() => updateNav({ panelCollapsed: false })} className="zh-panel-reopen">展开答题区 »</button>}
    <div className={ZH_EXTRA_UI_ENABLED ? `zh-taking-layout flex min-h-0 flex-1 ${nav.navPosition === 'left' ? 'flex-row-reverse' : ''}` : 'flex min-h-0 flex-1'}
      data-pos={ZH_EXTRA_UI_ENABLED ? nav.navPosition : undefined} data-wide={ZH_EXTRA_UI_ENABLED ? String(wideNav) : undefined}
      data-nav-hidden={ZH_EXTRA_UI_ENABLED ? String(nav.navHidden) : undefined} data-full-width={ZH_EXTRA_UI_ENABLED ? String(nav.fullWidth) : undefined}
      data-panel-collapsed={ZH_EXTRA_UI_ENABLED ? String(nav.panelCollapsed) : undefined}>
      {/* [特殊处理 · 隐藏保留] 语文专属原卷能力：单页阅读器 PdfSinglePageViewer 与 PdfPaperScratch 圈画草稿。
          隐藏时按数学/英语 Exam.tsx 完全一致的信息条、提示文案与 PDF iframe 渲染。 */}
      <section id="exam-paper-panel" aria-label="原卷与材料" data-active={mobileTab === 'paper'} data-testid="exam-paper-pane" data-scratch-mode={ZH_EXTRA_UI_ENABLED && scratchMode ? 'true' : 'false'} className={`${mobileTab === 'paper' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-1 flex-col bg-slate-200/70 p-2 lg:flex lg:p-3`}>
        <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs">
          <span className="text-slate-500">{ZH_EXTRA_UI_ENABLED && scratchMode ? '原卷草稿 · 直接在原卷上圈画' : '原卷 PDF · 阅读材料与题面保持原样'}</span>
          <div className="flex flex-wrap gap-3">
            {ZH_EXTRA_UI_ENABLED && pdfState === 'ready' && <button type="button" onClick={() => setScratchMode(value => !value)} aria-pressed={scratchMode} data-testid="zh-scratch-toggle" className={`flex min-h-11 items-center px-1 font-medium ${scratchMode ? 'text-[#245476]' : 'text-blue-600'}`}>{scratchMode ? '返回原卷 PDF' : '✎ 原卷草稿'}</button>}
            {pdfState === 'ready' && (!ZH_EXTRA_UI_ENABLED || !scratchMode) && <a href={paper.paperUrl} target="_blank" rel="noreferrer" className="flex min-h-11 items-center font-medium text-blue-600">新窗口打开 PDF</a>}
            {pdfState === 'missing' && <span className="flex min-h-11 items-center text-slate-500">原卷未挂载</span>}
            <button type="button" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})} className="hidden min-h-11 text-slate-500 sm:block">专注全屏</button>
          </div>
        </div>
        {pdfState === 'ready' && (ZH_EXTRA_UI_ENABLED ? (scratchMode
          ? <p className="exam-paper-help mb-2 shrink-0 px-2 text-[11px] leading-5 text-slate-500">直接在原卷上圈画：选好笔色后按住拖动；草稿自动保存，切换题号不会清空。点「返回原卷 PDF」恢复单页原卷。</p>
          : <p className="exam-paper-help mb-2 shrink-0 px-2 text-[11px] leading-5 text-slate-500">原卷默认单页显示，每次进入只显示一页，可用底部「上一页 / 下一页」翻页。点「✎ 原卷草稿」可直接在原卷上圈画；需要完整阅读时可点「新窗口打开 PDF」。</p>) : <p className="exam-paper-help mb-2 shrink-0 px-2 text-[11px] leading-5 text-slate-500">分屏宽度改变后，如原卷横向裁切，请在 PDF 工具栏选择“适应宽度”或缩小；系统保留当前页，不强制重载。手机内嵌 PDF 无法翻页时，请使用“新窗口打开 PDF”；切换不会清空答案。</p>)}
        {pdfState === 'checking' ? <div role="status" className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-3 rounded-xl bg-white text-xs text-slate-500"><span aria-hidden="true" className="h-6 w-6 animate-spin rounded-full border-[3px] border-slate-200 border-t-blue-600" />正在检查原卷 PDF…</div>
          : pdfState === 'ready' ? (ZH_EXTRA_UI_ENABLED ? (scratchMode
            ? <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden" data-testid="zh-paper-scratch">
              <PdfPaperScratch url={paper.paperUrl} attemptId={scratchId} title={`${year} 年大学语文真题试卷`} subtitle={modeLabel(draft.mode)} questionNumbers={paperQuestions(year).map(q => q.number)} currentQuestion={current?.number} focusRequest={{ questionNo: current?.number ?? 1, signal: scratchSignal }} />
            </div>
            : <PdfSinglePageViewer url={paper.paperUrl} title={`${year} 年大学语文真题试卷`} />)
            : <iframe title={`${year} 年大学语文真题原卷`} src={`${paper.paperUrl}#toolbar=1&navpanes=0&view=FitH`} className="min-h-0 w-full flex-1 rounded-xl border-0 bg-white" />)
          : <div data-testid="exam-pdf-missing" className="min-h-0 w-full flex-1 overflow-y-auto rounded-xl bg-white p-3">
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
              <span aria-hidden="true" className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-amber-500 text-[10px] font-bold text-white">!</span>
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
      <aside id="exam-answer-panel" aria-label="电子答卷" data-active={mobileTab === 'answer'} data-testid="exam-answer-pane" className={`${mobileTab === 'answer' ? 'flex' : 'hidden'} min-h-0 w-full min-w-0 shrink-0 flex-col border-l border-slate-200 bg-white lg:flex ${wideNav ? 'lg:w-[55%] xl:w-[600px]' : 'lg:w-[45%] xl:w-[480px]'}`}>
        <div className="exam-answer-heading flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
          <h2 className="text-sm font-semibold">电子答题工作台</h2>
          <button type="button" onClick={() => setWideNav(!wideNav)} className="hidden min-h-11 text-xs text-blue-600 lg:block">{wideNav ? '标准宽度' : '加宽答题区'}</button>
        </div>
        <div id="zh-answer-scroll" data-testid="exam-answer-scroll" className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {ZH_EXTRA_UI_ENABLED && nav.navHidden ? <button type="button" className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50" aria-label="显示题号导航" onClick={() => updateNav({ navHidden: false })}>显示题号导航 ▾</button> : ZH_EXTRA_UI_ENABLED && nav.navCollapsed ? <button type="button" className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50" aria-label="展开题号导航" onClick={() => updateNav({ navCollapsed: false })}>展开题号导航 ▾</button> : renderNavigation()}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] text-slate-400">{current.section}</div>
                <h2 className="mt-1 text-xl font-semibold">{zhQuestionTitle(current)}</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {ZH_EXTRA_UI_ENABLED && draft.mode === 'practice' && <div className="flex gap-1" role="group" aria-label="练习模式对答案方式">
                  {([['instant', '即时对答案'], ['manual', '自主对答案']] as const).map(([value, label]) =>
                    <button key={value} type="button" aria-pressed={answerMode === value} onClick={() => setAnswerMode(value)}
                      className={`min-h-9 rounded-lg px-2.5 py-1 text-xs ${answerMode === value ? 'bg-blue-600 font-semibold text-white' : 'border border-slate-200 bg-white text-slate-500'}`}>{label}</button>)}
                </div>}
                <button type="button" onClick={() => toggleMark(current.number)} className={`rounded-lg border px-3 py-2 text-xs ${marks.includes(current.number) ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 text-slate-500'}`}>{marks.includes(current.number) ? '取消标记' : '标记复查'}</button>
                {ZH_EXTRA_UI_ENABLED && <button type="button" onClick={openScratch} className={`rounded-lg border px-3 py-2 text-xs ${scratchAssets.some(asset => asset.role === 'pdf-scratch') ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-700'}`} title="定位到本题原卷页，可直接在原卷上圈画">✎ 原卷草稿</button>}
              </div>
            </div>
            <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-5 text-slate-500">{ZH_EXTRA_UI_ENABLED ? `题干与选项以原卷 PDF 为准，本区只填答案；原卷页可直接圈画草稿，点「原卷草稿」定位到本题。${answerLocked ? ' 已对答案，本题作答已锁定。' : ''}` : '题干与选项以原卷 PDF 为准，本区只填答案；每次编辑自动暂存，刷新后可恢复。'}</p>
            {/* [数英通用] 练习模式 · 自主核分面板：与数学 Exam.tsx renderPracticePanel 同款，
                选择题点选即核分，非选择题对照参考答案后「算对 / 算错」自评，不属于语文专属隐藏范围。 */}
            {draft.mode === 'practice' && <section data-testid="zh-exam-practice-panel" className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-emerald-900">练习模式 · 自主核分</h3>
                <span className="text-[11px] text-emerald-700">不计时 · 错题即时进错题本</span>
              </div>
              {!hasVerifiedAnswer(current) ? <p className="mt-2 text-xs leading-6 text-emerald-800">本题暂无逐题参考答案，请对照左侧原卷核对。</p>
                : current.type === 'single' ? <>
                  <p className="mt-2 text-[11px] leading-5 text-emerald-800">点选选项后立即判分，结果只用于自己核对。</p>
                  {choiceGraded ? <div className={`mt-3 rounded-xl bg-white p-3 text-xs leading-6`}>
                    <p className={`font-semibold ${picked === current.answer ? 'text-emerald-700' : 'text-red-600'}`}>{picked === current.answer ? '✅ 回答正确' : '❌ 回答错误'} · 参考答案 {answerOrPending(current)}</p>
                    {current.analysis?.trim() && <p className="mt-1 break-words text-slate-600">{current.analysis}</p>}
                  </div> : <p className="mt-2 text-xs text-emerald-800">尚未点选答案。</p>}
                </> : isEssay(current) ? <p className="mt-2 text-xs leading-6 text-emerald-800">作文由 AI 老师判定，本页不自动核分；可对照左侧原卷评分标准自评。</p> : <>
                  <p className="mt-2 text-[11px] leading-5 text-emerald-800">写完作答后点开参考答案自评；算错的题会即时加入错题本。</p>
                  {!revealed.includes(current.number) && draft.ratings[current.number] === undefined
                    ? <button type="button" data-testid="zh-practice-reveal" onClick={() => toggleReveal(current.number)} className="mt-3 min-h-11 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-medium text-emerald-800">对照参考答案</button>
                    : <div className="mt-3 rounded-xl bg-white p-3">
                      <p className="text-xs font-semibold text-slate-700">参考答案</p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-7 text-slate-800">{answerOrPending(current)}</p>
                      {current.analysis?.trim() && <p className="mt-2 break-words text-xs leading-6 text-slate-500">{current.analysis}</p>}
                      <div className="mt-3 flex gap-2">
                        <button type="button" data-testid="zh-practice-correct" aria-pressed={draft.ratings[current.number] === true} onClick={() => void rateBlank(current.number, true)} className={`min-h-11 flex-1 rounded-xl border px-3 py-2 text-sm font-medium ${draft.ratings[current.number] === true ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'}`}>算对</button>
                        <button type="button" data-testid="zh-practice-wrong" aria-pressed={draft.ratings[current.number] === false} onClick={() => void rateBlank(current.number, false)} className={`min-h-11 flex-1 rounded-xl border px-3 py-2 text-sm font-medium ${draft.ratings[current.number] === false ? 'border-red-500 bg-red-500 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-red-300'}`}>算错</button>
                      </div>
                      {draft.ratings[current.number] !== undefined && <p className={`mt-2 text-[11px] ${draft.ratings[current.number] ? 'text-emerald-700' : 'text-red-600'}`}>{draft.ratings[current.number] ? '已记为答对，可随时改判。' : '已记为答错，并加入错题本。'}</p>}
                    </div>}
                </>}
            </section>}
            {current.type === 'single' && <fieldset className="mt-5">
              <legend className="mb-2 text-xs font-medium text-slate-600">选择本题答案</legend>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-7">
                {['A', 'B', 'C', 'D'].map(letter => {
                  const isCorrect = letter === current.answer
                  const isPicked = letter === picked
                  const lockedByReveal = manualRevealed && hasVerifiedAnswer(current)
                  const cls = ZH_EXTRA_UI_ENABLED && (choiceGraded || lockedByReveal) ? (hasVerifiedAnswer(current) ? (isCorrect ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : isPicked ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 bg-white text-slate-500') : (isPicked ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-500'))
                    : isPicked ? (ZH_EXTRA_UI_ENABLED ? 'border-blue-600 bg-blue-50 text-blue-700 font-medium' : 'border-blue-600 bg-blue-600 text-white') : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300'
                  return <button type="button" key={letter} disabled={(ZH_EXTRA_UI_ENABLED && choiceGraded) || answerLocked} aria-pressed={isPicked}
                    className={`h-11 rounded-xl border text-sm font-semibold ${cls}`}
                    onClick={() => {
                      if (answerLocked) return
                      update({ answers: { ...draft.answers, [current.number]: letter } })
                      if (draft.mode === 'practice' && hasVerifiedAnswer(current) && letter !== current.answer) void recordWrongOnce(current, letter)
                    }}>
                    {letter}
                  </button>
                })}
              </div>
              {picked && <button type="button" disabled={answerLocked} onClick={() => { const next = { ...draft.answers }; delete next[current.number]; update({ answers: next }) }} className="mt-2 text-xs text-slate-500 underline">清除选项</button>}
            </fieldset>}
            {isMissingStem(current) && <p className="mt-2 text-[11px] text-slate-400">本题题库核验状态未入库，不计入自动得分，也不写入错题本；仍可对照原卷作答留档。</p>}
              {(current.type === 'blank' || (current.type === 'subjective' && !isEssay(current))) && <>
                <textarea readOnly={answerLocked} className={`mt-5 w-full min-h-24 rounded-xl border border-slate-200 p-3 text-sm leading-7 outline-none ${answerLocked ? 'cursor-not-allowed bg-slate-50 text-slate-500' : 'bg-white text-slate-800 focus:border-blue-400 focus:ring-2 focus:ring-blue-100'}`} aria-label={`第 ${current.number} 题答案`} value={draft.answers[current.number] || ''}
                  onChange={event => { if (!answerLocked) update({ answers: { ...draft.answers, [current.number]: event.target.value } }) }}
                  placeholder={current.type === 'subjective' ? '按要点写下你的作答……' : '写下你的答案……'} />
                {ZH_EXTRA_UI_ENABLED && <p className="mt-2 text-[11px] text-slate-400">{answerLocked ? '已对答案，本题作答已锁定，可继续查看参考答案与解析。' : !hasVerifiedAnswer(current) ? '参考答案待补：不自动判对错，请对照原卷 PDF 自行核对。' : current.type === 'subjective' ? '主观题正误与得分后续由 AI 老师判定，本页不计入自动统计；参考答案与评分要点供对照。' : draft.mode === 'exam' ? '考试模式不即时判分，交卷后统一核对参考答案并自评。' : answerMode === 'instant' ? '即时对答案：选择题选完即显示参考答案与解析；填空题点「对照参考答案自评」。' : '自主对答案：点「对答案」查看本题参考答案与解析；对答案后作答锁定。'}</p>}
              </>}
              {isEssay(current) && <div className="mt-5 space-y-3">
                {ZH_EXTRA_UI_ENABLED && <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-600">作答方式</span>
                  <button type="button" aria-pressed={(essayMethods[current.number] || 'typing') === 'typing'}
                    onClick={() => setEssayMethod(current.number, 'typing')}
                    className={`min-h-9 rounded-lg px-3 py-1.5 text-xs ${(essayMethods[current.number] || 'typing') === 'typing' ? 'bg-blue-600 font-semibold text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>直接打字写</button>
                  <button type="button" aria-pressed={essayMethods[current.number] === 'paper'}
                    onClick={() => setEssayMethod(current.number, 'paper')}
                    className={`min-h-9 rounded-lg px-3 py-1.5 text-xs ${essayMethods[current.number] === 'paper' ? 'bg-blue-600 font-semibold text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>自备纸张 · 拍照 / 上传</button>
                </div>}
                {(!ZH_EXTRA_UI_ENABLED || (essayMethods[current.number] || 'typing') === 'typing') ? <>
                  {!ZH_EXTRA_UI_ENABLED && <label className="mb-2 block text-xs font-semibold text-slate-700">作文正文</label>}
                  <textarea readOnly={answerLocked} className={`w-full min-h-60 rounded-xl border border-slate-200 p-3 text-base leading-7 outline-none ${answerLocked ? 'cursor-not-allowed bg-slate-50 text-slate-500' : 'bg-white text-slate-800 focus:border-blue-400'}`} aria-label={`第 ${current.number} 题作文`} value={draft.answers[current.number] || ''}
                    onChange={event => { if (!answerLocked) update({ answers: { ...draft.answers, [current.number]: event.target.value } }) }}
                    placeholder="在此直接输入你的文章……（自动暂存在本机）" />
                  {ZH_EXTRA_UI_ENABLED && <p className="text-[11px] text-slate-400">作文正误与得分后续由 AI 老师判定，本页不计入自动统计；已输入内容自动暂存。</p>}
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
              {ZH_EXTRA_UI_ENABLED && choiceGraded && <div className={`mt-5 rounded-2xl border p-4 text-xs leading-6 ${picked === current.answer ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900' : 'border-red-200 bg-red-50/70 text-red-900'}`} role="status">
                <p className="font-semibold">参考答案：{answerOrPending(current)}　{picked === current.answer ? '回答正确' : `你的选择：${picked}（已加入语文错题本）`}</p>
                {current.analysis?.trim() && <p className="mt-1">解析：{current.analysis}</p>}
              </div>}
              {ZH_EXTRA_UI_ENABLED && manualRevealed && <div className={`mt-5 rounded-2xl border p-4 text-xs leading-6 ${!hasVerifiedAnswer(current) ? 'border-blue-200 bg-blue-50/70 text-blue-900' : picked === current.answer ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900' : picked ? 'border-red-200 bg-red-50/70 text-red-900' : 'border-blue-200 bg-blue-50/70 text-blue-900'}`} role="status">
                <p className="font-semibold">参考答案：{answerOrPending(current)}　{!hasVerifiedAnswer(current) ? '不自动判错，请对照原卷核对' : picked ? (picked === current.answer ? '回答正确' : `你的选择：${picked}（答错，交卷后计入语文错题本）`) : '尚未作答'}</p>
                {current.analysis?.trim() && <p className="mt-1">解析：{current.analysis}</p>}
              </div>}
              {ZH_EXTRA_UI_ENABLED && selfRevealed && (() => {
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
          </div>
        </div>
        {/* [语文B区] 底部固定栏对齐数学/英语的上一题/计数/下一题；练习模式的“对答案/对照参考答案自评”仍保留在这里。 */}
        <footer className="exam-answer-footer flex shrink-0 items-center gap-2 border-t border-slate-100 bg-white p-3">
          {ZH_EXTRA_UI_ENABLED && currentWrong && <span className="text-xs text-red-600">本题判错</span>}
          <button type="button" disabled={draft.index === 0} onClick={() => update({ index: draft.index - 1 })} className={`${btn} flex-1`}>上一题</button>
          {ZH_EXTRA_UI_ENABLED && draft.mode === 'practice' && answerMode === 'instant' && current.type === 'blank' && !isMissingStem(current) && hasVerifiedAnswer(current) && draft.ratings[current.number] === undefined && !revealed.includes(current.number) && <button type="button" onClick={() => toggleReveal(current.number)} className={btn}>对照参考答案自评</button>}
          {ZH_EXTRA_UI_ENABLED && draft.mode === 'practice' && answerMode === 'manual' && !isEssay(current) && !isMissingStem(current) && <button type="button" disabled={revealed.includes(current.number)} title="对答案后本题作答会锁定，不能再修改" onClick={() => toggleReveal(current.number)} className={btn}>{revealed.includes(current.number) ? '已对答案 · 已锁定' : '对答案'}</button>}
          <span className="text-xs tabular-nums text-slate-400">{draft.index + 1}/{questions.length}</span>
          {ZH_EXTRA_UI_ENABLED && draft.index >= questions.length - 1
            ? <button type="button" onClick={() => setShowReview(true)} className={`${primary} flex-1`}>检查作答</button>
            : <button type="button" disabled={draft.index >= questions.length - 1} onClick={() => update({ index: draft.index + 1 })} className={`${primary} flex-1`}>下一题</button>}
        </footer>
      </aside>
    </div>
    {notice && <div role="status" className="shrink-0 border-t border-slate-200 bg-white px-5 py-2 text-xs text-slate-500">{notice}</div>}
    {showReview && <Dialog
      title={ZH_EXTRA_UI_ENABLED && draft.mode !== 'exam' ? '完成练习前检查' : '交卷前检查'}
      description={`已记录 ${ZH_EXTRA_UI_ENABLED ? answeredCount : questions.filter(isAnswered).length}/${ZH_EXTRA_UI_ENABLED ? scorable.length : questions.length}，未答 ${ZH_EXTRA_UI_ENABLED ? unanswered : questions.length - questions.filter(isAnswered).length}，标记 ${marks.length}${draft.mode === 'exam' ? ` · 剩余 ${formatClock(remain)}` : ''}。请再核对一遍自己的答案与完成情况；点题号可返回修改。交卷后原始答案锁定。`}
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
    const draft = loadDraft(year, navRef.current.mode)
    if (!draft || draft.stage !== 'taking' || (patch.mode && patch.mode !== draft.mode)) return
    const next: ExamDraft = {
      ...draft,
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
    const mode = navRef.current.mode
    const draft = loadDraft(year, mode)
    if (draft?.stage === 'result') clearDraft(year, mode)
    saveLastChoice(year, mode)
    updateNav({ level: 'taking', year, mode, index: 0, returnTo: 'overview', scrollTop: 0 })
    resetScroll()
  }
  const goResume = (draft: ExamDraft, returnTo: 'list' | 'overview' = 'list') => {
    saveLastChoice(draft.year, draft.mode)
    updateNav({ level: 'taking', year: draft.year, mode: draft.mode, scope: draft.scope, section: draft.section, index: 0, returnTo, scrollTop: 0 })
    resetScroll()
  }
  const goReview = (year: number, mode?: ExamMode, returnTo: 'list' | 'overview' = 'list') => {
    const targetMode = mode || navRef.current.mode
    const draft = loadDraft(year, targetMode)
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
    // 作答工作台是 fixed 全屏层，直接渲染在 academy-list 之外，避免被 .academy-list h1/h2 大标题样式污染（与数学/英语一致）。
    if ((level === 'taking' || level === 'result') && nav.year !== null) {
      return <ChineseExamTaking key={`${nav.year}-${nav.mode}-${nav.scope}-${nav.section}`}
        year={nav.year} nav={nav} updateNav={updateNav} onBack={backFromExam} backLabel={backLabel} />
    }
    return <div className="academy-list">
      {level === 'list' && <ChineseExamList nav={nav} onStart={(year, mode) => { saveLastChoice(year, mode); updateNav({ mode }); goOverview(year, 'list') }}
        onResume={draft => goResume(draft, 'list')} onReview={(year, mode) => goReview(year, mode, 'list')}
        onOpenOverview={year => goOverview(year, 'list')}
        onContinueLast={choice => {
          const draft = loadDraft(choice.year, choice.mode)
          if (draft?.stage === 'taking') goResume(draft, 'list')
          else { updateNav({ mode: choice.mode }); goOverview(choice.year, 'list') }
        }} />}
      {level === 'overview' && nav.year !== null && <ChineseExamOverview year={nav.year} nav={nav} updateSettings={updateSettings}
        onEnter={goTaking} onBack={goList}
        onReview={(year, mode) => goReview(year, mode, 'overview')} />}
    </div>
  }
  return <Navigate to="/study?subject=chinese" replace />
}
