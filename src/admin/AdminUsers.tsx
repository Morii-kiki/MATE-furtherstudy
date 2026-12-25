import { useCallback, useEffect, useState, type FormEvent } from 'react'
import clsx from 'clsx'
import { AdminApiError, getAdminUsers, revokeAdminUserSessions, updateAdminUserStatus, type AdminUser } from './adminApi'

const dateTime = (value: number | null) => value ? new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : '—'

type PendingAction = { kind: 'status'; user: AdminUser; nextStatus: 'active' | 'suspended' } | { kind: 'sessions'; user: AdminUser }

function ActionDialog({ action, onClose, onComplete }: { action: PendingAction; onClose: () => void; onComplete: (message: string) => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const isSuspend = action.kind === 'status' && action.nextStatus === 'suspended'
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (action.kind === 'status' && reason.trim().length < 4) return
    setSaving(true)
    setError('')
    try {
      if (action.kind === 'sessions') {
        const result = await revokeAdminUserSessions(action.user.username)
        onComplete(`已下线 ${action.user.username} 的 ${result.revoked} 个会话`)
      } else {
        await updateAdminUserStatus(action.user.username, action.nextStatus, reason.trim())
        onComplete(action.nextStatus === 'suspended' ? `已停用用户 ${action.user.username}` : `已恢复用户 ${action.user.username}`)
      }
    } catch (requestError) {
      setError(requestError instanceof AdminApiError ? requestError.message : '操作失败，请稍后重试')
    } finally { setSaving(false) }
  }
  return <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-5" onMouseDown={onClose}><form onSubmit={submit} onMouseDown={(event) => event.stopPropagation()} className="w-full max-w-md overflow-hidden rounded-2xl border border-white/60 bg-white shadow-[0_28px_90px_rgb(15_23_42/.28)]"><div className="border-b border-slate-100 px-6 py-5"><div className={clsx('mb-4 grid h-10 w-10 place-items-center rounded-xl text-sm font-bold', isSuspend ? 'bg-rose-100 text-rose-700' : action.kind === 'sessions' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700')}>{isSuspend ? '停' : action.kind === 'sessions' ? '退' : '启'}</div><h2 className="text-lg font-bold text-slate-950">{isSuspend ? '停用用户账号' : action.kind === 'sessions' ? '下线全部会话' : '恢复用户账号'}</h2><p className="mt-2 text-sm leading-6 text-slate-500">目标用户：<strong className="font-semibold text-slate-800">{action.user.username}</strong>{isSuspend ? '。停用后现有会话会立即失效，用户也无法重新登录。' : action.kind === 'sessions' ? '。账号状态不变，但所有设备需要重新登录。' : '。恢复后用户可以重新登录。'}</p></div><div className="px-6 py-5">{action.kind === 'status' && <label><span className="mb-2 block text-xs font-semibold text-slate-600">操作原因 <span className="font-normal text-slate-400">（至少 4 个字，写入审计）</span></span><textarea autoFocus value={reason} onChange={(event) => setReason(event.target.value.slice(0, 200))} rows={3} placeholder={isSuspend ? '例如：异常请求，等待人工核实' : '例如：身份已核实，恢复正常使用'} className="w-full resize-none rounded-xl border border-slate-300 px-3 py-2.5 text-sm leading-6 outline-none focus:border-blue-500 focus:shadow-[0_0_0_3px_rgb(37_99_235/.12)]" /><div className="mt-1 text-right text-[10px] text-slate-400">{reason.length}/200</div></label>}{error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}</div><div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-6 py-4"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-600 hover:bg-slate-50">取消</button><button disabled={saving || (action.kind === 'status' && reason.trim().length < 4)} className={clsx('h-10 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-45', isSuspend ? 'bg-rose-600 hover:bg-rose-700' : action.kind === 'sessions' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700')}>{saving ? '正在处理…' : '确认执行'}</button></div></form></div>
}

