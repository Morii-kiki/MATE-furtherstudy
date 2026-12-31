import { useState, type FormEvent } from 'react'
import type { AdminAuthStatus, AdminSession } from './adminApi'
import { AdminApiError, loginAdmin } from './adminApi'
import BrandLogo from '../components/BrandLogo'
import { withShareCodePath } from '../utils/clientErrorReporter'

export default function AdminLogin({ status, onLogin }: { status: AdminAuthStatus; onLogin: (session: AdminSession) => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!status.configured || !status.transportAllowed) return
    setSubmitting(true)
    setError('')
    try {
      onLogin(await loginAdmin(username.trim(), password))
    } catch (requestError) {
      setError(requestError instanceof AdminApiError ? requestError.message : '登录失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="admin-login min-h-screen bg-slate-50 text-slate-800">

      <div className="relative mx-auto grid min-h-screen max-w-[1180px] items-center gap-14 px-6 py-12 lg:grid-cols-[1.1fr_420px] lg:px-10">
        <section className="hidden lg:block">
          <div className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-400" /> MATE CONTROL CENTER
          </div>
          <h1 className="mt-8 max-w-2xl text-4xl font-semibold leading-[1.35] tracking-[-0.035em] text-slate-800">让内容、用户与服务状态<br />始终清楚可控。</h1>
          <p className="mt-6 max-w-xl text-base leading-8 text-slate-400">独立管理员身份、最小权限、敏感操作审计。后台不会读取用户完整学习内容，也不会在浏览器中保存管理员令牌。</p>
          <div className="mt-12 grid max-w-xl grid-cols-3 gap-3">
            {[['独立认证', '与学生账号隔离'], ['操作留痕', '关键变更可追查'], ['安全会话', '8 小时自动过期']].map(([title, note]) => <div key={title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4"><strong className="block text-sm text-slate-100">{title}</strong><span className="mt-1 block text-xs leading-5 text-slate-500">{note}</span></div>)}
          </div>
        </section>

        <section className="w-full rounded-[22px] border border-slate-200 bg-white p-7 text-slate-900 shadow-[var(--shadow-dialog)] sm:p-9">
          <div className="flex items-center justify-between">
            <div><BrandLogo /><p className="mt-2 text-xs text-slate-400">管理后台 · 授权人员专用入口</p></div>
          </div>
          <div className="mt-9"><h2 className="text-2xl font-bold tracking-[-0.035em]">管理员登录</h2><p className="mt-2 text-sm text-slate-500">登录行为与后续管理操作均会进入审计记录。</p></div>

          {!status.configured && <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900"><strong className="block">尚未初始化管理员</strong><span className="text-amber-700">请由服务器管理工程师按上线说明完成一次性账号初始化。</span></div>}
          {!status.transportAllowed && <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-900"><strong className="block">当前连接不允许登录</strong><span className="text-rose-700">后台密码只允许通过 HTTPS 或本机开发地址提交。请先完成 HTTPS 配置。</span></div>}

          <form className="mt-7 space-y-5" onSubmit={submit}>
            <label className="block"><span className="mb-2 block text-xs font-semibold text-slate-600">管理员账号</span><input autoFocus autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} disabled={!status.configured || !status.transportAllowed} className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:shadow-[0_0_0_3px_rgb(37_99_235/.12)] disabled:bg-slate-100" placeholder="请输入管理员账号" /></label>
            <label className="block"><span className="mb-2 block text-xs font-semibold text-slate-600">密码</span><input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} disabled={!status.configured || !status.transportAllowed} className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:shadow-[0_0_0_3px_rgb(37_99_235/.12)] disabled:bg-slate-100" placeholder="请输入密码" /></label>
            {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2.5 text-xs text-rose-700">{error}</p>}
            <button disabled={submitting || !username.trim() || !password || !status.configured || !status.transportAllowed} className="flex h-12 w-full items-center justify-center rounded-xl bg-blue-600 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45">{submitting ? '正在验证…' : '安全登录 →'}</button>
          </form>
          <div className="mt-7 flex items-center justify-between border-t border-slate-100 pt-5 text-[11px] text-slate-400"><span>HttpOnly · SameSite=Strict</span><a href={withShareCodePath('/')} className="font-medium text-slate-600 hover:text-blue-600">返回学习端</a></div>
        </section>
      </div>
    </main>
  )
}
