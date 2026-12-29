import Dexie from 'dexie'
import { db } from '../db/db'
import { cacheOwner } from '../db/account'
import { DATA_TABLES, canonical, normalizeSnapshot, type SnapshotData } from '../db/snapshot'
import { initXp, useAppStore } from '../store/appStore'
import { monitoredFetch } from './clientErrorReporter'

export const AUTH_CHANGED_EVENT = 'mate-auth-changed'
export const SYNC_CHANGED_EVENT = 'mate-sync-changed'
export const getToken = () => localStorage.getItem('mate_cloud_token')
export const getUsername = () => localStorage.getItem('mate_cloud_user')
export const isLoggedIn = () => !!getToken()
export const setAuth = (token: string, username: string, lessonId?: string, study?: string | null, stayHere=false) => {
  localStorage.setItem('mate_cloud_token', token)
  localStorage.setItem('mate_cloud_user', username)
  if(stayHere){ location.reload(); return }
  const fallback = study === 'math' || study === 'english' || study === 'chinese' ? '/study?subject=' + study : '/'
  location.assign(lessonId ? `/lessons/${encodeURIComponent(lessonId)}` : fallback)
}
/** 复位进行中的界面状态（语文真题当前页、AI 老师当前会话），保留草稿、答案与历史记录。 */
export const clearTransientUiState = () => {
  try {
    const navRaw = localStorage.getItem('mate-zh-exam-nav-v2')
    if (navRaw) {
      const nav = JSON.parse(navRaw) as Record<string, unknown>
      localStorage.setItem('mate-zh-exam-nav-v2', JSON.stringify({
        ...nav, level: 'list', year: null, index: 0, scrollTop: 0, returnTo: 'list',
      }))
    }
    const aiRaw = localStorage.getItem('mate-zh-ai-memory-v1')
    if (aiRaw) {
      const memory = JSON.parse(aiRaw) as Record<string, unknown>
      localStorage.setItem('mate-zh-ai-memory-v1', JSON.stringify({ ...memory, activeId: '' }))
    }
  } catch { /* storage unavailable */ }
}

export const clearAuth = () => {
  localStorage.removeItem('mate_cloud_token')
  localStorage.removeItem('mate_cloud_user')
  clearTransientUiState()
  for (const storage of [localStorage, sessionStorage]) {
    for (const key of Object.keys(storage)) if (key.startsWith('mate_user_ai_key')) storage.removeItem(key)
  }
  location.assign('/login')
}
interface State { exists: boolean; revision: number; etag: string | null; updatedAt: number | null }
interface Snapshot extends State { data: SnapshotData; clientMutationId?: string }
interface Pending { id: string; etag: string | null; revision: number; hash: string }
interface Base { key: string; state: State; data: SnapshotData }
const stateOnly = (state: State): State => ({ exists: state.exists, revision: state.revision, etag: state.etag, updatedAt: state.updatedAt })
export interface SyncStatus { phase: 'guest' | 'saving' | 'saved' | 'offline' | 'conflict' | 'error'; message: string; updatedAt?: number }
let status: SyncStatus = { phase: cacheOwner ? 'saving' : 'guest', message: cacheOwner ? '正在读取服务器存档…' : '访客模式：请登录以自动保存到服务器' }
export const getSyncStatus = () => status
const announce = (next: SyncStatus) => { status = next; window.dispatchEvent(new Event(SYNC_CHANGED_EVENT)) }
const belongs = (token: string) => getToken() === token && getUsername() === cacheOwner
const empty = (): State => ({ exists: false, revision: 0, etag: null, updatedAt: null })
const equal = (a: SnapshotData, b: SnapshotData) => canonical(a) === canonical(b)
let applying = false
let timer: ReturnType<typeof setTimeout> | undefined
let running: Promise<{ ok: boolean; message?: string }> | null = null
let installed = false
let overLimit = false
class SaveLimitError extends Error {}

