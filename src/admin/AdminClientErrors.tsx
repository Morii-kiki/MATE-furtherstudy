import { useCallback, useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import { Link } from 'react-router-dom'
import {
  AdminApiError,
  getAdminClientError,
  getAdminClientErrors,
  updateAdminClientErrorStatus,
  type AdminClientError,
  type AdminClientErrorSeverity,
  type AdminClientErrorStatus,
} from './adminApi'

const STATUS: Record<AdminClientErrorStatus, { label: string; className: string }> = {
  open: { label: '待处理', className: 'bg-rose-50 text-rose-700' },
  resolved: { label: '已解决', className: 'bg-emerald-50 text-emerald-700' },
  ignored: { label: '已忽略', className: 'bg-slate-100 text-slate-600' },
}
const SEVERITY: Record<AdminClientErrorSeverity, { label: string; className: string; dot: string }> = {
  warning: { label: '警告', className: 'text-amber-700', dot: 'bg-amber-500' },
  error: { label: '错误', className: 'text-rose-700', dot: 'bg-rose-500' },
  fatal: { label: '崩溃', className: 'text-fuchsia-700', dot: 'bg-fuchsia-600' },
}
const SOURCE_LABEL: Record<string, string> = { react: '页面渲染', runtime: '运行时', promise: '异步任务', api: '接口请求', feedback: '题目反馈' }
const FEEDBACK_CATEGORY_LABEL: Record<string, string> = { 'wrong-answer': '答案有误', typo: '题干 / 选项错字', ambiguous: '题意不清', display: '排版 / 公式显示', other: '其他问题' }
const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(value)) : '—'
const errorText = (error: unknown, fallback: string) => error instanceof AdminApiError ? error.message : fallback

