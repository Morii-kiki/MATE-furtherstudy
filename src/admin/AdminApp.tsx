import { useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import clsx from 'clsx'
import RouteMotion from '../components/RouteMotion'
import BrandMark from '../components/BrandMark'
import BrandLogo from '../components/BrandLogo'
import AdminLogin from './AdminLogin'
import AdminDashboard from './AdminDashboard'
import AdminUsers from './AdminUsers'
import AdminAudit from './AdminAudit'
import AdminQuestions from './AdminQuestions'
import AdminAiSettings from './AdminAiSettings'
import AdminClientErrors from './AdminClientErrors'
import AdminExamGrading from './AdminExamGrading'
import { withShareCodePath } from '../utils/clientErrorReporter'
import { AdminApiError, getAdminAuthStatus, getAdminSession, logoutAdmin, type AdminAuthStatus, type AdminSession } from './adminApi'

const NAV = [
  { to: '/admin', mark: '⌂', label: '工作台', description: '系统概览' },
  { to: '/admin/users', mark: '人', label: '用户管理', description: '账号与会话' },
  { to: '/admin/questions', mark: '题', label: '题库管理', description: '审核与发布' },
  { to: '/admin/errors', mark: '错', label: '用户报错', description: '定位与处理' },
  { to: '/admin/ai', mark: 'AI', label: 'API 配置', description: '模型与密钥' },
  { to: '/admin/exam-grading', mark: '卷', label: '考试阅卷', description: '细则与复核' },
  { to: '/admin/audit', mark: '录', label: '审计日志', description: '操作追踪' },
]

const UPCOMING = [
  { mark: '运', label: '系统运维', phase: '后续' },
]

const ROLE_LABEL: Record<string, string> = { super_admin: '超级管理员' }

function AdminShell({ session, status, onLogout }: { session: AdminSession; status: AdminAuthStatus; onLogout: () => Promise<void> }) {
  const location = useLocation()
  const [loggingOut, setLoggingOut] = useState(false)
  const logout = async () => {
    setLoggingOut(true)
    await onLogout()
    setLoggingOut(false)
  }
  return (
    <div className="admin-shell min-h-screen bg-[#f3f6fa] text-slate-900 lg:flex">
      <aside className="border-b border-slate-800 bg-[#0a1728] text-slate-300 lg:fixed lg:inset-y-0 lg:w-[258px] lg:border-b-0 lg:border-r">
        <div className="flex h-[74px] items-center justify-between border-b border-white/[0.07] px-5 lg:px-6">
          <Link to="/admin" className="flex min-w-0 items-center" aria-label="MATE 学习管理后台首页"><span className="min-w-0"><BrandLogo compact /><small className="mt-1 block text-[10px] font-medium text-slate-500">管理后台</small></span></Link>
          <a href={withShareCodePath('/')} title="返回学习端" aria-label="返回学习端" className="ml-2 rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-white/[0.06] hover:text-white">↗</a>
        </div>
        <nav className="flex gap-2 overflow-x-auto p-3 lg:block lg:space-y-1 lg:overflow-visible lg:px-4 lg:py-6">
          {NAV.map((item) => {
            const active = item.to === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(item.to)
            return <Link key={item.to} to={item.to} aria-current={active ? 'page' : undefined} className={clsx('group flex min-w-max items-center gap-3 rounded-xl px-3 py-2.5 transition lg:min-w-0', active ? 'bg-blue-50 text-blue-700' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800')}><span className={clsx('grid h-8 w-8 place-items-center rounded-lg text-[11px] font-bold', active ? 'bg-white/15' : 'bg-white/[0.05] text-slate-500 group-hover:text-white')}>{item.mark}</span><span className="text-sm font-medium">{item.label}</span><span className={clsx('ml-auto hidden text-[10px] lg:block', active ? 'text-blue-600' : 'text-slate-600')}>{item.description}</span></Link>
          })}
          <div className="hidden lg:block"><div className="mb-2 mt-8 px-3 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-600">后续建设</div>{UPCOMING.map((item) => <div key={item.label} title="按照后台规划分阶段建设" className="flex cursor-not-allowed items-center gap-3 rounded-xl px-3 py-2.5 text-slate-600"><span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.025] text-[10px] font-bold">{item.mark}</span><span className="text-sm">{item.label}</span><span className="ml-auto rounded bg-white/[0.04] px-1.5 py-0.5 text-[9px]">{item.phase}</span></div>)}</div>
        </nav>
        <div className="hidden border-t border-white/[0.07] p-4 lg:absolute lg:inset-x-0 lg:bottom-0 lg:block">
          <div className="rounded-xl bg-white/[0.04] p-3"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-slate-700 text-xs font-semibold text-white">{session.admin.username.slice(0, 1).toUpperCase()}</span><div className="min-w-0 flex-1"><strong className="block truncate text-xs text-slate-200">{session.admin.username}</strong><span className="text-[10px] text-slate-500">{ROLE_LABEL[session.admin.role] || session.admin.role}</span></div><button onClick={logout} disabled={loggingOut} title="退出登录" className="rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-white/[0.06] hover:text-white">退出</button></div></div>
        </div>
      </aside>
      <div className="min-w-0 flex-1 lg:ml-[258px]">
        <header className="sticky top-0 z-20 flex h-[74px] items-center justify-between border-b border-slate-200/80 bg-white/90 px-5 sm:px-8">
          <div><div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Administration</div><div className="mt-0.5 text-sm font-semibold text-slate-800">{NAV.find((item) => item.to === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(item.to))?.label || '管理后台'}</div></div>
          <div className="flex items-center gap-3"><span className={clsx('hidden items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-medium sm:inline-flex', status.secureTransport ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700')}><i className={clsx('h-1.5 w-1.5 rounded-full', status.secureTransport ? 'bg-emerald-500' : 'bg-blue-500')} />{status.secureTransport ? 'HTTPS 安全连接' : '本机开发连接'}</span><span className="h-5 w-px bg-slate-200" /><button onClick={logout} disabled={loggingOut} className="text-xs font-medium text-slate-500 hover:text-slate-950 lg:hidden">退出</button><span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-950 text-xs font-semibold text-white">{session.admin.username.slice(0, 1).toUpperCase()}</span></div>
        </header>
        <RouteMotion surfaceId="admin-route-surface">{(displayLocation) => <div id="admin-route-surface" className="admin-route-surface" data-route={displayLocation.pathname} data-motion-state="idle" data-motion-mode="initial"><Routes location={displayLocation}>
          <Route index element={<AdminDashboard />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="questions" element={<AdminQuestions />} />
          <Route path="errors" element={<AdminClientErrors />} />
          <Route path="ai" element={<AdminAiSettings />} />
          <Route path="exam-grading" element={<AdminExamGrading />} />
          <Route path="audit" element={<AdminAudit />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes></div>}</RouteMotion>
      </div>
    </div>
  )
}

export default function AdminApp() {
  const [status, setStatus] = useState<AdminAuthStatus | null>(null)
  const [session, setSession] = useState<AdminSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [fatalError, setFatalError] = useState('')

  useEffect(() => {
    let active = true
    const initialize = async () => {
      try {
        const authStatus = await getAdminAuthStatus()
        const current = authStatus.configured ? await getAdminSession() : null
        if (active) { setStatus(authStatus); setSession(current) }
      } catch (error) {
        if (active) setFatalError(error instanceof AdminApiError ? error.message : '后台初始化失败')
      } finally {
        if (active) setLoading(false)
      }
    }
    void initialize()
    return () => { active = false }
  }, [])

  useEffect(() => {
    const authLost = () => setSession(null)
    window.addEventListener('mate:admin-auth-lost', authLost)
    return () => window.removeEventListener('mate:admin-auth-lost', authLost)
  }, [])

  if (loading) return <div className="grid min-h-screen place-items-center bg-slate-50 text-slate-500"><div className="text-center"><BrandMark size={48} className="mx-auto" /><p className="mt-4 text-sm">正在建立安全后台会话…</p></div></div>
  if (fatalError || !status) return <div className="grid min-h-screen place-items-center bg-slate-950 p-6 text-white"><div className="max-w-md rounded-2xl border border-white/10 bg-white/[0.05] p-7 text-center"><h1 className="text-lg font-semibold">后台服务暂时不可用</h1><p className="mt-2 text-sm leading-6 text-slate-400">{fatalError || '无法读取后台状态'}</p><button onClick={() => window.location.reload()} className="mt-5 h-10 rounded-lg bg-blue-600 px-5 text-sm font-medium">重新连接</button></div></div>
  if (!session) return <AdminLogin status={status} onLogin={setSession} />
  return <AdminShell session={session} status={status} onLogout={async () => { try { await logoutAdmin() } catch { /* local state must still be cleared */ } setSession(null) }} />
}
