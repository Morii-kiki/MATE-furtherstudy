import { selectedCourse } from '../utils/courses'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useParams, useLocation } from 'react-router-dom'
import SceneVisual from '../components/lesson/SceneVisual'
import { LessonArtwork, LessonTranscript, TeachingCue } from '../components/lesson/LessonPresentation'
import NarratedLessonVideo from '../components/lesson/NarratedLessonVideo'
import VideoLessonStudio from '../components/lesson/VideoLessonStudio'
import { useLessonMotion } from '../components/lesson/useLessonMotion'
import '../components/lesson/lessons.css'
import { LESSON_UNITS, MATH_MODULE_INFO, getLessonUnit, type LessonQuestion, type LessonUnit } from '../data/lessonUnits'
import { getLessonVideo, LESSON_VOICE_OPTIONS, type LessonVoiceId } from '../data/lessonVideos'
import { getChineseSceneNarration, hasChineseLessonNarration, resolveChineseNarrationVoice } from '../data/chineseLessonNarration'
import { db } from '../db/db'
import type { Course, LessonAttempt, LessonProgress } from '../db/types'
import { getSyncStatus, isLoggedIn, SYNC_CHANGED_EVENT } from '../utils/sync'
import { beginNextIndependentRound, finalizeIndependentRound, recordLessonAttempt, recordLessonReview, saveLessonProgress } from '../utils/lessonProgress'
import { saveLessonVoice, savedLessonVoice } from '../utils/lessonVoice'
import { useAppStore } from '../store/appStore'
import { parseVolunteerGoal } from '../utils/volunteerGoal'
import { isMathTrackCategory } from '../utils/learningPath'
import { useUiReducedMotion } from '../utils/uiMotion'

type Phase = 'scenes' | 'independent' | 'result' | 'review'
type AnswerKind = 'checkpoint' | 'independent' | 'review'
type Feedback = { questionId: string; chosen: string; correct: boolean }

const SCENE_DURATION = 6500
// Teaching diagrams do not need a full-page React render on every 120 Hz frame.
// Elapsed time still determines playback, so frame limiting does not change speed.
const PLAYBACK_FRAME_INTERVAL = 1000 / 30
const NARRATION_VOICES = LESSON_VOICE_OPTIONS.filter((option) => option.id !== 'original')
const SUBJECT_LABEL: Record<Course, string> = { math: '高等数学', english: '英语', chinese: '语文' }
const SUBJECT_BADGE: Record<Course, string> = { math: 'bg-blue-50 text-blue-700', english: 'bg-emerald-50 text-emerald-700', chinese: 'bg-amber-50 text-amber-800' }
const SUBJECT_EYEBROW: Record<Course, string> = { math: 'text-blue-600', english: 'text-blue-600', chinese: 'text-amber-700' }
const HERO_TEXT: Record<Course, string> = { math: 'text-blue-700', english: 'text-blue-700', chinese: 'text-amber-800' }
const HERO_BORDER: Record<Course, string> = { math: 'border-blue-200 bg-linear-to-r from-blue-50 to-white', english: 'border-blue-200 bg-linear-to-r from-blue-50 to-white', chinese: 'border-amber-200 bg-linear-to-r from-amber-50 to-white' }
const formatDate = (value: number) => new Date(value).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })
const firstAttempt = (attempts: LessonAttempt[], exerciseId: string, kind: AnswerKind, round?: number) => attempts.filter((attempt) => attempt.exerciseId === exerciseId && attempt.kind === kind && attempt.contentVersion === 'lesson-content-v1' && (round === undefined || (attempt.round ?? 1) === round)).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))[0]

const useReducedMotion = useUiReducedMotion

function useSyncMessage() {
  const [sync, setSync] = useState(getSyncStatus)
  useEffect(() => {
    const update = () => setSync(getSyncStatus())
    window.addEventListener(SYNC_CHANGED_EVENT, update)
    return () => window.removeEventListener(SYNC_CHANGED_EVENT, update)
  }, [])
  return sync
}

function statusLabel(progress?: LessonProgress) {
  if (!progress) return '尚未开始'
  if (progress.status === 'mastered') return '延时复测通过'
  if (progress.status === 'needs-practice') return '需要补一补'
  if (progress.status === 'awaiting-review') return progress.nextReviewAt && progress.nextReviewAt <= Date.now() ? '今天该复测' : '等待跨日复测'
  return progress.currentSceneId === 'independent' ? '课末独立练习' : '讲解进行中'
}

