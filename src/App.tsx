import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, type NavigationType } from 'react-router-dom'
import { Component, Suspense, lazy, useEffect, type ErrorInfo, type ReactNode } from 'react'
import Layout from './components/Layout'
import { routeCourse } from './utils/courses'
import AdaptiveViewport from './components/AdaptiveViewport'
import RouteMotion from './components/RouteMotion'
import ToastContainer from './components/Toast'
import { initXp, useAppStore } from './store/appStore'
import { reportClientError } from './utils/clientErrorReporter'
import { clearTransientUiState, initializeSync } from './utils/sync'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db/db'
import { applyUiMotionPreference } from './utils/uiMotion'

const Companion = lazy(() => import('./pages/Companion'))
const MathFormulas = lazy(() => import('./components/MathFormulas'))
function CoursePage({section, children}:{section:string;children:ReactNode}) {
  const loc=useLocation()
  const course=routeCourse(loc.pathname,loc.search)
  if(!course) return <HomePortal />
  if(course==='math' && section==='vocabulary') return <div key={course} className="academy-route"><MathFormulas /></div>
  if(course==='chinese' && section!=='study' && section!=='ai-teacher' && section!=='lessons' && section!=='practice')
    return <Companion key={section+course} section={section} subject={course}/>
  return <div key={course} className="academy-route">{children}</div>
}

