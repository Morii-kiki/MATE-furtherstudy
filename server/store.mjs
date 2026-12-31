import { readIndex, readSessions } from './persistentJson.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { getSyncSaveSummary } from './syncStore.mjs'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data')
const USERS_FILE = path.join(DATA_DIR, 'users.json')
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json')
const REVOKED_FILE = path.join(DATA_DIR, 'revoked-sessions.json')
const REVOKED_USERS_FILE = path.join(DATA_DIR, 'revoked-users.json')
const SAVES_DIR = path.join(DATA_DIR, 'saves')

const atomicWrite = (file, data) => {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
  const descriptor = fs.openSync(tmp, 'wx', 0o600)
  try {
    fs.writeFileSync(descriptor, JSON.stringify(data, null, 2), 'utf8')
    fs.fsyncSync(descriptor)
  } finally {
    fs.closeSync(descriptor)
  }
  try {
    fs.renameSync(tmp, file)
  } catch (error) {
    try { fs.rmSync(tmp, { force: true }) } catch { /* Best-effort temporary-file cleanup. */ }
    throw error
  }
}

const ensure = () => {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.mkdirSync(SAVES_DIR, { recursive: true })
  for (const file of [USERS_FILE, SESSIONS_FILE]) {
    if (!fs.existsSync(file)) atomicWrite(file, {})
    else if (process.platform !== 'win32') fs.chmodSync(file, 0o600)
  }
}
ensure()

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

// ---------- 用户 ----------
// 结构：{ [username]: { passwordHash, salt, createdAt, status, lastLoginAt } }
export const getUsers = () => readIndex(USERS_FILE)
export const saveUsers = (users) => atomicWrite(USERS_FILE, users)

export const hashPassword = (password, salt) =>
  crypto.scryptSync(password, salt, 64).toString('hex')
const MAX_PASSWORD_LENGTH = 128

export const createUser = (username, password) => {
  const users = getUsers()
  if (users[username]) return { ok: false, error: '用户名已存在' }
  if (username.length < 2 || username.length > 24) return { ok: false, error: '用户名长度需为 2-24 位' }
  if (password.length < 6) return { ok: false, error: '密码至少 6 位' }
  if (password.length > MAX_PASSWORD_LENGTH) return { ok: false, error: `密码不能超过 ${MAX_PASSWORD_LENGTH} 位` }
  const salt = crypto.randomBytes(16).toString('hex')
  users[username] = {
    passwordHash: hashPassword(password, salt),
    salt,
    createdAt: Date.now(),
    status: 'active',
    lastLoginAt: null,
  }
  saveUsers(users)
  return { ok: true }
}

export const verifyUser = (username, password) => {
  const users = getUsers()
  const u = Object.hasOwn(users, username) ? users[username] : null
  if (!u || (u.status || 'active') !== 'active') return false
  const h = Buffer.from(hashPassword(password, u.salt), 'hex')
  const expected = Buffer.from(u.passwordHash, 'hex')
  const verified = h.length === expected.length && crypto.timingSafeEqual(h, expected)
  if (verified) {
    users[username] = { ...u, status: u.status || 'active', lastLoginAt: Date.now() }
    saveUsers(users)
  }
  return verified
}

// ---------- 会话 ----------
// 结构：{ [tokenHash]: { userId, createdAt, expiresAt } }
const SESSION_TTL = 30 * 24 * 3600 * 1000
const hashSessionToken = (token) => crypto.createHash('sha256').update(token).digest('hex')
const isHashedSessionKey = (key) => /^[a-f0-9]{64}$/.test(key)

// 自包含签名令牌：签名密钥由共享用户记录派生，云端多实例或会话文件写入不一致时
// 仍能稳定验证登录态；同时保留 sessions.json 的哈希记录，兼容审计与旧版令牌迁移。
const sessionKeyFor = (userId) => {
  const user = getUsers()[userId]
  if (!user || typeof user.passwordHash !== 'string' || typeof user.salt !== 'string') return null
  return crypto.createHmac('sha256', 'mate-session-v1').update(`${userId}:${user.salt}:${user.passwordHash}`).digest()
}
const signSessionPayload = (payload, userId) => {
  const key = sessionKeyFor(userId)
  if (!key) return null
  return crypto.createHmac('sha256', key).update(payload).digest('base64url')
}
const encodeSession = (session) => {
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url')
  const signature = signSessionPayload(payload, session.userId)
  return signature ? `v1.${payload}.${signature}` : ''
}
const decodeSession = (token) => {
  if (typeof token !== 'string' || !token.startsWith('v1.')) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  let payload
  try { payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) } catch { return null }
  if (!payload || typeof payload.userId !== 'string' || !Number.isFinite(payload.expiresAt)) return null
  const expected = signSessionPayload(parts[1], payload.userId)
  if (!expected) return null
  const a = Buffer.from(expected), b = Buffer.from(parts[2])
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  return payload
}

export const getSessions = () => readSessions(SESSIONS_FILE)

export const createSession = (userId) => {
  const sessions = getSessions()
  const now = Date.now()
  const expiresAt = now + SESSION_TTL
  const token = encodeSession({ userId, createdAt: now, expiresAt })
  sessions[hashSessionToken(token)] = { userId, createdAt: now, expiresAt }
  saveSessions(sessions)
  return token
}

