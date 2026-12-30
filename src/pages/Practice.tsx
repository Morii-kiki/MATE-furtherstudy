import { mathTopics } from '../utils/practiceTopics'
import { LEARNING_PATH_NODES } from '../utils/learningPath'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { db } from '../db/db'
import type { Course, PracticeSessionState, PracticeSource, PracticeType, Question } from '../db/types'
import {
  ALL_QUESTIONS,
  PRACTICE_TYPES,
  SOURCE_META,
  loadPublishedQuestionBank,
  type PublishedQuestionBank,
} from '../data/questions'
import {
  LESSON_SOURCE_LABEL,
  buildPracticeSet,
  lessonModules,
  lessonPracticePool,
  lessonPracticeType,
  practiceSetPoolSize,
  practiceSetTypeAvailability,
} from '../data/lessonPracticeQuestions'
import { LESSON_UNITS } from '../data/lessonUnits'
import { XP } from '../utils/xp'
import { initXp } from '../store/appStore'
import { Badge, Button, Card, Page, PageHeader, ProgressBar, SegmentedControl, textareaClass } from '../components/ui'
import { addToWrongBook, recordWrongAnswer } from '../utils/wrongbook'
import { pushToast } from '../store/toastStore'
import { unlockAchievement } from '../utils/achievements'
import { syncQuiet } from '../utils/sync'
import { todayStr } from '../utils/date'
import QuestionReportButton from '../components/QuestionReportButton'

type UsableSource = PracticeSource
type Phase = PracticeSessionState['phase']
const SESSION_ID = 'current'

const TYPE_COLORS: Record<string, string> = {
  blue: 'border-blue-200 bg-blue-50 text-blue-700',
  cyan: 'border-cyan-200 bg-cyan-50 text-cyan-700',
  violet: 'border-violet-200 bg-violet-50 text-violet-700',
  indigo: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  amber: 'border-amber-200 bg-amber-50 text-amber-700',
  orange: 'border-orange-200 bg-orange-50 text-orange-700',
  rose: 'border-rose-200 bg-rose-50 text-rose-700',
}

const DEFAULT_TYPES: Record<Course, PracticeType[]> = {
  english: ['english-reading-choice', 'english-cloze'],
  math: ['math-choice'],
  chinese: ['chinese-choice', 'chinese-fill'],
}

const DEFAULT_SOURCES: Record<Course, UsableSource[]> = {
  english: ['historical', 'simulation'],
  math: ['lesson'],
  chinese: ['simulation'],
}

const SUBJECT_COPY: Record<Course, { label: string; subtitle: string; mark: string }> = {
  english: { label: '英语', subtitle: '8 类官方题型', mark: 'EN' },
  math: { label: '高等数学', subtitle: '按讲课内容出题', mark: 'MATH' },
  chinese: { label: '大学语文', subtitle: '4 类官方题型', mark: 'CN' },
}

const SOURCE_ORDER: UsableSource[] = ['lesson', 'historical', 'simulation', 'third-party']

const sourceLabel = (source: UsableSource) => source === 'lesson' ? LESSON_SOURCE_LABEL.label : SOURCE_META[source].label
const defaultSourcesFor = (subject: Course): UsableSource[] => subject === 'math'
  ? ['lesson', 'historical', 'simulation', 'third-party']
  : subject === 'chinese' ? ['simulation'] : ['historical', 'simulation']

const estimateMinutes = (questions: Question[]) => Math.max(1, Math.round(questions.reduce((sum, question) => sum + (question.estimatedMinutes || 1.5), 0)))
const formatQuestionAnswer = (question: Question, value?: string) => {
  if (!value) return '未作答'
  if (question.type === 'single' && /^[A-Z]$/.test(value)) {
    const index = value.charCodeAt(0) - 65
    return `${value}. ${question.options?.[index] ?? ''}`.trim()
  }
  return value
}
const SUBMITTED_ANSWER = '__submitted__'
const isGradedPracticeAnswer = (question: Question, value?: string) => question.type === 'single'
  || value === '__self_correct__'
  || value === '__self_wrong__'

