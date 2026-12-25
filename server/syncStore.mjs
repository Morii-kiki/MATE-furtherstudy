import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data')
const LEGACY_SAVES_DIR = path.join(DATA_DIR, 'saves')
export const SYNC_V2_DIR = path.join(DATA_DIR, 'saves-v2')

const HISTORY_LIMIT = Math.min(20, Math.max(2, Number(process.env.MATE_SYNC_HISTORY_LIMIT) || 5))
const SNAPSHOT_LIMIT_BYTES = Math.min(64 * 1024 * 1024, Math.max(256 * 1024, Number(process.env.MATE_SYNC_SNAPSHOT_MAX_BYTES) || 32 * 1024 * 1024))
const USER_QUOTA_BYTES = Math.min(500 * 1024 * 1024, Math.max(SNAPSHOT_LIMIT_BYTES * 2, Number(process.env.MATE_SYNC_USER_QUOTA_BYTES) || 160 * 1024 * 1024))
export const SYNC_REQUEST_LIMIT_BYTES = SNAPSHOT_LIMIT_BYTES + 256 * 1024
const TOTAL_ROW_LIMIT = 250000
const TABLE_ROW_LIMIT = 100000
const MAX_DEPTH = 20
const SUPPORTED_SCHEMA_VERSION = 7
const ALLOWED_TABLES = [
  'checkins',
  'tasks',
  'sessions',
  'wrongQuestions',
  'wrongReviews',
  'examResults',
  'scoreRecords',
  'achievements',
  'settings',
]
const ALLOWED_TABLE_SET = new Set(ALLOWED_TABLES)
const V6_TABLES = [...ALLOWED_TABLES, 'examAssets', 'aiConversations', 'aiMessages', 'examAttempts']
const V7_TABLES = [...V6_TABLES, 'lessonProgress', 'lessonAttempts']
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor'])
const userLocks = new Map()

fs.mkdirSync(SYNC_V2_DIR, { recursive: true })

export class SyncStoreError extends Error {
  constructor(status, code, message, details = null) {
    super(message)
    this.name = 'SyncStoreError'
    this.status = status
    this.code = code
    this.details = details
  }
}

const userKey = (userId) => crypto.createHash('sha256').update(String(userId)).digest('hex')
const userDir = (userId) => path.join(SYNC_V2_DIR, userKey(userId))
const currentPath = (userId) => path.join(userDir(userId), 'current.json')
const revisionsDir = (userId) => path.join(userDir(userId), 'revisions')
const legacyPath = (userId) => path.join(LEGACY_SAVES_DIR, `${encodeURIComponent(userId)}.json`)
const revisionPath = (userId, revision) => path.join(revisionsDir(userId), `${String(revision).padStart(16, '0')}.json.gz`)

const readJson = (file, fallback = null) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

const atomicWriteBuffer = (file, buffer) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
  const descriptor = fs.openSync(temporary, 'wx', 0o600)
  try {
    fs.writeFileSync(descriptor, buffer)
    fs.fsyncSync(descriptor)
  } finally {
    fs.closeSync(descriptor)
  }
  try {
    fs.renameSync(temporary, file)
  } catch (error) {
    try { fs.rmSync(temporary, { force: true }) } catch { /* best effort */ }
    throw error
  }
}

const atomicWriteJson = (file, value) => atomicWriteBuffer(file, Buffer.from(JSON.stringify(value, null, 2), 'utf8'))

const stableValue = (value) => {
  if (Array.isArray(value)) return value.map(stableValue)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]))
}

export const stableStringify = (value) => JSON.stringify(stableValue(value))

const validateSafeValue = (value, depth = 0) => {
  if (depth > MAX_DEPTH) throw new SyncStoreError(422, 'SYNC_DATA_TOO_DEEP', '存档数据嵌套层级过深')
  if (Array.isArray(value)) {
    for (const item of value) validateSafeValue(item, depth + 1)
    return
  }
  if (!value || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) throw new SyncStoreError(422, 'SYNC_UNSAFE_KEY', '存档包含不允许的字段')
    validateSafeValue(child, depth + 1)
  }
}

