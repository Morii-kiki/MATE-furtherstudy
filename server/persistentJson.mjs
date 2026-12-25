import fs from 'node:fs'
import path from 'node:path'

export class StorageReadError extends Error {
  constructor(file) {
    super('存储读取或校验失败，已停止本次操作。请联系管理员检查备份。')
    this.code = 'STORAGE_READ_FAILED'
    // Only the store name is logged, never contents, user identifiers or credentials.
    console.error('[storage] invalid or unreadable store:', path.basename(file))
  }
}
export const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value)

// Only each store's explicit first-run initializer may create a new database.
// Once initialized, ENOENT, a failed read, and malformed content all stop writes.
export function readStore(file, validate = isRecord) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (isRecord(data) && validate(data)) return data
  } catch { /* fall through to the same redacted error */ }
  throw new StorageReadError(file)
}

export function readIndex(file, admin = false) {
  return readStore(file, data => Object.values(data).every(row => isRecord(row)
    && typeof row.passwordHash === 'string' && !!row.passwordHash && typeof row.salt === 'string' && !!row.salt
    && (!admin || typeof row.role === 'string')))
}

export function readSessions(file, admin = false) {
  return readStore(file, data => Object.values(data).every(row => isRecord(row)
    && typeof row[admin ? 'username' : 'userId'] === 'string' && Number.isFinite(row.expiresAt)))
}