export const collectLocalData = (): Promise<SnapshotData> => db.transaction('r', DATA_TABLES.map(t => db.table(t)), async () => {
  const data: SnapshotData = {}
  for (const table of DATA_TABLES) data[table] = await db.table(table).toArray()
  return data
})
export const restoreLocalData = async (data: SnapshotData, expected?: SnapshotData, base?: Base) => {
  applying = true
  try {
    await db.transaction('rw', [...DATA_TABLES.map(t => db.table(t)), db.table('syncMeta')], async () => {
      if (expected && !equal(await collectLocalData(), expected)) throw new Error('读取服务器期间本机有新操作，稍后重新同步')
      for (const table of DATA_TABLES) { await db.table(table).clear(); await db.table(table).bulkAdd(data[table] || []) }
      if (base) await saveBase(base.state, base.data)
    })
    await initXp()
    await useAppStore.getState().load()
  } finally { applying = false }
}
const request = async (path: string, token: string, init: RequestInit = {}) => {
  const response = await monitoredFetch(path, { ...init, cache: 'no-store', signal: AbortSignal.timeout(30000), headers: { Authorization: `Bearer ${token}`, ...init.headers } }, { feature: 'account-save' })
  if (response.status === 413) throw new SaveLimitError('存档超过上传限制，本机修改尚未同步。请导出设备副本并联系管理员。')
  const data = await response.json()
  if (!belongs(token)) throw new Error('账号已切换，旧同步已取消')
  if (response.status === 401) throw new Error('登录已过期，请重新登录')
  if (!response.ok) throw new Error(data.message || `服务器保存失败（${response.status}）`)
  return data
}
const readRemote = async (token: string): Promise<Snapshot | null> => {
  const { snapshot } = await request('/api/sync/snapshot', token)
  return snapshot ? { ...snapshot, exists: true, data: normalizeSnapshot(snapshot.data) } : null
}
const putRemote = async (token: string, state: State, data: SnapshotData): Promise<State> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(data)))
  const hash = Array.from(new Uint8Array(digest)).join('.')
  const pending = await db.table('syncMeta').get('pending') as Pending | undefined
  const id = pending?.etag === state.etag && pending.revision === state.revision && pending.hash === hash ? pending.id : crypto.randomUUID()
  // Keep just the receipt key, not a third copy of potentially large attachments.
  await db.table('syncMeta').put({ key: 'pending', id, hash, revision: state.revision, etag: state.etag })
  if (!belongs(token)) throw new Error('账号已切换，旧同步已取消')
  const { state: saved } = await request('/api/sync/snapshot', token, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': state.etag || '*' },
    body: JSON.stringify({ schemaVersion: 7, baseRevision: state.revision, clientMutationId: id, deviceId: 'account-cache', data }),
  })
  return saved
}
const saveBase = (state: State, data: SnapshotData) => db.transaction('rw', db.table('syncMeta'), async () => {
  await db.table('syncMeta').put({ key: 'base', state: stateOnly(state), data })
  await db.table('syncMeta').delete('pending')
})
const confirmLatest = async (token: string, message: string) => {
  overLimit = false
  const latest = await db.table('syncMeta').get('base') as Base
  const current = await collectLocalData()
  if (!belongs(token)) return { ok: false }
  if (!equal(current, latest.data)) {
    announce({ phase: 'saving', message: '正在保存刚刚的修改…' })
    syncQuiet()
    return { ok: false, message: status.message }
  }
  announce({ phase: 'saved', message, updatedAt: latest.state.updatedAt || undefined })
  return { ok: true }
}
export const preserveRecovery = async (data: SnapshotData, reason: string) => {
  await db.table('recoveryCopies').add({ data, reason, createdAt: Date.now() })
  const token = getToken()
  if (token && belongs(token)) await request('/api/sync/recovery', token, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data, reason }) })
}
export const getServerRecovery = async (id?: string) => {
  const token = getToken()
  if (!token || !belongs(token)) throw new Error('请先登录')
  return (await request(`/api/sync/recovery${id ? `?id=${encodeURIComponent(id)}` : ''}`, token)).item
}
const run = async () => {
  const token = getToken()
  if (!token || !cacheOwner || !belongs(token)) return { ok: false }
  announce({ phase: 'saving', message: '正在与服务器同步…' })
  try {
    const { state } = await request('/api/sync/state', token) as { state: State }
    const local = await collectLocalData()
    let base = await db.table('syncMeta').get('base') as Base | undefined
    const pending = await db.table('syncMeta').get('pending') as Pending | undefined
    // The periodic check transfers metadata only when the revision is unchanged.
    const remote: Snapshot | null = state.exists ? (base?.state.etag === state.etag ? { ...state, data: base.data } : await readRemote(token)) : null
    if (!belongs(token)) return { ok: false }
    if (state.exists && !remote) throw new Error('读取期间服务器存档发生变化')
    // PUT committed but the response was lost. Only accept our exact next revision.
    if (pending && remote && remote.clientMutationId === pending.id && remote.revision === pending.revision + 1) {
      await saveBase(remote, remote.data)
      base = { key: 'base', state: remote, data: remote.data }
    }
    if (remote && equal(local, remote.data)) {
      if (base?.state.etag !== remote.etag || pending) await saveBase(remote, local)
    }
    else if (remote && (!base ? DATA_TABLES.every(t => local[t].length === 0) : equal(local, base.data))) {
      await restoreLocalData(remote.data, local, { key: 'base', state: remote, data: remote.data })
    } else if (remote && (!base || base.state.etag !== remote.etag)) {
      announce({ phase: 'conflict', message: '两个设备有不同修改，请在存档中心比较并选择；两份记录均未覆盖' })
      return { ok: false, message: status.message }
    } else if (!remote && base?.state.exists) {
      announce({ phase: 'conflict', message: '服务器存档暂时缺失，已停止覆盖，请联系管理员或在存档中心确认恢复' })
      return { ok: false }
    } else {
      const saved = await putRemote(token, remote || empty(), local)
      await saveBase(saved, local)
    }
    return await confirmLatest(token, '已保存到服务器')
  } catch (error) {
    const message = error instanceof Error ? error.message : '保存失败'
    if (error instanceof SaveLimitError) {
      overLimit = true
      announce({ phase: 'error', message })
      return { ok: false, message }
    }
    announce({ phase: navigator.onLine ? 'error' : 'offline', message: `${message}；变更已暂存，联网后自动重试` })
    return { ok: false, message }
  }
}
export const synchronize = () => {
  if (running) return running
  running = (navigator.locks ? navigator.locks.request(`mate-sync:${cacheOwner}`, run) : run()).finally(() => { running = null })
  return running
}
export const uploadSave = (_quiet = false) => synchronize()
export const downloadSave = () => synchronize()
export const syncQuiet = () => {
  if (applying || !cacheOwner || getUsername() !== cacheOwner || !getToken()) return
  if (timer) clearTimeout(timer)
  if (status.phase !== 'conflict') announce({ phase: 'saving', message: '有新操作，等待服务器确认…' })
  timer = setTimeout(() => { void synchronize() }, 600)
}
export const initializeSync = async () => {
  if (!installed) {
    installed = true
    window.addEventListener('mate-data-changed', syncQuiet)
    window.addEventListener('online', () => { void synchronize() })
    window.addEventListener('storage', event => { if (event.key === 'mate_cloud_token' || event.key === 'mate_cloud_user') location.reload() })
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void synchronize() })
    window.addEventListener('beforeunload', event => { if (cacheOwner && status.phase !== 'saved') { event.preventDefault(); event.returnValue = '' } })
    setInterval(() => { if (!document.hidden && !overLimit && status.phase !== 'conflict') void synchronize() }, 30000)
  }
  // A known account can render offline. First login still waits for its server data.
  if (cacheOwner && await db.table('syncMeta').get('base')) void synchronize()
  else await synchronize()
}
export const resolveConflict = async (choice: 'server' | 'device', expectedRevision?: number, expectedLocal?: SnapshotData) => {
  const token = getToken()
  if (!token || !belongs(token)) throw new Error('请先登录当前账号')
  const operation = async () => {
    const remote = await readRemote(token)
    if ((remote?.revision || 0) !== (expectedRevision || 0)) throw new Error('服务器在比较后又有更新，请重新比较，未覆盖任何记录')
    const local = await collectLocalData()
    if (expectedLocal && !equal(local, expectedLocal)) throw new Error('本机记录已变化，请重新比较，两份存档均未覆盖')
    try {
      await preserveRecovery(local, '冲突处理前的本机副本')
    } catch (error) {
      // preserveRecovery commits the local copy before attempting a remote backup.
      if (!(error instanceof SaveLimitError) || choice !== 'server' || !remote) throw error
      if (!confirm('本机存档超过服务器上限，恢复副本只能保存在此设备。请先导出并确认副本可用。仍要用服务器记录替换本机吗？')) {
        throw new Error('已取消恢复，未覆盖学习记录。')
      }
    }
    if (remote) await preserveRecovery(remote.data, '冲突处理前的服务器副本')
    if (choice === 'server') {
      if (!remote) throw new Error('服务器无存档，不能清空本机')
      await restoreLocalData(remote.data, local, { key: 'base', state: remote, data: remote.data })
    } else { const saved = await putRemote(token, remote || empty(), local); await saveBase(saved, local) }
    await confirmLatest(token, '冲突已解决，副本已保留')
  }
  if (running) await running
  return navigator.locks ? navigator.locks.request(`mate-sync:${cacheOwner}`, operation) : operation()
}
export const fetchMe = async () => {
  const token = getToken()
  if (!token) return { ok: false, expired: true }
  try {
    const response = await monitoredFetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })
    return { ...await response.json(), expired: response.status === 401 }
  } catch { return { ok: false, expired: false } }
}
// Legacy mixed-browser data is unowned: never silently attribute it to a login.
export const readLegacyData = async (): Promise<SnapshotData | null> => {
  if (!await Dexie.exists('mate-lec')) return null
  const legacy = new Dexie('mate-lec')
  try {
    await legacy.open()
    const result: SnapshotData = {}
    for (const table of DATA_TABLES) result[table] = legacy.tables.some(t => t.name === table) ? await legacy.table(table).toArray() : []
    try {
      const attempt = JSON.parse(localStorage.getItem('mate_active_real_exam') || 'null')
      if (attempt?.paperId && attempt?.startedAt) result.examAttempts.push({ ...attempt, id: attempt.attemptId || `${attempt.paperId}-${attempt.startedAt}` })
    } catch { /* Keep malformed legacy storage untouched. */ }
    return result
  } finally { legacy.close() }
}
export const previewCloud = async () => { const token = getToken(); return token && belongs(token) ? readRemote(token) : null }