function IncidentDrawer({ item, onClose, onChanged }: { item: AdminClientError; onClose: () => void; onChanged: (item: AdminClientError) => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const update = async (status: AdminClientErrorStatus) => {
    if (note.trim().length < 4) return setError('请填写至少 4 个字的处理说明')
    setBusy(true); setError('')
    try {
      const result = await updateAdminClientErrorStatus(item.id, status, note)
      onChanged(result.item)
      setNote('')
    } catch (requestError) { setError(errorText(requestError, '更新处理状态失败')) } finally { setBusy(false) }
  }
  return <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex justify-end bg-slate-950/55" onMouseDown={onClose}>
    <div className="h-full w-full max-w-3xl overflow-y-auto bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
      <div className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-200 bg-white/95 px-6 py-5">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className={clsx('rounded-full px-2.5 py-1 text-[10px] font-semibold', STATUS[item.status].className)}>{STATUS[item.status].label}</span><span className={clsx('inline-flex items-center gap-1.5 text-xs font-semibold', SEVERITY[item.severity].className)}><i className={clsx('h-1.5 w-1.5 rounded-full', SEVERITY[item.severity].dot)} />{SEVERITY[item.severity].label}</span></div><h2 className="mt-3 break-words text-lg font-bold text-slate-950">{item.message}</h2><p className="mt-1 font-mono text-[10px] text-slate-400">{item.id}</p></div>
        <button onClick={onClose} aria-label="关闭" className="ml-4 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-900">×</button>
      </div>
      <div className="space-y-6 p-6">
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[
          ['功能', item.feature], ['页面', item.path], ['错误代码', item.code], ['来源', SOURCE_LABEL[item.source]], ['用户', item.account || '未登录用户'], ['版本', item.release],
          ['题目 ID', item.questionId || '—'], ['反馈类型', item.category ? FEEDBACK_CATEGORY_LABEL[item.category] || item.category : '—'],
          ['首次发生', dateTime(item.firstSeenAt)], ['最近发生', dateTime(item.lastSeenAt)], ['累计次数', `${item.occurrences} 次${item.reopenedCount ? ` · 重开 ${item.reopenedCount} 次` : ''}`],
        ].map(([label, value]) => <div key={label} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3"><span className="text-[10px] font-semibold uppercase tracking-[.1em] text-slate-400">{label}</span><strong className="mt-1 block break-words text-xs font-medium leading-5 text-slate-700">{value}</strong></div>)}</section>
        {item.questionId && <section className="rounded-xl border border-amber-200 bg-amber-50 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><span className="text-[10px] font-semibold uppercase tracking-[.12em] text-amber-600">Question report</span><p className="mt-2 text-sm font-semibold text-amber-950">用户指出题目 {item.questionId} 存在问题</p></div><Link to={`/admin/questions?q=${encodeURIComponent(item.questionId)}`} className="inline-flex h-9 items-center rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white">去题库定位 →</Link></div>{item.userComment && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-white/70 px-3 py-2 text-sm leading-6 text-amber-900">{item.userComment}</p>}</section>}
        {(item.method || item.httpStatus) && <section className="rounded-xl border border-blue-100 bg-blue-50 p-4"><span className="text-[10px] font-semibold uppercase tracking-[.12em] text-blue-500">API failure</span><p className="mt-2 font-mono text-sm font-semibold text-blue-900">{item.method || 'REQUEST'} {item.path} {item.httpStatus ? `→ HTTP ${item.httpStatus}` : ''}</p></section>}
        <section><h3 className="text-xs font-semibold text-slate-700">设备浏览器</h3><p className="mt-2 break-words rounded-xl bg-slate-50 p-4 font-mono text-[11px] leading-5 text-slate-500">{item.userAgent || '未记录'}</p></section>
        {(item.stack || item.componentStack) && <section><h3 className="text-xs font-semibold text-slate-700">脱敏调用信息</h3><pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-950 p-4 font-mono text-[11px] leading-5 text-slate-300">{[item.stack, item.componentStack].filter(Boolean).join('\n\nComponent stack:\n')}</pre></section>}
        {item.resolutionNote && <section className="rounded-xl border border-emerald-100 bg-emerald-50 p-4"><h3 className="text-xs font-semibold text-emerald-800">上次处理记录</h3><p className="mt-2 text-sm leading-6 text-emerald-900">{item.resolutionNote}</p><p className="mt-2 text-[10px] text-emerald-600">{item.resolvedBy || '—'} · {dateTime(item.resolvedAt)}</p></section>}
        <section className="rounded-2xl border border-slate-200 p-4"><label className="text-xs font-semibold text-slate-700" htmlFor="incident-note">处理说明</label><textarea id="incident-note" value={note} onChange={(event) => setNote(event.target.value.slice(0, 500))} rows={3} placeholder="例如：已修复 AI 对话超时提示，并在测试环境验证" className="mt-2 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-6 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10" />{error && <p className="mt-2 text-xs text-rose-700">{error}</p>}<div className="mt-3 flex flex-wrap justify-end gap-2">{item.status !== 'open' && <button disabled={busy} onClick={() => void update('open')} className="h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-600 disabled:opacity-40">重新打开</button>}{item.status !== 'ignored' && <button disabled={busy} onClick={() => void update('ignored')} className="h-9 rounded-lg bg-slate-100 px-3 text-xs font-semibold text-slate-600 disabled:opacity-40">忽略</button>}{item.status !== 'resolved' && <button disabled={busy} onClick={() => void update('resolved')} className="h-9 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white disabled:opacity-40">标记已解决</button>}</div></section>
        <p className="text-[10px] leading-5 text-slate-400">报错记录不包含请求正文、答题内容、Cookie 或 API Key；处理动作和说明会同步写入管理员审计日志。</p>
      </div>
    </div>
  </div>
}

export default function AdminClientErrors() {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('open')
  const [source, setSource] = useState('all')
  const [severity, setSeverity] = useState('all')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Awaited<ReturnType<typeof getAdminClientErrors>> | null>(null)
  const [selected, setSelected] = useState<AdminClientError | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setData(await getAdminClientErrors({ query, status, source, severity, page, pageSize: 30 })) } catch (requestError) { setError(errorText(requestError, '读取用户报错失败')) } finally { setLoading(false) }
  }, [page, query, severity, source, status])
  useEffect(() => { const timer = window.setTimeout(() => void load(), 180); return () => window.clearTimeout(timer) }, [load])
  const open = async (item: AdminClientError) => {
    try { setSelected(await getAdminClientError(item.id)) } catch (requestError) { setError(errorText(requestError, '读取报错详情失败')) }
  }
  const pages = useMemo(() => Array.from({ length: Math.min(5, data?.pages || 1) }, (_, index) => Math.max(1, Math.min((data?.pages || 1) - 4, page - 2)) + index).filter((value) => value <= (data?.pages || 1)), [data?.pages, page])
  const stats = data?.stats
  return <main className="mx-auto max-w-[1480px] px-5 py-7 sm:px-8 sm:py-9">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-[11px] font-semibold uppercase tracking-[.16em] text-blue-600">Client incidents</p><h1 className="mt-1 text-3xl font-bold tracking-[-.045em] text-slate-950">用户报错</h1><p className="mt-2 text-sm text-slate-500">聚合同类故障、定位影响页面，并留下完整的处理闭环。</p></div><button onClick={() => void load()} disabled={loading} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-600 disabled:opacity-50">{loading ? '正在刷新…' : '刷新记录'}</button></div>
    {error && <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
    <div className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">{[
      ['待处理', stats?.open, 'open', 'border-rose-200'], ['崩溃待处理', stats?.fatalOpen, 'open', 'border-fuchsia-200'], ['24 小时新增', stats?.new24h, 'all', 'border-amber-200'], ['已解决', stats?.resolved, 'resolved', 'border-emerald-200'], ['已忽略', stats?.ignored, 'ignored', 'border-slate-200'], ['累计发生', stats?.occurrences, 'all', 'border-blue-200'],
    ].map(([label, value, nextStatus, border]) => <button key={String(label)} onClick={() => { setStatus(String(nextStatus)); setPage(1) }} className={clsx('rounded-xl border bg-white p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm', border)}><span className="text-[11px] text-slate-500">{label}</span><strong className="mt-2 block text-2xl text-slate-950">{value ?? '—'}</strong></button>)}</div>
    <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="grid gap-3 border-b border-slate-100 p-4 lg:grid-cols-[minmax(260px,1fr)_150px_150px_150px_auto]"><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} placeholder="搜索编号、题目 ID、错误、页面或用户" className="h-10 rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-blue-500" /><select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs"><option value="all">全部状态</option><option value="open">待处理</option><option value="resolved">已解决</option><option value="ignored">已忽略</option></select><select value={severity} onChange={(event) => { setSeverity(event.target.value); setPage(1) }} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs"><option value="all">全部等级</option><option value="fatal">页面崩溃</option><option value="error">错误</option><option value="warning">警告</option></select><select value={source} onChange={(event) => { setSource(event.target.value); setPage(1) }} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs"><option value="all">全部来源</option><option value="feedback">题目反馈</option><option value="react">页面渲染</option><option value="runtime">运行时</option><option value="promise">异步任务</option><option value="api">接口请求</option></select><button onClick={() => { setQuery(''); setStatus('open'); setSource('all'); setSeverity('all'); setPage(1) }} className="h-10 rounded-lg px-3 text-xs font-medium text-slate-400 hover:bg-slate-50 hover:text-slate-700">重置</button></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[1040px] text-left"><thead><tr className="border-b border-slate-100 bg-slate-50 text-[10px] uppercase tracking-[.1em] text-slate-400"><th className="px-5 py-3">故障</th><th className="px-4 py-3">页面 / 功能</th><th className="px-4 py-3">影响</th><th className="px-4 py-3">最近发生</th><th className="px-4 py-3">状态</th><th className="px-5 py-3 text-right">操作</th></tr></thead><tbody>{data?.items.map((item) => <tr key={item.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60"><td className="px-5 py-4"><div className="flex items-start gap-2"><i className={clsx('mt-1.5 h-2 w-2 shrink-0 rounded-full', SEVERITY[item.severity].dot)} /><div className="min-w-0"><strong className="block max-w-[430px] truncate text-sm text-slate-900">{item.message}</strong><span className="mt-1 block font-mono text-[10px] text-slate-400">{item.id} · {item.code}</span></div></div></td><td className="px-4 py-4"><span className="block max-w-[240px] truncate text-xs text-slate-700">{item.path}</span><span className="mt-1 block text-[10px] text-slate-400">{item.feature} · {SOURCE_LABEL[item.source]}</span></td><td className="px-4 py-4"><strong className="text-xs text-slate-800">{item.occurrences} 次</strong><span className="mt-1 block max-w-[140px] truncate text-[10px] text-slate-400">{item.account || '未登录用户'}</span></td><td className="whitespace-nowrap px-4 py-4 text-[11px] text-slate-500">{dateTime(item.lastSeenAt)}</td><td className="px-4 py-4"><span className={clsx('rounded-full px-2.5 py-1 text-[10px] font-semibold', STATUS[item.status].className)}>{STATUS[item.status].label}</span></td><td className="px-5 py-4 text-right"><button onClick={() => void open(item)} className="h-8 rounded-lg border border-slate-300 px-3 text-[10px] font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700">查看处理</button></td></tr>)}</tbody></table></div>
      {loading && <div className="py-16 text-center text-sm text-slate-400">正在读取报错记录…</div>}{!loading && !data?.items.length && <div className="py-16 text-center"><div className="text-3xl text-emerald-400">✓</div><h2 className="mt-3 text-sm font-semibold text-slate-800">当前筛选下没有报错</h2><p className="mt-1 text-xs text-slate-400">新的客户端异常会自动汇总到这里。</p></div>}{data && data.pages > 1 && <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4"><span className="text-xs text-slate-400">共 {data.total} 条</span><div className="flex gap-1">{pages.map((value) => <button key={value} onClick={() => setPage(value)} className={clsx('h-8 min-w-8 rounded-lg text-xs', value === data.page ? 'bg-slate-950 text-white' : 'border border-slate-200 text-slate-500')}>{value}</button>)}</div></div>}
    </section>
    {selected && <IncidentDrawer item={selected} onClose={() => setSelected(null)} onChanged={(item) => { setSelected(item); void load() }} />}
  </main>
}
