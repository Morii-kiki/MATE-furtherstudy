import Login from '../pages/Login'
import { Link, useLocation, useNavigationType } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { db } from '../db/db'
import { calcStreak, todayStr, daysBetween } from '../utils/date'
import { getLevel } from '../utils/xp'
import { useAppStore } from '../store/appStore'
import {
  isLoggedIn,
  getUsername,
  getToken,
  clearAuth,
  synchronize,
  getSyncStatus,
  SYNC_CHANGED_EVENT,
  fetchMe,
  AUTH_CHANGED_EVENT,
} from '../utils/sync'
import { pushToast } from '../store/toastStore'
import { monitoredFetch } from '../utils/clientErrorReporter'
import { routeCourse, labels, captions, studyUrl } from '../utils/courses'
import { useUiReducedMotion } from '../utils/uiMotion'
import FirstSteps from './FirstSteps'
import { useAdaptiveViewport } from '../utils/adaptiveViewportContext'

const ICON_PATHS = {
  pen: 'M3 21l3-7 11-11q1-1 2 0l2 2q1 1 0 2L10 18zM6 14l4 4M14 6l4 4M14 21h7',
  function: 'M4 19h17M6 21V3M3 15C10 15 9 6 14 6S17 14 21 10',
  pulse: 'M3 13h4l3-8 4 14 3-8 2 2h3M3 3h18M3 22h18',
  dashboard: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  journey: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15M15 6v15',
  school: 'M3 21h18M5 21V9l7-5 7 5v12M8 11h1M15 11h1M8 15h1M15 15h1M10 21v-3h4v3M12 4V2',
  path: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM16 8l-3 5-5 3 3-5 5-3Z',
  calendar: 'M8 3v4M16 3v4M4 10h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1ZM8 14h2M14 14h2M8 18h2',
  play: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM10 8l6 4-6 4V8Z',
  target: 'M20 10a8 8 0 1 1-6-6M16 10a4 4 0 1 1-3-2M12 12l8-8M16 4h4v4',
  book: 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1ZM12 6v14',
  language: 'M3 5h11M8 3v2M12 5c-1 6-4 9-8 11M5 8c1 3 4 6 7 7M13 21l4-10 4 10M15 17h4',
  paper: 'M6 3h9l4 4v14H6V3ZM14 3v5h5M9 12h7M9 16h7',
  chat: 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2ZM8 9h8M8 13h5',
  notebook: 'M7 3h13v18H7V3ZM4 7h5M4 12h5M4 17h5M12 8h4M12 12h4',
  chart: 'M4 3v17h17M8 15l4-5 4 2 4-7',
  trophy: 'M8 3h8v5a4 4 0 0 1-8 0V3ZM8 5H4v2a4 4 0 0 0 4 4M16 5h4v2a4 4 0 0 1-4 4M12 12v6M8 21v-3h8v3H8Z',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9 9a3 3 0 0 1 6 0c0 2-3 2-3 4M12 17h.01',
  settings: 'M10 3h4l1 3 3 1 3-1 2 3-2 2v3l2 2-2 3-3-1-3 1-1 3h-4l-1-3-3-1-3 1-2-3 2-2v-3L1 9l2-3 3 1 3-1 1-3ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6 6 18',
  chevron: 'm9 5 7 7-7 7',
  cloud: 'M7 18a4 4 0 0 1-1-8 6 6 0 0 1 12-1 4.5 4.5 0 0 1 0 9H7Z',
} as const

export function NavIcon({ name, className = '' }: { name: keyof typeof ICON_PATHS; className?: string }) {
  return <svg className={`nav-icon ${className}`} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={ICON_PATHS[name]} /></svg>
}