function CourseCard({ lesson, progress }: { lesson: LessonUnit; progress?: LessonProgress }) {
  const video = getLessonVideo(lesson.id)
  const isDue = progress?.status === 'awaiting-review' && !!progress.nextReviewAt && progress.nextReviewAt <= Date.now()
  return <Link to={`/lessons/${lesson.id}`} className="group lesson-course-card">
    {video ? <div className="lesson-video-course-cover"><img src={video.poster} alt="" loading="lazy" decoding="async" /><span>中文配音 · 视频讲解</span></div> : <LessonArtwork kind={lesson.scenes[0].visual.kind} formula={lesson.scenes[0].visual.data?.formula} />}
    <div className="lesson-card-body">
    <div className="flex items-start justify-between gap-3"><span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${SUBJECT_BADGE[lesson.subject]}`}>{SUBJECT_LABEL[lesson.subject]}</span><span className={`rounded-lg px-2.5 py-1 text-xs ${isDue ? 'bg-amber-100 font-semibold text-amber-800' : 'bg-slate-100 text-slate-500'}`}>{statusLabel(progress)}</span></div>
    <h3 className="mt-5 text-lg font-bold leading-7 text-slate-950">{lesson.title}</h3><p className="mt-1 text-sm text-slate-500">{lesson.subtitle}</p>
    <p className="mt-4 text-sm leading-6 text-slate-700">{lesson.objective}</p>
    <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500"><span>约 {lesson.estimatedMinutes} 分钟 · {video ? '中文配音视频' : hasChineseLessonNarration(lesson.id) ? `${lesson.scenes.length} 段语音讲解` : `${lesson.scenes.length} 段演示`} · ${lesson.scenes.filter((scene) => scene.checkpoint).length} 道小练</span><span className="shrink-0 font-semibold text-blue-600 group-hover:text-blue-700">{progress ? '继续学习 →' : '开始讲课 →'}</span></div>
    </div>
  </Link>
}

export function LessonsHome() {
  const subject = selectedCourse(useLocation().search) || 'english'
  const settings = useAppStore((state) => state.settings)
  const category = parseVolunteerGoal(settings.volunteerGoalV1).category
  const outsideMathTrack = !!category && !isMathTrackCategory(category)
  const rows = useLiveQuery(() => db.lessonProgress.toArray(), [], [])
  const progress = useMemo(() => new Map(rows.map((row) => [row.lessonId, row])), [rows])
  const math = LESSON_UNITS.filter((lesson) => lesson.subject === 'math')
  const english = LESSON_UNITS.filter((lesson) => lesson.subject === 'english')
  const chinese = LESSON_UNITS.filter((lesson) => lesson.subject === 'chinese')
  const availableLessons = subject==='math' ? math : subject==='chinese' ? chinese : english
  const due = rows.filter((row) => availableLessons.some((lesson) => lesson.id === row.lessonId) && (row.status === 'awaiting-review' || row.status === 'needs-practice' && !!row.independentPassedAt) && !!row.nextReviewAt && row.nextReviewAt <= Date.now())
  const nextLesson = availableLessons.find((lesson) => due.some((row) => row.lessonId === lesson.id))
    ?? availableLessons.find((lesson) => {
      const row = progress.get(lesson.id)
      return row?.status === 'in-progress' || (row?.status === 'needs-practice' && !row.independentPassedAt)
    })
    ?? availableLessons.find((lesson) => !progress.has(lesson.id))
    ?? availableLessons[0]
  const nextProgress = progress.get(nextLesson.id)
  const nextAction = !isLoggedIn() ? '预览讲解' : nextProgress ? '继续学习' : '开始学习'
  const mastered = availableLessons.filter((lesson) => progress.get(lesson.id)?.status === 'mastered').length
  const modules = useMemo(() => {
    const groups: { code: string; lessons: LessonUnit[] }[] = []
    for (const lesson of math) {
      const code = lesson.moduleCode ?? 'M1'
      const last = groups[groups.length - 1]
      if (last?.code === code) last.lessons.push(lesson)
      else groups.push({ code, lessons: [lesson] })
    }
    return groups
  }, [math])
  return <div className="lesson-home mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-8 sm:py-8">
    <header className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">跟着学</h1>
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-sm font-semibold" role="group" aria-label="选择科目">
          <Link to="/lessons?subject=math" aria-current={subject === 'math' ? 'page' : undefined} className={`rounded-lg px-4 py-2 ${subject === 'math' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>高等数学</Link>
          <Link to="/lessons?subject=english" aria-current={subject === 'english' ? 'page' : undefined} className={`rounded-lg px-4 py-2 ${subject === 'english' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>英语</Link>
        </div>
      </div>
      <div className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 sm:p-6 ${HERO_BORDER[nextLesson.subject]}`}>
        <div className="min-w-0 flex-1 basis-64">
          <p className={`text-xs font-semibold ${HERO_TEXT[nextLesson.subject]}`}>{SUBJECT_LABEL[nextLesson.subject]} · {nextLesson.moduleCode ? `${nextLesson.moduleCode} · ` : ''}{statusLabel(nextProgress)} · 约 {nextLesson.estimatedMinutes} 分钟</p>
          <h2 className="mt-2 text-lg font-bold text-slate-950 sm:text-xl">{nextLesson.title}</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">{nextLesson.objective}</p>
        </div>
        <Link className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700" to={`/lessons/${nextLesson.id}`}>{nextAction} →</Link>
      </div>
      {(!isLoggedIn() || (subject==='math' && !category)) && <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm leading-6 text-slate-600">
        {!isLoggedIn() && <span>访客可看讲解，<Link className="font-medium text-blue-700" to="/login">登录</Link>后可答题并同步进度。</span>}
        {subject==='math' && !category && <Link className="text-blue-700" to="/volunteer-goal">确认是否考高数 →</Link>}
      </div>}
    </header>
    {outsideMathTrack && subject==='math' && <p>你的升学类别不要求高数。<Link to="/study?subject=chinese">进入语文 →</Link></p>}
    {due.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4"><div><div className="font-semibold text-amber-900">今天有 {due.length} 节课到了复测时间</div><p className="mt-1 text-sm text-amber-800">用没做过的新题检查几天后是否仍会，不重复播放就算掌握。</p></div><Link to={`/lessons/${due[0].lessonId}`} className="rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white">进入复测 →</Link></div>}
    {subject==='math' && <section className="space-y-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div><div className="text-xs font-semibold uppercase tracking-[0.15em] text-blue-600">MATH · 浙江专升本高等数学</div><h2 className="mt-1 text-xl font-bold text-slate-950">高数 · 按考纲从补桥到综合</h2><p className="mt-1 text-sm text-slate-600">共 {math.length} 节课，覆盖函数、极限连续、微分、积分、级数、微分方程与空间解析几何；参考现行大纲，以当年公告为准。</p></div>
        <div className="flex items-center gap-4"><span className="text-xs text-slate-400">{math.length} 节课 · 已掌握 {mastered} 节</span><Link to="/vocabulary?subject=math" className="text-xs font-semibold text-blue-600 hover:underline">公式 →</Link></div>
      </div>
      {modules.map((group) => {
        const info = MATH_MODULE_INFO[group.code]
        return <div key={group.code} className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-3 border-b border-slate-200 pb-2">
            <span className="rounded-md bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">{group.code}</span>
            <h3 className="text-base font-bold text-slate-950">{info?.title ?? '专题'}</h3>
            <span className="text-xs text-slate-500">{info?.weight ?? ''} · {group.lessons.length} 节课</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2">{group.lessons.map((lesson) => <CourseCard key={lesson.id} lesson={lesson} progress={progress.get(lesson.id)} />)}</div>
        </div>
      })}
    </section>}
    {subject==='english' && <section><div className="mb-4 flex items-end justify-between gap-4"><div><div className="text-xs font-semibold uppercase tracking-[0.15em] text-emerald-600">ENGLISH</div><h2 className="mt-1 text-xl font-bold text-slate-950">英语 · 先抓主干，再找证据</h2></div><span className="text-xs text-slate-400">{english.length} 节课</span></div><div className="grid gap-4 md:grid-cols-2">{english.map((lesson) => <CourseCard key={lesson.id} lesson={lesson} progress={progress.get(lesson.id)} />)}</div></section>}
    {subject==='chinese' && <section><div className="mb-4 flex items-end justify-between gap-4"><div><div className="text-xs font-semibold uppercase tracking-[0.15em] text-amber-700">CHINESE</div><h2 className="mt-1 text-xl font-bold text-slate-950">语文 · 先读懂字词，再读懂文章</h2></div><span className="text-xs text-slate-400">{chinese.length} 节课</span></div><div className="grid gap-4 md:grid-cols-2">{chinese.map((lesson) => <CourseCard key={lesson.id} lesson={lesson} progress={progress.get(lesson.id)} />)}</div><p className="mt-3 text-xs leading-5 text-slate-500">先掌握实词、代词和虚词，再读特殊句式与古今异义。</p></section>}

  </div>
}

function QuestionPanel({ question, selected, feedback, busy, onSelect, onSubmit, onUnknown }: { question: LessonQuestion; selected: string; feedback: Feedback | null; busy: boolean; onSelect: (value: string) => void; onSubmit: () => void; onUnknown: () => void }) {
  const answered = feedback?.questionId === question.id
  return <div className="lesson-question-panel rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)] sm:p-6"><div className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">先自己判断</div><h3 className="mt-2 text-base font-bold leading-7 text-slate-950">{question.prompt}</h3><div className="mt-5 grid gap-2">{question.options.map((option, index) => <button key={`${index}-${option}`} type="button" disabled={answered || busy} aria-pressed={selected === option} onClick={() => onSelect(option)} className={`flex min-h-11 items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${answered && option === question.answer ? 'border-emerald-400 bg-emerald-50 text-emerald-900' : answered && selected === option && !feedback.correct ? 'border-rose-300 bg-rose-50 text-rose-900' : selected === option ? 'border-blue-400 bg-blue-50 text-blue-900' : 'border-slate-200 text-slate-700 hover:border-blue-300 hover:bg-blue-50/40'}`}><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-current text-xs font-semibold">{String.fromCharCode(65 + index)}</span><span>{option}</span></button>)}</div>
    {!answered ? <div className="mt-5 flex flex-wrap gap-2"><button type="button" disabled={!selected || busy} onClick={onSubmit} className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-45">确认答案</button><button type="button" disabled={busy} onClick={onUnknown} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-50">我不会，先看解释</button></div> : <div role="status" className={`lesson-feedback mt-5 rounded-xl border p-4 text-sm leading-6 ${feedback.correct ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-950'}`}><div className="font-bold">{feedback.correct ? '判断正确' : `这一步还没掌握 · 正确答案：${question.answer}`}</div><p className="mt-1">{question.explanation}</p>{!feedback.correct && <p className="mt-2 border-t border-amber-200 pt-2"><span className="font-semibold">常见错因：</span>{question.misconception}</p>}</div>}
  </div>
}

