import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { APP_RELEASE } from '../data/appRelease'
import { comparePublishedRelease, fetchPublishedRelease, releaseSummary, type PublishedRelease } from '../utils/appRelease'
import { Button, Card } from './ui'
import CreatorSignature from './CreatorSignature'
import creator from '../data/creator.json'

type CheckState = 'checking' | 'same' | 'different' | 'unverified' | 'offline' | 'unavailable'
const STATUS: Record<CheckState, string> = {
  checking: '正在检查服务器发布信息…',
  same: '当前页面与服务器静态发布信息一致',
  different: '页面与服务器的版本或构建不一致',
  unverified: '版本标识相同，但构建一致性尚未核实',
  offline: '当前离线，无法确认服务器版本',
  unavailable: '暂时无法确认服务器版本',
}
const formatBuildTime = (value?: string) => value && Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Hong_Kong', hour12: false }) + '（北京时间）' : '未知 / 开发环境'

export default function AppVersionInfo({ motion }: { motion: string }) {
  const [published, setPublished] = useState<PublishedRelease | null>(null)
  const [state, setState] = useState<CheckState>('checking')
  const [checkedAt, setCheckedAt] = useState('')
  const [copyMessage, setCopyMessage] = useState('')
  const [manualCopy, setManualCopy] = useState('')
  const controllerRef = useRef<AbortController | null>(null)
  const generation = useRef(0)

  const check = useCallback(async () => {
    controllerRef.current?.abort()
    const current = ++generation.current
    const controller = new AbortController()
    controllerRef.current = controller
    setPublished(null)
    setCheckedAt('')
    setCopyMessage('')
    setManualCopy('')
    if (!navigator.onLine) { setState('offline'); return }
    setState('checking')
    const timeout = setTimeout(() => controller.abort(), 8000)
    try {
      const result = await fetchPublishedRelease(controller.signal)
      if (current !== generation.current) return
      setPublished(result)
      setState(comparePublishedRelease(result))
      setCheckedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }))
    } catch {
      if (current === generation.current) setState(navigator.onLine ? 'unavailable' : 'offline')
    } finally { clearTimeout(timeout) }
  }, [])

  useEffect(() => {
    void check()
    const offline = () => { generation.current += 1; controllerRef.current?.abort(); setPublished(null); setState('offline'); setCheckedAt('') }
    window.addEventListener('offline', offline)
    window.addEventListener('online', check)
    return () => {
      generation.current += 1
      controllerRef.current?.abort()
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', check)
    }
  }, [check])

  const copy = async () => {
    const summary = releaseSummary(published, STATUS[state], motion)
    try {
      await navigator.clipboard.writeText(summary)
      setCopyMessage('已复制脱敏版本摘要，可粘贴给管理员排查')
      setManualCopy('')
    } catch {
      setManualCopy(summary)
      setCopyMessage('浏览器未允许自动复制，请选中下方摘要后复制')
    }
  }

  return <Card title="当前版本" className="scroll-mt-8" bodyClassName="space-y-4">
    <div id="version" className="h-0" />
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><div className="text-xs text-slate-500">MATE 2.0 · 远山书院</div><div data-testid="loaded-version" className="mt-1 break-all font-mono text-base font-semibold text-slate-900">{APP_RELEASE.release}</div><div className="mt-1 text-xs leading-5 text-slate-500">构建：{formatBuildTime(APP_RELEASE.builtAt)}<br />修订 {APP_RELEASE.bundleRevision ?? '未知'} · 存档 Schema {APP_RELEASE.snapshotSchema ?? '未知'}</div></div>
      <Link to="/tutorial" className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50">更多操作帮助 →</Link>
    </div>
    <div data-testid="release-check" data-check-state={state} role="status" className={`rounded-xl border px-4 py-3 text-sm leading-6 ${state === 'different' ? 'border-amber-200 bg-amber-50 text-amber-900' : state === 'same' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
      <div className="font-medium">{STATUS[state]}</div>
      {published && <div className="mt-1 break-all text-xs">服务器静态发布：<span data-testid="published-version" className="font-mono">{published.release}</span> · 修订 {published.bundleRevision ?? '未知'}{checkedAt && ` · ${checkedAt} 检查`}</div>}
      {state === 'different' && <p className="mt-1 text-xs">先检查存档状态。服务器确认保存后再刷新页面；不要清理缓存或关闭仍有未保存内容的标签页。</p>}
      {(state === 'offline' || state === 'unavailable') && <p className="mt-1 text-xs">此处没有把离线或检查失败当成“已是最新”；联网后可重新检查。</p>}
    </div>
    <div className="flex flex-wrap gap-2"><Button variant="secondary" size="sm" disabled={state === 'checking'} onClick={() => void check()}>检查版本</Button><Button variant="quiet" size="sm" onClick={() => void copy()}>复制版本摘要</Button></div>
    {copyMessage && <p role="status" className="text-xs text-slate-600">{copyMessage}</p>}
    {manualCopy && <textarea aria-label="手动复制版本摘要" readOnly value={manualCopy} onFocus={event => event.currentTarget.select()} className="h-44 w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-600" />}
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-slate-200 pt-3 text-xs text-slate-600"><span>网站开发</span><CreatorSignature /><a href={creator.website} className="text-blue-700 underline-offset-2 hover:underline">matelec.me</a></div>
  </Card>
}