const normalizeData = (input, { legacy = false, schemaVersion = 5, allowMissingTables = false } = {}) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new SyncStoreError(422, 'SYNC_DATA_INVALID', '存档数据必须是对象')
  }
  const tables = schemaVersion >= 7 ? V7_TABLES : schemaVersion === 6 ? V6_TABLES : ALLOWED_TABLES
  const allowed = schemaVersion === 5 ? ALLOWED_TABLE_SET : new Set(tables)
  const unknownKeys = Object.keys(input).filter((key) => !allowed.has(key) && !(legacy && key === 'updatedAt'))
  if (unknownKeys.length) throw new SyncStoreError(422, 'SYNC_UNKNOWN_TABLE', `存档包含未知数据表：${unknownKeys.slice(0, 3).join('、')}`)
  if (schemaVersion >= 7 && !allowMissingTables) {
    const missing = tables.filter((table) => !Object.hasOwn(input, table))
    if (missing.length) throw new SyncStoreError(422, 'SYNC_MISSING_TABLE', `存档缺少完整数据表：${missing.slice(0, 3).join('、')}`)
  }

  const data = {}
  let totalRows = 0
  for (const table of tables) {
    const rows = input[table] ?? []
    if (!Array.isArray(rows)) throw new SyncStoreError(422, 'SYNC_TABLE_INVALID', `${table} 必须是数组`)
    if (rows.length > TABLE_ROW_LIMIT) throw new SyncStoreError(422, 'SYNC_TABLE_TOO_LARGE', `${table} 记录数量超过限制`)
    totalRows += rows.length
    if (totalRows > TOTAL_ROW_LIMIT) throw new SyncStoreError(422, 'SYNC_TOO_MANY_ROWS', '存档总记录数量超过限制')
    validateSafeValue(rows)
    data[table] = rows
  }
  const serialized = stableStringify(data)
  const sizeBytes = Buffer.byteLength(serialized)
  if (sizeBytes > SNAPSHOT_LIMIT_BYTES) throw new SyncStoreError(413, 'SYNC_SNAPSHOT_TOO_LARGE', '结构化存档超过单次快照大小限制')
  return { data, serialized, sizeBytes }
}

const payloadHash = (serialized) => `sha256:${crypto.createHash('sha256').update(serialized).digest('hex')}`
const makeEtag = (revision, hash) => `"mate-save-r${revision}-${hash.slice(-24)}"`
const normalizedSchemaVersion = (value) => {
  const schemaVersion = Number(value)
  if (![5, 6, SUPPORTED_SCHEMA_VERSION].includes(schemaVersion)) {
    throw new SyncStoreError(422, 'SYNC_SCHEMA_UNSUPPORTED', `当前仅支持云存档 Schema ${SUPPORTED_SCHEMA_VERSION}`)
  }
  return schemaVersion
}
const normalizedDeviceId = (value) => String(value || 'unknown-device').trim().slice(0, 128) || 'unknown-device'
const normalizedMutationId = (value) => {
  const mutationId = String(value || '').trim()
  if (mutationId.length < 8 || mutationId.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(mutationId)) {
    throw new SyncStoreError(422, 'SYNC_MUTATION_ID_INVALID', '同步幂等键格式无效')
  }
  return mutationId
}