export const saveSessions = (sessions) => {
  const now = Date.now()
  for (const k of Object.keys(sessions)) {
    if (!sessions[k] || sessions[k].expiresAt < now) {
      delete sessions[k]
    } else if (!isHashedSessionKey(k)) {
      // Migrate legacy plaintext bearer-token keys while preserving sessions.
      const hashedKey = hashSessionToken(k)
      if (!sessions[hashedKey]) sessions[hashedKey] = sessions[k]
      delete sessions[k]
    }
  }
  atomicWrite(SESSIONS_FILE, sessions)
}

export const getSessionUser = (token) => {
  if (typeof token !== 'string' || !token) return null
  const signed = decodeSession(token)
  if (signed) {
    if (signed.expiresAt < Date.now()) return null
    const revoked = readJson(REVOKED_FILE, {})
    if (revoked[hashSessionToken(token)]) return null
    const revokedUsers = readJson(REVOKED_USERS_FILE, {})
    if (Number.isFinite(revokedUsers[signed.userId]) && signed.createdAt <= revokedUsers[signed.userId]) return null
    const user = getUsers()[signed.userId]
    if (!user || (user.status || 'active') !== 'active') return null
    return signed.userId
  }
  const sessions = getSessions()
  const s = sessions[hashSessionToken(token)] || sessions[token]
  if (!s || s.expiresAt < Date.now()) return null
  const user = getUsers()[s.userId]
  if (!user || (user.status || 'active') !== 'active') return null
  return s.userId
}

export const deleteSession = (token) => {
  if (typeof token !== 'string' || !token) return
  const key = hashSessionToken(token)
  const revoked = readJson(REVOKED_FILE, {})
  revoked[key] = Date.now()
  atomicWrite(REVOKED_FILE, revoked)
  const sessions = getSessions()
  delete sessions[key]
  delete sessions[token]
  saveSessions(sessions)
}

// ---------- 云存档 ----------
const savePath = (userId) => path.join(SAVES_DIR, encodeURIComponent(userId) + '.json')

export const getSave = (userId) => {
  const p = savePath(userId)
  if (!fs.existsSync(p)) return null
  return readJson(p, null)
}

export const putSave = (userId, data) => {
  atomicWrite(savePath(userId), data)
}

// ---------- 后台用户管理（只返回脱敏摘要） ----------
const normalizedStatus = (user) => user.status === 'suspended' ? 'suspended' : 'active'

const activeSessionCounts = () => {
  const now = Date.now()
  const counts = new Map()
  for (const session of Object.values(getSessions())) {
    if (!session || session.expiresAt < now) continue
    counts.set(session.userId, (counts.get(session.userId) || 0) + 1)
  }
  return counts
}

export const listUsers = ({ query = '', status = 'all', page = 1, pageSize = 20 } = {}) => {
  const users = getUsers()
  const sessions = activeSessionCounts()
  const needle = String(query).trim().toLocaleLowerCase()
  const normalizedPage = Math.max(1, Number(page) || 1)
  const normalizedPageSize = Math.min(100, Math.max(1, Number(pageSize) || 20))
  const all = Object.entries(users)
    .map(([username, user]) => ({
      username,
      status: normalizedStatus(user),
      createdAt: Number(user.createdAt) || null,
      lastLoginAt: Number(user.lastLoginAt) || null,
      activeSessions: sessions.get(username) || 0,
      ...getSyncSaveSummary(username),
    }))
    .filter((user) => (!needle || user.username.toLocaleLowerCase().includes(needle)) && (status === 'all' || user.status === status))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  const start = (normalizedPage - 1) * normalizedPageSize
  return {
    items: all.slice(start, start + normalizedPageSize),
    total: all.length,
    page: normalizedPage,
    pageSize: normalizedPageSize,
    pages: Math.max(1, Math.ceil(all.length / normalizedPageSize)),
  }
}

export const getUserAdminStats = () => {
  const users = getUsers()
  const values = Object.values(users)
  const sessions = activeSessionCounts()
  const cloudSaves = Object.keys(users).filter((username) => getSyncSaveSummary(username).hasCloudSave).length
  return {
    totalUsers: values.length,
    activeUsers: values.filter((user) => normalizedStatus(user) === 'active').length,
    suspendedUsers: values.filter((user) => normalizedStatus(user) === 'suspended').length,
    activeSessions: [...sessions.values()].reduce((sum, count) => sum + count, 0),
    cloudSaves,
  }
}

export const setUserStatus = (username, status) => {
  if (!['active', 'suspended'].includes(status)) return { ok: false, error: '用户状态无效' }
  const users = getUsers()
  if (!users[username]) return { ok: false, error: '用户不存在' }
  users[username] = { ...users[username], status, statusUpdatedAt: Date.now() }
  saveUsers(users)
  if (status === 'suspended') revokeUserSessions(username)
  return { ok: true, status }
}

export const revokeUserSessions = (username) => {
  const users = getUsers()
  if (!users[username]) return { ok: false, error: '用户不存在', revoked: 0 }
  const now = Date.now()
  const revokedUsers = readJson(REVOKED_USERS_FILE, {})
  revokedUsers[username] = Math.max(Number(revokedUsers[username]) || 0, now)
  atomicWrite(REVOKED_USERS_FILE, revokedUsers)
  const sessions = getSessions()
  let revoked = 0
  for (const [token, session] of Object.entries(sessions)) {
    if (session?.userId !== username) continue
    delete sessions[token]
    revoked++
  }
  saveSessions(sessions)
  return { ok: true, revoked }
}