export function LessonPlayer() {
  const { lessonId = '' } = useParams()
  const lesson = getLessonUnit(lessonId)
  if (!lesson) return <div className="mx-auto max-w-3xl px-4 py-16 text-center"><h1 className="text-xl font-bold">没有找到这节课</h1><Link to="/lessons" className="mt-4 inline-block text-blue-600">返回课程目录 →</Link></div>
  if (!isLoggedIn()) return <LessonPreview lesson={lesson} />
  return <LessonPlayerInner key={lesson.id} lesson={lesson} />
}

function LessonPreview({ lesson }: { lesson: LessonUnit }) {
  const video = getLessonVideo(lesson.id)
  const previewVoice = resolveChineseNarrationVoice(savedLessonVoice())
  const previewVoiceLabel = LESSON_VOICE_OPTIONS.find((option) => option.id === previewVoice)?.label
  return <section className="mx-auto max-w-4xl space-y-4 px-4 py-6 sm:px-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Link to={'/lessons?subject='+lesson.subject} className="text-sm font-semibold text-blue-700">← 返回课程</Link>
      {lesson.subject==='math' && <Link to="/vocabulary?subject=math" className="text-sm font-semibold text-blue-700">公式 →</Link>}
    </div>
    <h1 className="text-xl font-bold text-slate-950">{lesson.title}</h1>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50 px-4 py-3 text-sm text-slate-700">
      <span>讲解预览 · 登录后可练习、复测和跨设备续学</span>
      <Link to={`/login?lesson=${lesson.id}`} className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-4 font-medium text-white">登录继续本课 →</Link>
    </div>
    {video?.studio ? <VideoLessonStudio lesson={lesson} video={video} busy={false} continueLabel="登录继续本课"
      onContinue={() => { window.location.href = `/login?lesson=${lesson.id}` }}
      onOpenSteps={() => { /* 访客预览已有下方图文讲解 */ }} /> : video && <video controls playsInline preload="none" aria-label={lesson.title} poster={video.poster} className="aspect-video w-full rounded-2xl bg-slate-950">
      <source src={video.src} type="video/mp4" />
      <track kind="captions" src={video.captions} srcLang="zh-CN" label="中文字幕" />
      <track kind="chapters" src={video.chapters} srcLang="zh-CN" label="讲解章节" />
    </video>}
    <details className="rounded-xl border border-slate-200 bg-white p-4" open={!video}>
      <summary className="cursor-pointer font-medium text-slate-800">图文讲解</summary>
      {lesson.scenes.map((scene) => {
        const narration = getChineseSceneNarration(lesson.id, scene.id, previewVoice)
        return <div key={scene.id} className="mt-5 space-y-3">
          <h2 className="font-semibold">{scene.title}</h2>
          <p className="text-sm leading-6 text-slate-600">{scene.narration}</p>
          {narration && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <span className="text-xs font-semibold text-amber-800">语音讲解{previewVoiceLabel ? ` · ${previewVoiceLabel}` : ''}</span>
            <audio controls preload="none" src={narration.src} aria-label={`${scene.title} · 语音讲解`} className="h-10 w-full max-w-md" />
          </div>}
          <SceneVisual kind={scene.visual.kind} step={scene.visual.step} progress={1} reducedMotion data={scene.visual.data} />
        </div>
      })}
    </details>
  </section>
}