const NAV = [
  ['概览', '/', 'dashboard', '学习中心', 'STUDY CENTER'],
  ['概览', '/planner', 'calendar', '计划任务', 'STUDY RHYTHM'],
  ['概览', '/dashboard', 'pulse', '今日学习', 'TODAY'],
  ['学科', studyUrl('chinese'), 'pen', '语文', 'CHINESE'],
  ['学科', studyUrl('math'), 'function', '高数', 'MATHEMATICS'],
  ['学科', studyUrl('english'), 'book', '英语', 'ENGLISH'],
  ['升学', '/volunteer-goal', 'school', '志愿目标', 'GOALS'],
  ['升学', '/score-lines', 'chart', '分数线', 'ADMISSIONS'],
  ['升学', '/learning-path', 'path', '升本规划', 'STUDY PLAN'],
] as const
const TABS = [
  ['/lessons','play','跟着学 · 讲课'],
  ['/practice','target','随机练习'],
  ['/vocabulary','book','单词表'],
  ['/exam','paper','历年真题'],
  ['/ai-teacher','chat','AI 老师辅导'],
] as const
const PAGES: Record<string, [string, string]> = {
  '/settings':['设置','PREFERENCES'], '/wrongbook':['总错题本','REVIEW'],
  '/achievements':['成就','ACHIEVEMENTS'], '/login':['登录','ACCOUNT'],
  '/tutorial':['使用帮助','HELP'],
}
const SECTIONS: Record<string, [string, string][]> = {
  '/settings': [['appearance','使用偏好'],['goals','学习目标'],['ai','AI 设置'],['cloud','账号存档']],
  '/dashboard': [['','今日任务'],['analytics','学习统计']],
}