const validateEnvelope = (envelope, label) => {
  if (!envelope || envelope.formatVersion !== 2 || !Number.isInteger(envelope.revision) || envelope.revision < 1 || !envelope.data) {
    throw new SyncStoreError(500, 'SYNC_ENVELOPE_CORRUPT', `${label}云存档结构无效，请联系管理员恢复备份`)
  }
  normalizedSchemaVersion(envelope.schemaVersion)
  const normalized = normalizeData(envelope.data, { schemaVersion: envelope.schemaVersion })
  const hash = payloadHash(normalized.serialized)
  if (envelope.payloadHash !== hash || envelope.etag !== makeEtag(envelope.revision, hash) || Number(envelope.sizeBytes) !== normalized.sizeBytes) {
    throw new SyncStoreError(500, 'SYNC_INTEGRITY_FAILED', `${label}云存档完整性校验失败，请联系管理员恢复备份`)
  }
  return envelope
}

const readCurrentUnlocked = (userId) => {
  const file = currentPath(userId)
  if (!fs.existsSync(file)) return null
  return validateEnvelope(readJson(file), '当前')
}

const readRevisionUnlocked = (userId, revision) => {
  if (!Number.isInteger(revision) || revision < 1) return null
  const file = revisionPath(userId, revision)
  if (!fs.existsSync(file)) return null
  try {
    return validateEnvelope(JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8')), `版本 ${revision} `)
  } catch {
    throw new SyncStoreError(500, 'SYNC_REVISION_CORRUPT', `云存档版本 ${revision} 无法解析`)
  }
}

const summary = (envelope) => envelope ? {
  exists: true,
  formatVersion: 2,
  schemaVersion: envelope.schemaVersion,
  revision: envelope.revision,
  etag: envelope.etag,
  payloadHash: envelope.payloadHash,
  updatedAt: envelope.updatedAt,
  updatedByDevice: envelope.updatedByDevice,
  sizeBytes: envelope.sizeBytes,
} : { exists: false, formatVersion: 2, revision: 0, etag: null, payloadHash: null, updatedAt: null, updatedByDevice: null, sizeBytes: 0 }

const revisionFilesUnlocked = (userId) => {
  const directory = revisionsDir(userId)
  if (!fs.existsSync(directory)) return []
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^\d{16}\.json\.gz$/.test(entry.name))
    .map((entry) => ({ name: entry.name, revision: Number(entry.name.slice(0, 16)), file: path.join(directory, entry.name) }))
    .sort((left, right) => right.revision - left.revision)
}

const pruneHistoryUnlocked = (userId, currentRevision) => {
  const files = revisionFilesUnlocked(userId).filter((item) => item.revision <= currentRevision)
  let totalBytes = files.reduce((sum, item) => sum + fs.statSync(item.file).size, 0)
  for (let index = files.length - 1; index >= 0; index -= 1) {
    const item = files[index]
    const mustDelete = index >= HISTORY_LIMIT || totalBytes > USER_QUOTA_BYTES
    if (!mustDelete || item.revision === currentRevision) continue
    const size = fs.statSync(item.file).size
    fs.rmSync(item.file, { force: true })
    totalBytes -= size
  }
}

const writeEnvelopeUnlocked = (userId, envelope) => {
  const encoded = Buffer.from(JSON.stringify(envelope), 'utf8')
  atomicWriteBuffer(revisionPath(userId, envelope.revision), zlib.gzipSync(encoded, { level: 6 }))
  atomicWriteJson(currentPath(userId), envelope)
  pruneHistoryUnlocked(userId, envelope.revision)
}

const buildEnvelope = ({ data, serialized, sizeBytes, revision, schemaVersion, deviceId, clientMutationId, updatedAt = Date.now() }) => {
  const hash = payloadHash(serialized)
  return {
    formatVersion: 2,
    schemaVersion: normalizedSchemaVersion(schemaVersion),
    revision,
    etag: makeEtag(revision, hash),
    payloadHash: hash,
    updatedAt,
    updatedByDevice: normalizedDeviceId(deviceId),
    clientMutationId,
    sizeBytes,
    data,
  }
}