export default function Practice() {
  const [searchParams, setSearchParams] = useSearchParams()
  const routePreset = searchParams.toString()
  const [bankReady, setBankReady] = useState(false)
  const [questionBank, setQuestionBank] = useState<PublishedQuestionBank>({ questions: ALL_QUESTIONS, release: null, source: 'fallback' })
  const [subject, setSubject] = useState<Course>('english')
  const [selectedTypes, setSelectedTypes] = useState<PracticeType[]>(DEFAULT_TYPES.english)
  const [selectedSources, setSelectedSources] = useState<UsableSource[]>(() => defaultSourcesFor('english'))
  const [moduleCode, setModuleCode] = useState('')
  const [lessonId, setLessonId] = useState('')
  const [count, setCount] = useState(10)
  const [phase, setPhase] = useState<Phase>('setup')
  const [questions, setQuestions] = useState<Question[]>([])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const [current, setCurrent] = useState(0)
  const [xpGained, setXpGained] = useState(0)
  const [addedSet, setAddedSet] = useState<Set<string>>(new Set())
  const [finishing, setFinishing] = useState(false)
  const [reviewSaving, setReviewSaving] = useState<string | null>(null)
  // 已实时写入错题本的题目，结算时不再重复记录。
  const recordedMistakes = useRef<Set<string>>(new Set())
  const [hydrated, setHydrated] = useState(false)
  const initialRoute = useRef(routePreset)
  const appliedRoute = useRef<string | null>(null)

  const topic = subject === 'math' ? LEARNING_PATH_NODES.math.find(node => node.id === searchParams.get('topic') && mathTopics[node.id]) : undefined
  const pool = useMemo(() => topic ? questionBank.questions.filter(q => mathTopics[topic.id].has(q.id)) : questionBank.questions, [questionBank.questions, topic])
  const subjectTypes = useMemo(() => PRACTICE_TYPES.filter((item) => item.subject === subject), [subject])
  const scope = useMemo(() => ({ subject, types: selectedTypes, sources: selectedSources, moduleCode, lessonId }), [subject, selectedTypes, selectedSources, moduleCode, lessonId])
  const poolSize = useMemo(() => practiceSetPoolSize(scope, pool), [scope, pool])
  const trueCount = useMemo(() => pool.filter((question) => question.subject === subject && question.source === 'historical' && !question.lessonId).length, [pool, subject])
  const subjectTotal = useMemo(() => pool.filter((question) => question.subject === subject).length, [pool, subject])
  const lessonCount = useMemo(() => lessonPracticePool({ subject, moduleCode, lessonId, types: selectedTypes }).length, [subject, moduleCode, lessonId, selectedTypes])
  const availableModules = useMemo(() => lessonModules(subject), [subject])
  const availableLessons = useMemo(() => LESSON_UNITS.filter((unit) => unit.subject === subject), [subject])

  const selectedMeta = selectedTypes.map((type) => PRACTICE_TYPES.find((item) => item.id === type)).filter(Boolean)
  const minutesPerQuestion = selectedSources.length === 1 && selectedSources[0] === 'lesson'
    ? 1.5
    : selectedMeta.reduce((sum, item) => sum + ((item?.officialPoints || 0) / Math.max(1, item?.officialCount || 1)), 0) / Math.max(1, selectedMeta.length) * 0.65
  const estimated = Math.max(1, Math.round(Math.min(count, poolSize) * minutesPerQuestion))

  const applyRoutePreset = (preset: string) => {
    const params = new URLSearchParams(preset)
    const nextSubject: Course = params.get('subject') === 'math' ? 'math' : params.get('subject') === 'chinese' ? 'chinese' : 'english'
    const requestedTypes = (params.get('types') || '').split(',').filter((type): type is PracticeType => PRACTICE_TYPES.some((item) => item.id === type && item.subject === nextSubject))
    const requestedPreset = params.get('preset')
    const hasTopic = nextSubject === 'math' && Object.hasOwn(mathTopics, params.get('topic') || '')
    setSubject(nextSubject)
    setModuleCode('')
    setLessonId('')
    setSelectedSources(hasTopic ? ['historical', 'simulation', 'third-party'] : defaultSourcesFor(nextSubject))
    if (hasTopic) {
      setSelectedTypes(PRACTICE_TYPES.filter(item => item.subject === 'math').map(item => item.id))
      setCount(5)
    } else if (requestedPreset === 'warmup') {
      setSelectedTypes(nextSubject === 'english' ? ['english-cloze', 'english-banked-cloze'] : nextSubject === 'chinese' ? ['chinese-choice', 'chinese-fill'] : ['math-choice'])
      setSelectedSources(nextSubject === 'math' ? ['lesson'] : ['simulation'])
      setCount(5)
    } else if (requestedPreset === 'truth') {
      setSelectedTypes(PRACTICE_TYPES.filter((item) => item.subject === nextSubject).map((item) => item.id))
      setSelectedSources(nextSubject === 'chinese' ? ['simulation'] : ['historical'])
      setCount(10)
    } else if (requestedPreset === 'mixed') {
      setSelectedTypes(nextSubject === 'english'
        ? ['english-reading-choice', 'english-reading-match', 'english-cloze', 'english-short-answer']
        : nextSubject === 'chinese'
          ? ['chinese-choice', 'chinese-fill', 'chinese-reading']
          : ['math-choice', 'math-fill', 'math-calculation'])
      setSelectedSources(nextSubject === 'math' ? ['lesson', 'historical', 'simulation', 'third-party'] : defaultSourcesFor(nextSubject))
      setCount(15)
    } else {
      setSelectedTypes(requestedTypes.length ? requestedTypes : DEFAULT_TYPES[nextSubject])
      const requestedCount = Number(params.get('count'))
      setCount(Number.isFinite(requestedCount) && requestedCount >= 5 && requestedCount <= 30 ? requestedCount : 10)
    }
    setPhase('setup')
    setQuestions([])
    setAnswers({})
    setDrafts({})
    setRevealed(new Set())
    setCurrent(0)
    setXpGained(0)
    setAddedSet(new Set())
  }

  /** 返回默认「随机练习」入口或同一科目的练习页时，保留离开时的现场。 */
  const shouldRestore = (saved: PracticeSessionState, route: string) => {
    const params = new URLSearchParams(route)
    const explicitSubject = params.get('subject')
    if (explicitSubject && explicitSubject !== saved.subject) return false
    if (route === saved.route) return true
    const savedParams = new URLSearchParams(saved.route)
    return !['topic', 'preset', 'types', 'count'].some(key => params.has(key) && params.get(key) !== savedParams.get(key))
  }

  useEffect(() => {
    let active = true
    void Promise.all([loadPublishedQuestionBank(), db.practiceSessions.get(SESSION_ID)]).then(([bank, saved]) => {
      if (!active) return
      setQuestionBank(bank)
      setBankReady(true)
      if (saved && shouldRestore(saved, initialRoute.current)) {
        setSubject(saved.subject)
        setSelectedTypes(saved.selectedTypes?.length ? saved.selectedTypes : DEFAULT_TYPES[saved.subject])
        setSelectedSources(saved.selectedSources?.length ? saved.selectedSources : DEFAULT_SOURCES[saved.subject])
        setModuleCode(saved.moduleCode || '')
        setLessonId(saved.lessonId || '')
        setCount(saved.count || 10)
        setPhase(saved.phase || 'setup')
        setQuestions(saved.questions || [])
        setAnswers(saved.answers || {})
        setDrafts(saved.drafts || {})
        setRevealed(new Set(saved.revealed || []))
        setCurrent(Math.min(Math.max(0, saved.current || 0), Math.max(0, (saved.questions || []).length - 1)))
        setXpGained(saved.xpGained || 0)
        setAddedSet(new Set(saved.addedSet || []))
      } else {
        applyRoutePreset(initialRoute.current)
      }
      appliedRoute.current = initialRoute.current
      setHydrated(true)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!hydrated || appliedRoute.current === routePreset) return
    const params = new URLSearchParams(routePreset)
    const previous = new URLSearchParams(appliedRoute.current || '')
    const returning = (!params.get('subject') || params.get('subject') === subject)
      && !['topic', 'preset', 'types', 'count'].some(key => params.has(key) && params.get(key) !== previous.get(key))
    appliedRoute.current = routePreset
    if (!returning) applyRoutePreset(routePreset)
  }, [hydrated, routePreset, subject])

  // Every answer, draft, reveal and page change is committed immediately so
  // leaving the page never loses the current practice session.
  useEffect(() => {
    if (!hydrated) return
    const state: PracticeSessionState = {
      id: SESSION_ID,
      route: routePreset,
      subject,
      phase,
      selectedTypes,
      selectedSources,
      moduleCode,
      lessonId,
      count,
      questions,
      answers,
      drafts,
      revealed: [...revealed],
      current,
      xpGained,
      addedSet: [...addedSet],
      updatedAt: Date.now(),
    }
    void db.practiceSessions.put(state)
  }, [hydrated, routePreset, subject, phase, selectedTypes, selectedSources, moduleCode, lessonId, count, questions, answers, drafts, revealed, current, xpGained, addedSet])

  useEffect(() => {
    if (!selectedTypes.some((type) => type.startsWith(subject))) setSelectedTypes(DEFAULT_TYPES[subject])
  }, [subject, selectedTypes])


  const toggleType = (type: PracticeType) => {
    setSelectedTypes((currentTypes) => currentTypes.includes(type)
      ? currentTypes.length === 1 ? currentTypes : currentTypes.filter((item) => item !== type)
      : [...currentTypes, type])
  }

  const toggleSource = (source: UsableSource) => {
    setSelectedSources((sources) => {
      const next = sources.includes(source)
        ? sources.length === 1 ? sources : sources.filter((item) => item !== source)
        : [...sources, source]
      if (next.includes('lesson')) {
        const lectureType = lessonPracticeType(subject)
        setSelectedTypes((types) => types.includes(lectureType) ? types : [...types, lectureType])
      }
      return next
    })
  }

  const applyPreset = (preset: 'warmup' | 'truth' | 'mixed') => {
    if (preset === 'warmup') {
      setSelectedTypes(subject === 'english' ? ['english-cloze', 'english-banked-cloze'] : subject === 'chinese' ? ['chinese-choice', 'chinese-fill'] : ['math-choice'])
      setSelectedSources(subject === 'math' ? ['lesson'] : ['simulation'])
      setModuleCode('')
      setLessonId('')
      setCount(5)
    } else if (preset === 'truth') {
      setSelectedTypes(subjectTypes.map((item) => item.id))
      setSelectedSources(subject === 'chinese' ? ['simulation'] : ['historical'])
      setModuleCode('')
      setLessonId('')
      setCount(10)
    } else {
      setSelectedTypes(subject === 'english'
        ? ['english-reading-choice', 'english-reading-match', 'english-cloze', 'english-short-answer']
        : subject === 'chinese' ? ['chinese-choice', 'chinese-fill', 'chinese-reading'] : ['math-choice', 'math-fill', 'math-calculation'])
      setSelectedSources(subject === 'math' ? ['lesson', 'historical', 'simulation', 'third-party'] : defaultSourcesFor(subject))
      setModuleCode('')
      setLessonId('')
      setCount(15)
    }
  }

  const start = () => {
    if (!bankReady) return
    const picked = buildPracticeSet({ ...scope, count }, pool)
    if (!picked.length) {
      pushToast({ icon: '🔎', title: '当前组合没有可用题目', desc: '请增加题型、题目来源或放宽讲课范围。' })
      return
    }
    if (picked.length < count) {
      pushToast({ icon: '📚', title: `已按库存生成 ${picked.length} 题`, desc: '当前筛选范围内没有更多已校验题目。' })
    }
    setQuestions(picked)
    setAnswers({})
    setDrafts({})
    setRevealed(new Set())
    setCurrent(0)
    setXpGained(0)
    setAddedSet(new Set())
    setReviewSaving(null)
    recordedMistakes.current = new Set()
    setPhase('doing')
  }

  const isCorrect = (question: Question) => question.type === 'single'
    ? answers[question.id] === question.answer
    : answers[question.id] === '__self_correct__'

  const isAttempted = (question: Question) => answers[question.id] !== undefined

  // 答错即刻写入错题本，不等整组结算；已记录过的题不会重复累加（数英练习沿用）。
  const recordMistake = async (question: Question, answer?: string) => {
    if (recordedMistakes.current.has(question.id)) return
    recordedMistakes.current.add(question.id)
    try {
      const result = await recordWrongAnswer(question, answer)
      const before = Number((await db.settings.get('wrongTotal'))?.value) || 0
      await db.settings.put({ key: 'wrongTotal', value: String(before + 1) })
      pushToast({ icon: '📕', title: result.added ? '答错了，已实时加入错题本' : '答错了，错题本已更新', desc: question.question.slice(0, 42) })
      syncQuiet()
    } catch {
      recordedMistakes.current.delete(question.id)
      pushToast({ icon: '!', title: '错题本保存失败', desc: '请稍后重试或到错题本手动添加。' })
    }
  }

  const nextUnansweredIndex = (answerMap: Record<string, string>, from: number) => {
    for (let offset = 1; offset < questions.length; offset++) {
      const candidate = (from + offset) % questions.length
      if (answerMap[questions[candidate].id] === undefined) return candidate
    }
    return -1
  }

  const choose = (question: Question, answer: string) => {
    if (answers[question.id] !== undefined && subject !== 'chinese') return
    const nextAnswers = { ...answers, [question.id]: answer }
    setAnswers(nextAnswers)
    if (subject === 'chinese') {
      const next = nextUnansweredIndex(nextAnswers, current)
      if (next >= 0) setCurrent(next)
      else void finish(nextAnswers)
    } else if (question.type === 'single' && answer !== question.answer) {
      void recordMistake(question, answer)
    }
  }

  const revealReference = (question: Question) => {
    setRevealed((currentRevealed) => new Set(currentRevealed).add(question.id))
  }

  const selfRate = (question: Question, correct: boolean) => {
    const nextAnswers = { ...answers, [question.id]: correct ? '__self_correct__' : '__self_wrong__' }
    setAnswers(nextAnswers)
    if (subject === 'chinese') {
      const next = nextUnansweredIndex(nextAnswers, current)
      if (next >= 0) setCurrent(next)
      else void finish(nextAnswers)
    } else if (!correct) {
      void recordMistake(question, drafts[question.id] || '')
    }
  }

  const submitDraft = (question: Question) => {
    if (subject !== 'chinese' || question.type === 'single' || !drafts[question.id]?.trim()) return
    const nextAnswers = { ...answers, [question.id]: SUBMITTED_ANSWER }
    setAnswers(nextAnswers)
    const next = nextUnansweredIndex(nextAnswers, current)
    if (next >= 0) setCurrent(next)
    else void finish(nextAnswers)
  }

  const addWrong = async (question: Question) => {
    if (addedSet.has(question.id)) return
    const added = await addToWrongBook(question)
    setAddedSet((currentSet) => new Set(currentSet).add(question.id))
    pushToast({ icon: '📕', title: added ? '已加入错题本' : '这道题已在错题本中', desc: question.question.slice(0, 42) })
  }

  const finish = async (finalAnswers: Record<string, string> = answers) => {
    if (finishing) return
    const attempted = questions.filter((question) => finalAnswers[question.id] !== undefined)
    if (!attempted.length) { setPhase('setup'); return }
    setFinishing(true)
    try {
      const graded = attempted.filter((question) => isGradedPracticeAnswer(question, finalAnswers[question.id]))
      const answerIsCorrect = (question: Question) => question.type === 'single'
        ? finalAnswers[question.id] === question.answer
        : finalAnswers[question.id] === '__self_correct__'
      const mistakes = graded.filter((question) => !answerIsCorrect(question))
      const pendingMistakes = mistakes.filter(question => !recordedMistakes.current.has(question.id))
      const correct = graded.length - mistakes.length
      const xp = correct * XP.practiceQuestion + (correct === questions.length ? XP.practicePerfect : 0)
      await db.transaction('rw', db.wrongQuestions, db.sessions, db.settings, async () => {
        for (const question of pendingMistakes) await recordWrongAnswer(question, drafts[question.id] || finalAnswers[question.id])
        const increment = async (key: string, value: number) => {
          const before = Number((await db.settings.get(key))?.value) || 0
          await db.settings.put({ key, value: String(before + value) })
        }
        await increment('xp', xp)
        await increment(subject === 'english' ? 'vocabDone' : subject === 'chinese' ? 'chineseDone' : 'mathDone', attempted.length)
        await increment('wrongTotal', pendingMistakes.length)
        await db.sessions.add({ date: todayStr(), subject, minutes: estimateMinutes(attempted), category: 'practice', createdAt: Date.now() })
      })
      setXpGained(xp)
      setPhase('result')
      syncQuiet()
      await initXp()
      if (correct === 0 && attempted.length >= 5) await unlockAchievement('perfect_miss')
    } catch {
      pushToast({ icon: '!', title: '练习记录保存异常', desc: '请核对本组记录，检查本机可用空间。' })
    } finally { setFinishing(false) }
  }

  const rateReviewQuestion = async (question: Question, correct: boolean) => {
    if (subject !== 'chinese' || question.type === 'single' || answers[question.id] !== SUBMITTED_ANSWER || reviewSaving) return
    setReviewSaving(question.id)
    try {
      if (correct) {
        await db.transaction('rw', db.settings, async () => {
          const before = Number((await db.settings.get('xp'))?.value) || 0
          await db.settings.put({ key: 'xp', value: String(before + XP.practiceQuestion) })
        })
        setXpGained((value) => value + XP.practiceQuestion)
        await initXp()
      } else {
        await db.transaction('rw', db.wrongQuestions, db.settings, async () => {
          await recordWrongAnswer(question, drafts[question.id] || '')
          const before = Number((await db.settings.get('wrongTotal'))?.value) || 0
          await db.settings.put({ key: 'wrongTotal', value: String(before + 1) })
        })
      }
      setAnswers((currentAnswers) => ({ ...currentAnswers, [question.id]: correct ? '__self_correct__' : '__self_wrong__' }))
      syncQuiet()
    } catch {
      pushToast({ icon: '!', title: '自评结果保存失败，请重试', desc: '请检查本机存储空间。' })
    } finally {
      setReviewSaving(null)
    }
  }

  if (phase === 'doing') {
    const question = questions[current]
    if (!question) return null
    const typeMeta = PRACTICE_TYPES.find((item) => item.id === question.practiceType)
    const lessonQuestion = Boolean(question.lessonId)
    const sourceMeta = !lessonQuestion && question.source && question.source !== 'generated' ? SOURCE_META[question.source] : undefined
    const chosen = answers[question.id]
    const hasRevealed = revealed.has(question.id)
    const attemptedCount = questions.filter(isAttempted).length
    const progress = ((current + 1) / questions.length) * 100
    const chineseFlow = subject === 'chinese'

    return (
      <Page width="wide" className="space-y-5">
        <div className="overflow-hidden rounded-2xl bg-slate-950 text-white shadow-[0_18px_45px_rgb(15_23_42/0.18)]">
          <div className="flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="grid h-11 w-11 place-items-center rounded-xl bg-white/10 text-xs font-bold tracking-wider">{SUBJECT_COPY[subject].mark}</div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{typeMeta?.label || question.section}</span>
                  {lessonQuestion && <span className="rounded-md bg-blue-500/25 px-2 py-0.5 text-[11px] text-blue-100">跟着学讲课</span>}
                  {sourceMeta && <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-slate-200">{sourceMeta.shortLabel}</span>}
                  {question.sourceYear && <span className="text-xs text-amber-300">{question.sourceYear} · 第 {question.sourceQuestionNo} 题</span>}
                </div>
                <div className="mt-1 text-xs text-slate-400">第 {current + 1} / {questions.length} 题 · 已完成 {attemptedCount} 题</div>
              </div>
            </div>
            {subject === 'chinese'
              ? <span className="text-xs text-slate-400">全部作答后自动查看结果</span>
              : <Button onClick={() => void finish()} disabled={finishing} variant="secondary" size="sm">{finishing ? '正在结算…' : '结束练习'}</Button>}
          </div>
          <div className="h-1 bg-white/10"><div className="h-full bg-blue-500 transition-colors" style={{ width: `${progress}%` }} /></div>
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_286px]">
          <Card className="min-h-[590px]" bodyClassName="pt-6">
            {question.passage && (
              <details className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-slate-50" open>
                <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-700">题目材料</summary>
                <div className="max-h-[310px] overflow-y-auto whitespace-pre-line border-t border-slate-200 px-5 py-4 text-sm leading-7 text-slate-600">{question.passage}</div>
              </details>
            )}

            <div className="flex items-start gap-4">
              <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border text-sm font-bold ${TYPE_COLORS[typeMeta?.color || 'blue']}`}>{current + 1}</div>
              <div className="min-w-0 flex-1" data-question-id={question.id}>
                {question.questionImageUrl ? (
                  <figure className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
                    <img src={question.questionImageUrl} alt={`${question.sourceLabel || '原卷'}第 ${question.sourceQuestionNo || ''} 题`} className="h-auto w-full" loading="eager" />
                    <figcaption className="sr-only">{question.question}</figcaption>
                  </figure>
                ) : <div className="whitespace-pre-line text-[17px] font-medium leading-8 text-slate-900">{question.question}</div>}
                <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-400">
                  <span>{question.points || '—'} 分</span>
                  <span>·</span>
                  <span>{question.difficulty === 'hard' ? '提高' : question.difficulty === 'basic' ? '基础' : '中等'}</span>
                  <span>·</span>
                  <span>{question.sourceLabel}</span>
                  {lessonQuestion && question.moduleCode && <span>· {question.moduleCode}</span>}
                  {lessonQuestion && question.lessonId && <Link to={`/lessons/${question.lessonId}`} className="font-medium text-blue-600 hover:underline">回看讲解 →</Link>}
                </div>
              </div>
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                <button type="button" onClick={() => addWrong(question)} disabled={addedSet.has(question.id)} className={`shrink-0 rounded-lg border px-3 py-2 text-xs transition ${addedSet.has(question.id) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-500 hover:border-amber-300 hover:text-amber-700'}`}>
                  {addedSet.has(question.id) ? '✓ 已收藏' : '加入错题本'}
                </button>
                <QuestionReportButton questionId={question.id} />
              </div>
            </div>

            {question.type === 'single' && (
              <div className="mt-6 space-y-2.5">
                {question.options?.map((option, index) => {
                  const letter = String.fromCharCode(65 + index)
                  const correctOption = letter === question.answer
                  const selectedOption = letter === chosen
                  return (
                    <button
                      type="button"
                      key={`${question.id}-${letter}`}
                      data-option={letter}
                      data-practice-choice={letter}
                      onClick={() => choose(question, letter)}
                      className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left transition ${chosen
                        ? chineseFlow
                          ? selectedOption ? 'border-blue-400 bg-blue-50' : 'border-slate-200 bg-white opacity-70'
                          : correctOption ? 'border-emerald-400 bg-emerald-50' : selectedOption ? 'border-rose-400 bg-rose-50' : 'border-slate-200 bg-white opacity-55'
                        : 'border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50/50'}`}
                    >
                      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${chosen
                        ? chineseFlow
                          ? selectedOption ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                          : correctOption ? 'bg-emerald-500 text-white' : selectedOption ? 'bg-rose-500 text-white' : 'bg-slate-100 text-slate-600'
                        : 'bg-slate-100 text-slate-600'}`}>{letter}</span>
                      <span className="pt-0.5 text-sm leading-6 text-slate-700">{question.questionImageUrl ? `选项 ${letter}` : option}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {question.type !== 'single' && (
              <div className="mt-6 space-y-3">
                <textarea value={drafts[question.id] || ''} onChange={(event) => setDrafts((currentDrafts) => ({ ...currentDrafts, [question.id]: event.target.value }))} rows={question.practiceType === 'english-writing' || question.practiceType === 'chinese-writing' ? 9 : question.practiceType === 'chinese-reading' ? 7 : 5} placeholder={chineseFlow ? '在这里写下你的答案，填写后点击「提交本题」，全部完成后查看答案解析。' : '在这里写下答案或关键步骤。完成后再核对参考答案。'} className={textareaClass} />
                {!hasRevealed ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {chineseFlow && (
                      <Button onClick={() => submitDraft(question)} disabled={!drafts[question.id]?.trim()}>提交本题 →</Button>
                    )}
                    <Button onClick={() => revealReference(question)} variant="secondary">{chineseFlow ? '查看参考答案并自评' : '核对参考答案'}</Button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-amber-700">参考答案 / 评分要点</div>
                    <div className="mt-2 whitespace-pre-line text-sm leading-6 text-amber-950">{question.answer}</div>
                    {question.answerImageUrl && <img src={question.answerImageUrl} alt="原版参考答案与解析" className="mt-3 h-auto w-full rounded-lg border border-amber-200 bg-white" loading="lazy" />}
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-amber-200 pt-3">
                      <span className="mr-1 text-xs text-amber-800">对照后：</span>
                      <Button onClick={() => selfRate(question, true)} variant="success" size="sm">关键点答对</Button>
                      <Button onClick={() => selfRate(question, false)} variant="secondary" size="sm">仍有缺漏</Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {chosen !== undefined && question.type === 'single' && !chineseFlow && (
              <div className={`mt-5 rounded-xl border p-4 text-sm leading-6 ${isCorrect(question) ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-950'}`}>
                <div className="font-semibold">{isCorrect(question) ? '回答正确' : `正确答案：${question.answer}`}</div>
                <div className="mt-1 whitespace-pre-line opacity-90">{question.analysis}</div>
                {question.answerImageUrl && <img src={question.answerImageUrl} alt="原版参考答案与解析" className="mt-3 h-auto w-full rounded-lg border border-current/15 bg-white" loading="lazy" />}
              </div>
            )}
            {question.type !== 'single' && hasRevealed && !chineseFlow && (
              <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700"><span className="font-semibold">解析：</span>{question.analysis}</div>
            )}

            <div className="mt-7 flex items-center justify-between border-t border-slate-100 pt-5">
              <Button onClick={() => setCurrent((index) => Math.max(0, index - 1))} disabled={current === 0} variant="secondary">{chineseFlow ? '← 返回上一题' : '上一题'}</Button>
              {chineseFlow
                ? <span className="max-w-[320px] text-right text-xs leading-5 text-slate-400">选择或点击「提交本题」后自动进入下一题，全部完成后统一查看答案与解析</span>
                : current === questions.length - 1
                  ? <Button onClick={() => void finish()} disabled={finishing}>完成并查看诊断</Button>
                  : <Button onClick={() => setCurrent((index) => Math.min(questions.length - 1, index + 1))}>下一题 →</Button>}
            </div>
          </Card>

          <div className="space-y-4 lg:sticky lg:top-8">
            <Card title="答题导航">
              <div className="grid grid-cols-5 gap-2" data-practice-nav>
                {questions.map((item, index) => {
                  const active = index === current
                  const attempted = isAttempted(item)
                  return <button type="button" key={item.id} onClick={() => setCurrent(index)} className={`h-10 rounded-lg border text-xs font-semibold transition ${active ? 'border-blue-600 bg-blue-600 text-white' : !attempted ? 'border-slate-200 bg-white text-slate-400 hover:border-blue-300' : chineseFlow ? 'border-slate-300 bg-slate-100 text-slate-600' : isCorrect(item) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>{index + 1}</button>
                })}
              </div>
              <div className="mt-4"><ProgressBar value={attemptedCount} max={questions.length} /></div>
              <div className="mt-2 text-xs text-slate-400">完成 {attemptedCount} / {questions.length}</div>
            </Card>
            <Card title="本题身份" variant="subtle">
              <div className="space-y-3 text-xs leading-5 text-slate-600">
                {lessonQuestion && <div><Badge color="bg-blue-100 text-blue-800">跟着学讲课</Badge><p className="mt-1">{LESSON_SOURCE_LABEL.description}</p><p className="mt-1 text-slate-500">对应课程：{question.section}</p>{question.lessonId && <Link to={`/lessons/${question.lessonId}`} className="mt-2 inline-block font-medium text-blue-600">打开对应讲课 →</Link>}</div>}
                {sourceMeta && <div><Badge color={sourceMeta.badge}>{sourceMeta.label}</Badge><p className="mt-1">{sourceMeta.description}</p></div>}
                {!lessonQuestion && question.source === 'historical' && <div className="flex gap-3 border-t border-slate-200 pt-3"><a href={question.sourcePaperUrl} target="_blank" rel="noreferrer" className="font-medium text-blue-600">查看原卷</a><a href={question.sourceAnswerUrl} target="_blank" rel="noreferrer" className="font-medium text-blue-600">查看答案卷</a></div>}
              </div>
            </Card>
          </div>
        </div>
      </Page>
    )
  }

  if (phase === 'result') {
    const attempted = questions.filter(isAttempted)
    const graded = attempted.filter((question) => isGradedPracticeAnswer(question, answers[question.id]))
    const pendingCount = attempted.length - graded.length
    const correct = graded.filter(isCorrect).length
    const accuracy = graded.length ? Math.round((correct / graded.length) * 100) : 0
    const breakdown = [...new Set(questions.map((question) => question.practiceType))].map((type) => {
      const group = questions.filter((question) => question.practiceType === type)
      const groupAttempted = group.filter(isAttempted)
      const groupGraded = groupAttempted.filter((question) => isGradedPracticeAnswer(question, answers[question.id]))
      const groupCorrect = groupGraded.filter(isCorrect).length
      return { type, meta: PRACTICE_TYPES.find((item) => item.id === type), total: group.length, attempted: groupAttempted.length, graded: groupGraded.length, pending: groupAttempted.length - groupGraded.length, correct: groupCorrect, accuracy: groupGraded.length ? Math.round(groupCorrect / groupGraded.length * 100) : 0 }
    })
    const weakest = [...breakdown].filter((item) => item.graded > 0).sort((a, b) => a.accuracy - b.accuracy)[0]
    return (
      <Page width="standard" className="space-y-5">
        <div className="overflow-hidden rounded-2xl bg-slate-950 px-7 py-7 text-white shadow-[0_18px_45px_rgb(15_23_42/0.18)]">
          <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-300">Practice diagnosis</div>
              <h1 className="mt-2 text-2xl font-bold">这组练习完成了</h1>
              <p className="mt-2 text-sm text-slate-300">{attempted.length < questions.length ? `${questions.length - attempted.length} 题未作答，不计入正确率。` : pendingCount > 0 ? `已提交的 ${pendingCount} 道自评题尚未计分，请在下方「答案与解析」中完成自评。` : weakest && weakest.accuracy < 80 ? `下一组优先练 ${weakest.meta?.label}，更容易补到真实缺口。` : '本组各题型表现稳定，可以提高题量或难度。'}</p>
            </div>
            <div className="flex items-end gap-6">
              <div><div className="text-4xl font-bold">{graded.length ? accuracy : '—'}{graded.length > 0 && <span className="text-lg text-slate-400">%</span>}</div><div className="mt-1 text-xs text-slate-400">有效正确率</div></div>
              <div><div className="text-xl font-bold text-amber-300">+{xpGained}</div><div className="mt-1 text-xs text-slate-400">XP</div></div>
            </div>
          </div>
        </div>

        <Card title="按题型诊断" action={<span className="text-xs text-slate-400">答对 {correct} / 已评分 {graded.length} 题</span>}>
          <div className="divide-y divide-slate-100">
            {breakdown.map((item) => (
              <div key={item.type} className="grid grid-cols-[minmax(0,1fr)_90px_56px] items-center gap-4 py-4">
                <div><div className="text-sm font-semibold text-slate-800">{item.meta?.label}</div><div className="mt-1 text-xs text-slate-400">本组 {item.total} 题 · 作答 {item.attempted} 题{item.pending ? ` · 待自评 ${item.pending} 题` : ''}</div></div>
                <ProgressBar value={item.correct} max={Math.max(1, item.graded)} color={item.accuracy >= 80 ? 'bg-emerald-500' : item.accuracy >= 60 ? 'bg-amber-500' : 'bg-rose-500'} />
                <div className={`text-right text-sm font-bold ${!item.graded ? 'text-amber-600' : item.accuracy >= 80 ? 'text-emerald-600' : item.accuracy >= 60 ? 'text-amber-600' : 'text-rose-600'}`}>{item.graded ? `${item.accuracy}%` : item.pending ? '待自评' : '未答'}</div>
              </div>
            ))}
          </div>
        </Card>

        {subject === 'chinese' && (
          <Card title="答案与解析" action={<span className="text-xs text-slate-400">全部题目已完成 · 答错或待自评题目默认展开</span>}>
            <div className="space-y-3">
              {questions.map((item, index) => {
                const single = item.type === 'single'
                const correct = isCorrect(item)
                const pending = !single && answers[item.id] === SUBMITTED_ANSWER
                const userAnswer = single ? formatQuestionAnswer(item, answers[item.id]) : (drafts[item.id] || '未填写')
                return (
                  <details key={item.id} data-review-question={item.id} open={!correct || pending} className="rounded-xl border border-slate-200 bg-white">
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                      <span className="font-medium text-slate-800">第 {index + 1} 题 · {PRACTICE_TYPES.find((type) => type.id === item.practiceType)?.label || item.section}</span>
                      <span className={pending ? 'rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700' : correct ? 'rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700' : 'rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700'}>{pending ? '待自评' : single ? (correct ? '答对' : '答错') : (correct ? '自评掌握' : '仍需复习')}</span>
                    </summary>
                    <div className="space-y-3 border-t border-slate-100 px-4 py-4 text-sm leading-6">
                      {item.passage && <details className="rounded-lg bg-slate-50 p-3"><summary className="cursor-pointer text-xs font-semibold text-slate-600">查看题目材料</summary><div className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600">{item.passage}</div></details>}
                      <p className="whitespace-pre-line font-medium text-slate-900">{item.question}</p>
                      <div className="grid gap-2 rounded-lg bg-slate-50 p-3">
                        <p><span className="text-slate-400">{single ? '你的答案：' : '你的作答：'}</span><span className="whitespace-pre-line text-slate-700">{userAnswer}</span></p>
                        <p><span className="text-slate-400">{single ? '正确答案：' : '参考答案：'}</span><span className="whitespace-pre-line font-medium text-emerald-700">{formatQuestionAnswer(item, item.answer)}</span></p>
                      </div>
                      {item.analysis && <p className="whitespace-pre-line rounded-lg border border-blue-100 bg-blue-50/60 p-3 text-slate-700"><span className="font-semibold text-blue-700">解析：</span>{item.analysis}</p>}
                      {pending && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                          <span className="text-xs text-slate-500">对照参考答案后自评：</span>
                          <Button onClick={() => void rateReviewQuestion(item, true)} disabled={Boolean(reviewSaving)} variant="success" size="sm">关键点答对</Button>
                          <Button onClick={() => void rateReviewQuestion(item, false)} disabled={Boolean(reviewSaving)} variant="secondary" size="sm">仍有缺漏</Button>
                        </div>
                      )}
                    </div>
                  </details>
                )
              })}
            </div>
          </Card>
        )}

        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={() => setPhase('setup')} size="lg">重新组合一组</Button>
          <Link to="/wrongbook" className="inline-flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 hover:bg-slate-50">去错题本复习</Link>
        </div>
      </Page>
    )
  }

  return (
    <Page width="wide" className="space-y-6">
      {topic && <PageHeader title={topic.title} actions={<Button disabled={!bankReady || !poolSize} onClick={start}>{bankReady ? `开始专项 · ${Math.min(poolSize, count)} 题 →` : '正在核对题库…'}</Button>} />}
      {bankReady && questionBank.source === 'fallback' && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">暂时无法核对最新题库，当前为内置题目，可能与线上版本不同。</p>}
      {bankReady && questionBank.source === 'server' && !questionBank.questions.length && <p role="status" className="text-sm text-slate-600">线上题库暂无已发布题目。</p>}
      {topic && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50 px-4 py-2 text-sm text-blue-900"><span>已限定章节 · {topic.title}</span><button className="min-h-10 font-semibold" onClick={() => setSearchParams({ subject })}>取消限定 ×</button></div>}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="space-y-6">

          <section>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><h2 className="mt-1 text-lg font-bold text-slate-900">{subject === 'chinese' ? '选择要练的题型' : '选择题目来源'}</h2><p className="mt-1 text-xs text-slate-500">{subject === 'chinese' ? `共 ${subjectTotal} 道语文模拟题` : '优先按「跟着学」讲课内容出题，也可切换原卷与模拟题'}</p></div><div className="flex gap-2 text-xs"><button type="button" onClick={() => applyPreset('warmup')} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-600 hover:border-blue-300">5 题热身</button><button type="button" onClick={() => applyPreset('truth')} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-600 hover:border-blue-300">{subject === 'chinese' ? '全部题型随机' : '真题随机'}</button><button type="button" onClick={() => applyPreset('mixed')} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-600 hover:border-blue-300">混合小测</button></div></div>
            <div className="grid gap-3 sm:grid-cols-2">
              {SOURCE_ORDER.map((source) => {
                const selected = selectedSources.includes(source)
                const meta = source === 'lesson' ? LESSON_SOURCE_LABEL : SOURCE_META[source]
                const countForSource = source === 'lesson'
                  ? lessonPracticePool({ subject, moduleCode, lessonId, types: selectedTypes }).length
                  : pool.filter((question) => question.subject === subject && question.source === source && !question.lessonId).length
                const disabled = countForSource === 0 || (source === 'lesson' && !!topic)
                return <button type="button" key={source} disabled={disabled} aria-pressed={selected} onClick={() => toggleSource(source)} className={`rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${selected ? source === 'lesson' ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white hover:border-slate-300'}`}><div className="flex items-center justify-between"><span className="text-sm font-semibold">{meta.label}</span><span className={`text-xs ${selected ? 'text-blue-200' : 'text-slate-400'}`}>{countForSource} 题</span></div><p className={`mt-2 text-xs leading-5 ${selected ? 'text-blue-100' : 'text-slate-500'}`}>{meta.description}</p></button>
              })}
            </div>
          </section>

          {selectedSources.includes('lesson') && <section className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-base font-bold text-slate-900">讲课范围</h2><p className="mt-1 text-xs text-slate-500">从 {availableLessons.length} 节讲课的课中检查、独立题与复测题中抽题，当前范围内 {lessonCount} 题</p></div><Link to={`/lessons?subject=${subject}`} className="text-xs font-semibold text-blue-700 hover:underline">去看讲课 →</Link></div>
            {availableModules.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{['', ...availableModules].map((code) => <button type="button" key={code || 'all'} onClick={() => { setModuleCode(code); setLessonId('') }} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${moduleCode === code && !lessonId ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-200 bg-white text-blue-800 hover:border-blue-400'}`}>{code || '全部模块'}</button>)}</div>}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs"><label htmlFor="practice-lesson-scope" className="font-medium text-slate-600">指定课程</label><select id="practice-lesson-scope" value={lessonId} onChange={(event) => { setLessonId(event.target.value); setModuleCode('') }} className="min-h-9 max-w-full rounded-lg border border-blue-200 bg-white px-3 py-1 text-xs text-slate-800"><option value="">全部课程（按课程轮转抽题）</option>{availableLessons.map((unit) => <option key={unit.id} value={unit.id}>{unit.moduleCode ? `${unit.moduleCode} · ` : ''}{unit.title}</option>)}</select></div>
          </section>}

          <section>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><h2 className="mt-1 text-lg font-bold text-slate-900">选择要练的题型</h2><p className="mt-1 text-xs text-slate-500">已核验 {trueCount} 道原卷题 · 讲课配套题均为客观选择题</p></div></div>
            <div className="grid gap-3 sm:grid-cols-2">
              {subjectTypes.map((type) => {
                const selected = selectedTypes.includes(type.id)
                const available = practiceSetTypeAvailability({ subject, sources: selectedSources, moduleCode, lessonId }, type.id, pool)
                return <button type="button" key={type.id} aria-pressed={selected} onClick={() => toggleType(type.id)} className={`group rounded-2xl border p-4 text-left transition ${selected ? 'border-blue-400 bg-blue-50 shadow-[0_0_0_3px_rgb(37_99_235/0.08)]' : 'border-slate-200 bg-white hover:border-slate-300'}`}><div className="flex items-start gap-3"><span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border text-sm font-bold ${TYPE_COLORS[type.color]}`}>{type.icon}</span><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-3"><span className="font-semibold text-slate-900">{type.label}</span><span className={`grid h-5 w-5 place-items-center rounded-md border text-[11px] ${selected ? 'border-blue-500 bg-blue-500 text-white' : 'border-slate-300 text-transparent'}`}>✓</span></span><span className="mt-1 block text-xs leading-5 text-slate-500">{type.description}</span><span className="mt-3 flex items-center justify-between text-[11px] text-slate-400"><span>正式卷 {type.officialCount} 题 / {type.officialPoints} 分</span><span className={available ? 'text-slate-500' : 'text-rose-500'}>可抽 {available} 题</span></span></span></div></button>
              })}
            </div>
          </section>
        </div>

        <Card className="lg:sticky lg:top-8" title="本组练习" action={<span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] text-slate-500">实时组卷</span>}>
          <div className="space-y-5">
            <div className="rounded-xl bg-slate-950 p-4 text-white"><div className="flex items-center justify-between"><div><div className="text-xs text-slate-400">预计用时</div><div className="mt-1 text-2xl font-bold">≈ {estimated}<span className="ml-1 text-sm font-normal text-slate-400">分钟</span></div></div><div className="text-right"><div className="text-xs text-slate-400">当前可抽</div><div className="mt-1 text-lg font-bold text-blue-300">{poolSize} 题</div></div></div></div>

            <div><div className="mb-2 text-xs font-medium text-slate-500">本组题量</div><SegmentedControl value={count} onChange={setCount} options={[5, 10, 15, 20].map((value) => ({ value, label: `${value} 题` }))} /></div>

            <div><div className="text-xs font-medium text-slate-500">已选题型</div><div className="mt-2 flex flex-wrap gap-1.5">{selectedMeta.map((item) => item && <span key={item.id} className="rounded-md bg-blue-50 px-2 py-1 text-xs text-blue-700">{item.shortLabel}</span>)}</div></div>

            <div><div className="text-xs font-medium text-slate-500">来源构成</div><div className="mt-2 space-y-2">{selectedSources.map((source) => <div key={source} className="flex items-center justify-between text-xs"><span className="text-slate-600">{sourceLabel(source)}</span><span className="text-slate-400">已启用</span></div>)}</div></div>

            {poolSize < count && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">当前组合只有 {poolSize} 道可判分题目。开始后会按实际库存出题，或增加题型/来源。</div>}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-600">每答一题都会即时保存，离开页面再回来仍停在做题位置。来源标签会跟随每道题展示，公开练习不收录未授权商业题库。</div>
            <Button onClick={start} disabled={!bankReady || !poolSize} size="lg" className="w-full">生成这组练习 →</Button>
          </div>
        </Card>
      </div>
    </Page>
  )
}
