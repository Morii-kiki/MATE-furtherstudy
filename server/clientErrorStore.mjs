import { readStore } from './persistentJson.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { DATA_DIR } from './store.mjs'

const ERROR_FILE = path.join(DATA_DIR, 'client-errors.json')
const MAX_INCIDENTS = 2000
const SOURCES = new Set(['react', 'runtime', 'promise', 'api', 'feedback'])
const SEVERITIES = new Set(['warning', 'error', 'fatal'])
const STATUSES = new Set(['open', 'resolved', 'ignored'])

const atomicWrite = (file, data) => {
  const temporary = `${file}.tmp`
  fs.writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(temporary, file)
}

const initialState = () => ({ schemaVersion: 1, incidents: [] })

const ensure = () => {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (!fs.existsSync(ERROR_FILE)) atomicWrite(ERROR_FILE, initialState())
}
ensure()

const getState = () => readStore(ERROR_FILE, state => state.schemaVersion === 1 && Array.isArray(state.incidents))

const redactSecrets = (value) => String(value || '')
  .replace(/\bsk-[A-Za-z0-9_.-]{8,}\b/g, '[API_KEY_REDACTED]')
  .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[TOKEN_REDACTED]')
  .replace(/(X-Mate-Token\s*[=:]\s*)[A-Za-z0-9._~+/=-]+/gi, '$1[TOKEN_REDACTED]')
  .replace(/((?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|passwd|secret)\s*[=:]\s*)[^\s,;]+/gi, '$1[REDACTED]')
  .replace(/(https?:\/\/[^\s?#]+)\?[^\s#]*/gi, '$1?[QUERY_REDACTED]')

const cleanText = (value, maxLength) => [...redactSecrets(value)]
  .filter((character) => {
    const code = character.charCodeAt(0)
    return code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)
  })
  .join('')
  .trim()
  .slice(0, maxLength)

const cleanPath = (value) => {
  const text = String(value || '').trim().slice(0, 1000)
  if (!text) return '/'
  try {
    const parsed = new URL(text, 'https://matelec.invalid')
    return cleanText(parsed.pathname || '/', 300)
  } catch {
    return cleanText(text.split(/[?#]/)[0] || '/', 300)
  }
}

const normalizeReport = (input = {}, context = {}) => {
  const source = SOURCES.has(input.source) ? input.source : 'runtime'
  const severity = SEVERITIES.has(input.severity) ? input.severity : source === 'react' ? 'fatal' : 'error'
  return {
    source,
    severity,
    feature: cleanText(input.feature || 'unknown', 80) || 'unknown',
    code: cleanText(input.code || 'CLIENT_ERROR', 100) || 'CLIENT_ERROR',
    message: cleanText(input.message || '客户端发生未知错误', 800) || '客户端发生未知错误',
    stack: cleanText(input.stack, 8000) || null,
    componentStack: cleanText(input.componentStack, 5000) || null,
    path: cleanPath(input.path),
    method: cleanText(input.method, 12).toUpperCase() || null,
    httpStatus: Number.isInteger(Number(input.httpStatus)) && Number(input.httpStatus) >= 100 && Number(input.httpStatus) <= 599 ? Number(input.httpStatus) : null,
    release: cleanText(input.release || 'unknown', 80) || 'unknown',
    questionId: cleanText(input.questionId, 120) || null,
    category: cleanText(input.category, 40) || null,
    userComment: cleanText(input.userComment, 500) || null,
    account: cleanText(context.account, 64) || null,
    userAgent: cleanText(context.userAgent, 240) || null,
  }
}

const fingerprintFor = (report) => crypto.createHash('sha256')
  .update(report.source === 'feedback'
    ? [report.source, report.questionId || '', report.category || '', report.feature].join('|')
    : [report.source, report.feature, report.code, report.message, report.path, report.httpStatus || ''].join('|'))
  .digest('hex')

const publicIncident = (incident) => ({ ...incident, fingerprint: undefined })

export const recordClientError = ({ input, account = null, userAgent = null }) => {
  const state = getState()
  const report = normalizeReport(input, { account, userAgent })
  const fingerprint = fingerprintFor(report)
  const now = new Date().toISOString()
  const existing = state.incidents.find((item) => item.fingerprint === fingerprint)

  if (existing) {
    existing.lastSeenAt = now
    existing.occurrences = (Number(existing.occurrences) || 1) + 1
    existing.account = report.account || existing.account
    existing.userAgent = report.userAgent || existing.userAgent
    existing.stack = report.stack || existing.stack
    existing.componentStack = report.componentStack || existing.componentStack
    existing.httpStatus = report.httpStatus || existing.httpStatus
    existing.userComment = report.userComment || existing.userComment
    if (existing.status === 'resolved') {
      existing.status = 'open'
      existing.reopenedCount = (Number(existing.reopenedCount) || 0) + 1
      existing.resolvedAt = null
      existing.resolvedBy = null
      existing.resolutionNote = null
    }
    state.incidents.sort((left, right) => String(right.lastSeenAt).localeCompare(String(left.lastSeenAt)))
    atomicWrite(ERROR_FILE, state)
    return { incident: publicIncident(existing), deduplicated: true }
  }

  const incident = {
    id: `ERR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    fingerprint,
    ...report,
    status: 'open',
    occurrences: 1,
    reopenedCount: 0,
    firstSeenAt: now,
    lastSeenAt: now,
    resolvedAt: null,
    resolvedBy: null,
    resolutionNote: null,
  }
  state.incidents.unshift(incident)
  state.incidents = state.incidents.slice(0, MAX_INCIDENTS)
  atomicWrite(ERROR_FILE, state)
  return { incident: publicIncident(incident), deduplicated: false }
}

export const clientErrorStats = () => {
  const incidents = getState().incidents
  const since = Date.now() - 24 * 60 * 60 * 1000
  return {
    total: incidents.length,
    open: incidents.filter((item) => item.status === 'open').length,
    resolved: incidents.filter((item) => item.status === 'resolved').length,
    ignored: incidents.filter((item) => item.status === 'ignored').length,
    fatalOpen: incidents.filter((item) => item.status === 'open' && item.severity === 'fatal').length,
    new24h: incidents.filter((item) => Date.parse(item.firstSeenAt) >= since).length,
    occurrences: incidents.reduce((sum, item) => sum + (Number(item.occurrences) || 1), 0),
  }
}

export const listClientErrors = ({ query = '', status = 'all', source = 'all', severity = 'all', page = 1, pageSize = 30 } = {}) => {
  const normalizedQuery = String(query).trim().toLowerCase()
  const normalizedPage = Math.max(1, Number(page) || 1)
  const normalizedSize = Math.min(100, Math.max(1, Number(pageSize) || 30))
  const items = getState().incidents.filter((incident) => (
    (!normalizedQuery || `${incident.id} ${incident.code} ${incident.message} ${incident.path} ${incident.feature} ${incident.account || ''} ${incident.questionId || ''} ${incident.userComment || ''}`.toLowerCase().includes(normalizedQuery))
    && (status === 'all' || incident.status === status)
    && (source === 'all' || incident.source === source)
    && (severity === 'all' || incident.severity === severity)
  )).sort((left, right) => {
    const statusOrder = { open: 0, resolved: 1, ignored: 2 }
    return statusOrder[left.status] - statusOrder[right.status] || String(right.lastSeenAt).localeCompare(String(left.lastSeenAt))
  })
  const total = items.length
  const pages = Math.max(1, Math.ceil(total / normalizedSize))
  const currentPage = Math.min(normalizedPage, pages)
  return {
    items: items.slice((currentPage - 1) * normalizedSize, currentPage * normalizedSize).map(publicIncident),
    total,
    page: currentPage,
    pageSize: normalizedSize,
    pages,
    stats: clientErrorStats(),
  }
}

export const getClientError = (id) => {
  const incident = getState().incidents.find((item) => item.id === id)
  return incident ? publicIncident(incident) : null
}

export const updateClientErrorStatus = ({ id, status, actor, note }) => {
  if (!STATUSES.has(status)) return { ok: false, code: 'ERROR_STATUS_INVALID', error: '报错处理状态无效' }
  const state = getState()
  const incident = state.incidents.find((item) => item.id === id)
  if (!incident) return { ok: false, code: 'CLIENT_ERROR_NOT_FOUND', error: '报错记录不存在' }
  const now = new Date().toISOString()
  incident.status = status
  incident.resolutionNote = cleanText(note, 500) || null
  incident.resolvedAt = status === 'open' ? null : now
  incident.resolvedBy = status === 'open' ? null : cleanText(actor, 64)
  atomicWrite(ERROR_FILE, state)
  return { ok: true, item: publicIncident(incident) }
}