const migrateLegacyUnlocked = (userId) => {
  const current = readCurrentUnlocked(userId)
  if (current) return { envelope: current, migrated: false }
  const file = legacyPath(userId)
  if (!fs.existsSync(file)) return { envelope: null, migrated: false }
  const legacy = readJson(file)
  if (!legacy) throw new SyncStoreError(500, 'SYNC_LEGACY_CORRUPT', '旧云存档无法解析，请先从备份恢复')
  const normalized = normalizeData(legacy, { legacy: true })
  const mutationId = `legacy-migration:${payloadHash(normalized.serialized).slice(-32)}`
  const envelope = buildEnvelope({
    ...normalized,
    revision: 1,
    schemaVersion: 5,
    deviceId: 'legacy-migration',
    clientMutationId: mutationId,
    updatedAt: Number(legacy.updatedAt) || fs.statSync(file).mtimeMs || Date.now(),
  })
  writeEnvelopeUnlocked(userId, envelope)
  return { envelope, migrated: true }
}

const withUserLock = async (userId, task) => {
  const key = userKey(userId)
  const previous = userLocks.get(key) || Promise.resolve()
  const run = previous.catch(() => undefined).then(task)
  const tail = run.catch(() => undefined)
  userLocks.set(key, tail)
  try {
    return await run
  } finally {
    if (userLocks.get(key) === tail) userLocks.delete(key)
  }
}

const assertPrecondition = (current, ifMatch, baseRevision) => {
  if (!current) {
    if (ifMatch !== '*' || (baseRevision !== undefined && Number(baseRevision) !== 0)) {
      throw new SyncStoreError(412, 'SYNC_BASE_MISMATCH', '云端基线已变化，请重新检查同步状态', { current: summary(null) })
    }
    return
  }
  if (!ifMatch) throw new SyncStoreError(428, 'SYNC_PRECONDITION_REQUIRED', '上传必须携带 If-Match 版本条件', { current: summary(current) })
  if (ifMatch !== current.etag || (baseRevision !== undefined && Number(baseRevision) !== current.revision)) {
    throw new SyncStoreError(412, 'SYNC_VERSION_CONFLICT', '云端已有更新，已阻止旧版本覆盖', { current: summary(current) })
  }
}

const commitUnlocked = (userId, current, input) => {
  const schemaVersion = normalizedSchemaVersion(input.schemaVersion)
  if (current && schemaVersion < current.schemaVersion) throw new SyncStoreError(409, 'SYNC_CLIENT_UPGRADE_REQUIRED', '请刷新升级客户端，旧版不能覆盖完整账号存档')
  const normalized = normalizeData(input.data, { schemaVersion })
  const mutationId = normalizedMutationId(input.clientMutationId)
  if (current?.clientMutationId === mutationId) {
    if (current.payloadHash !== payloadHash(normalized.serialized)) {
      throw new SyncStoreError(409, 'SYNC_MUTATION_REUSED', '同一幂等键不能提交不同内容', { current: summary(current) })
    }
    return { envelope: current, created: false, idempotent: true, deduplicated: false }
  }
  assertPrecondition(current, input.ifMatch, input.baseRevision)
  const hash = payloadHash(normalized.serialized)
  if (current?.payloadHash === hash) return { envelope: current, created: false, idempotent: false, deduplicated: true }
  const envelope = buildEnvelope({
    ...normalized,
    revision: (current?.revision || 0) + 1,
    schemaVersion,
    deviceId: input.deviceId,
    clientMutationId: mutationId,
  })
  writeEnvelopeUnlocked(userId, envelope)
  return { envelope, created: true, idempotent: false, deduplicated: false }
}

export const hasVersionedSave = (userId) => fs.existsSync(currentPath(userId))

