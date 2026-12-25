import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminApiError, getAdminOverview, type AdminAuditEvent, type AdminOverview } from './adminApi'

const ACTION_LABEL: Record<string, string> = {
  'admin.bootstrap': '初始化管理员',
  'admin.login': '管理员登录',
  'admin.logout': '管理员退出',
  'user.suspend': '停用用户',
  'user.reactivate': '恢复用户',
  'user.sessions.revoke': '下线用户会话',
  'question.create': '新建题目',
  'question.update': '更新题目',
  'question.submit': '提交审核',
  'question.approve': '批准题目',
  'question.reject': '驳回题目',
  'question.disable': '紧急下线题目',
  'question.release.publish': '发布题库',
  'question.release.rollback': '回退题库',
  'client-error.resolved': '解决用户报错',
  'client-error.ignored': '忽略用户报错',
  'client-error.open': '重开用户报错',
  'ai.provider.create': '添加 API 服务商',
  'ai.provider.update': '更新 API 服务商',
  'ai.provider.test': '测试 API 服务商',
}

const timeText = (value: string) => new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
const uptimeText = (seconds: number) => seconds < 3600 ? `${Math.max(1, Math.floor(seconds / 60))} 分钟` : seconds < 86400 ? `${Math.floor(seconds / 3600)} 小时` : `${Math.floor(seconds / 86400)} 天 ${Math.floor(seconds % 86400 / 3600)} 小时`

function Metric({ label, value, note, tone }: { label: string; value: number | string; note: string; tone: string }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgb(15_23_42/.03)]"><div className="flex items-start justify-between"><span className="text-xs font-medium text-slate-500">{label}</span><i className={`h-2.5 w-2.5 rounded-full ${tone}`} /></div><strong className="mt-5 block text-[30px] font-semibold tracking-[-0.05em] text-slate-950">{value}</strong><p className="mt-1 text-xs text-slate-400">{note}</p></section>
}

function AuditRow({ event }: { event: AdminAuditEvent }) {
  return <div className="grid gap-2 border-b border-slate-100 px-5 py-4 last:border-0 sm:grid-cols-[140px_minmax(0,1fr)_110px] sm:items-center"><div><span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600">{ACTION_LABEL[event.action] || event.action}</span></div><div className="min-w-0"><p className="truncate text-sm text-slate-700"><strong className="font-semibold text-slate-900">{event.actor}</strong>{event.targetId ? <> 操作 <span className="font-medium">{event.targetId}</span></> : null}</p><p className="mt-1 truncate text-[11px] text-slate-400">{event.ip || '未记录来源'}</p></div><time className="text-[11px] text-slate-400 sm:text-right">{timeText(event.createdAt)}</time></div>
}

export default function AdminDashboard() {
  const [data, setData] = useState<AdminOverview | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    setError('')
    try { setData(await getAdminOverview()) } catch (requestError) { setError(requestError instanceof AdminApiError ? requestError.message : '读取概览失败') } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])

  return <main className="mx-auto max-w-[1380px] px-5 py-7 sm:px-8 sm:py-9">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-600">Overview</p><h1 className="mt-1 text-3xl font-bold tracking-[-0.045em] text-slate-950">后台工作台</h1><p className="mt-2 text-sm text-slate-500">先确认系统状态，再处理用户与内容事务。</p></div><button onClick={load} disabled={loading} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50">{loading ? '正在刷新…' : '刷新数据'}</button></div>
    {error && <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

    <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <Metric label="注册用户" value={data?.users.totalUsers ?? '—'} note={`${data?.users.activeUsers ?? 0} 个账号可正常登录`} tone="bg-blue-500" />
      <Metric label="当前会话" value={data?.users.activeSessions ?? '—'} note={`${data?.users.cloudSaves ?? 0} 位用户有云存档`} tone="bg-emerald-500" />
      <Metric label="线上题目" value={data?.questionBank.published ?? '—'} note={`${data?.questionBank.approved ?? 0} 道已批准待发布`} tone="bg-violet-500" />
      <Metric label="待处理报错" value={data?.clientErrors.open ?? '—'} note={`${data?.clientErrors.new24h ?? 0} 条为 24 小时内新增`} tone={(data?.clientErrors.open || 0) > 0 ? 'bg-rose-500' : 'bg-emerald-500'} />
      <Metric label="官方 AI 通道" value={data?.ai.configuredProviders ?? '—'} note={data?.aiManagement.managed ? `${data.aiManagement.enabled} 个后台托管配置启用` : '当前使用部署环境配置'} tone={(data?.ai.configuredProviders || 0) > 0 ? 'bg-emerald-500' : 'bg-amber-500'} />
    </div>

    <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(320px,.75fr)]">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgb(15_23_42/.03)]"><div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="text-sm font-semibold text-slate-900">最近管理操作</h2><p className="mt-1 text-xs text-slate-400">按发生时间倒序，所有写操作均不可静默执行。</p></div><Link to="/admin/audit" className="text-xs font-semibold text-blue-600 hover:text-blue-700">完整日志 →</Link></div>{data?.recentAudit.length ? data.recentAudit.map((event) => <AuditRow key={event.id} event={event} />) : <div className="px-5 py-14 text-center text-sm text-slate-400">暂无审计事件</div>}</section>
      <div className="space-y-6">
        <section className="admin-runtime-card rounded-2xl border border-slate-200 bg-white p-5 text-slate-700"><div className="flex items-center justify-between"><span className="text-xs font-semibold">运行状态</span><span className="inline-flex items-center gap-1.5 text-[10px] text-emerald-300"><i className="h-1.5 w-1.5 rounded-full bg-emerald-400" />服务在线</span></div><div className="mt-6 grid grid-cols-2 gap-3"><div className="rounded-xl border border-white/10 bg-white/[0.05] p-3"><span className="text-[10px] text-slate-500">连续运行</span><strong className="mt-1 block text-sm text-slate-100">{data ? uptimeText(data.runtime.uptimeSeconds) : '—'}</strong></div><div className="rounded-xl border border-white/10 bg-white/[0.05] p-3"><span className="text-[10px] text-slate-500">数据模式</span><strong className="mt-1 block text-sm text-slate-100">单进程 JSON</strong></div></div><p className="mt-4 text-[11px] leading-5 text-slate-500">当前阶段必须保持单 Node 进程，后续迁移 PostgreSQL 后才能横向扩容。</p></section>
        <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5"><span className="inline-flex rounded-md bg-blue-100 px-2 py-1 text-[10px] font-semibold text-blue-800">内容与基础设施</span><h2 className="mt-3 text-sm font-semibold text-blue-950">题库与 API 已纳入后台</h2><p className="mt-2 text-xs leading-5 text-blue-800">题库采用审核、发布快照和回退流程；API Key 使用服务端加密存储。正式使用前仍需完成 HTTPS 与服务器主密钥配置。</p><div className="mt-4 flex gap-3"><Link to="/admin/questions" className="text-xs font-semibold text-blue-700">管理题库 →</Link><Link to="/admin/ai" className="text-xs font-semibold text-blue-700">配置 API →</Link></div></section>
      </div>
    </div>
  </main>
}
