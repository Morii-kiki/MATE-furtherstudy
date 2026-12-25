import { readIndex, readSessions } from './persistentJson.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { DATA_DIR } from './store.mjs'

const ADMINS_FILE = path.join(DATA_DIR, 'admins.json')
const ADMIN_SESSIONS_FILE = path.join(DATA_DIR, 'admin-sessions.json')
const ADMIN_AUDIT_FILE = path.join(DATA_DIR, 'admin-audit.jsonl')

export const ADMIN_COOKIE_NAME = 'mate_admin_session'

const ROLE_PERMISSIONS = {
  super_admin: [
    'overview:read',
    'users:read', 'users:status', 'users:sessions',
    'questions:read', 'questions:write', 'questions:review', 'questions:publish',
    'ai:read', 'ai:write', 'ai:test',
    'errors:read', 'errors:write',
    'grading:read', 'grading:write', 'grading:review',
    'audit:read',
  ],
}

const ttlHours = Math.min(24, Math.max(1, Number(process.env.ADMIN_SESSION_TTL_HOURS || 8)))
const ADMIN_SESSION_TTL = ttlHours * 60 * 60 * 1000

const atomicWrite = (file, data) => {
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(tmp, file)
}

const ensure = () => {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (!fs.existsSync(ADMINS_FILE)) fs.writeFileSync(ADMINS_FILE, '{}', { encoding: 'utf8', mode: 0o600 })
  if (!fs.existsSync(ADMIN_SESSIONS_FILE)) fs.writeFileSync(ADMIN_SESSIONS_FILE, '{}', { encoding: 'utf8', mode: 0o600 })
  if (!fs.existsSync(ADMIN_AUDIT_FILE)) fs.writeFileSync(ADMIN_AUDIT_FILE, '', { encoding: 'utf8', mode: 0o600 })
}
ensure()

const hashPassword = (password, salt) => crypto.scryptSync(password, salt, 64).toString('hex')
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex')
const safeEqualHex = (left, right) => {
  try {
    const a = Buffer.from(left, 'hex')
    const b = Buffer.from(right, 'hex')
    return a.length === b.length && crypto.timingSafeEqual(a, b)
  } catch {
    return false
  }
}

const getAdmins = () => readIndex(ADMINS_FILE, true)
const getSessions = () => readSessions(ADMIN_SESSIONS_FILE, true)

const saveSessions = (sessions) => {
  const now = Date.now()
  for (const key of Object.keys(sessions)) {
    if (!sessions[key] || sessions[key].expiresAt < now) delete sessions[key]
  }
  atomicWrite(ADMIN_SESSIONS_FILE, sessions)
}

export const isAdminConfigured = () => Object.keys(getAdmins()).length > 0

export const bootstrapAdminFromEnv = () => {
  const admins = getAdmins()
  const username = String(process.env.MATE_ADMIN_BOOTSTRAP_USERNAME || '').trim()
  const password = String(process.env.MATE_ADMIN_BOOTSTRAP_PASSWORD || '')

  if (Object.keys(admins).length > 0) {
    if (username || password) console.warn('管理员已存在；请从服务环境中移除一次性后台初始化凭据。')
    return { created: false, configured: true }
  }
  if (!username && !password) return { created: false, configured: false }
  if (!username || !password) throw new Error('后台初始化用户名与密码必须同时配置')
  if (!/^[A-Za-z0-9_.-]{3,48}$/.test(username)) throw new Error('后台初始化用户名需为 3-48 位字母、数字、点、下划线或短横线')
  if (password.length < 12) throw new Error('后台初始化密码至少需要 12 位')

  const salt = crypto.randomBytes(16).toString('hex')
  admins[username] = {
    passwordHash: hashPassword(password, salt),
    salt,
    role: 'super_admin',
    status: 'active',
    createdAt: Date.now(),
    lastLoginAt: null,
  }
  atomicWrite(ADMINS_FILE, admins)
  appendAdminAudit({
    actor: 'system',
    action: 'admin.bootstrap',
    targetType: 'admin',
    targetId: username,
    result: 'success',
    details: { role: 'super_admin' },
  })
  console.log(`后台超级管理员 ${username} 已完成一次性初始化；请立即移除初始化密码环境变量。`)
  return { created: true, configured: true }
}

export const verifyAdmin = (username, password) => {
  const admins = getAdmins()
  const admin = Object.hasOwn(admins, username) ? admins[username] : null
  if (!admin || admin.status !== 'active') return null
  const verified = safeEqualHex(hashPassword(password, admin.salt), admin.passwordHash)
  if (!verified) return null
  admins[username] = { ...admin, lastLoginAt: Date.now() }
  atomicWrite(ADMINS_FILE, admins)
  return { username, role: admin.role, permissions: ROLE_PERMISSIONS[admin.role] || [] }
}

export const createAdminSession = (admin) => {
  const token = crypto.randomBytes(32).toString('base64url')
  const csrfToken = crypto.randomBytes(24).toString('base64url')
  const expiresAt = Date.now() + ADMIN_SESSION_TTL
  const sessions = getSessions()
  sessions[hashToken(token)] = {
    username: admin.username,
    role: admin.role,
    csrfHash: hashToken(csrfToken),
    createdAt: Date.now(),
    expiresAt,
  }
  saveSessions(sessions)
  return { token, csrfToken, expiresAt }
}

export const getAdminSession = (token) => {
  if (!token) return null
  const sessions = getSessions()
  const session = sessions[hashToken(token)]
  if (!session || session.expiresAt < Date.now()) return null
  const admin = getAdmins()[session.username]
  if (!admin || admin.status !== 'active') return null
  return {
    username: session.username,
    role: session.role,
    permissions: ROLE_PERMISSIONS[session.role] || [],
    csrfHash: session.csrfHash,
    expiresAt: session.expiresAt,
  }
}

export const verifyAdminCsrf = (session, token) => Boolean(token && safeEqualHex(hashToken(token), session?.csrfHash || ''))

export const rotateAdminCsrf = (token) => {
  if (!token) return null
  const sessions = getSessions()
  const key = hashToken(token)
  const session = sessions[key]
  if (!session || session.expiresAt < Date.now()) return null
  const csrfToken = crypto.randomBytes(24).toString('base64url')
  sessions[key] = { ...session, csrfHash: hashToken(csrfToken) }
  saveSessions(sessions)
  return csrfToken
}

export const deleteAdminSession = (token) => {
  if (!token) return
  const sessions = getSessions()
  delete sessions[hashToken(token)]
  saveSessions(sessions)
}

export const appendAdminAudit = ({ actor, action, targetType = null, targetId = null, result, ip = null, userAgent = null, details = null }) => {
  const event = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    actor,
    action,
    targetType,
    targetId,
    result,
    ip,
    userAgent: userAgent ? String(userAgent).slice(0, 240) : null,
    details,
  }
  fs.appendFileSync(ADMIN_AUDIT_FILE, `${JSON.stringify(event)}\n`, { encoding: 'utf8', mode: 0o600 })
  return event
}

export const readAdminAudit = ({ limit = 100, action = '' } = {}) => {
  const normalizedLimit = Math.min(500, Math.max(1, Number(limit) || 100))
  const rows = fs.readFileSync(ADMIN_AUDIT_FILE, 'utf8').split(/\r?\n/).filter(Boolean)
  const events = []
  for (let index = rows.length - 1; index >= 0 && events.length < normalizedLimit; index--) {
    try {
      const event = JSON.parse(rows[index])
      if (!action || event.action === action) events.push(event)
    } catch { /* skip a partial final line after an interrupted append */ }
  }
  return events
}