export default function AdminUsers() {
  const [draftQuery, setDraftQuery] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [users, setUsers] = useState<AdminUser[]>([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [action, setAction] = useState<PendingAction | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await getAdminUsers({ query, status, page, pageSize: 20 })
      setUsers(result.items); setTotal(result.total); setPages(result.pages)
    } catch (requestError) {
      setError(requestError instanceof AdminApiError ? requestError.message : '读取用户列表失败')
    } finally { setLoading(false) }
  }, [page, query, status])

  useEffect(() => { void load() }, [load])
  const search = (event: FormEvent) => { event.preventDefault(); setPage(1); setQuery(draftQuery.trim()) }
  const completed = (message: string) => { setAction(null); setNotice(message); void load(); window.setTimeout(() => setNotice(''), 4000) }

  return <main className="mx-auto max-w-[1380px] px-5 py-7 sm:px-8 sm:py-9">
    <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-600">User operations</p><h1 className="mt-1 text-3xl font-bold tracking-[-0.045em] text-slate-950">用户管理</h1><p className="mt-2 text-sm text-slate-500">只管理账号状态、会话与云存档摘要，不查看用户的完整私人学习内容。</p></div>
    {notice && <div role="status" className="mt-6 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"><span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-600 text-[10px] text-white">✓</span>{notice}</div>}
    {error && <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

    <section className="mt-7 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgb(15_23_42/.03)]">
      <div className="flex flex-col gap-4 border-b border-slate-100 p-5 lg:flex-row lg:items-center lg:justify-between"><form onSubmit={search} className="flex min-w-0 flex-1 gap-2"><input value={draftQuery} onChange={(event) => setDraftQuery(event.target.value)} placeholder="搜索用户名" className="h-10 w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none placeholder:text-slate-400 focus:border-blue-500 focus:shadow-[0_0_0_3px_rgb(37_99_235/.1)]" /><button className="h-10 rounded-lg bg-slate-950 px-4 text-xs font-semibold text-white hover:bg-slate-800">搜索</button>{query && <button type="button" onClick={() => { setDraftQuery(''); setQuery(''); setPage(1) }} className="h-10 px-2 text-xs text-slate-400 hover:text-slate-700">清除</button>}</form><div className="inline-flex w-fit rounded-lg border border-slate-200 bg-slate-100 p-1">{[['all', '全部'], ['active', '正常'], ['suspended', '已停用']].map(([value, label]) => <button key={value} onClick={() => { setStatus(value); setPage(1) }} className={clsx('h-8 rounded-md px-3 text-xs font-medium transition', status === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900')}>{label}</button>)}</div></div>
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3"><span className="text-xs text-slate-500">共 <strong className="font-semibold text-slate-800">{total}</strong> 个匹配用户</span><span className="text-[11px] text-slate-400">密码、哈希与存档正文始终不回显</span></div>

      <div className="overflow-x-auto"><table className="w-full min-w-[940px] text-left"><thead><tr className="border-b border-slate-100 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-400"><th className="px-5 py-3">用户</th><th className="px-4 py-3">状态</th><th className="px-4 py-3">注册时间</th><th className="px-4 py-3">最近登录</th><th className="px-4 py-3">会话</th><th className="px-4 py-3">云存档</th><th className="px-5 py-3 text-right">操作</th></tr></thead><tbody>{users.map((user) => <tr key={user.username} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"><td className="px-5 py-4"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-100 text-xs font-bold text-slate-600">{user.username.slice(0, 1).toUpperCase()}</span><strong className="text-sm font-semibold text-slate-900">{user.username}</strong></div></td><td className="px-4 py-4"><span className={clsx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium', user.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700')}><i className={clsx('h-1.5 w-1.5 rounded-full', user.status === 'active' ? 'bg-emerald-500' : 'bg-rose-500')} />{user.status === 'active' ? '正常' : '已停用'}</span></td><td className="px-4 py-4 text-xs text-slate-500">{dateTime(user.createdAt)}</td><td className="px-4 py-4 text-xs text-slate-500">{dateTime(user.lastLoginAt)}</td><td className="px-4 py-4 text-xs"><strong className="font-semibold text-slate-700">{user.activeSessions}</strong><span className="text-slate-400"> 个</span></td><td className="px-4 py-4 text-xs text-slate-500">{user.hasCloudSave ? <><span className="text-emerald-600">有存档</span><span className="mt-0.5 block text-[10px] text-slate-400">{dateTime(user.lastSyncAt)}</span></> : '无'}</td><td className="px-5 py-4"><div className="flex justify-end gap-2"><button onClick={() => setAction({ kind: 'sessions', user })} disabled={!user.activeSessions} className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-35">下线会话</button><button onClick={() => setAction({ kind: 'status', user, nextStatus: user.status === 'active' ? 'suspended' : 'active' })} className={clsx('h-8 rounded-lg px-3 text-[11px] font-semibold', user.status === 'active' ? 'bg-rose-50 text-rose-700 hover:bg-rose-100' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100')}>{user.status === 'active' ? '停用账号' : '恢复账号'}</button></div></td></tr>)}</tbody></table></div>
      {!loading && !users.length && <div className="px-5 py-16 text-center"><div className="text-3xl text-slate-300">⌕</div><h2 className="mt-3 text-sm font-semibold text-slate-800">没有符合条件的用户</h2><p className="mt-1 text-xs text-slate-400">请调整搜索词或状态筛选。</p></div>}
      {loading && <div className="px-5 py-16 text-center text-sm text-slate-400">正在读取用户数据…</div>}
      <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4"><span className="text-xs text-slate-400">第 {page} / {pages} 页</span><div className="flex gap-2"><button onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || loading} className="h-8 rounded-lg border border-slate-300 px-3 text-xs text-slate-600 disabled:opacity-40">上一页</button><button onClick={() => setPage((value) => Math.min(pages, value + 1))} disabled={page >= pages || loading} className="h-8 rounded-lg border border-slate-300 px-3 text-xs text-slate-600 disabled:opacity-40">下一页</button></div></div>
    </section>
    {action && <ActionDialog action={action} onClose={() => setAction(null)} onComplete={completed} />}
  </main>
}