// Detached recovery copies survive replacing the live snapshot and device loss.
export const saveRecoveryCopy = (userId, input) => withUserLock(userId, async () => {
  const normalized = normalizeData(input.data, { schemaVersion: 7, allowMissingTables: true })
  const id = crypto.randomBytes(16).toString('hex')
  const directory = path.join(userDir(userId), 'recovery')
  const record = { id, createdAt: Date.now(), reason: String(input.reason || '恢复前副本').slice(0, 100), schemaVersion: 7, data: normalized.data }
  atomicWriteBuffer(path.join(directory, `${id}.json.gz`), zlib.gzipSync(Buffer.from(JSON.stringify(record))))
  const files = fs.readdirSync(directory).filter(name => /^[a-f0-9]{32}\.json\.gz$/.test(name)).map(name => ({ name, stat: fs.statSync(path.join(directory, name)) })).sort((a,b) => b.stat.mtimeMs - a.stat.mtimeMs)
  let retained = 0
  for (let index = 0; index < files.length; index++) {
    const item = files[index]
    retained += item.stat.size
    if (index > 0 && (index >= 5 || retained > USER_QUOTA_BYTES / 2)) fs.rmSync(path.join(directory, item.name))
  }
  return { id, createdAt: record.createdAt, reason: record.reason }
})
export const getRecoveryCopies = (userId, id) => withUserLock(userId, async () => {
  const directory = path.join(userDir(userId), 'recovery')
  if (id && !/^[a-f0-9]{32}$/.test(id)) throw new SyncStoreError(400, 'RECOVERY_ID_INVALID', '恢复副本编号无效')
  if (!fs.existsSync(directory)) return id ? null : []
  const names = id ? [`${id}.json.gz`] : fs.readdirSync(directory).filter(name => /^[a-f0-9]{32}\.json\.gz$/.test(name))
  const rows = names.filter(name => fs.existsSync(path.join(directory, name))).map(name => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(directory, name))).toString('utf8')))
  return id ? rows[0] || null : rows.map(({ data: _data, ...meta }) => meta).sort((a,b) => b.createdAt-a.createdAt)
})

export const putLegacySave = (userId, input) => withUserLock(userId, async () => {
  const current = readCurrentUnlocked(userId)
  if (current) {
    throw new SyncStoreError(409, 'SYNC_CLIENT_UPGRADE_REQUIRED', '云存档已启用版本保护，请刷新页面后重试', { current: summary(current) })
  }
  const normalized = normalizeData(input, { legacy: true })
  atomicWriteJson(legacyPath(userId), { ...normalized.data, updatedAt: Date.now() })
  return { ok: true }
})

