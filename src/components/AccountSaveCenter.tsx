import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { DATA_TABLES, type SnapshotData } from '../db/snapshot'
import { getSyncStatus, SYNC_CHANGED_EVENT, synchronize, resolveConflict, previewCloud, readLegacyData, collectLocalData, preserveRecovery, restoreLocalData, syncQuiet, isLoggedIn } from '../utils/sync'
import { downloadBackup, validateBackup } from '../utils/backup'
import { getServerRecovery } from '../utils/sync'

const dataNames: Record<typeof DATA_TABLES[number], string> = {
  checkins: '打卡', tasks: '计划任务', sessions: '学习记录', wrongQuestions: '错题', wrongReviews: '错题复习',
  examResults: '自评成绩', scoreRecords: '录入成绩', achievements: '成就', settings: '个人设置',
  examAssets: '答卷附件', aiConversations: '辅导对话', aiMessages: '辅导消息', examAttempts: '答卷',
  lessonProgress: '课程进度', lessonAttempts: '课程练习',
}

export default function AccountSaveCenter() {
  const [status, setStatus] = useState(getSyncStatus)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<{ local: SnapshotData; remote: SnapshotData | null; revision?: number } | null>(null)
  const [legacy, setLegacy] = useState<SnapshotData | null>(null)
  const [serverCopies, setServerCopies] = useState<{ id: string; createdAt: number; reason: string }[]>([])
  const copies = useLiveQuery(() => db.table('recoveryCopies').reverse().toArray(), [], [])
  useEffect(() => { const update = () => setStatus(getSyncStatus()); window.addEventListener(SYNC_CHANGED_EVENT, update); void readLegacyData().then(setLegacy).catch(() => setError('旧版记录暂时无法读取，未删除原数据')); return () => window.removeEventListener(SYNC_CHANGED_EVENT, update) }, [])
  const action = async (run: () => Promise<unknown>) => { setBusy(true); setError(''); try { await run() } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) } }
  return <section id="cloud" className="scroll-mt-6 rounded-2xl border border-blue-200 bg-white p-5 space-y-4">
    <h2 className="text-lg font-bold">账号存档中心</h2>
    <p className="text-sm text-slate-600">登录后以服务器存档为主，换浏览器或设备自动恢复。学习记录、答卷附件和 AI 会话自动保存；个人 API 密钥仅限本机，不上传。离线操作在联网后补存。</p>
    <p role="status" className={status.phase === 'saved' ? 'text-sm text-emerald-700' : 'text-sm text-amber-700'}>{status.message}{status.updatedAt ? ` · ${new Date(status.updatedAt).toLocaleString()}` : ''}</p>
    {status.phase === 'error' && <button className="rounded-lg bg-blue-600 px-4 py-3 text-sm text-white" disabled={busy} onClick={() => void action(async () => downloadBackup(await collectLocalData(), 'device-copy'))}>导出本机存档</button>}
    {isLoggedIn() && <div className="flex flex-wrap gap-3"><button disabled={busy} onClick={() => void action(synchronize)} className="rounded-lg border px-3 py-2 text-sm">检查保存状态</button><button disabled={busy} onClick={() => void action(async () => { const remote = await previewCloud(); setPreview({ local: await collectLocalData(), remote: remote?.data || null, revision: remote?.revision }) })} className="rounded-lg border px-3 py-2 text-sm">比较与恢复存档</button></div>}
    {preview && <div className="space-y-3 rounded-lg bg-slate-50 p-3"><p className="text-sm">服务器版本 {preview.revision ?? '暂无'}。处理前请先导出两份备份；恢复会替换整份学习记录，不自动合并。</p><div className="max-h-56 overflow-auto"><table className="w-full text-xs"><thead><tr><th>学习记录</th><th>此设备</th><th>服务器</th></tr></thead><tbody>{DATA_TABLES.map(t => <tr key={t}><td>{dataNames[t]}</td><td>{preview.local[t].length}</td><td>{preview.remote?.[t]?.length ?? 0}</td></tr>)}</tbody></table></div><div className="flex flex-wrap gap-3 text-sm"><button onClick={() => downloadBackup(preview.local, 'device-copy')}>导出设备副本</button><button disabled={!preview.remote} onClick={() => preview.remote && downloadBackup(preview.remote, 'server-copy')}>导出服务器副本</button>{(['server', 'device'] as const).map(choice => <button key={choice} disabled={busy || (choice === 'server' && !preview.remote)} className="rounded border px-3 py-2" onClick={() => { if (confirm(choice === 'server' ? '使用服务器最新版本替换本机？当前记录会保留为恢复副本。' : '确认以此设备记录替换服务器最新存档？其他设备的新修改可能不在其中，请先比较并导出。')) void action(async () => { await resolveConflict(choice, preview.revision, preview.local); setPreview(null) }) }}>{choice === 'server' ? '使用服务器版本' : '确认使用设备版本'}</button>)}</div></div>}
    {legacy && DATA_TABLES.some(t => legacy[t].length) && <div className="rounded-lg border border-amber-200 p-3 text-sm space-y-3"><p>发现旧版浏览器记录，归属尚未确认，未自动上传到任何账号。确认属于您后可整体迁移；原数据库保持不变。</p><div className="flex flex-wrap gap-3"><button onClick={() => downloadBackup(legacy, 'legacy-unassigned')}>导出旧版记录</button><button disabled={busy} onClick={() => { if (confirm('确认这些旧记录属于当前账号，并整体替换当前学习记录？当前数据会先保留为恢复副本。')) void action(async () => { const verified = validateBackup({ schemaVersion: 6, data: legacy }); const local = await collectLocalData(); await preserveRecovery(local, '旧记录迁移前'); await restoreLocalData(verified, local); syncQuiet(); setLegacy(null) }) }}>确认归属并迁移</button></div></div>}
    {copies.length > 0 && <details><summary className="text-sm cursor-pointer">恢复副本（仅此设备，请导出妥善保管）</summary>{copies.map(copy => <button key={copy.id} onClick={() => downloadBackup(copy.data, 'recovery')} className="block py-2 text-xs text-blue-700">{new Date(copy.createdAt).toLocaleString()} · {copy.reason} · 导出</button>)}</details>}
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {isLoggedIn() && <div className="space-y-2"><button disabled={busy} className="text-sm text-blue-700" onClick={() => void action(async () => setServerCopies(await getServerRecovery()))}>查看服务器恢复副本（最近最多 5 份）</button>{serverCopies.map(copy => <button key={copy.id} className="block text-xs text-blue-700" onClick={() => void action(async () => { const item = await getServerRecovery(copy.id); if (!item) throw new Error('副本已过期'); downloadBackup(item.data, 'server-recovery') })}>{new Date(copy.createdAt).toLocaleString()} · {copy.reason} · 导出服务器副本</button>)}</div>}
  </section>
}
