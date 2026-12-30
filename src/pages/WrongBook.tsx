import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { selectedCourse, courses, labels } from '../utils/courses'
import { Link, useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { format, startOfDay, subDays } from 'date-fns'
import clsx from 'clsx'
import { db } from '../db/db'
import type { Course as Subject, WrongQuestion, WrongReviewRating } from '../db/types'
import { XP } from '../utils/xp'
import { useAppStore } from '../store/appStore'
import { Button, Page } from '../components/ui'
import { subjectMeta } from '../data/subjectMeta'
import { syncQuiet } from '../utils/sync'
import { reviewMatch, reviewRating, reviewRate } from '../utils/reviewEvidence'
import { getMasteryScore, isStableQuestion, masteryLabel, scheduleWrongReview, wrongOriginOf } from '../utils/wrongbook'
import { unlockAchievement } from '../utils/achievements'
import { todayStr } from '../utils/date'
import { loadPublishedQuestionBank } from '../data/questions'
import { units as studyUnits } from '../data/studyUnits'
import {
  isZhPendingQuestion, zhQuestionTypeOf, ZhReviewHistory, ZhWrongHistory, type ZhType,
} from './zhWrongBookExtras'
import { ZhTodayView, ZhLibraryView, ZhInsightsView, ZhReportView, type ZhViewProps } from './zhWrongBookViews'
import './zhWrongBook.css'

type View = 'today' | 'library' | 'insights' | 'report'
type LibraryFilter = 'all' | 'due' | 'weak' | 'stable'
type GroupDimension = 'origin' | 'type' | 'module' | 'none'
const QUESTION_TYPE_LABELS: Record<NonNullable<WrongQuestion['questionType']>, string> = { single: '选择题', blank: '填空题', judge: '判断题' }
const GROUP_DIMENSIONS: { value: GroupDimension; label: string }[] = [
  { value: 'origin', label: '按来源' },
  { value: 'type', label: '按题型' },
  { value: 'module', label: '按模块' },
  { value: 'none', label: '不分组' },
]
const GROUP_DIMENSION_KEY = 'mate-wrongbook-group-v1'
const loadGroupDimension = (): GroupDimension => {
  try {
    const raw = localStorage.getItem(GROUP_DIMENSION_KEY);
    return GROUP_DIMENSIONS.some(item => item.value === raw) ? raw as GroupDimension : 'origin';
  } catch { return 'origin'; }
}
const saveGroupDimension = (value: GroupDimension) => {
  try { localStorage.setItem(GROUP_DIMENSION_KEY, value); } catch { /* storage unavailable */ }
}

interface SessionResult {
  question: WrongQuestion
  rating: WrongReviewRating
  answer?: string
  responseMatched?: boolean
  masteryBefore: number
  masteryAfter: number
  intervalDays: number
}

interface CategoryReport {
  subject: Subject
  label: string
  questions: WrongQuestion[]
  wrongTotal: number
  weakCount: number
  dueCount: number
  mastery: number
}

const DAY = 24 * 3600 * 1000

const RATING_META: Record<WrongReviewRating, { label: string; desc: string; tone: string; dot: string }> = {
  again: { label: '没想起来', desc: '需要重新学习', tone: 'border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-300', dot: 'bg-rose-500' },
  hard: { label: '有点模糊', desc: '思路不够稳定', tone: 'border-amber-200 bg-amber-50 text-amber-700 hover:border-amber-300', dot: 'bg-amber-500' },
  good: { label: '基本掌握', desc: '独立完成了', tone: 'border-blue-200 bg-blue-50 text-blue-700 hover:border-blue-300', dot: 'bg-blue-500' },
  easy: { label: '很熟练', desc: '快速且有把握', tone: 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300', dot: 'bg-emerald-500' },
}


const dueText = (timestamp: number, now: number) => {
  if (timestamp <= now) {
    const overdueDays = Math.floor((now - timestamp) / DAY)
    return overdueDays > 0 ? `逾期 ${overdueDays} 天` : '今天到期'
  }
  const days = Math.ceil((timestamp - now) / DAY)
  return days <= 1 ? '明天复习' : `${days} 天后复习`
}

function WrongOptions({ question }: { question: WrongQuestion }) {
  const options = question.options || []
  if (!options.length) return null
  const answer = (question.answer || '').trim()
  const lastWrong = (question.lastWrongAnswer || '').trim()
  const correctLetter = /^[A-D]$/.test(answer) ? answer : ''
  const wrongLetter = /^[A-D]$/.test(lastWrong) ? lastWrong : ''
  return <div className="mb-4">
    <span className="text-xs text-slate-400">选项（红：错选 / 绿：正确）</span>
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      {options.map((option, index) => {
        const key = String.fromCharCode(65 + index)
        const isCorrect = key === correctLetter || (!correctLetter && option.trim() === answer)
        const isWrong = !isCorrect && (key === wrongLetter || (!wrongLetter && option.trim() === lastWrong))
        return <div key={key} className={clsx('flex items-start gap-2.5 rounded-lg border px-3 py-2 text-sm leading-6',
          isCorrect ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : isWrong ? 'border-rose-300 bg-rose-50 text-rose-700' : 'border-slate-200 bg-white text-slate-600')}>
          <b className={clsx('shrink-0', isCorrect ? 'text-emerald-700' : isWrong ? 'text-rose-600' : 'text-slate-400')}>{key}</b>
          <span>{option}</span>
        </div>
      })}
    </div>
  </div>
}

function askAiTeacherLink(question: WrongQuestion) {
  const lines = ['请按语文答题思路讲解这道题，先讲思路，不要直接给答案。', `题目：${question.question}`]
  if (question.options?.length) lines.push(`选项：${question.options.map((option, index) => `${'ABCD'[index]}. ${option}`).join('；')}`)
  if (question.subject === 'chinese' && question.passage) lines.push(`原文：${question.passage}`)
  if (question.lastWrongAnswer) lines.push(`我的错答：${question.lastWrongAnswer}`)
  lines.push(`正确答案：${question.answer || '见原卷答案'}`)
  if (question.sourceYear) lines.push(`来源：${question.sourceYear} 真题 · 第 ${question.sourceQuestionNo} 题`)
  const topicKey = question.id !== undefined
    ? `q-${question.id}`
    : `q-${question.sourceYear || ''}-${question.sourceQuestionNo || ''}-${question.question.slice(0, 60)}`
  return `/ai-teacher?subject=chinese&topic=${encodeURIComponent(topicKey)}&q=${encodeURIComponent(lines.join('\n'))}`
}

function MasteryBar({ question, compact = false }: { question: WrongQuestion; compact?: boolean }) {
  const score = getMasteryScore(question)
  const color = score >= 80 ? 'bg-emerald-500' : score >= 55 ? 'bg-blue-500' : score >= 25 ? 'bg-amber-500' : 'bg-rose-500'
  return (
    <div className={clsx('min-w-0', compact ? 'w-28' : 'w-full')}>
      <div className="mb-1 flex items-center justify-between gap-3 text-[11px]"><span className="text-slate-400">{masteryLabel(score, isStableQuestion(question))}</span><strong className="tabular-nums text-slate-600">{score}%</strong></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={clsx('h-full rounded-full transition-[width]', color)} style={{ width: `${score}%` }} /></div>
    </div>
  )
}

function SubjectMark({ subject }: { subject: Subject }) {
  return <span className={clsx('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold', subjectMeta[subject].color)}>{subject === 'english' ? 'EN' : subject === 'math' ? '数' : '文'}</span>
}

function questionCategory(question: WrongQuestion) {
  const academy = question.sourceId ? /^academy-(chinese|math|english)-(.+)-(initial|delayed|test)$/.exec(question.sourceId) : null
  if (academy) {
    const title = studyUnits[academy[1] as Subject].steps.find((step) => step.id === academy[2])?.title
    if (title) return title
  }
  const tag = question.tag?.trim()
  if (tag) return tag
  return question.questionType ? QUESTION_TYPE_LABELS[question.questionType] : '未分类'
}

/** 错题分类维度：来源（真题练习 / 平常随机练习）、题型、模块或不分组，随时可调。 */
const groupLabel = (question: WrongQuestion, dimension: GroupDimension, isZh = false) => {
  if (dimension === 'origin') return wrongOriginOf(question) === 'exam' ? '真题练习' : '平常随机练习'
  if (dimension === 'type') return isZh ? zhQuestionTypeOf(question) : question.questionType ? QUESTION_TYPE_LABELS[question.questionType] : '未分类题型'
  if (dimension === 'module') return questionCategory(question)
  return '全部错题'
}
const dimensionLabel = (dimension: GroupDimension) => GROUP_DIMENSIONS.find(item => item.value === dimension)?.label || '按来源'

/** 错题展开/收起：先挂载再过渡到目标高度，收起结束后卸载；配合 zhWrongBook.css 里的网格行过渡。 */
function ZhExpand({ open, children }: { open: boolean; children: ReactNode }) {
  const [keep, setKeep] = useState(open)
  const [shown, setShown] = useState(open)
  useEffect(() => {
    let timer: number | undefined
    let raf = 0
    if (open) {
      setKeep(true)
      raf = requestAnimationFrame(() => setShown(true))
    } else {
      setShown(false)
      timer = window.setTimeout(() => setKeep(false), 320)
    }
    return () => { cancelAnimationFrame(raf); if (timer) window.clearTimeout(timer) }
  }, [open])
  if (!keep) return null
  return <div className="zh-wb-expand" data-open={shown}>
    <div className="zh-wb-expand-inner">{children}</div>
  </div>
}

export default function WrongBook() {
  const [view, setView] = useState<View>('library')
  const [zhInitialModule, setZhInitialModule] = useState<ZhType | null>(null)
  const {search}=useLocation()
  const chosen=selectedCourse(search)
  const queueSubject=chosen || 'all'
  const librarySubject=queueSubject
  const isZh = chosen === 'chinese'
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>('all')
  const [groupDimension, setGroupDimension] = useState<GroupDimension>(loadGroupDimension)
  const [activeGroup, setActiveGroup] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [removeConfirmId, setRemoveConfirmId] = useState<number | null>(null)
  const [sessionIds, setSessionIds] = useState<number[] | null>(null)
  const [sessionIndex, setSessionIndex] = useState(0)
  const [sessionStartedAt, setSessionStartedAt] = useState(0)
  const [sessionResults, setSessionResults] = useState<(SessionResult | null)[]>([])
  const [summary, setSummary] = useState<SessionResult[] | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [response, setResponse] = useState('')
  const [selectedOption, setSelectedOption] = useState('')
  const [saving, setSaving] = useState(false)
  const [savingRating, setSavingRating] = useState<WrongReviewRating | null>(null)
  const [lastFeedback, setLastFeedback] = useState<string | null>(null)
  const addXp = useAppStore((state) => state.addXp)

  const allQuestions = useLiveQuery(() => db.wrongQuestions.toArray(), [], [])
  useEffect(() => {
    let active = true
    void loadPublishedQuestionBank().then(async bank => {
      if (!active) return
      const byId = new Map(bank.questions.map(q => [q.id, q]))
      await db.transaction('rw', db.wrongQuestions, async () => {
        for (const row of await db.wrongQuestions.toArray()) {
          const source = row.sourceId ? byId.get(row.sourceId) : undefined
          if (row.id && source && ((!row.questionImageUrl && source.questionImageUrl) || (!row.answerImageUrl && source.answerImageUrl))) {
            await db.wrongQuestions.update(row.id, { questionImageUrl: row.questionImageUrl || source.questionImageUrl, answerImageUrl: row.answerImageUrl || source.answerImageUrl })
          }
        }
      })
    })
    return () => { active = false }
  }, [])
  const allReviews = useLiveQuery(() => db.wrongReviews.orderBy('reviewedAt').reverse().toArray(), [], [])
  const wrongQuestions = useMemo(()=>chosen ? allQuestions.filter(q=>q.subject===chosen) : allQuestions,[chosen,allQuestions])
  const reviews = chosen ? allReviews.filter(x=>x.subject===chosen) : allReviews
  const now = Date.now()
  const todayStart = startOfDay(new Date()).getTime()
  const weekStart = startOfDay(subDays(new Date(), 6)).getTime()

  const dueQuestions = useMemo(() => wrongQuestions
    .filter((question) => question.nextReviewAt <= now)
    .sort((a, b) => a.nextReviewAt - b.nextReviewAt || getMasteryScore(a) - getMasteryScore(b)), [wrongQuestions, now])
  const overdueQuestions = dueQuestions.filter((question) => question.nextReviewAt < now - DAY)
  const stableQuestions = wrongQuestions.filter(isStableQuestion)
  const weakQuestions = [...wrongQuestions]
    .filter((question) => !isStableQuestion(question))
    .sort((a, b) => getMasteryScore(a) - getMasteryScore(b) || (b.lapseCount ?? b.wrongCount) - (a.lapseCount ?? a.wrongCount))
  const reportCategories = useMemo<CategoryReport[]>(() => {
    const groups = new Map<string, { subject: Subject; label: string; questions: WrongQuestion[] }>()
    for (const question of wrongQuestions) {
      const label = groupLabel(question, groupDimension, isZh)
      const key = `${question.subject}::${label}`
      const group = groups.get(key) ?? { subject: question.subject, label, questions: [] }
      group.questions.push(question)
      groups.set(key, group)
    }
    return [...groups.values()]
      .map((group) => {
        const masteryTotal = group.questions.reduce((sum, question) => sum + getMasteryScore(question), 0)
        return {
          ...group,
          questions: [...group.questions].sort((a, b) => getMasteryScore(a) - getMasteryScore(b) || b.wrongCount - a.wrongCount),
          wrongTotal: group.questions.reduce((sum, question) => sum + question.wrongCount, 0),
          weakCount: group.questions.filter((question) => getMasteryScore(question) < 55).length,
          dueCount: group.questions.filter((question) => question.nextReviewAt <= now).length,
          mastery: group.questions.length ? Math.round(masteryTotal / group.questions.length) : 0,
        }
      })
      .sort((a, b) => b.weakCount - a.weakCount || b.wrongTotal - a.wrongTotal || a.mastery - b.mastery || b.questions.length - a.questions.length)
  }, [wrongQuestions, now, groupDimension, isZh])
  const reportSubjects = courses.filter((subject) => reportCategories.some((category) => category.subject === subject))
  const reportWrongTotal = wrongQuestions.reduce((sum, question) => sum + question.wrongCount, 0)
  const reportWeakTotal = wrongQuestions.filter((question) => getMasteryScore(question) < 55).length
  const reportDueTotal = wrongQuestions.filter((question) => question.nextReviewAt <= now).length
  const reportMastery = wrongQuestions.length ? Math.round(wrongQuestions.reduce((sum, question) => sum + getMasteryScore(question), 0) / wrongQuestions.length) : 0
  const weekReviews = reviews.filter((review) => review.reviewedAt >= weekStart)
  const todayReviews = reviews.filter((review) => review.reviewedAt >= todayStart)
  const week = reviewRate(weekReviews.filter(review => review.evidence === 'choice'))

  const queue = dueQuestions.filter((question) => queueSubject === 'all' || question.subject === queueSubject)
  useEffect(()=>{setSessionIds(null); setSummary(null);setQuery('');setLibraryFilter('all');setExpandedId(null);setActiveGroup(null)},[chosen])
  const currentId = sessionIds?.[sessionIndex]
  const currentQuestion = wrongQuestions.find((question) => question.id === currentId)
  const completedResults = useMemo(() => sessionResults.filter((result): result is SessionResult => Boolean(result)), [sessionResults])

  const libraryQuestions = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return wrongQuestions
      .filter((question) => librarySubject === 'all' || question.subject === librarySubject)
      .filter((question) => {
        if (libraryFilter === 'due') return question.nextReviewAt <= now
        if (libraryFilter === 'weak') return getMasteryScore(question) < 55
        if (libraryFilter === 'stable') return isStableQuestion(question)
        return true
      })
      .filter((question) => !keyword || `${question.question}${question.answer}${question.tag || ''}`.toLowerCase().includes(keyword))
      .filter((question) => !activeGroup || groupLabel(question, groupDimension, isZh) === activeGroup)
      .sort((a, b) => a.nextReviewAt - b.nextReviewAt)
  }, [wrongQuestions, librarySubject, libraryFilter, query, now, activeGroup, groupDimension])

  const libraryGroups = useMemo(() => {
    if (groupDimension === 'none') return [] as { label: string; questions: WrongQuestion[] }[]
    const groups = new Map<string, WrongQuestion[]>()
    for (const question of libraryQuestions) {
      const label = groupLabel(question, groupDimension, isZh)
      const list = groups.get(label) || []
      list.push(question)
      groups.set(label, list)
    }
    const entries = [...groups.entries()].map(([label, questions]) => ({ label, questions }))
    if (groupDimension === 'origin') {
      const order = ['真题练习', '平常随机练习']
      return entries.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label))
    }
    return entries.sort((a, b) => b.questions.length - a.questions.length || a.label.localeCompare(b.label))
  }, [libraryQuestions, groupDimension])

  const changeGroupDimension = (value: GroupDimension) => {
    setGroupDimension(value)
    saveGroupDimension(value)
    setActiveGroup(null)
  }

  const startSession = (questions: WrongQuestion[], originModule?: ZhType | null) => {
    const ids = questions.map((question) => question.id).filter((id): id is number => typeof id === 'number').slice(0, 20)
    if (!ids.length) return
    setSessionIds(ids)
    setSessionIndex(0)
    setSessionStartedAt(Date.now())
    setSessionResults(Array(ids.length).fill(null))
    if (originModule !== undefined) setZhInitialModule(originModule)
    setSummary(null)
    setRevealed(false)
    setResponse('')
    setSelectedOption('')
    setLastFeedback(null)
    setSavingRating(null)
  }

  const closeSession = async (results: SessionResult[], options: { showSummary?: boolean } = {}) => {
    if (results.length > 0) {
      const elapsedMinutes = Math.max(1, Math.round((Date.now() - sessionStartedAt) / 60000))
      for (const subject of courses) {
        const count = results.filter((result) => result.question.subject === subject).length
        if (!count) continue
        await db.sessions.add({
          date: todayStr(),
          subject,
          minutes: Math.max(1, Math.round(elapsedMinutes * count / results.length)),
          category: 'review',
          createdAt: Date.now(),
        })
      }
    }
    setSummary(options.showSummary === false ? null : results)
    setSessionIds(null)
    setSessionIndex(0)
    setSessionResults([])
    setRevealed(false)
    setResponse('')
    setSelectedOption('')
    setLastFeedback(null)
    setSavingRating(null)
    syncQuiet()
  }

  const [reviewError, setReviewError] = useState('')
  const jumpToQuestion = (index: number) => {
    if (!sessionIds || index < 0 || index >= sessionIds.length || index === sessionIndex) return
    setSessionIndex(index)
    setRevealed(false)
    setResponse('')
    setSelectedOption('')
    setReviewError('')
    setLastFeedback(null)
  }

  const match = currentQuestion && reviewMatch(currentQuestion, selectedOption)
  const rateQuestion = async (requested: WrongReviewRating) => {
    if (!currentQuestion?.id || saving || !sessionIds || !revealed || sessionResults[sessionIndex]) return
    const rating = reviewRating(match, requested)
    setReviewError('')
    setSaving(true)
    setSavingRating(requested)
    const reviewedAt = Date.now()
    const schedule = scheduleWrongReview(currentQuestion, rating)
    const nextReviewAt = reviewedAt + schedule.intervalDays * DAY
    const answerGiven = selectedOption || response.trim()
    const responseMatched = match
    if (match === undefined) schedule.consecutiveCorrect = 0

    try {
      await db.transaction('rw', db.wrongQuestions, db.wrongReviews, async () => {
        await db.wrongQuestions.update(currentQuestion.id!, {
          reviewCount: currentQuestion.reviewCount + 1,
          correctCount: currentQuestion.correctCount + (match === true ? 1 : 0),
          wrongCount: currentQuestion.wrongCount + (match === false ? 1 : 0),
          mastery: schedule.masteryAfter,
          consecutiveCorrect: schedule.consecutiveCorrect,
          lapseCount: schedule.lapseCount,
          lastReviewAt: reviewedAt,
          lastReviewAnswer: answerGiven || undefined,
          lastReviewRating: rating,
          nextReviewAt,
        })
        await db.wrongReviews.add({
          wrongQuestionId: currentQuestion.id!,
          subject: currentQuestion.subject,
          rating,
          response: answerGiven || undefined,
          responseMatched, evidence: match === undefined ? 'self' : 'choice',
          masteryBefore: schedule.masteryBefore,
          masteryAfter: schedule.masteryAfter,
          intervalDays: schedule.intervalDays,
          reviewedAt,
          nextReviewAt,
        })
      })

      if (match === true && (rating === 'good' || rating === 'easy')) await addXp(XP.wrongCorrected)
      const reviewTotal = await db.wrongReviews.count()
      if (reviewTotal >= 10) await unlockAchievement('wrong_review_10')
      if (reviewTotal >= 50) await unlockAchievement('wrong_review_50')

      const nextResults = [...sessionResults]
      nextResults[sessionIndex] = { question: currentQuestion, rating, answer: answerGiven, responseMatched, ...schedule }
      setSessionResults(nextResults)
      if (isZh) setLastFeedback(`已记录「${RATING_META[rating].label}」 · 掌握度 ${schedule.masteryBefore}% → ${schedule.masteryAfter}%，${schedule.intervalDays} 天后再复习`)
      const nextUnanswered = nextResults.findIndex((result, index) => index > sessionIndex && !result)
      const firstUnanswered = nextResults.findIndex((result) => !result)
      const nextIndex = nextUnanswered !== -1 ? nextUnanswered : firstUnanswered
      if (nextIndex === -1) await closeSession(nextResults.filter((result): result is SessionResult => Boolean(result)))
      else {
        setSessionIndex(nextIndex)
        setRevealed(false)
        setResponse('')
        setSelectedOption('')
        setReviewError('')
      }
      syncQuiet()
    } catch {
      setReviewError('复习记录未能完整保存，请核对记录后重试。')
    } finally { setSaving(false); setSavingRating(null) }
  }

  const removeQuestion = async (question: WrongQuestion) => {
    if (!question.id) return
    if (removeConfirmId !== question.id) {
      setRemoveConfirmId(question.id)
      return
    }
    await db.transaction('rw', db.wrongQuestions, db.wrongReviews, async () => {
      await db.wrongReviews.where('wrongQuestionId').equals(question.id!).delete()
      await db.wrongQuestions.delete(question.id!)
    })
    setExpandedId(null)
    setRemoveConfirmId(null)
    syncQuiet()
  }

  if (sessionIds && currentQuestion) {
    const currentResult = sessionResults[sessionIndex] ?? null
    const showRevealed = revealed || Boolean(currentResult)
    const progress = Math.round((completedResults.length / sessionIds.length) * 100)
    const selectedAnswer = selectedOption || response.trim() || currentResult?.answer || ''
    const returnLabel = view === 'today' ? '返回今日复习' : view === 'library' ? (zhInitialModule ? `返回${zhInitialModule}` : '返回全部错题') : view === 'insights' ? '返回效果分析' : '返回错题报告'
    const leaveSession = () => { void closeSession(completedResults, { showSummary: false }) }
    const sessionQuestions = sessionIds.map((id) => wrongQuestions.find((question) => question.id === id)).filter((question): question is WrongQuestion => Boolean(question))
    return (
      <Page width="wide" className={isZh ? 'zh-wrongbook space-y-5' : 'space-y-5'}>
        <header className={clsx('rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-[var(--shadow-card)] md:px-6', isZh && 'zh-wb-card')}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              {isZh && <button type="button" onClick={leaveSession} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[#b9d1dd] bg-[#f4f9fb] px-3.5 text-sm font-semibold text-[#245476] shadow-[0_1px_4px_rgba(36,84,118,.08)] transition hover:border-[#8fb4c6] hover:bg-[#e6f1f6]"><span aria-hidden="true" className="text-base leading-none">←</span>{returnLabel}</button>}
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-sm font-bold text-white">R</span>
              <div className="min-w-0"><h1 className="font-semibold text-slate-950">{isZh ? '今日查漏复习' : '查漏复习'}</h1><p className="mt-0.5 text-xs text-slate-400">第 {sessionIndex + 1} 题，共 {sessionIds.length} 题{isZh ? ` · 已完成 ${completedResults.length} 题` : ''}</p></div>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden text-xs text-slate-400 sm:block">先独立回忆，再查看答案</span>
              {isZh && completedResults.length > 0 && <button type="button" onClick={() => { void closeSession(completedResults) }} className="min-h-9 rounded-lg border border-[#c1d8e3] bg-white px-3 text-xs font-semibold text-[#245476] transition hover:bg-[#eaf1f6]">查看本轮总结</button>}
              {!isZh && <Button
                variant="quiet"
                size="sm"
                onClick={() => completedResults.length ? closeSession(completedResults) : setSessionIds(null)}
              >{completedResults.length ? '结束本轮' : '退出'}</Button>}
            </div>
          </div>
          {isZh ? <>
            <div className="mt-4 flex items-center gap-3"><div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e3edf2]"><div className="h-full rounded-full bg-[#245476] transition-[width] duration-500" style={{ width: `${progress}%` }} /></div><span className="w-9 text-right text-xs font-semibold tabular-nums text-[#245476]">{progress}%</span></div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="本轮题目进度">
              {sessionIds.map((id, index) => {
                const done = Boolean(sessionResults[index])
                const active = index === sessionIndex
                const result = sessionResults[index]
                return <button key={id} type="button" onClick={() => jumpToQuestion(index)} aria-label={`第 ${index + 1} 题${done ? '（已完成）' : ''}${active ? '（当前）' : ''}`} aria-current={active ? 'step' : undefined} title={done && result ? `第 ${index + 1} 题：${RATING_META[result.rating].label}` : `第 ${index + 1} 题${active ? '（当前）' : ''}`} className={clsx('flex h-6 min-w-6 items-center justify-center rounded-lg px-1.5 text-[11px] font-semibold tabular-nums transition-colors', done ? 'bg-[#2b7367] text-white hover:bg-[#235e55]' : active ? 'ring-1 ring-inset ring-[#245476] bg-white text-[#245476]' : 'bg-[#eaf1f6] text-[#7b95a4] hover:bg-[#dbe9f1] hover:text-[#245476]')}>{done ? '✓' : index + 1}</button>
              })}
            </div>
          </> : <div className="mt-4 flex items-center gap-3"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600 transition-[width]" style={{ width: `${progress}%` }} /></div><span className="w-9 text-right text-xs font-semibold tabular-nums text-slate-500">{progress}%</span></div>}
        </header>

        {isZh && lastFeedback && <div key={lastFeedback} role="status" className="zh-wb-swap flex items-center gap-2 rounded-xl border border-[#cfe4df] bg-[#f0f8f6] px-4 py-2.5 text-sm font-medium text-[#235e55]"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2b7367] text-[11px] font-bold text-white">✓</span>{lastFeedback}</div>}

        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <main className={clsx('min-w-0 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[var(--shadow-card)]', isZh && 'zh-wb-card')}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 md:px-8">
              <div className="flex items-center gap-2"><SubjectMark subject={currentQuestion.subject} />{currentQuestion.tag && <span className="text-xs text-slate-400">{currentQuestion.tag}</span>}{currentQuestion.sourceYear && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">{currentQuestion.sourceYear} 真题 · {currentQuestion.sourceQuestionNo}</span>}</div>
              <div className="text-xs text-slate-400">历史错 {currentQuestion.wrongCount} 次 · 已复习 {currentQuestion.reviewCount} 次</div>
            </div>

            <div key={currentQuestion.id} className={clsx('px-6 py-7 md:px-10 md:py-9', isZh && 'zh-wb-swap')}>
              {currentQuestion.passage && <details className="mb-6 rounded-xl border border-slate-200 bg-slate-50"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-700">查看阅读原文</summary><div className="max-h-64 overflow-y-auto border-t border-slate-200 px-5 py-4 text-sm leading-7 text-slate-600">{currentQuestion.passage}</div></details>}
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-600">Active recall</div>
              <h2 className="mt-3 whitespace-pre-line text-xl font-semibold leading-8 text-slate-950">{currentQuestion.question}</h2>
              {currentQuestion.questionImageUrl && <img src={currentQuestion.questionImageUrl} alt="原题图片" className="mt-4 w-full rounded-xl" />}

              {!showRevealed ? (
                <div className="mt-7">
                  {currentQuestion.options?.length ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {currentQuestion.options.map((option, index) => {
                        const key = String.fromCharCode(65 + index)
                        return <button key={key} type="button" onClick={() => setSelectedOption(key)} className={clsx('flex items-start gap-3 rounded-xl border p-4 text-left text-sm leading-6 transition', selectedOption === key ? 'border-blue-400 bg-blue-50 shadow-[0_0_0_3px_rgb(37_99_235/0.08)]' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50')}><span className={clsx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold', selectedOption === key ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500')}>{key}</span><span className="text-slate-700">{option}</span></button>
                      })}
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="review-response" className="mb-2 block text-xs font-medium text-slate-600">先写下你的答案或解题思路</label>
                      <textarea id="review-response" value={response} onChange={(event) => setResponse(event.target.value)} placeholder="不要急着看答案，先尝试独立回忆……" rows={5} className="w-full resize-y rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:shadow-[var(--focus-ring)]" />
                      <p className="mt-2 text-xs text-slate-400">开放题可以写关键步骤；如果已在纸上完成，也可以直接核对答案。</p>
                    </div>
                  )}
                  <div className="mt-5 flex justify-end"><Button onClick={() => setRevealed(true)} disabled={Boolean(currentQuestion.options?.length && !selectedOption)} size="lg">核对答案 →</Button></div>
                </div>
              ) : (
                <div className="mt-7 space-y-5">
                  <section className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:grid-cols-2">
                    <div><span className="text-xs text-slate-400">你的作答</span><p className="mt-1 whitespace-pre-line text-sm font-medium leading-6 text-slate-700">{selectedAnswer || '（在纸上完成 / 未填写）'}</p></div>
                    <div><span className="text-xs text-slate-400">参考答案</span><p className="mt-1 whitespace-pre-line text-sm font-semibold leading-6 text-emerald-700">{currentQuestion.answer || '该题暂无结构化参考答案，请结合解析自评。'}</p></div>
                  </section>
                  {currentQuestion.analysis && <section className="rounded-2xl border border-blue-100 bg-blue-50/60 p-5"><h3 className="text-xs font-semibold text-blue-700">关键解析</h3><p className="mt-2 whitespace-pre-line text-sm leading-7 text-slate-700">{currentQuestion.analysis}</p></section>}
                  {currentQuestion.answerImageUrl && <img src={currentQuestion.answerImageUrl} alt="参考答案图片" className="w-full rounded-xl" />}
                  {currentQuestion.lastWrongAnswer && <p className="text-xs text-slate-400">首次/上次练习错误答案：<span className="text-rose-500">{currentQuestion.lastWrongAnswer}</span></p>}
                  {currentResult ? <section className="rounded-2xl border border-[#cfe4df] bg-[#f0f8f6] px-4 py-3.5">
                    <h3 className="text-sm font-semibold text-[#235e55]">本题已完成：{RATING_META[currentResult.rating].label}</h3>
                    <p className="mt-1 text-xs leading-5 text-[#466476]">掌握度 {currentResult.masteryBefore}% → {currentResult.masteryAfter}%，{currentResult.intervalDays} 天后再复习。可用下方「上一题 / 下一题」继续查看。</p>
                  </section> : <section>
                    <h3 className="mb-3 font-semibold text-slate-950" role="status">{match === false ? '选错了，明天再练一次' : match === true ? '回答正确，独立完成了吗？' : '对照参考答案自评 · 不计入客观正确率'}</h3>
                    {reviewError && <p role="alert" className="mb-2 text-sm text-rose-700">{reviewError}</p>}
                    <div className={match === false ? 'grid' : 'grid gap-3 sm:grid-cols-2 xl:grid-cols-4'}>
                      {(Object.keys(RATING_META) as WrongReviewRating[]).filter(rating => match !== false || rating === 'again').map((rating) => {
                        const meta = RATING_META[rating]
                        const schedule = scheduleWrongReview(currentQuestion, rating)
                        return <button key={rating} type="button" disabled={saving} onClick={() => rateQuestion(rating)} className={clsx('rounded-xl border p-4 text-left transition disabled:opacity-50', meta.tone)}><span className="flex items-center gap-2"><i className={clsx('h-2 w-2 rounded-full', meta.dot)} /><strong className="text-sm">{match === false ? (savingRating === rating ? '正在记录…' : '记为答错，继续复习 →') : savingRating === rating ? '正在记录…' : meta.label}</strong></span><span className="mt-1 block text-[11px] opacity-75">{meta.desc}</span><span className="mt-3 block text-[11px] font-semibold">{schedule.intervalDays} 天后再复习</span></button>
                      })}
                    </div>
                  </section>}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-[#e6eff3] bg-[#f8fbfc] px-6 py-3.5 md:px-10">
              <button type="button" disabled={sessionIndex === 0} onClick={() => jumpToQuestion(sessionIndex - 1)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#c1d8e3] bg-white px-3 text-xs font-semibold text-[#245476] transition hover:bg-[#eaf1f6] disabled:cursor-not-allowed disabled:opacity-40">← 上一题</button>
              <span className="text-xs tabular-nums text-[#7b95a4]">第 {sessionIndex + 1} / {sessionIds.length} 题</span>
              <button type="button" disabled={sessionIndex >= sessionIds.length - 1} onClick={() => jumpToQuestion(sessionIndex + 1)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#c1d8e3] bg-white px-3 text-xs font-semibold text-[#245476] transition hover:bg-[#eaf1f6] disabled:cursor-not-allowed disabled:opacity-40">下一题 →</button>
            </div>
          </main>

          <aside className="min-w-0 space-y-4 lg:sticky lg:top-8">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-slate-900">当前掌握度</h2><strong className="text-xl tabular-nums text-slate-950">{getMasteryScore(currentQuestion)}%</strong></div>
              <div className="mt-4"><MasteryBar question={currentQuestion} /></div>
              <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-center"><div><strong className="block text-lg text-slate-900">{currentQuestion.consecutiveCorrect ?? 0}</strong><span className="text-[11px] text-slate-400">连续掌握</span></div><div><strong className="block text-lg text-rose-600">{currentQuestion.lapseCount ?? 0}</strong><span className="text-[11px] text-slate-400">复习返错</span></div></div>
            </section>
            <section className="rounded-2xl bg-slate-950 p-5 text-white shadow-[0_16px_32px_rgb(15_23_42/0.14)]"><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-300">Review rule</p><h2 className="mt-2 font-semibold">真正掌握，不只是看懂</h2><p className="mt-2 text-xs leading-5 text-slate-400">选择题连续两次答对并自评会做，且掌握度达到 80%，才会标记为“稳定掌握”。答错会降低掌握度并缩短复习间隔。</p></section>
            {isZh && <section className="zh-wb-card rounded-2xl border border-[#d6e5ec] p-4">
              <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-[#1c3b4d]">本轮题目</h2><span className="text-xs tabular-nums text-[#7b95a4]">已完成 {completedResults.length} / {sessionIds.length}</span></div>
              <ol className="mt-3 max-h-80 space-y-1 overflow-y-auto pr-1">
                {sessionQuestions.map((question, index) => {
                  const doneResult = sessionResults[index]
                  const active = index === sessionIndex
                  return <li key={question.id}>
                    <button type="button" onClick={() => jumpToQuestion(index)} aria-current={active ? 'step' : undefined} className={clsx('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition', active ? 'bg-[#e6f1f6] font-semibold text-[#245476]' : 'text-[#5d7c8e] hover:bg-[#f2f7fa]')}>
                      <span className={clsx('flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold', doneResult ? 'bg-[#2b7367] text-white' : active ? 'bg-[#245476] text-white' : 'bg-[#eaf1f6] text-[#7b95a4]')}>{doneResult ? '✓' : index + 1}</span>
                      <span className="min-w-0 flex-1 truncate">{question.question}</span>
                      <span className={clsx('shrink-0 text-[11px]', doneResult ? 'font-semibold text-[#2b7367]' : '')}>{doneResult ? RATING_META[doneResult.rating].label : active ? '进行中' : `掌握 ${getMasteryScore(question)}%`}</span>
                    </button>
                  </li>
                })}
              </ol>
            </section>}
          </aside>
        </div>
      </Page>
    )
  }

  if (summary) {
    const mastered = summary.filter((result) => result.rating === 'good' || result.rating === 'easy')
    const hard = summary.filter((result) => result.rating === 'hard')
    const again = summary.filter((result) => result.rating === 'again')
    const recoveryRate = reviewRate(summary).label
    return (
      <Page width="wide" className={isZh ? 'zh-wrongbook zh-wb-swap space-y-6' : 'space-y-6'}>
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-8 text-white shadow-[0_18px_48px_rgb(15_23_42/0.18)] md:px-10 md:py-10">
          <div className="absolute -right-20 -top-28 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl" />
          <div className="relative grid items-center gap-8 md:grid-cols-[180px_minmax(0,1fr)]">
            <div className="mx-auto flex h-40 w-40 flex-col items-center justify-center rounded-full border-[10px] border-white/10 bg-white/5"><strong className="text-5xl tracking-[-0.05em]">{recoveryRate}</strong><span className="mt-1 text-xs text-slate-400">{isZh ? '客观题正确率' : '选择题正确率'}</span></div>
            <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-300">Review complete</p><h1 className="mt-2 text-3xl font-bold tracking-[-0.03em]">这轮复习有结果了</h1><p className="mt-2 text-sm leading-6 text-slate-300">{again.length ? `仍有 ${again.length} 道题需要重新学习，系统已安排明天再次出现。` : '没有遗留的完全不会题，继续按计划复习即可。'}</p><div className="mt-6 grid max-w-xl grid-cols-3 gap-3">{[['自评会做', mastered.length, 'text-emerald-300'], ['仍模糊', hard.length, 'text-amber-300'], ['需重学', again.length, 'text-rose-300']].map(([label, value, tone]) => <div key={label} className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3"><strong className={clsx('block text-2xl tabular-nums', tone)}>{value}</strong><span className="text-[11px] text-slate-400">{label}</span></div>)}</div></div>
          </div>
        </section>
        <div className="flex flex-wrap gap-3"><Button onClick={() => { setSummary(null); setView('today') }} size="lg">返回今日复习</Button>{again.length > 0 && <Button onClick={() => startSession(again.map((result) => result.question))} variant="danger" size="lg">立即重练薄弱题</Button>}<button onClick={() => { setSummary(null); setView('insights') }} className="h-11 rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 hover:bg-slate-50">查看效果分析</button><button onClick={() => { setSummary(null); setView('report') }} className="h-11 rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 hover:bg-slate-50">查看错题分类报告</button></div>
        <section className={clsx('overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-card)]', isZh && 'zh-wb-card')}><div className="border-b border-slate-100 px-6 py-4"><h2 className="font-semibold text-slate-950">本轮复习明细</h2><p className="mt-1 text-xs text-slate-400">每道题的掌握度变化和下次复习安排。</p></div><div className="divide-y divide-slate-100">{summary.map((result) => <div key={result.question.id} className="grid gap-3 px-6 py-4 sm:grid-cols-[minmax(0,1fr)_130px_130px] sm:items-center"><div className="min-w-0"><p className="truncate text-sm font-medium text-slate-800">{result.question.question}</p><span className="mt-1 block text-xs text-slate-400">{RATING_META[result.rating].label}</span></div><div className="text-xs text-slate-500">掌握度 <strong className="ml-1 text-slate-900">{result.masteryBefore}% → {result.masteryAfter}%</strong></div><div className="text-xs text-slate-500"><strong className="text-slate-900">{result.intervalDays} 天后</strong>再复习</div></div>)}</div></section>
      </Page>
    )
  }

  const daySeries = Array.from({ length: 7 }, (_, index) => {
    const date = startOfDay(subDays(new Date(), 6 - index))
    const start = date.getTime()
    const end = start + DAY
    const dayReviews = reviews.filter((review) => review.reviewedAt >= start && review.reviewedAt < end)
    const recovered = dayReviews.filter(review => review.evidence === 'choice' && review.responseMatched).length
    return { label: format(date, 'MM/dd'), total: dayReviews.length, recovered }
  })
  const maxDayReviews = Math.max(1, ...daySeries.map((day) => day.total))
  const outcomeCounts = (Object.keys(RATING_META) as WrongReviewRating[]).map((rating) => ({ rating, count: reviews.filter((review) => review.rating === rating).length }))

  const renderExpanded = (question: WrongQuestion) => <div className="border-t border-slate-100 bg-slate-50/70 px-6 py-5 md:pl-[84px]">
    {isZh && question.passage && <details open className="mb-3 rounded-xl border border-[#dce9ef] bg-[#f6fafc]"><summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-[#245476]">原文</summary><div className="max-h-44 overflow-y-auto border-t border-[#dce9ef] px-3 py-2.5 text-xs leading-6 whitespace-pre-line text-[#466476]">{question.passage}</div></details>}
    {question.sourceYear && <div className="mb-3 text-xs font-semibold text-amber-700">{question.sourceYear} 真题 · 第 {question.sourceQuestionNo} 题</div>}
    <p className="mb-3 whitespace-pre-line text-sm font-medium leading-6 text-slate-800">{question.question}</p>
    <WrongOptions question={question} />
    <div className="grid gap-4 lg:grid-cols-2"><div><span className="text-xs text-slate-400">参考答案</span><p className="mt-1 whitespace-pre-line text-sm font-semibold leading-6 text-emerald-700">{question.answer || '暂无结构化答案'}</p>{question.lastWrongAnswer && <p className="mt-3 text-xs text-rose-500">{isZh ? '最近错答' : '练习时错误答案'}：{question.lastWrongAnswer}</p>}</div>{question.analysis && <div><span className="text-xs text-slate-400">解析</span><p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-600">{question.analysis}</p></div>}</div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
      {question.subject === 'chinese' && <Link to={askAiTeacherLink(question)} className="inline-flex min-h-8 items-center rounded-lg border border-[#d8e3e8] bg-white px-3 text-xs font-semibold text-[#245476] transition hover:bg-[#e3eef2]">问 AI 老师讲这题 →</Link>}
      <button onClick={() => removeQuestion(question)} onBlur={() => setTimeout(() => setRemoveConfirmId(null), 150)} className={clsx('rounded-lg px-3 py-2 text-xs font-medium transition', removeConfirmId === question.id ? 'bg-rose-600 text-white' : 'text-slate-400 hover:bg-rose-50 hover:text-rose-600')}>{removeConfirmId === question.id ? '再次点击确认移除' : '从错题本移除'}</button>
    </div>
    {isZh && <div className="mt-4"><h4 className="mb-2 text-xs font-semibold text-[#245476]">做错记录</h4><ZhWrongHistory question={question} /></div>}
    {isZh && <div className="mt-4"><h4 className="mb-2 text-xs font-semibold text-[#245476]">最近复习记录</h4><ZhReviewHistory reviews={reviews} questionId={question.id} limit={3} /></div>}
  </div>

  const renderQuestionRow = (question: WrongQuestion, originModule?: ZhType | null) => {
    const open = expandedId === question.id
    return <div key={question.id}>
      <div className="flex items-center gap-4 px-5 py-4 md:px-6">
        <SubjectMark subject={question.subject} />
        <button className="min-w-0 flex-1 text-left" onClick={() => setExpandedId(open ? null : question.id!)}>
          <p className={clsx('text-sm font-medium leading-6 text-slate-800', isZh ? 'line-clamp-1' : 'line-clamp-2')}>{question.question}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
            <span className={question.nextReviewAt <= now ? 'text-rose-600' : 'text-slate-400'}>{dueText(question.nextReviewAt, now)}</span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-400">复习 {question.reviewCount} 次</span>
            {groupDimension !== 'none' && <><span className="text-slate-300">·</span><span className="font-medium text-[#245476]">{groupLabel(question, groupDimension, isZh)}</span></>}
            {question.sourceYear && <><span className="text-slate-300">·</span><span className="font-medium text-amber-700">{question.sourceYear} 真题 · 第 {question.sourceQuestionNo} 题</span></>}
            {question.lastReviewRating && <><span className="text-slate-300">·</span><span className="text-slate-400">上次：{RATING_META[question.lastReviewRating].label}</span></>}
          </div>
        </button>
        <div className="hidden md:block">{isZh && isZhPendingQuestion(question) ? <span className="rounded-md bg-[#edf3f7] px-2 py-0.5 text-[11px] font-medium text-[#6c899a]">待 AI 判分</span> : <MasteryBar question={question} compact />}</div>
        <Button onClick={() => startSession([question], originModule)} variant="secondary" size="sm">立即复习</Button>
        <button onClick={() => setExpandedId(open ? null : question.id!)} className={clsx('zh-wb-row-toggle h-8 w-8 rounded-lg text-slate-400 hover:bg-slate-100', open && 'rotate-180')}>⌄</button>
      </div>
      <ZhExpand open={open}>{renderExpanded(question)}</ZhExpand>
    </div>
  }

  const zhViewProps: ZhViewProps = {
    questions: wrongQuestions, reviews, now, daySeries, outcomeCounts,
    weekLabel: week.label, stableQuestions, todayReviewsCount: todayReviews.length,
    startSession, removeQuestion, removeConfirmId, renderQuestionRow,
    initialModule: zhInitialModule,
    onOpenModule: (type) => { setZhInitialModule(type); setView('library') },
  }

  return (
    <Page width="wide" className={isZh ? 'zh-wrongbook space-y-6' : 'space-y-6'}>
      <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col items-start gap-3">
          {chosen === 'chinese' && <Link to="/study?subject=chinese" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#b9d1dd] bg-white px-4 text-sm font-semibold text-[#245476] shadow-[0_1px_4px_rgba(36,84,118,.08)] transition hover:border-[#8fb4c6] hover:bg-[#eaf1f6]"><span aria-hidden="true" className="text-base leading-none">←</span>返回语文学习中心</Link>}
          <nav aria-label="错题学科" className={clsx('flex flex-wrap items-center gap-2 text-sm', isZh && 'zh-wb-subjects')}>
            {[undefined,...courses].map(id=><Link key={id??'all'} to={id?'/wrongbook?subject='+id:'/wrongbook'}
              aria-current={chosen===id?'page':undefined} className={chosen===id?'rounded-full bg-blue-600 px-4 py-2 text-white':'rounded-full bg-white px-4 py-2 text-slate-600'}>
              {id? labels[id]:'全部'}　{id?allQuestions.filter(q=>q.subject===id).length:allQuestions.length}
            </Link>)}
          </nav>
        </div>
        <nav className={clsx('inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1', isZh && 'zh-wb-views')} aria-label="错题本视图">
          {[{ value: 'today' as const, label: '今日复习' }, { value: 'library' as const, label: '全部错题' }, { value: 'insights' as const, label: '效果分析' }, { value: 'report' as const, label: '错题报告' }].map((item) => <button key={item.value} type="button" data-active={view === item.value} onClick={() => { if (item.value === 'library') setZhInitialModule(null); setView(item.value) }} className={clsx('h-9 rounded-lg px-4 text-sm font-medium transition', view === item.value ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900')}>{item.label}</button>)}
        </nav>
      </header>

      {view === 'today' && (isZh ? <ZhTodayView {...zhViewProps} /> : (
        <>
          <section className="relative overflow-hidden rounded-3xl bg-[#204762] px-6 py-7 text-white md:px-9 md:py-9">
            <div className="absolute -right-20 -top-28 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl" />
            <div className="relative grid gap-8 xl:grid-cols-[minmax(0,1fr)_420px] xl:items-center">
              <div><span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[11px] font-medium text-blue-200"><i className="h-1.5 w-1.5 rounded-full bg-blue-400" /> 今日复习队列</span><h2 className="mt-5 text-3xl font-bold tracking-[-0.035em]">{queue.length ? `今天有 ${queue.length} 道题需要确认` : '今天的到期任务已经清空'}</h2><p className="mt-3 max-w-xl text-sm leading-6 text-slate-400">{queue.length ? '系统会优先安排逾期和低掌握度题目，单轮最多 20 道，避免无效疲劳。' : '可以提前复习薄弱题，或者去随机练习发现新的知识缺口。'}</p><div className="mt-6 flex flex-wrap gap-3">{queue.length ? <Button onClick={() => startSession(queue)} size="lg" className="bg-blue-500 hover:bg-blue-400">开始今日复习 <span>→</span></Button> : weakQuestions.length ? <Button onClick={() => startSession(weakQuestions.slice(0, 10))} size="lg" className="bg-blue-500 hover:bg-blue-400">复习薄弱题 <span>→</span></Button> : <Link to={chosen ? '/practice?subject='+chosen : '/practice'} className="inline-flex h-11 items-center rounded-lg bg-blue-500 px-5 text-sm font-medium text-white hover:bg-blue-400">去练习发现错题 →</Link>}</div></div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-2">{[
                ['今日待复习', queue.length, 'text-white'],
                ['已逾期', overdueQuestions.filter((question) => queueSubject === 'all' || question.subject === queueSubject).length, 'text-rose-300'],
                ['今日已复习', todayReviews.length, 'text-blue-300'],
                ['稳定掌握', stableQuestions.length, 'text-emerald-300'],
              ].map(([label, value, tone]) => <div key={label} className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3"><strong className={clsx('block text-2xl tabular-nums', tone)}>{value}</strong><span className="text-[11px] text-slate-400">{label}</span></div>)}</div>
            </div>
          </section>

          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4"><div><h2 className="font-semibold text-slate-950">优先复习队列</h2><p className="mt-1 text-xs text-slate-400">按逾期程度与掌握度自动排序。</p></div><button onClick={() => setView('library')} className="text-xs font-medium text-blue-600 hover:text-blue-700">查看全部 →</button></div>
              {queue.length ? <div className="divide-y divide-slate-100">{queue.slice(0, 6).map((question) => <div key={question.id} className="flex items-center gap-4 px-6 py-4 transition hover:bg-slate-50/70"><SubjectMark subject={question.subject} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-800">{question.question}</p><div className="mt-1 flex items-center gap-2 text-[11px]"><span className={question.nextReviewAt < now - DAY ? 'text-rose-600' : 'text-amber-600'}>{dueText(question.nextReviewAt, now)}</span><span className="text-slate-300">·</span><span className="text-slate-400">错 {question.wrongCount} 次</span></div></div><div className="hidden sm:block"><MasteryBar question={question} compact /></div><Button onClick={() => startSession([question])} variant="secondary" size="sm">复习</Button></div>)}</div> : <div className="px-6 py-14 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-xl text-emerald-600">✓</div><h3 className="mt-4 font-semibold text-slate-900">没有到期错题</h3><p className="mt-1 text-sm text-slate-400">按计划回来即可，不需要反复刷已经掌握的题。</p></div>}
            </section>

            <aside className="space-y-5">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)]"><div className="flex items-center justify-between"><div><h2 className="text-sm font-semibold text-slate-900">近 7 天补漏效果</h2><p className="mt-1 text-[11px] text-slate-400">选项核对正确率，不含自评和旧记录</p></div><strong className="text-3xl tracking-[-0.04em] text-slate-950">{week.label}</strong></div><div className="mt-5 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: week.label === '—' ? '0%' : week.label }} /></div><div className="mt-4 flex items-center justify-between text-xs text-slate-400"><span>{weekReviews.length} 次复习记录</span><button onClick={() => setView('insights')} className="font-medium text-blue-600">查看分析 →</button></div></section>
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)]"><h2 className="text-sm font-semibold text-slate-900">最需要关注</h2><div className="mt-4 space-y-3">{weakQuestions.slice(0, 3).map((question) => <button key={question.id} onClick={() => startSession([question])} className="flex w-full items-center gap-3 rounded-xl bg-slate-50 p-3 text-left transition hover:bg-slate-100"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-[11px] font-bold text-rose-600">{getMasteryScore(question)}%</span><span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700">{question.question}</span><span className="text-slate-300">›</span></button>)}{!weakQuestions.length && <p className="py-3 text-center text-xs text-slate-400">暂无薄弱题目</p>}</div></section>
            </aside>
          </div>
        </>
      ))}

      {view === 'library' && (isZh ? <ZhLibraryView {...zhViewProps} /> : (
        <div className="space-y-5">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-card)]">
          <div className="border-b border-slate-100 p-5 md:p-6"><div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"><div><h2 className="font-semibold text-slate-950">全部错题</h2><p className="mt-1 text-xs text-slate-400">搜索、筛选并随时发起单题复习。</p></div><div className="flex flex-col gap-2 sm:flex-row"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索题目、答案或标签" className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none placeholder:text-slate-400 focus:border-blue-500 focus:shadow-[var(--focus-ring)] sm:w-64" /></div></div><div className="mt-4 flex flex-wrap gap-2">{([{ value: 'all', label: `全部 ${wrongQuestions.length}` }, { value: 'due', label: `已到期 ${dueQuestions.length}` }, { value: 'weak', label: `薄弱 ${wrongQuestions.filter((question) => getMasteryScore(question) < 55).length}` }, { value: 'stable', label: `稳定掌握 ${stableQuestions.length}` }] as const).map((item) => <button key={item.value} data-active={libraryFilter === item.value} onClick={() => setLibraryFilter(item.value)} className={clsx('rounded-full px-3 py-1.5 text-xs font-medium transition', libraryFilter === item.value ? 'bg-slate-950 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200')}>{item.label}</button>)}</div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3" data-testid="wrong-group-dimension">
            <span className="text-xs font-semibold text-slate-500">分类方式</span>
            {GROUP_DIMENSIONS.map(item => <button key={item.value} type="button" aria-pressed={groupDimension === item.value} onClick={() => changeGroupDimension(item.value)} className={clsx('rounded-lg px-3 py-1.5 text-xs font-medium transition', groupDimension === item.value ? 'bg-[#245476] text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200')}>{item.label}</button>)}
            {activeGroup && <button type="button" onClick={() => setActiveGroup(null)} className="ml-auto text-xs font-medium text-blue-600">只看「{activeGroup}」 · 清除</button>}
          </div>
        </div>
          {libraryQuestions.length ? (
            groupDimension === 'none' ? (
              <div className="divide-y divide-slate-100">{libraryQuestions.map(question => renderQuestionRow(question))}</div>
            ) : (
              <div data-testid="wrong-group-list">
                {libraryGroups.map(group => {
                  const weakCount = group.questions.filter(question => getMasteryScore(question) < 55).length
                  const focused = activeGroup === group.label
                  return <section key={group.label} className="border-b border-slate-100 last:border-b-0">
                    <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 px-5 py-3 md:px-6">
                      <button type="button" onClick={() => setActiveGroup(focused ? null : group.label)} className="flex flex-wrap items-center gap-2 text-left">
                        <span className="text-sm font-semibold text-slate-900">{group.label}</span>
                        <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-600">{group.questions.length} 题</span>
                        {weakCount > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-600">薄弱 {weakCount}</span>}
                        <span className="text-[11px] font-medium text-blue-600">{focused ? '取消只看这一类' : '只看这一类'}</span>
                      </button>
                      <Button onClick={() => startSession(group.questions)} variant="secondary" size="sm">复习这一类</Button>
                    </div>
                    <div className="divide-y divide-slate-100">{group.questions.map(question => renderQuestionRow(question))}</div>
                  </section>
                })}
              </div>
            )
          ) : <div className="px-6 py-16 text-center"><div className="text-3xl">⌕</div><h3 className="mt-3 font-semibold text-slate-900">{wrongQuestions.length ? '没有符合条件的错题':'还没有错题'}</h3><p className="mt-1 text-sm text-slate-400">试试调整搜索词或筛选条件。</p></div>}
          </section>
        </div>
      ))}

      {view === 'insights' && (isZh ? <ZhInsightsView {...zhViewProps} /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[
            ['累计复习', reviews.length, '所有可追踪复习事件', 'bg-blue-50 text-blue-600'],
            ['选择题正确率', week.label, week.total ? `${week.right}/${week.total} 次答对` : '暂无可核验选择题', 'bg-emerald-50 text-emerald-600'],
            ['稳定掌握', stableQuestions.length, '连续正确且掌握度 ≥ 80%', 'bg-violet-50 text-violet-600'],
            ['复习返错', reviews.filter((review) => review.rating === 'again').length, '复习后仍未想起的次数', 'bg-rose-50 text-rose-600'],
          ].map(([label, value, note, tone]) => <section key={label} className={clsx('rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)]', isZh && 'zh-wb-stat')}><span className={clsx('inline-flex rounded-lg px-2.5 py-1 text-[11px] font-semibold', tone)}>{label}</span><strong className="mt-4 block text-3xl tracking-[-0.04em] text-slate-950">{value}</strong><p className="mt-1 text-xs text-slate-400">{note}</p></section>)}</div>

          {reviews.length ? <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-card)]"><div><h2 className="font-semibold text-slate-950">近 7 天复习趋势</h2><p className="mt-1 text-xs text-slate-400">蓝色为复习总量，绿色为系统核对正确的选择题数量。</p></div><div className="mt-8 flex h-52 items-end gap-3 border-b border-slate-200 px-1">{daySeries.map((day) => <div key={day.label} className="flex h-full flex-1 flex-col items-center justify-end gap-2"><div className="flex h-[170px] w-full max-w-12 items-end justify-center gap-1"><div title={`${day.total} 次复习`} className="w-3 rounded-t bg-blue-200" style={{ height: `${Math.max(day.total ? 8 : 0, (day.total / maxDayReviews) * 100)}%` }} /><div title={`${day.recovered} 次答对`} className="w-3 rounded-t bg-emerald-500" style={{ height: `${Math.max(day.recovered ? 8 : 0, (day.recovered / maxDayReviews) * 100)}%` }} /></div><span className="text-[10px] text-slate-400">{day.label}</span></div>)}</div></section>
            <aside className="space-y-5"><section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)]"><h2 className="text-sm font-semibold text-slate-900">复习结果分布</h2><div className="mt-5 space-y-4">{outcomeCounts.map(({ rating, count }) => { const meta = RATING_META[rating]; const percentage = Math.round((count / reviews.length) * 100); return <div key={rating}><div className="mb-1.5 flex items-center justify-between text-xs"><span className="flex items-center gap-2 text-slate-600"><i className={clsx('h-2 w-2 rounded-full', meta.dot)} />{meta.label}</span><strong className="tabular-nums text-slate-800">{count} · {percentage}%</strong></div><div className="h-1.5 rounded-full bg-slate-100"><div className={clsx('h-full rounded-full', meta.dot)} style={{ width: `${percentage}%` }} /></div></div>})}</div></section><section className="rounded-2xl bg-slate-950 p-5 text-white"><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-300">How to read</p><h2 className="mt-2 font-semibold">如何判断补漏有效？</h2><ul className="mt-3 space-y-2 text-xs leading-5 text-slate-400"><li>• 选择题正确率仅统计系统核对结果</li><li>• “没想起来”占比高：需要回到知识点重学</li><li>• 自评题只安排复习，不计入连续答对</li><li>• 稳定题再次返错：系统会自动降级</li></ul></section></aside>
          </div> : <section className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-[var(--shadow-card)]"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-xl text-blue-600">↗</div><h2 className="mt-4 font-semibold text-slate-900">完成一次复习后，这里才会有真实数据</h2><p className="mt-1 text-sm text-slate-400">旧错题会继续保留；新的复习事件从本次系统更新后开始记录。</p><Button onClick={() => setView('today')} className="mt-5">开始第一次可追踪复习</Button></section>}

          {weakQuestions.length > 0 && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-card)]"><div className="flex items-center justify-between border-b border-slate-100 px-6 py-4"><div><h2 className="font-semibold text-slate-950">反复失分题</h2><p className="mt-1 text-xs text-slate-400">按掌握度和返错次数排序，建议优先回到知识点重学。</p></div><Button onClick={() => startSession(weakQuestions.slice(0, 10))} variant="secondary" size="sm">集中复习</Button></div><div className="divide-y divide-slate-100">{weakQuestions.slice(0, 5).map((question, index) => <div key={question.id} className="grid gap-3 px-6 py-4 sm:grid-cols-[32px_minmax(0,1fr)_120px_100px] sm:items-center"><span className="text-xs font-semibold text-slate-300">{String(index + 1).padStart(2, '0')}</span><div className="min-w-0"><p className="truncate text-sm font-medium text-slate-800">{question.question}</p><p className="mt-1 text-xs text-slate-400">返错 {question.lapseCount ?? 0} 次 · 历史错 {question.wrongCount} 次</p></div><MasteryBar question={question} compact /><Button onClick={() => startSession([question])} variant="quiet" size="sm">复习 →</Button></div>)}</div></section>}
        </>
      ))}

      {view === 'report' && (isZh ? <ZhReportView {...zhViewProps} /> : (
        <>
          <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)] sm:flex-row sm:items-end sm:justify-between md:p-6">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-600">Error category report</p>
              <h2 className="mt-1 text-2xl font-bold tracking-[-0.03em] text-slate-950">错题分类报告</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">当前{dimensionLabel(groupDimension)}汇总{chosen ? `「${labels[chosen]}」` : '全部学科'}的错题；分类方式随时可调，列表与报告同步更新。</p>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3" data-testid="wrong-group-dimension">
                <span className="text-xs font-semibold text-slate-500">分类方式</span>
                {GROUP_DIMENSIONS.map(item => <button key={item.value} type="button" aria-pressed={groupDimension === item.value} onClick={() => changeGroupDimension(item.value)} className={clsx('rounded-lg px-3 py-1.5 text-xs font-medium transition', groupDimension === item.value ? 'bg-[#245476] text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200')}>{item.label}</button>)}
              </div>
            </div>
            <Link to={chosen ? `/practice?subject=${chosen}` : '/practice'} className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">去练习新题 →</Link>
          </section>

          {wrongQuestions.length === 0 ? (
            <section className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-[var(--shadow-card)]">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-xl text-blue-600">↗</div>
              <h3 className="mt-4 font-semibold text-slate-900">还没有可分析的错题</h3>
              <p className="mt-1 text-sm leading-6 text-slate-400">在随机练习或讲课中答错的题会自动进入错题本，之后这里会按知识点生成分类报告。</p>
              <Link to={chosen ? `/practice?subject=${chosen}` : '/practice'} className="mt-5 inline-flex h-10 items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700">去练习 →</Link>
            </section>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  ['错题总数', wrongQuestions.length, '当前范围内的错题', 'bg-blue-50 text-blue-600'],
                  ['累计错误', reportWrongTotal, '历史错误次数之和', 'bg-rose-50 text-rose-600'],
                  ['薄弱题', reportWeakTotal, '掌握度低于 55%', 'bg-amber-50 text-amber-700'],
                  ['平均掌握度', `${reportMastery}%`, `其中 ${reportDueTotal} 题已到期待复习`, 'bg-emerald-50 text-emerald-700'],
                ].map(([label, value, note, tone]) => (
                  <section key={label} className={clsx('rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)]', isZh && 'zh-wb-stat')}>
                    <span className={clsx('inline-flex rounded-lg px-2.5 py-1 text-[11px] font-semibold', tone)}>{label}</span>
                    <strong className="mt-4 block text-3xl tracking-[-0.04em] text-slate-950">{value}</strong>
                    <p className="mt-1 text-xs text-slate-400">{note}</p>
                  </section>
                ))}
              </div>

              <section>
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-950">优先补漏类别</h3>
                    <p className="mt-1 text-xs text-slate-400">按薄弱题数、累计错误和平均掌握度排序；单轮最多复习 20 题。</p>
                  </div>
                  <span className="text-xs text-slate-400">共 {reportCategories.length} 个类别</span>
                </div>
                <div className="mt-4 grid gap-4 lg:grid-cols-3">
                  {reportCategories.slice(0, 3).map((category, index) => (
                    <article key={`${category.subject}-${category.label}`} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">优先 {String(index + 1).padStart(2, '0')}</span>
                            <SubjectMark subject={category.subject} />
                            <span className="text-xs text-slate-400">{labels[category.subject]}</span>
                          </div>
                          <h4 className="mt-3 text-base font-semibold leading-6 text-slate-950">{category.label}</h4>
                          <p className="mt-1 text-xs text-slate-400">{category.questions.length} 道错题 · 累计错误 {category.wrongTotal} 次</p>
                        </div>
                        <strong className={clsx('shrink-0 text-2xl tabular-nums', category.mastery < 55 ? 'text-rose-600' : category.mastery < 80 ? 'text-amber-600' : 'text-emerald-600')}>{category.mastery}%</strong>
                      </div>
                      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className={clsx('h-full rounded-full', category.mastery < 55 ? 'bg-rose-500' : category.mastery < 80 ? 'bg-amber-500' : 'bg-emerald-500')} style={{ width: `${category.mastery}%` }} />
                      </div>
                      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-slate-50 px-2 py-2"><dt className="text-[11px] text-slate-400">错题</dt><dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">{category.questions.length}</dd></div>
                        <div className="rounded-lg bg-slate-50 px-2 py-2"><dt className="text-[11px] text-slate-400">薄弱</dt><dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">{category.weakCount}</dd></div>
                        <div className="rounded-lg bg-slate-50 px-2 py-2"><dt className="text-[11px] text-slate-400">已到期</dt><dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">{category.dueCount}</dd></div>
                      </dl>
                      <p className="mt-3 flex-1 text-xs leading-5 text-slate-400">{category.weakCount ? `其中 ${category.weakCount} 道薄弱题，建议先复习这一类。` : '暂无掌握度低于 55% 的题，可安排巩固。'}</p>
                      <Button onClick={() => startSession(category.questions)} variant="secondary" size="sm" className="mt-4 w-full">复习这一类</Button>
                    </article>
                  ))}
                </div>
              </section>

              {reportSubjects.map((subject) => {
                const subjectCategories = reportCategories.filter((category) => category.subject === subject)
                const subjectQuestions = wrongQuestions.filter((question) => question.subject === subject)
                const subjectMastery = subjectQuestions.length ? Math.round(subjectQuestions.reduce((sum, question) => sum + getMasteryScore(question), 0) / subjectQuestions.length) : 0
                return (
                  <section key={subject} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-card)]">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 md:px-6">
                      <div className="flex items-center gap-3">
                        <SubjectMark subject={subject} />
                        <div>
                          <h3 className="font-semibold text-slate-950">{labels[subject]} · 错题类别</h3>
                          <p className="mt-0.5 text-xs text-slate-400">{subjectCategories.length} 个类别 · {subjectQuestions.length} 道错题 · 平均掌握度 {subjectMastery}%</p>
                        </div>
                      </div>
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-500">按优先级排序</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {subjectCategories.map((category) => (
                        <div key={category.label} className="grid gap-4 px-5 py-5 md:px-6 lg:grid-cols-[minmax(0,1fr)_230px_auto] lg:items-center">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="font-semibold leading-6 text-slate-900">{category.label}</h4>
                              {category.weakCount > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-600">薄弱 {category.weakCount} 题</span>}
                              {category.dueCount > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">到期 {category.dueCount} 题</span>}
                            </div>
                            <p className="mt-1 text-xs leading-5 text-slate-400">{category.questions.length} 道错题 · 累计错误 {category.wrongTotal} 次</p>
                          </div>
                          <div>
                            <div className="mb-1 flex items-center justify-between gap-3 text-[11px]"><span className="text-slate-400">平均掌握度</span><strong className="tabular-nums text-slate-600">{category.mastery}%</strong></div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                              <div className={clsx('h-full rounded-full', category.mastery < 55 ? 'bg-rose-500' : category.mastery < 80 ? 'bg-amber-500' : 'bg-emerald-500')} style={{ width: `${category.mastery}%` }} />
                            </div>
                          </div>
                          <Button onClick={() => startSession(category.questions)} variant="secondary" size="sm">复习这一类</Button>
                        </div>
                      ))}
                    </div>
                  </section>
                )
              })}

              <p className="text-xs leading-5 text-slate-400">报告会随错题和掌握度实时更新；「复习这一类」会从该类别中抽取最多 20 道题开始查漏复习。</p>
            </>
          )}
        </>
      ))}
    </Page>
  )
}