// Only metadata polls may hit this cache. Reads, conflict checks and writes
// still validate the current snapshot, even after a successful state poll.
const metadata = new Map()
const cachedSummary = (userId) => {
  const file = currentPath(userId)
  const stat = fs.statSync(file, { bigint: true, throwIfNoEntry: false })
  if (!stat) { metadata.delete(file); return null }
  const stamp = [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')
  const hit = metadata.get(file)
  if (hit?.stamp === stamp) return hit.value
  const current = readCurrentUnlocked(userId)
  if (!current) return null
  const value = summary(current)
  if (metadata.size >= 512) metadata.delete(metadata.keys().next().value)
  metadata.set(file, { stamp, value })
  return value
}

export const getSyncSaveSummary = (userId) => {
  try {
    const current = cachedSummary(userId)
    if (current) return { hasCloudSave: true, lastSyncAt: current.updatedAt, revision: current.revision, formatVersion: 2 }
  } catch {
    return { hasCloudSave: true, lastSyncAt: null, revision: null, formatVersion: 2, corrupt: true }
  }
  const file = legacyPath(userId)
  if (!fs.existsSync(file)) return { hasCloudSave: false, lastSyncAt: null, revision: null, formatVersion: null }
  const legacy = readJson(file)
  return { hasCloudSave: true, lastSyncAt: Number(legacy?.updatedAt) || fs.statSync(file).mtimeMs, revision: null, formatVersion: 1 }
}

export const getSyncState = (userId) => withUserLock(userId, async () => {
  const cached = cachedSummary(userId)
  if (cached) return { ...cached, migrated: false }
  const result = migrateLegacyUnlocked(userId)
  return { ...summary(result.envelope), migrated: result.migrated }
})

export const getSyncSnapshot = (userId, requestedRevision = null) => withUserLock(userId, async () => {
  const { envelope: current, migrated } = migrateLegacyUnlocked(userId)
  if (!current) return { envelope: null, migrated }
  if (requestedRevision === null || requestedRevision === undefined) return { envelope: current, migrated }
  const revision = Number(requestedRevision)
  const envelope = revision === current.revision ? current : readRevisionUnlocked(userId, revision)
  if (!envelope || revision > current.revision) throw new SyncStoreError(404, 'SYNC_REVISION_NOT_FOUND', '指定的云存档版本不存在')
  return { envelope, migrated }
})

export const putSyncSnapshot = (userId, input) => withUserLock(userId, async () => {
  const { envelope: current } = migrateLegacyUnlocked(userId)
  return commitUnlocked(userId, current, input)
})

export const listSyncHistory = (userId) => withUserLock(userId, async () => {
  const { envelope: current } = migrateLegacyUnlocked(userId)
  if (!current) return []
  return revisionFilesUnlocked(userId)
    .filter((item) => item.revision <= current.revision)
    .slice(0, HISTORY_LIMIT)
    .map((item) => summary(item.revision === current.revision ? current : readRevisionUnlocked(userId, item.revision)))
})

export const restoreSyncRevision = (userId, input) => withUserLock(userId, async () => {
  const { envelope: current } = migrateLegacyUnlocked(userId)
  if (!current) throw new SyncStoreError(404, 'SYNC_SAVE_NOT_FOUND', '云端暂无可恢复存档')
  assertPrecondition(current, input.ifMatch, input.baseRevision)
  const targetRevision = Number(input.revision)
  const target = targetRevision === current.revision ? current : readRevisionUnlocked(userId, targetRevision)
  if (!target || targetRevision > current.revision) throw new SyncStoreError(404, 'SYNC_REVISION_NOT_FOUND', '指定的云存档版本不存在')
  const restoredSchemaVersion = Math.max(current.schemaVersion, target.schemaVersion)
  const restoredData = target.schemaVersion < restoredSchemaVersion
    ? normalizeData(target.data, { schemaVersion: restoredSchemaVersion, allowMissingTables: true }).data
    : target.data
  return commitUnlocked(userId, current, {
    data: restoredData,
    ifMatch: current.etag,
    baseRevision: current.revision,
    // Restoring an old revision is explicit, but must not downgrade the live
    // format and let an old client overwrite newer lesson records afterward.
    schemaVersion: restoredSchemaVersion,
    deviceId: input.deviceId,
    clientMutationId: input.clientMutationId,
  })
})

export const resolveSyncConflict = (userId, input) => withUserLock(userId, async () => {
  const { envelope: current } = migrateLegacyUnlocked(userId)
  if (!current) throw new SyncStoreError(404, 'SYNC_SAVE_NOT_FOUND', '云端暂无可处理存档')
  if (input.strategy === 'use-remote') return { strategy: input.strategy, envelope: current, created: false }
  if (input.strategy !== 'use-local') throw new SyncStoreError(422, 'SYNC_RESOLUTION_INVALID', '冲突处理方式无效')
  const reason = String(input.reason || '').trim()
  if (reason.length < 4) throw new SyncStoreError(422, 'SYNC_REASON_REQUIRED', '使用本机版本替换云端必须填写原因')
  const result = commitUnlocked(userId, current, {
    data: input.data,
    ifMatch: input.ifMatch,
    baseRevision: input.baseRevision,
    schemaVersion: input.schemaVersion,
    deviceId: input.deviceId,
    clientMutationId: input.clientMutationId,
  })
  return { ...result, strategy: input.strategy }
})

export const getLegacyCompatibleSave = (userId) => {
  const current = readCurrentUnlocked(userId)
  if (current) return { ...current.data, updatedAt: current.updatedAt }
  return readJson(legacyPath(userId), null)
}