export default function Layout({ children, navigationType: suppliedNavigationType }: { children: React.ReactNode; navigationType?: ReturnType<typeof useNavigationType> }) {
  const loc = useLocation()
  const course = routeCourse(loc.pathname, loc.search)
  const tabs = course === 'chinese' ? TABS.filter(([path]) => path !== '/vocabulary') : TABS
  const current = course ? studyUrl(course) : loc.pathname === '/study' ? '/' : loc.pathname
  const item = NAV.find(([,to]) => to === current)
  const [title, caption] = course ? [labels[course], captions[course]] : item ? [item[3],item[4]] : PAGES[current] || ['学习中心','STUDY CENTER']
  const reduced = useUiReducedMotion()
  const highlight = useRef<HTMLSpanElement>(null)
  const loginPanel = useRef<HTMLDialogElement>(null)
  const account = useRef<HTMLDetailsElement>(null)
  const [showHelp, setShowHelp] = useState(false)
  const [openedLogin,setOpenedLogin]=useState(false)
  const routerNavigationType = useNavigationType()
  // Routes with an explicit location report POP internally; retain the real navigation action.
  const navigationType = suppliedNavigationType ?? routerNavigationType
  // 站内返回目标：记住进入当前页面前的站内路径，避免 history.back 退到站外或不相关页面
  const currentPath = loc.pathname + loc.search
  const [appBackHref, setAppBackHref] = useState<string | null>(null)
  const lastPathRef = useRef(currentPath)
  useEffect(() => {
    if (navigationType !== 'POP' && currentPath !== lastPathRef.current) setAppBackHref(lastPathRef.current)
    lastPathRef.current = currentPath
  }, [currentPath, navigationType])
  const wrongbookBackHref = appBackHref && appBackHref !== currentPath && !appBackHref.startsWith('/login') ? appBackHref : '/'
  const mainRef = useRef<HTMLElement>(null)
  const scrollPositions = useRef(new Map<string, number>())
  const scrollLocation = useRef({ key: loc.key, path: `${loc.pathname}${loc.search}` })
  const xp = useAppStore((s) => s.xp)
  const settings = useAppStore((s) => s.settings)
  const homeStage = useAppStore((s) => s.homeStage)
  const visibleNav = NAV.filter(([group]) => group !== '升学' || homeStage !== 'basic')
  const checkins = useLiveQuery(() => db.checkins.toArray(), [], [])
  const checked = useMemo(() => new Set(checkins.map((c) => c.date)), [checkins])
  const streak = useMemo(() => calcStreak(checked), [checked])
  const level = useMemo(() => getLevel(xp), [xp])
  const today = todayStr()
  const doneToday = checked.has(today)

  const [loggedIn, setLoggedIn] = useState(isLoggedIn())
  const [username, setUsername] = useState(getUsername() || '')
  const [sync, setSync] = useState(getSyncStatus)
  const [menuOpen, setMenuOpen] = useState(false)
  const { compact: mobile } = useAdaptiveViewport()
  const sidebarRef = useRef<HTMLElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { const update = () => setSync(getSyncStatus()); window.addEventListener(SYNC_CHANGED_EVENT, update); return () => window.removeEventListener(SYNC_CHANGED_EVENT, update) }, [])
  useEffect(() => {
    setMenuOpen(false)
    if (account.current) account.current.open = false
  }, [loc.key])
  useEffect(() => {
    const hide = (e: Event) => {
      if (account.current && (e instanceof KeyboardEvent ? e.key === 'Escape' : !account.current.contains(e.target as Node))) account.current.open = false
    }
    const guide = () => setShowHelp(true)
    document.addEventListener('pointerdown', hide)
    document.addEventListener('keydown', hide)
    window.addEventListener('academy:guide',guide)
    return () => {
      document.removeEventListener('pointerdown',hide)
      document.removeEventListener('keydown',hide)
      window.removeEventListener('academy:guide',guide)
    }
  }, [])
  useLayoutEffect(() => {
    const mark = highlight.current
    const active = sidebarRef.current?.querySelector<HTMLElement>('nav [aria-current]')
    if (!mark) return
    if (!active) { mark.hidden = true; return }
    const update = () => {
      mark.style.transform = 'translateY(' + active.offsetTop + 'px)'
      mark.style.height = active.offsetHeight + 'px'
      mark.hidden = false
    }
    update()
    const resize = new ResizeObserver(update)
    resize.observe(active)
    if (mark.parentElement) resize.observe(mark.parentElement)
    return () => resize.disconnect()
  }, [current, mobile, homeStage])

  useLayoutEffect(() => {
    const main = mainRef.current
    if (!main) return
    const savePosition = () => scrollPositions.current.set(scrollLocation.current.key, main.scrollTop)
    main.addEventListener('scroll', savePosition, { passive: true })
    return () => main.removeEventListener('scroll', savePosition)
  }, [])

  useLayoutEffect(() => {
    const main = mainRef.current
    if (!main) return
    const path = `${loc.pathname}${loc.search}`
    const samePage = scrollLocation.current.path === path
    const saved = scrollPositions.current.get(loc.key)
    scrollLocation.current = { key: loc.key, path }
    if (samePage && !loc.hash && navigationType !== 'POP') return
    const top = navigationType === 'POP' ? saved ?? 0 : samePage ? main.scrollTop : 0
    let anchor = ''
    if (loc.hash && !(navigationType === 'POP' && saved !== undefined)) {
      try { anchor = decodeURIComponent(loc.hash.slice(1)) } catch { anchor = loc.hash.slice(1) }
    }
    const restore = () => {
      if (anchor) {
        const target = document.getElementById(anchor)
        if (!target || !main.contains(target)) return false
        target.scrollIntoView({ block: 'start', behavior: 'instant' })
        return true
      }
      main.scrollTop = top
      return main.scrollHeight - main.clientHeight >= top - 1
    }
    if (!samePage) main.scrollTop = 0
    if (scrollPositions.current.size > 80) scrollPositions.current.delete(scrollPositions.current.keys().next().value!)
    if (restore()) return
    // Lazy pages may be shorter than their saved position until their content arrives.
    const observer = new MutationObserver(() => { if (restore()) stop() })
    const stop = () => {
      observer.disconnect()
      window.clearTimeout(timeout)
      main.removeEventListener('wheel', stop)
      main.removeEventListener('touchstart', stop)
      main.removeEventListener('pointerdown', stop)
      main.removeEventListener('keydown', stop)
    }
    const timeout = window.setTimeout(stop, 1000)
    observer.observe(main, { childList: true, subtree: true })
    main.addEventListener('wheel', stop, { passive: true })
    main.addEventListener('touchstart', stop, { passive: true })
    main.addEventListener('pointerdown', stop, { passive: true })
    main.addEventListener('keydown', stop)
    return stop
  }, [loc.key, loc.pathname, loc.search, loc.hash, navigationType])

  useEffect(() => {
    if (!mobile) setMenuOpen(false)
  }, [mobile])

  useEffect(() => {
    if (!mobile || !menuOpen) return
    const sidebar = sidebarRef.current
    if (!sidebar) return
    const main = mainRef.current
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : menuButtonRef.current
    const focusable = () => Array.from(sidebar.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex="0"]')).filter((element) => element.getClientRects().length > 0)
    const frame = requestAnimationFrame(() => focusable()[0]?.focus())
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMenuOpen(false)
        return
      }
      if (event.key !== 'Tab') return
      const elements = focusable()
      const first = elements[0]
      const last = elements[elements.length - 1]
      if (!first || !last) return
      if (event.shiftKey && (document.activeElement === first || !sidebar.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !sidebar.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('keydown', handleKey)
      if (previousFocus?.isConnected && previousFocus.getClientRects().length) previousFocus.focus({ preventScroll: true })
      else if (main?.isConnected) main.focus({ preventScroll: true })
    }
  }, [mobile, menuOpen])

  useEffect(() => {
    if (!loggedIn) return
    fetchMe().then((m) => {
      if (m.expired) {
        clearAuth()
        setLoggedIn(false)
        return
      }
      setUsername(m.username || '')
      // Transient failures do not invalidate credentials.
    })
  }, [loggedIn])

  useEffect(() => {
    const refreshAuth = () => {
      setLoggedIn(isLoggedIn())
      setUsername(getUsername() || '')
    }
    window.addEventListener(AUTH_CHANGED_EVENT, refreshAuth)
    window.addEventListener('storage', refreshAuth)
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, refreshAuth)
      window.removeEventListener('storage', refreshAuth)
    }
  }, [])

  // Saving is automatic; recovery actions live in the account save center.

  const doLogout = async () => {
    await synchronize()
    if (getSyncStatus().phase !== 'saved' && !window.confirm('仍有未保存到服务器的记录，已保留在此账号的离线缓存。确定退出吗？')) return
    const token = getToken()
    if (token) {
      try { await monitoredFetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }, { feature: 'user-logout' }) } catch { /* ignore */ }
    }
    clearAuth()
    setLoggedIn(false)

    pushToast({ icon: '👋', title: '已退出登录' })
  }

  const drawerOpen = mobile && menuOpen
  const countdown = settings.examDate ? daysBetween(today, settings.examDate) : null


  const onTab = loc.pathname === '/dictation' ? '/vocabulary' : loc.pathname.startsWith('/lessons/') || loc.pathname === '/study' ? '/lessons' : loc.pathname
  const backParams = new URLSearchParams()
  backParams.set('subject', 'english')
  const dictationSearch = new URLSearchParams(loc.search)
  for (const key of ['scope', 'suffix']) {
    const value = dictationSearch.get(key)
    if (value) backParams.set(key, value)
  }
  const dictationBackHref = `/vocabulary?${backParams.toString()}`
  const lessonBackHref = course ? `/lessons?subject=${course}` : '/lessons'
  const titleUnderlined = loc.pathname === '/study' && !!course
  return <div className={'app-shell academy' + (drawerOpen ? ' nav-open' : '')} data-layout={mobile ? 'compact' : 'wide'} data-reduced={reduced}>
    <button type="button" className="mobile-nav-backdrop" aria-label="关闭侧栏" inert={!drawerOpen} onClick={() => setMenuOpen(false)} />
    <aside ref={sidebarRef} id="app-sidebar" className="app-sidebar academy-side" role={drawerOpen ? 'dialog' : undefined} aria-label="学习导航" aria-modal={drawerOpen || undefined} inert={mobile && !drawerOpen}>
      <div className="academy-brand">
        <Link to="/" aria-label="MATE 学习中心" onClick={()=>setMenuOpen(false)}><img src="/brand/academy-mark.png" alt="MATE" /></Link>
        {mobile && <button onClick={()=>setMenuOpen(false)} aria-label="收起导航"><NavIcon name="close" /></button>}
      </div>
      <nav className="academy-rail">
        <span className="academy-highlight" ref={highlight} hidden aria-hidden="true" />
        {visibleNav.map(([group,to,icon,label],i) => <div key={to}>
          {(i === 0 || visibleNav[i-1][0] !== group) && <p>{group}</p>}
          <Link to={to} aria-current={current === to ? 'page' : undefined} onClick={()=>setMenuOpen(false)}><NavIcon name={icon} />{label}</Link>
        </div>)}
      </nav>
    </aside>
    <div className="academy-column" inert={drawerOpen}>
      <header className="academy-bar">
        {mobile && <button ref={menuButtonRef} aria-label="打开导航" aria-controls="app-sidebar" aria-expanded={drawerOpen} onClick={()=>setMenuOpen(true)}><NavIcon name="menu" /></button>}
        {loc.pathname === '/dictation' && <Link to={dictationBackHref} className="academy-back-link" aria-label="返回单词表" title="返回单词表"><span aria-hidden="true">←</span>返回单词表</Link>}
        {loc.pathname.startsWith('/lessons/') && <Link to={lessonBackHref} className="academy-back-link" aria-label="返回全部课程" title="返回全部课程"><span aria-hidden="true">←</span>全部课程</Link>}
        {loc.pathname === '/wrongbook' && <Link to={wrongbookBackHref} className="academy-back-link" aria-label={appBackHref && wrongbookBackHref !== '/' ? '返回上一页' : '返回首页'} title={appBackHref && wrongbookBackHref !== '/' ? '返回上一页' : '返回首页'}><span aria-hidden="true">←</span>{appBackHref && wrongbookBackHref !== '/' ? '返回上一页' : '返回首页'}</Link>}
        <div className="academy-title"><span>{caption}</span><h1>{course ? <Link to={studyUrl(course)} data-current={titleUnderlined ? 'true' : undefined} aria-current={titleUnderlined ? 'page' : undefined}>{title}</Link> : title}</h1></div>
        {course ? <nav aria-label="学科功能" className="academy-tabs">{tabs.map(([path,icon,label])=>
          <Link key={path} to={path+'?subject='+course} aria-current={!titleUnderlined && onTab===path ? 'page' : undefined}><NavIcon name={path==='/vocabulary' && course==='math' ? 'function' : icon}/>{path==='/vocabulary' && course==='math' ? '公式' : label}</Link>)}</nav> :
          SECTIONS[current] && <nav aria-label="页面分区" className="academy-tabs">{SECTIONS[current].map(([id,label],idx)=>
            <Link key={id} to={current+(id?'#'+id:'')} aria-current={(loc.hash ? loc.hash==='#'+id : idx===0) ? 'location' : undefined}>{label}</Link>)}</nav>}
        <div className="academy-tools">
          <Link aria-label="总错题本" title="总错题本" aria-current={loc.pathname === '/wrongbook' ? 'page' : undefined} to="/wrongbook"><NavIcon name="notebook"/><span>错题本</span></Link>
          <Link aria-label="成就" title="成就" aria-current={loc.pathname === '/achievements' ? 'page' : undefined} to="/achievements"><NavIcon name="trophy"/></Link>
          <Link aria-label="设置" title="设置" aria-current={loc.pathname === '/settings' ? 'page' : undefined} to="/settings"><NavIcon name="settings"/></Link>
          <i />
          {loggedIn ? <details ref={account} className="academy-profile">
            <summary aria-label="账号与存档">{(username || 'M').slice(0,1).toUpperCase()}</summary>
            <div>
              <strong>{username}</strong>
              <span>Lv.{level.level} · {xp} XP　连续 {streak} 天</span>
              {countdown !== null && <Link to="/dashboard">考试倒计时　{countdown} 天</Link>}
              {!doneToday && <Link to="/dashboard">今日打卡</Link>}
              <Link to="/settings#cloud"><NavIcon name="cloud" />{sync.message}</Link>
              <button onClick={doLogout}>退出登录</button>
            </div>
          </details> : <Link className="academy-login" onClick={e=>{if(loc.pathname!=='/login' && !e.metaKey && !e.ctrlKey){e.preventDefault();setOpenedLogin(true);loginPanel.current?.showModal()}}} to={course?'/login?study='+course:'/login'}>登录</Link>}
        </div>
      </header>
      <main ref={mainRef} id="app-main" className="app-main" tabIndex={-1} data-route={loc.pathname}>{children}</main>
    </div>
    {!loggedIn && loc.pathname!=='/login' && <dialog aria-label="登录或注册" ref={loginPanel} onClose={()=>setOpenedLogin(false)} className="academy-login-drawer" onClick={e=>{if(e.target===e.currentTarget && e.clientX<e.currentTarget.getBoundingClientRect().left)loginPanel.current?.close()}}>
      <button aria-label="关闭登录" onClick={()=>loginPanel.current?.close()}><NavIcon name="close"/></button>
      {openedLogin && <Login panel/>}
    </dialog>}
    {loggedIn && !settings.academyIntro || showHelp ? <FirstSteps replay={showHelp} onClose={()=>setShowHelp(false)} /> : null}
  </div>
}
