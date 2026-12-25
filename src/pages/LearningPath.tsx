import { useExamEvidence } from '../utils/useExamEvidence'
import { guideLessons, passedReview } from '../utils/studyGuide'
import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { db } from '../db/db'
import type { StudyTask, Subject, TaskType } from '../db/types'
import { Badge, Button, Card, Dialog, Page, PageHeader, SegmentedControl, fieldClass, labelClass } from '../components/ui'
import { SchoolCrest } from '../components/SchoolCrest'
import { useAppStore } from '../store/appStore'
import { pushToast } from '../store/toastStore'
import { daysBetween, lastDays, todayStr, weekdayCN } from '../utils/date'
import { parseVolunteerGoal } from '../utils/volunteerGoal'
import { completeTask, reopenTask } from '../utils/tasks'
import { syncQuiet } from '../utils/sync'
import {
  LEARNING_PATH_NODES,
  PATH_STAGES,
  isMathTrackCategory,
  nodeIndexFromProgress,
  stageIndexFromPlan,
} from '../utils/learningPath'

type PlanFocus = 'balanced' | 'math' | 'english'

interface SuggestedTask {
  key: string
  title: string
  subject: Subject
  type: TaskType
  duration: number
  route: string
  badge: string
  reason: string
}

interface PlanAdjustment {
  at: number
  previousFocus: PlanFocus
  nextFocus: PlanFocus
  previousMinutes: number
  nextMinutes: number
  reason: string
}

const FOCUS_OPTIONS = [
  { value: 'balanced' as const, label: '均衡推进' },
  { value: 'math' as const, label: '高数优先' },
  { value: 'english' as const, label: '英语优先' },
]

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null

const parseFocus = (value?: string): PlanFocus => value === 'math' || value === 'english' ? value : 'balanced'

const parseHistory = (value?: string): PlanAdjustment[] => {
  if (!value) return []
  try {
    const rows = JSON.parse(value) as unknown
    if (!Array.isArray(rows)) return []
    return rows.filter((row): row is PlanAdjustment => {
      if (!row || typeof row !== 'object') return false
      const item = row as Partial<PlanAdjustment>
      return typeof item.at === 'number'
        && (item.previousFocus === 'balanced' || item.previousFocus === 'math' || item.previousFocus === 'english')
        && (item.nextFocus === 'balanced' || item.nextFocus === 'math' || item.nextFocus === 'english')
        && typeof item.previousMinutes === 'number'
        && typeof item.nextMinutes === 'number'
        && typeof item.reason === 'string'
    }).slice(0, 12)
  } catch {
    return []
  }
}

const taskTone = (subject: Subject, type: TaskType) => {
  if (type === 'review') return 'bg-amber-50 text-amber-700'
  return subject === 'math' ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700'
}