const HomePortal = lazy(() => import('./pages/HomePortal'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Planner = lazy(() => import('./pages/Planner'))
const Practice = lazy(() => import('./pages/Practice'))
const Dictation = lazy(() => import('./pages/Dictation'))
const Vocabulary = lazy(() => import('./pages/Vocabulary'))
const Exam = lazy(() => import('./pages/Exam'))
const WrongBook = lazy(() => import('./pages/WrongBook'))
const Achievements = lazy(() => import('./pages/Achievements'))
const Settings = lazy(() => import('./pages/Settings'))
const Login = lazy(() => import('./pages/Login'))
const Tutorial = lazy(() => import('./pages/Tutorial'))
const VolunteerGoal = lazy(() => import('./pages/VolunteerGoal'))
const ScoreLines = lazy(() => import('./pages/ScoreLines'))
const StudyCenter = lazy(() => import('./pages/StudyCenter'))
const LearningPath = lazy(() => import('./pages/LearningPath'))
const AITeacher = lazy(() => import('./pages/AITeacher'))
const AdminApp = lazy(() => import('./admin/AdminApp'))
const LessonsHome = lazy(() => import('./pages/Lessons').then((module) => ({ default: module.LessonsHome })))
const LessonPlayer = lazy(() => import('./pages/Lessons').then((module) => ({ default: module.LessonPlayer })))

const routeModules: Record<string, () => Promise<unknown>> = {
  '/': () => import('./pages/HomePortal'), '/dashboard': () => import('./pages/Dashboard'), '/planner': () => import('./pages/Planner'),
  '/study': () => import('./pages/StudyCenter'),
  '/volunteer-goal': () => import('./pages/VolunteerGoal'), '/score-lines': () => import('./pages/ScoreLines'), '/learning-path': () => import('./pages/LearningPath'),
  '/lessons': () => import('./pages/Lessons'), '/practice': () => import('./pages/Practice'),
  '/dictation': () => import('./pages/Dictation'), '/vocabulary': () => import('./pages/Vocabulary'),
  '/exam': () => import('./pages/Exam'), '/ai-teacher': () => import('./pages/AITeacher'),
  '/wrongbook': () => import('./pages/WrongBook'), '/stats': () => import('./pages/Dashboard'),
  '/achievements': () => import('./pages/Achievements'), '/settings': () => import('./pages/Settings'),
  '/login': () => import('./pages/Login'), '/tutorial': () => import('./pages/Tutorial'),
}
const prepareRoute = (pathname: string) => (routeModules[pathname.startsWith('/lessons/') ? '/lessons' : pathname] || routeModules['/'])()

/** 区分「应用内刷新」与「关闭程序/标签后重开」：新会话不恢复上次的进行中界面，草稿与历史仍保留。 */
const SESSION_MARKER = 'mate_session_alive';
function resetTransientOnFreshSession() {
  try {
    if (sessionStorage.getItem(SESSION_MARKER) === '1') return;
    sessionStorage.setItem(SESSION_MARKER, '1');
  } catch { return; }
  clearTransientUiState();
}
resetTransientOnFreshSession();

function StudentLayout({ navigationType }: { navigationType: NavigationType }) {
  const location = useLocation()
  return <Layout navigationType={navigationType}><div id="app-route-surface" className="app-route-surface" data-route={location.pathname} data-motion-state="idle" data-motion-mode="initial"><Suspense fallback={<RouteLoading />}><Outlet /></Suspense></div><ToastContainer /></Layout>
}

function RouteLoading({ fullPage = false }: { fullPage?: boolean }) {
  return <div role="status" aria-live="polite" className={fullPage ? 'grid min-h-screen place-items-center bg-slate-50 px-6' : 'mx-auto min-h-[65vh] max-w-6xl px-4 py-8 sm:px-8'}>
    <div className={fullPage ? 'w-full max-w-sm' : 'max-w-2xl'}>
      <p className="text-sm font-medium text-slate-600">正在准备页面…</p>
      <div aria-hidden="true" className="mt-5 space-y-3">
        <div className="h-7 w-2/5 rounded-lg bg-slate-200/70" />
        <div className="h-3 w-4/5 rounded-md bg-slate-200/60" />
        <div className="mt-6 h-40 rounded-2xl border border-slate-200/70 bg-white" />
      </div>
    </div>
  </div>
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null; reportId: string | null; reporting: boolean }> {
  state = { error: null as Error | null, reportId: null as string | null, reporting: false }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application render failed', error, info)
    this.setState({ reporting: true })
    void reportClientError(error, { source: 'react', severity: 'fatal', feature: 'react-render', code: 'REACT_RENDER_ERROR', componentStack: info.componentStack || '' })
      .then((reportId) => this.setState({ reportId, reporting: false }))
  }
  render() {
    if (!this.state.error) return this.props.children
    return <div className="grid h-screen place-items-center bg-slate-100 p-8"><div className="w-full max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-[var(--shadow-dialog)]"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-50 text-xl text-rose-600">!</div><h1 className="mt-4 text-xl font-bold text-slate-950">页面暂时无法继续</h1><p className="mt-2 text-sm leading-6 text-slate-500">已登录账号以服务器存档为准；尚未同步的操作会暂存在当前设备。系统正在记录这次故障，请刷新后检查保存状态。</p><div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-500">{this.state.reporting ? '正在提交脱敏报错…' : this.state.reportId ? `报错编号：${this.state.reportId}` : '报错未能提交，请稍后重试'}</div><button onClick={() => window.location.reload()} className="mt-6 h-10 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700">刷新页面</button></div></div>
  }
}

function StudentApplication() {
  const ready = useAppStore((state) => state.ready)
  useEffect(() => {
    initializeSync().then(initXp).then(() => useAppStore.getState().load()).catch((error) => { void reportClientError(error, { source: 'promise', feature: 'app-initialize', code: 'APP_INITIALIZE_FAILED' }); useAppStore.setState({ ready: true }) })
  }, [])
  if (!ready) return <div className="flex h-screen items-center justify-center bg-slate-100"><div className="text-center"><div className="text-xl font-bold text-slate-900">MATE<span className="text-blue-600">·</span>升本</div><div className="mt-3 text-sm text-slate-400">正在准备学习工作台…</div></div></div>

  return <RouteMotion prepare={prepareRoute}>{(location, navigationType) => <Routes location={location}>
    <Route element={<StudentLayout navigationType={navigationType} />}>
    <Route path="/" element={<HomePortal />} />
    <Route path="/dashboard" element={<Dashboard />} />
    <Route path="/planner" element={<Planner />} />
    <Route path="/volunteer-goal" element={<VolunteerGoal />} />
    <Route path="/score-lines" element={<ScoreLines />} />
    <Route path="/study" element={<CoursePage section="study"><StudyCenter /></CoursePage>} />
    <Route path="/learning-path" element={<LearningPath />} />
    <Route path="/lessons" element={<CoursePage section="lessons"><LessonsHome /></CoursePage>} />
    <Route path="/lessons/:lessonId" element={<LessonPlayer />} />
    <Route path="/practice" element={<CoursePage section="practice"><Practice /></CoursePage>} />
    <Route path="/dictation" element={<Dictation />} />
    <Route path="/vocabulary" element={<CoursePage section="vocabulary"><Vocabulary /></CoursePage>} />
    <Route path="/exam" element={<CoursePage section="exam"><Exam /></CoursePage>} />
    <Route path="/ai-teacher" element={<CoursePage section="ai-teacher"><AITeacher /></CoursePage>} />
    <Route path="/wrongbook" element={<WrongBook />} />
    <Route path="/stats" element={<Navigate to="/dashboard#analytics" replace />} />
    <Route path="/achievements" element={<Achievements />} />
    <Route path="/settings" element={<Settings />} />
    <Route path="/login" element={<Login />} />
    <Route path="/tutorial" element={<Tutorial />} />
    <Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </Routes>}</RouteMotion>
}

function MotionPreferenceBridge() {
  const preference = useLiveQuery(() => db.settings.get('uiMotionPreference'), [])
  useEffect(() => { applyUiMotionPreference(preference?.value) }, [preference?.value])
  return null
}

export default function App() {
  return <BrowserRouter><AppErrorBoundary><AdaptiveViewport><MotionPreferenceBridge /><Routes>
    <Route path="/admin/*" element={<Suspense fallback={<RouteLoading fullPage />}><AdminApp /></Suspense>} />
    <Route path="/*" element={<StudentApplication />} />
  </Routes></AdaptiveViewport></AppErrorBoundary></BrowserRouter>
}
