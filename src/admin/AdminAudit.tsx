import { useCallback, useEffect, useState } from 'react'
import clsx from 'clsx'
import { AdminApiError, getAdminAudit, type AdminAuditEvent } from './adminApi'

const ACTIONS = [
  { value: '', label: '全部操作' },
  { value: 'admin.login', label: '管理员登录' },
  { value: 'admin.logout', label: '管理员退出' },
  { value: 'user.suspend', label: '停用用户' },
  { value: 'user.reactivate', label: '恢复用户' },
  { value: 'user.sessions.revoke', label: '下线会话' },
  { value: 'question.create', label: '新建题目' },
  { value: 'question.update', label: '更新题目' },
  { value: 'question.submit', label: '提交题目审核' },
  { value: 'question.approve', label: '批准题目' },
  { value: 'question.reject', label: '驳回题目' },
  { value: 'question.disable', label: '紧急下线题目' },
  { value: 'question.release.publish', label: '发布题库' },
  { value: 'question.release.rollback', label: '回退题库' },
  { value: 'client-error.resolved', label: '解决用户报错' },
  { value: 'client-error.ignored', label: '忽略用户报错' },
  { value: 'client-error.open', label: '重开用户报错' },
  { value: 'ai.provider.create', label: '添加 API 服务商' },
  { value: 'ai.provider.update', label: '更新 API 服务商' },
  { value: 'ai.provider.test', label: '测试 API 服务商' },
]
const ACTION_LABEL = Object.fromEntries(ACTIONS.filter((item) => item.value).map((item) => [item.value, item.label]))
const dateTime = (value: string) => new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(value))

const detailText = (details: Record<string, unknown> | null) => {
  if (!details) return '—'
  if (typeof details.reason === 'string') return details.reason
  if (typeof details.revoked === 'number') return `撤销 ${details.revoked} 个会话`
  if (typeof details.role === 'string') return `角色：${details.role}`
  return Object.entries(details).map(([key, value]) => `${key}: ${String(value)}`).join('；') || '—'
}

export default function AdminAudit() {
  const [action, setAction] = useState('')
  const [items, setItems] = useState<AdminAuditEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setItems(await getAdminAudit(action)) } catch (requestError) { setError(requestError instanceof AdminApiError ? requestError.message : '读取审计日志失败') } finally { setLoading(false) }
  }, [action])
  useEffect(() => { void load() }, [load])

  return <main className="mx-auto max-w-[1380px] px-5 py-7 sm:px-8 sm:py-9">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-600">Audit trail</p><h1 className="mt-1 text-3xl font-bold tracking-[-0.045em] text-slate-950">审计日志</h1><p className="mt-2 text-sm text-slate-500">追踪管理员登录、用户状态和会话变更，定位“谁在何时做了什么”。</p></div><button onClick={load} disabled={loading} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50">刷新日志</button></div>
    {error && <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
    <section className="mt-7 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgb(15_23_42/.03)]">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-sm font-semibold text-slate-900">最近 200 条事件</h2><p className="mt-1 text-xs text-slate-400">日志由服务端追加写入，后台界面不提供修改或删除入口。</p></div><select value={action} onChange={(event) => setAction(event.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 outline-none focus:border-blue-500">{ACTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[1040px] text-left"><thead><tr className="border-b border-slate-100 bg-slate-50/60 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-400"><th className="px-5 py-3">时间</th><th className="px-4 py-3">操作</th><th className="px-4 py-3">操作者</th><th className="px-4 py-3">目标</th><th className="px-4 py-3">结果</th><th className="px-4 py-3">原因 / 摘要</th><th className="px-5 py-3">来源 IP</th></tr></thead><tbody>{items.map((event) => <tr key={event.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60"><td className="whitespace-nowrap px-5 py-4 text-[11px] text-slate-500">{dateTime(event.createdAt)}</td><td className="px-4 py-4"><span className="rounded-md bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700">{ACTION_LABEL[event.action] || event.action}</span></td><td className="px-4 py-4 text-xs font-semibold text-slate-800">{event.actor}</td><td className="px-4 py-4 text-xs text-slate-600">{event.targetId || '—'}</td><td className="px-4 py-4"><span className={clsx('inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-medium', event.result === 'success' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700')}><i className={clsx('h-1.5 w-1.5 rounded-full', event.result === 'success' ? 'bg-emerald-500' : 'bg-rose-500')} />{event.result}</span></td><td className="max-w-xs px-4 py-4 text-xs leading-5 text-slate-500">{detailText(event.details)}</td><td className="whitespace-nowrap px-5 py-4 font-mono text-[10px] text-slate-400">{event.ip || '—'}</td></tr>)}</tbody></table></div>
      {loading && <div className="px-5 py-16 text-center text-sm text-slate-400">正在读取审计日志…</div>}
      {!loading && !items.length && <div className="px-5 py-16 text-center"><div className="text-3xl text-slate-300">◎</div><h2 className="mt-3 text-sm font-semibold text-slate-800">暂无匹配日志</h2><p className="mt-1 text-xs text-slate-400">执行后台操作后会在这里留下记录。</p></div>}
    </section>
  </main>
}