function LessonPlayerInner({ lesson }: { lesson: LessonUnit }) {
  const narratedVideo = getLessonVideo(lesson.id)
  const saved = useLiveQuery(async () => (await db.lessonProgress.get(lesson.id)) ?? null, [lesson.id])
  const attemptRows = useLiveQuery(() => db.lessonAttempts.where('lessonId').equals(lesson.id).toArray(), [lesson.id])
  const attempts = useMemo(() => attemptRows ?? [], [attemptRows])
  const sync = useSyncMessage()
  const reducedMotion = useReducedMotion()
  const { contentRef, changeView } = useLessonMotion(reducedMotion)
  const navigating = useRef(false)
  const submitting = useRef(false)
  const initialized = useRef(false)
  const reviewSubmitting = useRef(false)
  const observedProgress = useRef('')
  const audioRef = useRef<HTMLAudioElement>(null)
  const playbackRef = useRef(0)
  const [phase, setPhase] = useState<Phase>('scenes')
  const [teachingMode, setTeachingMode] = useState<'video' | 'steps'>(narratedVideo ? 'video' : 'steps')
  const [sceneIndex, setSceneIndex] = useState(0)
  const [questionIndex, setQuestionIndex] = useState(0)
  const [playback, setPlayback] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [voice, setVoice] = useState<LessonVoiceId>(savedLessonVoice)
  const [audioError, setAudioError] = useState(false)
  const [selected, setSelected] = useState('')
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [replayMode, setReplayMode] = useState(false)
  const [busy, setBusy] = useState(false)
  const [viewBusy, setViewBusy] = useState(false)
  const [reviewQuestionId, setReviewQuestionId] = useState('')
  const [error, setError] = useState('')
  const round = saved?.independentRound ?? 1
  const independent = lesson.independent.slice((round - 1) * 3, round * 3)
  const scene = lesson.scenes[sceneIndex]
  const narration = getChineseSceneNarration(lesson.id, scene.id, voice)
  const sceneDurationMs = narration ? Math.max(1000, narration.duration * 1000) : SCENE_DURATION
  playbackRef.current = playback
  const currentQuestion = phase === 'scenes' ? scene.checkpoint : phase === 'independent' ? independent[questionIndex] : phase === 'review' ? lesson.review.find((item) => item.id === reviewQuestionId) : undefined

  useEffect(() => {
    if (saved === undefined || attemptRows === undefined || initialized.current) return
    initialized.current = true
    if (!saved) return
    observedProgress.current = `${saved.updatedAt}:${saved.status}:${saved.currentSceneId}:${saved.reviewStage}:${saved.independentRound}`
    if (saved.currentSceneId === 'independent') {
      setPhase('independent')
      const roundQuestions = lesson.independent.slice(((saved.independentRound ?? 1) - 1) * 3, (saved.independentRound ?? 1) * 3)
      const firstUnanswered = roundQuestions.findIndex((item) => !firstAttempt(attempts, item.id, 'independent', saved.independentRound ?? 1))
      setQuestionIndex(firstUnanswered < 0 ? Math.max(0, roundQuestions.length - 1) : firstUnanswered)
    } else if (saved.currentSceneId === 'result' || saved.status === 'awaiting-review' || saved.status === 'mastered' || saved.status === 'needs-practice') {
      setPhase('result')
    } else if (saved.currentSceneId) {
      const index = lesson.scenes.findIndex((item) => item.id === saved.currentSceneId)
      setSceneIndex(Math.max(0, index))
    }
  }, [saved, attemptRows, attempts, lesson])

  // Server snapshots can arrive while the page is open. Move the UI to the
  // newer persisted phase instead of allowing an old tab to finalize again.
  useEffect(() => {
    if (!initialized.current || !saved || saved === undefined || navigating.current) return
    const signature = `${saved.updatedAt}:${saved.status}:${saved.currentSceneId}:${saved.reviewStage}:${saved.independentRound}`
    if (observedProgress.current === signature) return
    observedProgress.current = signature
    if (replayMode && phase === 'scenes') return
    if (phase === 'review' && (reviewSubmitting.current || feedback)) return
    if (saved.status !== 'in-progress' || saved.currentSceneId === 'result') {
      if (phase !== 'result') { setPlaying(false); setPhase('result'); setFeedback(null) }
      return
    }
    if (saved.currentSceneId === 'independent' && phase !== 'independent') {
      setPlaying(false); setPhase('independent'); setQuestionIndex(0); setFeedback(null)
    } else if (saved.currentSceneId && saved.currentSceneId !== 'independent' && phase === 'result') {
      const index = lesson.scenes.findIndex((item) => item.id === saved.currentSceneId)
      if (index >= 0) { setSceneIndex(index); setPhase('scenes'); setPlayback(0); setFeedback(null) }
    }
  }, [saved, phase, feedback, replayMode, lesson.scenes])

  useEffect(() => {
    if (!playing || reducedMotion || phase !== 'scenes') return
    if (document.hidden) { setPlaying(false); return }
    let frame = 0
    let previousCommit: number | null = null
    const tick = (time: number) => {
      if (previousCommit === null) previousCommit = time
      const elapsed = time - previousCommit
      if (elapsed >= PLAYBACK_FRAME_INTERVAL) {
        setPlayback((value) => Math.min(1, value + elapsed * speed / sceneDurationMs))
        previousCommit = time
      }
      frame = requestAnimationFrame(tick)
    }
    const pauseWhenHidden = () => {
      if (!document.hidden) return
      cancelAnimationFrame(frame)
      setPlaying(false)
    }
    document.addEventListener('visibilitychange', pauseWhenHidden)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', pauseWhenHidden)
    }
  }, [playing, speed, reducedMotion, phase, sceneIndex, sceneDurationMs])
  useEffect(() => { if (playback >= 1) setPlaying(false) }, [playback])
  useEffect(() => { if (reducedMotion) setPlaying(false) }, [reducedMotion])
  useEffect(() => { setAudioError(false) }, [sceneIndex, voice, phase])
  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !narration) return
    audio.playbackRate = speed
    if (!playing || phase !== 'scenes' || reducedMotion) {
      audio.pause()
      return
    }
    const target = Math.max(0, Math.min(narration.duration, playbackRef.current * narration.duration))
    try {
      if (Math.abs(audio.currentTime - target) > 0.3) audio.currentTime = target
    } catch { /* metadata may still be loading */ }
    void audio.play().catch(() => setAudioError(true))
  }, [playing, phase, sceneIndex, voice, speed, reducedMotion, narration?.src, narration?.duration])
  useEffect(() => () => { audioRef.current?.pause() }, [])

  const resetAnswer = () => { setSelected(''); setFeedback(null); setError('') }
  const openScene = async (index: number, mode: 'video' | 'steps' = 'steps') => {
    if (navigating.current || submitting.current) return
    navigating.current = true; setViewBusy(true)
    try {
      const latest = await db.lessonProgress.get(lesson.id)
      const readonlyReplay = !!latest && latest.status !== 'in-progress'
      if (!readonlyReplay) await saveLessonProgress({ lessonId: lesson.id, subject: lesson.subject, currentSceneId: lesson.scenes[index].id })
      setPlaying(false)
      await changeView(() => { setSceneIndex(index); setPlayback(0); setReplayMode(readonlyReplay); setPhase('scenes'); setTeachingMode(mode); resetAnswer() })
    } catch (cause) { setError(cause instanceof Error ? cause.message : '课程进度保存失败，请重试') }
    finally { navigating.current = false; setViewBusy(false) }
  }
  const openIndependent = async () => {
    if (navigating.current || submitting.current) return
    navigating.current = true; setViewBusy(true)
    try {
      const latest = await db.lessonProgress.get(lesson.id)
      if (latest && (latest.status !== 'in-progress' || latest.currentSceneId === 'result')) throw new Error('这轮课末练习已经结算，请从结果页选择下一步')
      await saveLessonProgress({ lessonId: lesson.id, subject: lesson.subject, currentSceneId: 'independent' })
      setPlaying(false)
      await changeView(() => { setReplayMode(false); setPhase('independent'); setQuestionIndex(0); resetAnswer() })
    } catch (cause) { setError(cause instanceof Error ? cause.message : '课程进度保存失败，请重试') }
    finally { navigating.current = false; setViewBusy(false) }
  }
  const returnToResult = async () => {
    if (navigating.current || submitting.current) return
    navigating.current = true; setViewBusy(true)
    try { await changeView(() => { setReplayMode(false); setPhase('result'); resetAnswer() }) }
    finally { navigating.current = false; setViewBusy(false) }
  }
  const submit = async (response: string, kind: AnswerKind) => {
    if (!currentQuestion || busy || navigating.current || submitting.current) return
    if (kind === 'checkpoint' && replayMode) { setError('回看模式不追加新的检查点作答'); return }
    submitting.current = true; setBusy(true); setError('')
    try {
      if (kind === 'review') reviewSubmitting.current = true
      const correct = kind === 'review'
        ? (await recordLessonReview({ subject: lesson.subject, lessonId: lesson.id, exerciseId: currentQuestion.id, response, expectedReviewStage: saved?.reviewStage ?? 0 })).attempt.isCorrect === true
        : response === currentQuestion.answer
      if (kind !== 'review') await recordLessonAttempt({ subject: lesson.subject, lessonId: lesson.id, exerciseId: currentQuestion.id, kind, response, isCorrect: correct, ...(kind === 'independent' ? { round } : {}) })
      setFeedback({ questionId: currentQuestion.id, chosen: response, correct })
    } catch (cause) { setError(cause instanceof Error ? cause.message : '作答保存失败，请重试') }
    finally { reviewSubmitting.current = false; submitting.current = false; setBusy(false) }
  }
  const nextScene = async () => {
    if (navigating.current || submitting.current) return
    if (sceneIndex + 1 < lesson.scenes.length) await openScene(sceneIndex + 1)
    else if (replayMode) {
      navigating.current = true; setViewBusy(true)
      try { await changeView(() => { setReplayMode(false); setPhase('result') }) }
      finally { navigating.current = false; setViewBusy(false) }
    }
    else await openIndependent()
  }
  const nextIndependent = async () => {
    if (navigating.current || submitting.current) return
    navigating.current = true; setViewBusy(true)
    try {
      if (questionIndex + 1 < independent.length) {
        await changeView(() => { setQuestionIndex(questionIndex + 1); resetAnswer() }); return
      }
      await finalizeIndependentRound({ lessonId: lesson.id, subject: lesson.subject, round })
      await changeView(() => { setReplayMode(false); setPhase('result'); resetAnswer() })
    } catch (cause) { setError(cause instanceof Error ? cause.message : '结课记录保存失败，请重试') }
    finally { navigating.current = false; setViewBusy(false) }
  }
  const startReview = async () => {
    if (navigating.current || submitting.current) return
    const used = new Set(attempts.filter((item) => item.kind === 'review' && item.contentVersion === 'lesson-content-v1').map((item) => item.exerciseId))
    const next = lesson.review.find((item) => !used.has(item.id))
    if (!next) { setError('这节样板课的新复测题已用完，不会用重复题判定掌握。请先进行专项练习，等待后续题组扩充。'); return }
    navigating.current = true; setViewBusy(true)
    try { await changeView(() => { setReviewQuestionId(next.id); setReplayMode(false); setPhase('review'); resetAnswer() }) }
    finally { navigating.current = false; setViewBusy(false) }
  }
  const finishReview = async () => {
    if (!feedback || navigating.current || submitting.current) return
    // recordLessonReview already committed the answer and new status atomically.
    navigating.current = true; setViewBusy(true)
    try { await changeView(() => { setReplayMode(false); setPhase('result'); resetAnswer() }) }
    finally { navigating.current = false; setViewBusy(false) }
  }
  const retryWithNewQuestions = async () => {
    if (navigating.current || submitting.current) return
    const nextRound = round + 1
    if (lesson.independent.slice((nextRound - 1) * 3, nextRound * 3).length < 3) return
    navigating.current = true; setViewBusy(true)
    try {
      await beginNextIndependentRound({ lessonId: lesson.id, subject: lesson.subject, expectedRound: round })
      await changeView(() => { setReplayMode(false); setPhase('scenes'); setSceneIndex(0); setPlayback(0); resetAnswer() })
    } catch (cause) { setError(cause instanceof Error ? cause.message : '补练进度保存失败，请重试') }
    finally { navigating.current = false; setViewBusy(false) }
  }


  const firstAttempts = independent.map((item) => firstAttempt(attempts, item.id, 'independent', round))
  const firstScore = firstAttempts.filter((item) => item?.isCorrect).length
  const canReview = !!saved?.independentPassedAt && !!saved.nextReviewAt && saved.nextReviewAt <= Date.now() && (saved.status === 'awaiting-review' || saved.status === 'needs-practice')
  return <div className="lesson-player mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8 sm:py-8">
    <div className="flex flex-wrap items-center justify-between gap-3 text-xs"><div className="flex items-center gap-4"><Link to={'/lessons?subject='+lesson.subject} className="font-semibold text-blue-600 hover:underline">← 全部课程</Link>{lesson.subject==='math' && <Link to="/vocabulary?subject=math" className="font-semibold text-blue-600 hover:underline">公式 →</Link>}</div><span className={`${sync.phase === 'saved' ? 'text-emerald-700' : sync.phase === 'conflict' || sync.phase === 'error' ? 'text-rose-700' : 'text-amber-700'}`}>{sync.message}</span></div>
    <header><div className={`text-xs font-semibold uppercase tracking-[0.16em] ${SUBJECT_EYEBROW[lesson.subject]}`}>{SUBJECT_LABEL[lesson.subject]} · {lesson.subtitle}</div><h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{lesson.title}</h1><p className="mt-2 text-sm leading-6 text-slate-600">本课目标：{lesson.objective}</p><div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500"><span className="rounded-md bg-slate-100 px-2 py-1">约 {lesson.estimatedMinutes} 分钟</span>{lesson.prerequisites.map((prerequisite) => <span key={prerequisite} className={`rounded-md px-2 py-1 ${lesson.subject === 'chinese' ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-700'}`}>先会：{prerequisite}</span>)}</div></header>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_250px]">
      <div ref={contentRef} className="lesson-content min-w-0 space-y-5" data-motion-state="idle" data-phase={phase} aria-busy={viewBusy}>
        {phase === 'scenes' && <>
          {narratedVideo && <div className="lesson-teaching-modes" role="group" aria-label="讲解方式"><button type="button" aria-pressed={teachingMode === 'video'} disabled={busy || viewBusy} onClick={() => { setPlaying(false); setTeachingMode('video') }}>视频讲解</button><button type="button" aria-pressed={teachingMode === 'steps'} disabled={busy || viewBusy} onClick={() => setTeachingMode('steps')}>图文练习</button></div>}
          {narratedVideo && teachingMode === 'video' ? (narratedVideo.studio ? <VideoLessonStudio
            lesson={lesson}
            video={narratedVideo}
            busy={busy || viewBusy || saved === undefined || attemptRows === undefined}
            continueLabel={replayMode || !!saved && (saved.status !== 'in-progress' || saved.currentSceneId === 'result') ? '返回学习结果' : '开始课末练习'}
            onContinue={() => { void (replayMode || !!saved && (saved.status !== 'in-progress' || saved.currentSceneId === 'result') ? returnToResult() : openIndependent()) }}
            onOpenSteps={() => setTeachingMode('steps')}
          /> : <NarratedLessonVideo
            video={narratedVideo}
            title={lesson.title}
            busy={busy || viewBusy || saved === undefined || attemptRows === undefined}
            continueLabel={replayMode || !!saved && (saved.status !== 'in-progress' || saved.currentSceneId === 'result') ? '返回学习结果' : '开始课末练习'}
            onContinue={() => { void (replayMode || !!saved && (saved.status !== 'in-progress' || saved.currentSceneId === 'result') ? returnToResult() : openIndependent()) }}
            onOpenSteps={() => setTeachingMode('steps')}
          />) : <>
          {replayMode && <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">回看模式：动画和讲解可重放，已结算的独立练习与复测不会被重写。</div>}
          {narration && <audio ref={audioRef} src={narration.src} preload="metadata" onError={() => setAudioError(true)} onPlay={() => setAudioError(false)} className="hidden" />}
          <section className="lesson-stage" aria-label="互动讲解台" data-scene-id={scene.id}>
            <div className="lesson-stage-heading"><div><div className="lesson-eyebrow">场景 {sceneIndex + 1} / {lesson.scenes.length} · 分步讲解</div><h2>{scene.title}</h2></div><span className="lesson-stage-index" aria-hidden="true">{String(sceneIndex + 1).padStart(2, '0')}</span></div>
            <div className="lesson-transport"><div className="flex flex-wrap items-center gap-2"><button onClick={() => setPlaying(!playing)} disabled={reducedMotion || playback >= 1} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-45">{playing ? '暂停' : '播放'}</button><button onClick={() => { setPlaying(false); setPlayback(Math.max(0, playback - 0.25)) }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">← 单步</button><button onClick={() => { setPlaying(false); setPlayback(Math.min(1, playback + 0.25)) }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">单步 →</button><button onClick={() => { setPlaying(false); setPlayback(0); resetAnswer() }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">回放</button><div className="ml-auto flex flex-wrap items-center gap-2">{narration && <label className="flex items-center gap-1 text-xs text-slate-500">讲解声音 <select aria-label="讲解配音声音" value={resolveChineseNarrationVoice(voice)} onChange={(event) => { const next = event.target.value as LessonVoiceId; setVoice(next); saveLessonVoice(next) }} className="rounded-md border border-slate-300 px-2 py-1 text-xs">{NARRATION_VOICES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>}<label className="flex items-center gap-1 text-xs text-slate-500">速度 <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))} className="rounded-md border border-slate-300 px-2 py-1 text-xs"><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.5">1.5×</option></select></label></div></div><input type="range" min="0" max="100" value={Math.round(playback * 100)} onChange={(event) => { setPlaying(false); setPlayback(Number(event.target.value) / 100) }} aria-label="动画时间轴" className="mt-3 w-full accent-blue-600" /><div className="mt-1 flex justify-between text-[11px] text-slate-400"><span>开始</span><span>{Math.round(playback * 100)}%</span><span>结束</span></div><p className="lesson-stage-note">{reducedMotion ? '低动态模式：使用单步或时间轴阅读每一步。' : narration ? '点击播放会同步语音讲解；可暂停、单步或拖动时间轴回看。' : '点击播放观察变化；随时暂停思考，或用单步慢慢看。演示为无声讲解。'}</p>{audioError && <p role="alert" className="mt-2 text-xs text-rose-600">语音暂时没有加载成功，动画仍可继续；请刷新后重试。</p>}</div>
            <SceneVisual kind={scene.visual.kind} step={scene.visual.step} progress={playback} reducedMotion={reducedMotion} data={scene.visual.data} />
            <TeachingCue kind={scene.visual.kind} step={scene.visual.step} progress={playback} visual={scene.visual} />
            <LessonTranscript key={scene.id} narration={scene.narration} />
          </section>
          {playback >= 0.95 && scene.checkpoint && (replayMode ? <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">这一段有知识点检查；回看模式不追加作答。需要巩固时可阅读讲解和原有解析。</div> : <QuestionPanel question={scene.checkpoint} selected={selected} feedback={feedback ?? (attempts.some((attempt) => attempt.kind === 'checkpoint' && attempt.exerciseId === scene.checkpoint?.id) ? { questionId: scene.checkpoint.id, chosen: '', correct: attempts.some((attempt) => attempt.kind === 'checkpoint' && attempt.exerciseId === scene.checkpoint?.id && attempt.isCorrect) } : null)} busy={busy || viewBusy} onSelect={setSelected} onSubmit={() => void submit(selected, 'checkpoint')} onUnknown={() => void submit('__dont_know__', 'checkpoint')} />)}
          <div className="flex justify-between gap-3"><button disabled={busy || viewBusy || sceneIndex === 0} onClick={() => void openScene(sceneIndex - 1)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm text-slate-600 disabled:opacity-40">上一段</button><button disabled={busy || viewBusy || playback < 0.95 || !replayMode && !!scene.checkpoint && !feedback && !attempts.some((attempt) => attempt.kind === 'checkpoint' && attempt.exerciseId === scene.checkpoint?.id)} onClick={() => void nextScene()} className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40">{sceneIndex + 1 === lesson.scenes.length ? replayMode ? '返回学习结果 →' : '开始独立练习 →' : '继续下一段 →'}</button></div>
          </>}
        </>}
        {phase === 'independent' && currentQuestion && <><div className="rounded-2xl bg-slate-950 p-6 text-white sm:p-8"><div className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-300">Independent practice · 第 {round} 轮</div><h2 className="mt-3 text-2xl font-bold">换一道新题，看看能否独立完成</h2><p className="mt-2 text-sm leading-6 text-slate-300">本轮 {independent.length} 题 · 第 {questionIndex + 1} 题。首次作答用于判断本轮结果，重看解析不代替首次正确。</p></div><QuestionPanel question={currentQuestion} selected={selected} feedback={feedback ?? (attempts.find((attempt) => attempt.kind === 'independent' && attempt.exerciseId === currentQuestion.id && (attempt.round ?? 1) === round) ? { questionId: currentQuestion.id, chosen: '', correct: !!attempts.find((attempt) => attempt.kind === 'independent' && attempt.exerciseId === currentQuestion.id && (attempt.round ?? 1) === round)?.isCorrect } : null)} busy={busy || viewBusy} onSelect={setSelected} onSubmit={() => void submit(selected, 'independent')} onUnknown={() => void submit('__dont_know__', 'independent')} /><div className="flex justify-end"><button disabled={busy || viewBusy || !feedback && !attempts.some((attempt) => attempt.kind === 'independent' && attempt.exerciseId === currentQuestion.id && (attempt.round ?? 1) === round)} onClick={() => void nextIndependent()} className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40">{questionIndex + 1 < independent.length ? '下一题 →' : '查看本课结果 →'}</button></div></>}
        {phase === 'result' && <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-card)] sm:p-8"><div className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-600">课末记录</div><h2 className="text-2xl font-bold text-slate-950">{saved?.status === 'mastered' ? '三次跨日复测已通过' : canReview ? '今天该用新题复测了' : saved?.status === 'awaiting-review' ? '这节课进入延时复测' : saved?.status === 'needs-practice' ? '先补一个薄弱点，再用新题试试' : '继续完成课程'}</h2><p className="text-sm leading-7 text-slate-600">{firstAttempts.filter(Boolean).length ? `本轮独立题首次作答 ${firstScore}/${independent.length} 正确。` : '独立练习还未完成。'} 讲解看完不等于掌握；跨日的新题表现才决定后续状态。</p><div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-blue-50 p-4"><div className="text-xs font-semibold text-blue-700">当前进度</div><div className="mt-1 text-lg font-bold text-blue-950">{statusLabel(saved ?? undefined)}</div></div><div className="rounded-xl bg-amber-50 p-4"><div className="text-xs font-semibold text-amber-700">下一步</div><div className="mt-1 text-sm font-semibold text-amber-950">{saved?.status === 'mastered' ? '可进入下一知识点' : saved?.nextReviewAt ? `${formatDate(saved.nextReviewAt)} 复测 · 第 ${(saved.reviewStage ?? 0) + 1}/3 次` : '回看错因并做另一组新题'}</div></div></div>{canReview && <button disabled={busy || viewBusy} onClick={() => void startReview()} className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white">开始异题复测 →</button>}{saved?.status === 'needs-practice' && <div className="space-y-3"><p className="text-sm text-slate-600">错因可在本轮每题解析中回看。复测不通过时，先回顾相关讲解，再从未见过的题组继续。</p><div className="flex flex-wrap gap-2"><button disabled={busy || viewBusy} onClick={() => void openScene(0, narratedVideo ? 'video' : 'steps')} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm text-slate-700">回看讲解</button>{!saved.independentPassedAt && lesson.independent.length >= (round + 1) * 3 && <button disabled={busy || viewBusy} onClick={() => void retryWithNewQuestions()} className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white">回看并换一组新题 →</button>}</div></div>}{saved?.status === 'mastered' && <Link to={'/lessons?subject='+lesson.subject} className="inline-flex rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white">回到课程地图 →</Link>}</div>}
        {phase === 'review' && currentQuestion && <><div className="rounded-2xl bg-slate-950 p-6 text-white sm:p-8"><div className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-300">Delayed check · 第 {(saved?.reviewStage ?? 0) + 1}/3 次</div><h2 className="mt-3 text-2xl font-bold">隔了一段时间，还能独立做吗？</h2><p className="mt-2 text-sm text-slate-300">这是不同于课末练习的新题。先作答，再看解析。</p></div><QuestionPanel question={currentQuestion} selected={selected} feedback={feedback} busy={busy || viewBusy} onSelect={setSelected} onSubmit={() => void submit(selected, 'review')} onUnknown={() => void submit('__dont_know__', 'review')} /><div className="flex justify-end"><button disabled={busy || viewBusy || !feedback} onClick={() => void finishReview()} className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40">保存复测结果 →</button></div></>}
        {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>}
      </div>
      <aside className="self-start rounded-2xl border border-slate-200 bg-white p-4 shadow-[var(--shadow-card)] lg:sticky lg:top-5"><div className="text-sm font-bold text-slate-950">本课路线</div><div className="mt-4 space-y-2">{lesson.scenes.map((item, index) => <button key={item.id} disabled={busy || viewBusy} onClick={() => void openScene(index)} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs disabled:cursor-not-allowed disabled:opacity-40 ${phase === 'scenes' && sceneIndex === index ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-600 hover:bg-slate-50'}`}><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-current text-[10px]">{index + 1}</span><span>{item.title}</span></button>)}<button disabled={busy || viewBusy || !!saved && (saved.status !== 'in-progress' || saved.currentSceneId === 'result')} onClick={() => void openIndependent()} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs disabled:cursor-not-allowed disabled:opacity-40 ${phase === 'independent' ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-600 hover:bg-slate-50'}`}><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-current text-[10px]">✓</span><span>独立小练</span></button></div><div className="mt-5 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">可随时回看。跳过讲解不会自动变成“已掌握”；服务器同步状态显示在页首。</div></aside>
    </div>
  </div>
}