export default function LearningPath() {
  const navigate = useNavigate()
  const settings = useAppStore((state) => state.settings)
  const addXp = useAppStore((state) => state.addXp)
  const [activeSubject, setActiveSubject] = useState<Subject>('math')
  const [showReplan, setShowReplan] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [savingPlan, setSavingPlan] = useState(false)
  const [startingToday, setStartingToday] = useState(false)
  const [focusInput, setFocusInput] = useState<PlanFocus>(() => parseFocus(settings.learningPathFocus))
  const [weeklyInput, setWeeklyInput] = useState(() => clamp(Number(settings.learningPathWeeklyMinutes) || 540, 180, 1680))

  const tasks = useLiveQuery(() => db.tasks.toArray(), [], [])
  const sessions = useLiveQuery(() => db.sessions.toArray(), [], [])
  const wrongQuestions = useLiveQuery(() => db.wrongQuestions.toArray(), [], [])
  const scoreRecords = useLiveQuery(() => db.scoreRecords.toArray(), [], [])
  const { examResults, pending, unavailable } = useExamEvidence()
  const lessons = useLiveQuery(() => db.lessonProgress.toArray(), [], [])

  const today = todayStr()
  const goal = useMemo(() => parseVolunteerGoal(settings.volunteerGoalV1), [settings.volunteerGoalV1])
  const category = goal.category
  const examDate = settings.examDate || ''
  const rawDaysLeft = examDate ? daysBetween(today, examDate) : null
  const daysLeft = rawDaysLeft === null ? null : Math.max(0, rawDaysLeft)
  const targetScore = Number(settings.targetScore) || 0
  const focus = parseFocus(settings.learningPathFocus)
  const weeklyMinutes = clamp(Number(settings.learningPathWeeklyMinutes) || 540, 180, 1680)
  const history = useMemo(() => parseHistory(settings.learningPathAdjustmentsV1), [settings.learningPathAdjustmentsV1])

  const scoreEvidence = useMemo(() => {
    const collect = (subject: Subject) => [
      ...scoreRecords.filter((row) => row.subject === subject).map((row) => ({ score: row.score, at: Date.parse(row.date) || row.createdAt })),
      ...examResults.filter((row) => row.subject === subject && row.total > 0).map((row) => ({ score: row.score / row.total * 150, at: row.createdAt })),
    ].sort((a, b) => b.at - a.at).slice(0, 3)
    const math = collect('math')
    const english = collect('english')
    return { math, english, mathAverage: average(math.map((row) => row.score)), englishAverage: average(english.map((row) => row.score)) }
  }, [examResults, scoreRecords])

  const recentTotal = scoreEvidence.mathAverage === null || scoreEvidence.englishAverage === null ? null
    : Math.round(scoreEvidence.mathAverage + scoreEvidence.englishAverage)

  const recent30 = useMemo(() => new Set(lastDays(30)), [])
  const subjectProgress = useMemo(() => {
    const progressFor = (subject: Subject) => {
      const scoreAverage = subject === 'math' ? scoreEvidence.mathAverage : scoreEvidence.englishAverage
      const minutes = sessions.filter((row) => row.subject === subject && recent30.has(row.date)).reduce((sum, row) => sum + row.minutes, 0)
      const completed = tasks.filter((row) => row.subject === subject && row.status === 'done' && recent30.has(row.date)).length
      const subjectWrong = wrongQuestions.filter((row) => row.subject === subject)
      const mastery = average(subjectWrong.map((row) => row.mastery ?? Math.min(100, (row.correctCount / Math.max(1, row.wrongCount + row.correctCount)) * 100)))
      const scorePart = scoreAverage === null ? 0 : scoreAverage / 150 * 55
      const activityPart = Math.min(20, minutes / 24)
      const taskPart = Math.min(10, completed * 1.5)
      const masteryPart = mastery === null ? 0 : mastery / 100 * 15
      return Math.round(clamp(scorePart + activityPart + taskPart + masteryPart, 0, 96))
    }
    return { math: progressFor('math'), english: progressFor('english') }
  }, [recent30, scoreEvidence, sessions, tasks, wrongQuestions])

  const mathNodeIndex = nodeIndexFromProgress('math', subjectProgress.math)
  const englishNodeIndex = nodeIndexFromProgress('english', subjectProgress.english)
  const mathNode = LEARNING_PATH_NODES.math[mathNodeIndex]
  const englishNode = LEARNING_PATH_NODES.english[englishNodeIndex]
  const now = Date.now()
  const dueWrong = wrongQuestions.filter((row) => row.nextReviewAt <= now)
  const dueMath = dueWrong.filter((row) => row.subject === 'math').length
  const dueEnglish = dueWrong.filter((row) => row.subject === 'english').length

  const suggestions = useMemo<SuggestedTask[]>(() => {
    const mathMinutes = focus === 'math' ? 45 : focus === 'english' ? 30 : 35
    const englishMinutes = focus === 'english' ? 40 : focus === 'math' ? 25 : 30
    const mathTask: SuggestedTask = {
      key: `path-${mathNode.id}`,
      title: `${mathNode.title} · 专项训练`,
      subject: 'math',
      type: mathNode.taskType,
      duration: mathMinutes,
      route: mathNode.route,
      badge: '数学',
      reason: `${mathNode.weight} · 当前高数路径节点`,
    }
    const englishTask: SuggestedTask = {
      key: `path-${englishNode.id}`,
      title: `${englishNode.title} · 能力训练`,
      subject: 'english',
      type: englishNode.taskType,
      duration: englishMinutes,
      route: englishNode.route,
      badge: '英语',
      reason: `${englishNode.weight} · 当前英语路径节点`,
    }
    const reviewSubject: Subject = dueMath >= dueEnglish ? 'math' : 'english'
    const fallbackSubject: Subject = subjectProgress.math <= subjectProgress.english ? 'math' : 'english'
    const third: SuggestedTask = dueWrong.length
      ? {
          key: `path-review-${reviewSubject}`,
          title: `复测 ${Math.min(10, dueWrong.length)} 道到期错题`,
          subject: reviewSubject,
          type: 'review',
          duration: Math.min(30, Math.max(15, dueWrong.length * 3)),
          route: '/wrongbook',
          badge: '复习',
          reason: `${dueWrong.length} 道错题已到复习时间`,
        }
      : fallbackSubject === 'math'
        ? {
            key: 'path-math-warmup',
            title: '高数 10 题混合小测',
            subject: 'math',
            type: 'math',
            duration: 20,
            route: '/practice?subject=math&types=math-choice,math-fill,math-calculation&count=10',
            badge: '测验',
            reason: '用短测补足当前高数证据',
          }
        : {
            key: 'path-english-dictation',
            title: '英语核心词汇默写',
            subject: 'english',
            type: 'vocab',
            duration: 20,
            route: '/dictation',
            badge: '默写',
            reason: '用短测补足当前英语证据',
          }
    return focus === 'english' ? [englishTask, mathTask, third] : [mathTask, englishTask, third]
  }, [dueEnglish, dueMath, dueWrong.length, englishNode, focus, mathNode, subjectProgress])

  const todayTasks = tasks.filter((task) => task.date === today)
  const linkedTask = (suggestion: SuggestedTask) => todayTasks.find(task => task.title === suggestion.title && task.subject === suggestion.subject && task.type === suggestion.type)

  const orientationReady = Boolean(category && settings.targetSchool && targetScore && examDate)
  const stageIndex = stageIndexFromPlan({ daysLeft, orientationReady })
  const risk = recentTotal === null || !targetScore
    ? { label: !targetScore ? '未设目标分' : '待补两科成绩', tone: 'border-slate-600 bg-slate-800 text-slate-300' }
    : recentTotal >= targetScore
      ? { label: '近期均分达到目标', tone: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300' }
      : { label: `均分距目标 ${targetScore - recentTotal} 分`, tone: 'border-amber-400/50 bg-amber-400/10 text-amber-300' }
  const nodes = LEARNING_PATH_NODES[activeSubject]
  const recommended = activeSubject === 'math' ? mathNodeIndex : englishNodeIndex
  const units = guideLessons.filter(lesson => lesson.subject === activeSubject)
  const progressFor = (id: string) => lessons.find(row => row.lessonId === id && row.subject === activeSubject)
  const passed = units.filter(unit => passedReview(progressFor(unit.id))).length

  const weekDates = useMemo(() => lastDays(7), [])
  const weeklyData = weekDates.map((date) => ({
    date,
    minutes: sessions.filter((session) => session.date === date).reduce((sum, session) => sum + session.minutes, 0),
  }))
  const actualWeeklyMinutes = weeklyData.reduce((sum, day) => sum + day.minutes, 0)
  const maxDailyMinutes = Math.max(60, ...weeklyData.map((day) => day.minutes))
  const completedThisWeek = tasks.filter((task) => weekDates.includes(task.date) && task.status === 'done').length
  const riskNodeCount = Number(dueMath > 0) + Number(dueEnglish > 0)

  const whyItems = [
    { icon: '◎', text: `${mathNode.title}属于${mathNode.weight}，并影响后续节点`, tone: 'text-blue-600' },
    { icon: '↗', text: subjectProgress.math <= subjectProgress.english ? '当前高数证据较弱，今天优先补高数' : '当前英语证据较弱，今天保持英语投入', tone: 'text-emerald-600' },
    { icon: dueWrong.length ? '!' : '✓', text: dueWrong.length ? `${dueWrong.length} 道错题今天到期` : '当前没有逾期错题，安排短测校准进度', tone: dueWrong.length ? 'text-amber-600' : 'text-slate-500' },
  ]

  const ensureTask = async (suggestion: SuggestedTask) => db.transaction('rw', db.tasks, async () => {
    const existing = await db.tasks.where('date').equals(today).filter(task => task.title === suggestion.title && task.subject === suggestion.subject && task.type === suggestion.type).first()
    if (existing) return existing
    const task: StudyTask = {
      date: today,
      subject: suggestion.subject,
      title: suggestion.title,
      type: suggestion.type,
      duration: suggestion.duration,
      status: 'todo',
      createdAt: Date.now(),
    }
    const id = await db.tasks.add(task)
    return { ...task, id }
  })

  const startToday = async () => {
    if (startingToday) return
    setStartingToday(true)
    try {
      const rows = await db.transaction('rw', db.tasks, () => Promise.all(suggestions.map(ensureTask)))
      syncQuiet()
      const firstPendingIndex = rows.findIndex((task) => task.status === 'todo')
      const targetIndex = firstPendingIndex >= 0 ? firstPendingIndex : 0
      pushToast({ icon: '✓', title: '今日路径已写入计划', desc: '完成后回到这里查看下一步。' })
      navigate(suggestions[targetIndex].route)
    } catch {
      pushToast({ icon: '!', title: '未能添加今日计划', desc: '请检查可用空间后重试。' })
    } finally {
      setStartingToday(false)
    }
  }

  const toggleSuggestedTask = async (suggestion: SuggestedTask) => {
    const task = linkedTask(suggestion) || await ensureTask(suggestion)
    if (task.status === 'done') await reopenTask(task)
    else await completeTask(task, addXp)
  }

  const openReplan = () => {
    setFocusInput(focus)
    setWeeklyInput(weeklyMinutes)
    setShowReplan(true)
  }

  const saveReplan = async () => {
    const nextMinutes = clamp(Number(weeklyInput) || weeklyMinutes, 180, 1680)
    const adjustment: PlanAdjustment = {
      at: Date.now(),
      previousFocus: focus,
      nextFocus: focusInput,
      previousMinutes: weeklyMinutes,
      nextMinutes,
      reason: focus === focusInput && weeklyMinutes === nextMinutes ? '重新确认当前学习负载' : '用户调整学习重心或每周时间',
    }
    setSavingPlan(true)
    try {
      await db.transaction('rw', db.settings, async () => {
        const previous = parseHistory((await db.settings.get('learningPathAdjustmentsV1'))?.value)
        await db.settings.bulkPut([
          { key: 'learningPathFocus', value: focusInput },
          { key: 'learningPathWeeklyMinutes', value: String(nextMinutes) },
          { key: 'learningPathLastPlannedAt', value: String(adjustment.at) },
          { key: 'learningPathAdjustmentsV1', value: JSON.stringify([adjustment, ...previous].slice(0, 12)) },
        ])
      })
      await useAppStore.getState().load()
      setShowReplan(false)
      syncQuiet()
      pushToast({ icon: '🧭', title: '路径已重新计算', desc: '已保留本次调整记录，今日任务不会被静默删除。' })
    } catch {
      pushToast({ icon: '!', title: '未能保存规划', desc: '请检查存储状态后重试。' })
    } finally { setSavingPlan(false) }
  }

  if (!category) {
    return <Page width="wide" className="space-y-6">
      <PageHeader eyebrow="MATH + ENGLISH ROADMAP" title="升本路径" description="先确认专科专业和招考类别，系统才能生成正确的高等数学 + 英语路线。" />
      <Card className="overflow-hidden" padding="none">
        <div className="grid gap-8 p-8 lg:grid-cols-[1fr_360px] lg:p-10">
          <div><div className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">STEP 01 · TARGET</div><h2 className="mt-3 text-2xl font-bold text-slate-950">先确定你属于哪个招考类别</h2><p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">学习路径只服务理工类、经管类、农学类、医学类四个数学轨道类别。系统会依据 2026 官方专业对照表核对你的专科专业，避免选错考试科目。</p><div className="mt-6 flex flex-wrap gap-3"><Link to="/volunteer-goal" className="inline-flex h-11 items-center rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700">前往设置志愿目标 →</Link><Link to="/lessons" className="inline-flex h-11 items-center rounded-lg border border-slate-300 px-5 text-sm font-medium text-slate-700 hover:bg-slate-50">先看看入门讲课 →</Link></div></div>
          <div className="rounded-2xl bg-slate-950 p-6 text-white"><div className="text-xs font-semibold uppercase tracking-[0.12em] text-blue-300">建路前需要</div><div className="mt-5 space-y-4 text-sm"><div className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-blue-500 text-xs font-bold">1</span>专科专业与招考类别</div><div className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-xs font-bold">2</span>目标院校、专业和分数</div><div className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-xs font-bold">3</span>考试日期与当前成绩</div></div></div>
        </div>
      </Card>
    </Page>
  }

  if (!isMathTrackCategory(category)) {
    return <Page width="wide" className="space-y-6">
      <PageHeader eyebrow="MATH + ENGLISH ROADMAP" title="升本路径" description="当前版本只提供浙江专升本高等数学 + 英语学习路径。" />
      <Card variant="danger">
        <div className="py-8 text-center"><div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-amber-100 text-xl font-bold text-amber-700">!</div><h2 className="mt-5 text-xl font-bold text-slate-950">“{category}”不在当前服务范围</h2><p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-slate-500">当前版本只支持理工类、经管类、农学类、医学类，不会为大学语文轨道生成错误计划。你可以返回志愿目标重新核对类别。</p><Link to="/volunteer-goal" className="mt-6 inline-flex h-10 items-center rounded-lg bg-slate-950 px-5 text-sm font-medium text-white hover:bg-slate-800">返回志愿目标</Link></div>
      </Card>
    </Page>
  }

  return <Page width="wide" className="space-y-5">
    <PageHeader eyebrow="MATH + ENGLISH ROADMAP" title="升本路径" description="把目标分拆成今天真正能完成的任务" actions={<Link to="/lessons" className="inline-flex h-10 items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700">开始跟课学习 →</Link>} />

    <section className="overflow-hidden rounded-2xl bg-slate-950 text-white shadow-[0_16px_40px_rgb(15_23_42/0.12)]">
      <div className="grid gap-0 2xl:grid-cols-[minmax(0,1fr)_auto]">
        <div className="flex min-w-0 items-center gap-4 px-6 py-6 lg:px-7">
          <SchoolCrest school={settings.targetSchool} />
          <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-lg font-bold">{category} · 高等数学 + 英语</span>{settings.targetSchool && <Badge color="bg-white/10 text-blue-200">2026 目标</Badge>}</div><div className="mt-1 break-words text-sm leading-6 text-slate-400">{settings.targetSchool || '还未设置目标院校'}{settings.targetMajor ? ` · ${settings.targetMajor}` : ''}</div></div>
          <div className="ml-auto hidden items-center divide-x divide-white/10 lg:flex">
            <div className="px-6"><div className="text-xs text-slate-500">距离考试</div><div className="mt-1 text-2xl font-bold tabular-nums">{daysLeft ?? '--'}<span className="ml-1 text-xs font-normal text-slate-500">天</span></div></div>
            <div className="px-6"><div className="text-xs text-slate-500">目标</div><div className="mt-1 text-2xl font-bold tabular-nums">{targetScore || '--'}</div></div>
            <div className="px-6"><div className="text-xs text-slate-500">两科均分和</div><div className="mt-1 text-2xl font-bold tabular-nums">{recentTotal ?? '--'}</div></div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 px-6 py-4 2xl:border-l 2xl:border-t-0">
          <span className={clsx('rounded-lg border px-3 py-2 text-xs font-semibold', risk.tone)}>{risk.label}</span>
          <button type="button" onClick={() => setShowHistory(true)} className="h-9 rounded-lg border border-white/20 px-3 text-xs font-medium text-slate-200 hover:bg-white/10">查看依据</button>
          <button type="button" onClick={openReplan} className="h-9 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-500">重新规划</button>
        </div>
      </div>
      <div className="grid grid-cols-3 border-t border-white/10 px-6 py-4 text-center lg:hidden"><div><div className="text-xs text-slate-500">剩余</div><div className="mt-1 font-bold">{daysLeft ?? '--'} 天</div></div><div><div className="text-xs text-slate-500">目标</div><div className="mt-1 font-bold">{targetScore || '--'}</div></div><div><div className="text-xs text-slate-500">两科均分和</div><div className="mt-1 font-bold">{recentTotal ?? '--'}</div></div></div>
    </section>

    {!orientationReady && <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"><div><strong>定位信息还不完整。</strong><span className="ml-1 text-amber-700">设置目标和考试日期后，可查看建议阶段与分数差距。</span></div><div className="flex shrink-0 gap-2"><Link to="/volunteer-goal" className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-medium">志愿目标</Link><Link to="/settings#exam-date" className="rounded-lg bg-amber-700 px-3 py-2 text-xs font-medium text-white">考试日期</Link></div></div>}

    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <Card className="min-w-0" title="学习路线" action={<span className="text-xs text-slate-400">当前阶段 · {PATH_STAGES[stageIndex].label}</span>} padding="none">
        <div className="px-5 pb-5">
          <div className="grid grid-cols-5 border-b border-slate-100 pb-5 pt-3">
            {PATH_STAGES.map((stage, index) => { const completed = index < stageIndex; const active = index === stageIndex; return <div key={stage.id} className="relative text-center"><div className={clsx('relative z-10 mx-auto grid h-7 w-7 place-items-center rounded-full border-2 text-[10px] font-bold', completed ? 'border-emerald-500 bg-emerald-500 text-white' : active ? 'border-blue-600 bg-white text-blue-600 shadow-[0_0_0_4px_rgb(37_99_235/0.10)]' : 'border-slate-300 bg-white text-slate-400')}>{stage.short.slice(1)}</div>{index < PATH_STAGES.length - 1 && <div className={clsx('absolute left-1/2 top-3 h-0.5 w-full', index < stageIndex ? 'bg-emerald-400' : 'bg-slate-200')} />}<div className={clsx('mt-2 text-xs font-medium', active ? 'text-blue-600' : completed ? 'text-emerald-600' : 'text-slate-500')}>{stage.short} {stage.label}</div>{active && <div className="mt-0.5 text-[11px] text-slate-400">建议阶段</div>}</div> })}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2"><SegmentedControl value={activeSubject} onChange={setActiveSubject} options={[{ value: 'math' as const, label: '高等数学' }, { value: 'english' as const, label: '英语' }]} /><span className="text-xs text-slate-400">课程复测通过 {passed}/{units.length}</span></div>

          <div className="mt-4 divide-y divide-slate-100">
            {nodes.map((node, index) => {
              const unit = units.find(item => item.node === node.id)
              const row = unit && progressFor(unit.id)
              return <div key={node.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <div className="min-w-36 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                    <span className="text-xs font-medium tabular-nums text-slate-500">{String(index + 1).padStart(2, '0')}</span>{node.title}
                    {index === recommended && <span className="rounded-md bg-blue-50 px-2 py-1 text-xs text-blue-700">建议起点</span>}
                    {passedReview(row) && <span className="text-xs text-emerald-700">本课复测通过</span>}
                  </div>
                  <p className="mt-1 text-xs leading-5 text-slate-500">{node.description}</p>
                </div>
                <div className="flex items-center gap-1 text-sm font-medium text-blue-700">
                  {unit && <Link className="rounded-lg px-3 py-3 hover:bg-blue-50" to={`/lessons/${unit.id}`}>{passedReview(row) ? '回顾' : row ? '续学' : '讲解'}</Link>}
                  <Link className="rounded-lg bg-blue-50 px-3 py-3 hover:bg-blue-100" to={node.route}>{node.taskType === 'exam' ? '套卷' : node.taskType === 'vocab' ? '查词' : '练习'} →</Link>
                </div>
              </div>
            })}
          </div>
        </div>
      </Card>

      <div className="min-w-0 space-y-5">
        <Card title="今天必须完成" action={<span className="text-xs text-slate-400">最多 3 项</span>} padding="none">
          <div className="space-y-2 px-5 pb-5 pt-2">
            {suggestions.map((suggestion, index) => { const task = linkedTask(suggestion); const done = task?.status === 'done'; return <div key={suggestion.key} className={clsx('group flex items-center gap-3 rounded-xl border p-3 transition', done ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200 bg-white hover:border-blue-300')}><button type="button" onClick={() => void toggleSuggestedTask(suggestion)} aria-label={done ? `重新打开任务：${suggestion.title}` : `完成任务：${suggestion.title}`} className={clsx('grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold transition', done ? 'bg-emerald-500 text-white' : 'bg-blue-600 text-white group-hover:bg-blue-700')}>{done ? '✓' : String(index + 1).padStart(2, '0')}</button><Link to={suggestion.route} className="min-w-0 flex-1"><span className={clsx('block truncate text-sm font-medium', done ? 'text-slate-400 line-through' : 'text-slate-800')}>{suggestion.title}</span><span className="mt-1 block text-[11px] text-slate-400">预计 {suggestion.duration} 分钟 · {suggestion.reason}</span></Link><Badge color={taskTone(suggestion.subject, suggestion.type)}>{suggestion.badge}</Badge></div> })}
            <button type="button" onClick={() => void startToday()} disabled={startingToday} className="mt-3 h-11 w-full rounded-lg bg-blue-600 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60">{startingToday ? '正在准备今日任务…' : '开始今天'}</button>
          </div>
        </Card>

        <Card title="为什么这样安排">
          <div className="space-y-3 pt-1">{whyItems.map((item) => <div key={item.text} className="flex items-start gap-3"><span className={clsx('mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-slate-50 text-xs font-bold', item.tone)}>{item.icon}</span><span className="text-xs leading-6 text-slate-600">{item.text}</span></div>)}</div>
          <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] leading-5 text-slate-400">首版使用可解释规则，根据目标、剩余时间、成绩、任务、学习时长和错题到期情况生成，不使用黑箱录取概率。</div>
        </Card>
      </div>
    </div>

    <Card title="本周复盘" action={<button type="button" onClick={() => setShowHistory(true)} className="text-xs font-medium text-blue-600 hover:text-blue-700">查看计划变更记录 →</button>}>
      <div className="grid gap-6 pt-2 lg:grid-cols-[auto_auto_auto_1fr] lg:items-end">
        <div className="min-w-36 border-r border-slate-200 pr-6"><div className="text-2xl font-bold tabular-nums text-slate-950">{actualWeeklyMinutes}<span className="ml-1 text-xs font-normal text-slate-400">/ {weeklyMinutes} 分钟</span></div><div className="mt-1 text-xs text-slate-400">实际投入 / 每周容量</div></div>
        <div className="min-w-28 border-r border-slate-200 pr-6"><div className="text-2xl font-bold text-emerald-600">{completedThisWeek}</div><div className="mt-1 text-xs text-slate-400">已完成任务</div></div>
        <div className="min-w-32"><div className={clsx('text-2xl font-bold', riskNodeCount ? 'text-amber-600' : 'text-slate-400')}>{riskNodeCount}</div><div className="mt-1 text-xs text-slate-400">遗忘风险科目</div></div>
        <div className="grid h-28 grid-cols-7 items-end gap-2 border-l border-slate-100 pl-6">{weeklyData.map((day) => <div key={day.date} className="flex h-full flex-col items-center justify-end gap-2"><div className="text-[10px] text-slate-400">{day.minutes || ''}</div><div className="w-full max-w-8 rounded-t bg-blue-500" style={{ height: `${Math.max(day.minutes ? 10 : 3, day.minutes / maxDailyMinutes * 72)}px` }} /><div className={clsx('text-[10px]', day.date === today ? 'font-semibold text-blue-600' : 'text-slate-400')}>周{weekdayCN(day.date)}</div></div>)}</div>
      </div>
    </Card>

    {showReplan && <Dialog title="重新规划学习路径" description="调整每周容量和科目重心。现有手动任务与已完成记录不会被删除。" onClose={() => setShowReplan(false)} footer={<><Button variant="secondary" onClick={() => setShowReplan(false)}>取消</Button><Button onClick={() => void saveReplan()} disabled={savingPlan}>{savingPlan ? '保存中…' : '确认重新规划'}</Button></>}>
      <div className="space-y-5"><div><div className={labelClass}>学习重心</div><SegmentedControl value={focusInput} onChange={setFocusInput} options={FOCUS_OPTIONS} /></div><div><label htmlFor="path-weekly-minutes" className={labelClass}>每周可用时间（分钟）</label><input id="path-weekly-minutes" type="number" min={180} max={1680} step={30} value={weeklyInput} onChange={(event) => setWeeklyInput(Number(event.target.value))} className={fieldClass} /><p className="mt-1.5 text-xs leading-5 text-slate-400">建议按真实可用时间填写。系统会保留缓冲，不把遗漏任务全部堆到第二天。</p></div><div className="rounded-xl bg-slate-50 p-4 text-xs leading-6 text-slate-600"><strong className="text-slate-800">本次预览：</strong>每周容量 {weeklyMinutes} → {clamp(Number(weeklyInput) || weeklyMinutes, 180, 1680)} 分钟；重心 {FOCUS_OPTIONS.find((item) => item.value === focus)?.label} → {FOCUS_OPTIONS.find((item) => item.value === focusInput)?.label}。</div></div>
    </Dialog>}

    {showHistory && <Dialog title="依据与计划变更" description="两科各取最近三次有效成绩，按每科 150 分折算。" onClose={() => setShowHistory(false)} footer={<Button onClick={() => setShowHistory(false)}>关闭</Button>}>
      <div className="space-y-5"><div className="rounded-xl border border-slate-200 p-4"><div className="text-sm font-semibold text-slate-900">当前成绩依据</div><div className="mt-3 grid grid-cols-2 gap-3"><div className="rounded-lg bg-blue-50 p-3"><div className="text-xs text-blue-600">高等数学</div><div className="mt-1 text-lg font-bold text-blue-900">{scoreEvidence.mathAverage === null ? '--' : Math.round(scoreEvidence.mathAverage)}<span className="ml-1 text-xs font-normal">/150</span></div><div className="text-[10px] text-blue-500">最近 {scoreEvidence.math.length} 条</div></div><div className="rounded-lg bg-emerald-50 p-3"><div className="text-xs text-emerald-600">英语</div><div className="mt-1 text-lg font-bold text-emerald-900">{scoreEvidence.englishAverage === null ? '--' : Math.round(scoreEvidence.englishAverage)}<span className="ml-1 text-xs font-normal">/150</span></div><div className="text-[10px] text-emerald-500">最近 {scoreEvidence.english.length} 条</div></div></div><p className="mt-3 text-xs leading-5 text-slate-500">包含手动录入、自主核分与已完成的服务器阅卷。{pending > 0 && `另有 ${pending} 份待阅卷。`}{unavailable && '服务器成绩暂不可用。'}</p></div><div><div className="mb-2 text-sm font-semibold text-slate-900">计划变更记录</div>{history.length ? <div className="max-h-64 space-y-2 overflow-y-auto">{history.map((item) => <div key={item.at} className="rounded-lg border border-slate-200 p-3 text-xs text-slate-600"><div className="flex justify-between gap-3"><span className="font-medium text-slate-800">{item.reason}</span><span className="shrink-0 text-slate-400">{new Date(item.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></div><div className="mt-1">每周 {item.previousMinutes} → {item.nextMinutes} 分钟 · {FOCUS_OPTIONS.find((option) => option.value === item.previousFocus)?.label} → {FOCUS_OPTIONS.find((option) => option.value === item.nextFocus)?.label}</div></div>)}</div> : <div className="rounded-lg bg-slate-50 px-4 py-6 text-center text-xs text-slate-400">还没有重新规划记录</div>}</div></div>
    </Dialog>}
  </Page>
}
