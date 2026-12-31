import { withShareCodePath } from '../utils/clientErrorReporter'

export interface AdminIdentity {
  username: string
  role: string
  permissions: string[]
}

export interface AdminAuthStatus {
  configured: boolean
  transportAllowed: boolean
  secureTransport: boolean
  secureCookie: boolean
}

export interface AdminSession {
  admin: AdminIdentity
  expiresAt: number
}

export interface AdminUser {
  username: string
  status: 'active' | 'suspended'
  createdAt: number | null
  lastLoginAt: number | null
  activeSessions: number
  hasCloudSave: boolean
  lastSyncAt: number | null
}

export interface AdminAuditEvent {
  id: string
  createdAt: string
  actor: string
  action: string
  targetType: string | null
  targetId: string | null
  result: string
  ip: string | null
  userAgent: string | null
  details: Record<string, unknown> | null
}

export interface AdminOverview {
  users: {
    totalUsers: number
    activeUsers: number
    suspendedUsers: number
    activeSessions: number
    cloudSaves: number
  }
  ai: { configuredProviders: number }
  questionBank: AdminQuestionBankStats
  clientErrors: AdminClientErrorStats
  aiManagement: { encryptionReady: boolean; managed: number; enabled: number }
  runtime: { uptimeSeconds: number; persistence: string; nodeVersion: string }
  recentAudit: AdminAuditEvent[]
}

export type AdminQuestionStatus = 'draft' | 'reviewing' | 'approved' | 'published' | 'archived' | 'disabled'

export interface AdminQuestionBankStats {
  total: number
  published: number
  draft: number
  reviewing: number
  approved: number
  issues: number
  activeRelease: { id: string; sequence: number; label: string; createdAt: string; itemCount: number } | null
}

export interface AdminQuestionSummary {
  id: string
  subject: 'english' | 'math' | 'chinese'
  type: 'single' | 'blank' | 'judge'
  practiceType: string | null
  question: string
  source: 'historical' | 'simulation' | 'third-party' | 'generated' | null
  sourceLabel: string | null
  sourceYear: number | null
  difficulty: 'basic' | 'medium' | 'hard' | null
  status: AdminQuestionStatus
  version: number
  qualityScore: number
  errorCount: number
  warningCount: number
  qualityIssues: Array<{ level: 'error' | 'warning'; code: string; message: string }>
  updatedAt: string
  updatedBy: string
}

export interface AdminQuestionDetail extends AdminQuestionSummary {
  options?: string[]
  answer: string
  analysis: string
  tag?: string
  section?: string
  points?: number
  estimatedMinutes?: number
  groupId?: string
  sourceQuestionNo?: string
  sourcePaperUrl?: string
  sourceAnswerUrl?: string
  questionImageUrl?: string
  answerImageUrl?: string
  passage?: string
  qualityIssues: Array<{ level: 'error' | 'warning'; code: string; message: string }>
  versions: Array<{ version: number; createdAt: string; createdBy: string; reason: string }>
}

export interface AdminRelease {
  id: string
  sequence: number
  label: string
  createdAt: string
  createdBy: string
  reason: string
  itemCount: number
  active: boolean
}

export type AdminClientErrorStatus = 'open' | 'resolved' | 'ignored'
export type AdminClientErrorSource = 'react' | 'runtime' | 'promise' | 'api' | 'feedback'
export type AdminClientErrorSeverity = 'warning' | 'error' | 'fatal'

export interface AdminClientErrorStats {
  total: number
  open: number
  resolved: number
  ignored: number
  fatalOpen: number
  new24h: number
  occurrences: number
}

export interface AdminClientError {
  id: string
  source: AdminClientErrorSource
  severity: AdminClientErrorSeverity
  feature: string
  code: string
  message: string
  stack: string | null
  componentStack: string | null
  path: string
  method: string | null
  httpStatus: number | null
  release: string
  questionId: string | null
  category: string | null
  userComment: string | null
  account: string | null
  userAgent: string | null
  status: AdminClientErrorStatus
  occurrences: number
  reopenedCount: number
  firstSeenAt: string
  lastSeenAt: string
  resolvedAt: string | null
  resolvedBy: string | null
  resolutionNote: string | null
}

export interface AdminQuestionFacets {
  subjects: Array<{ value: string; count: number }>
  interactionTypes: Array<{ value: string; count: number }>
  sources: Array<{ value: string; count: number }>
  statuses: Array<{ value: string; count: number }>
  practiceTypes: Array<{ value: string; subject: 'english' | 'math' | 'chinese'; interactionType: string; count: number }>
}

export interface AdminAiProvider {
  id: string
  name: string
  baseURL: string
  model: string
  enabled: boolean
  priority: number
  timeoutMs: number
  maxOutputTokens: number
  capabilities: string[]
  secretMask: string
  secretConfigured: boolean
  health: { status: 'healthy' | 'failed'; checkedAt: string; latencyMs: number; message: string } | null
  createdAt: string
  updatedAt: string
  updatedBy: string
}

export class AdminApiError extends Error {
  status: number
  code: string

  constructor(message: string, status: number, code = 'ADMIN_REQUEST_FAILED') {
    super(message)
    this.status = status
    this.code = code
  }
}

let csrfToken = ''

export const adminRequest = async <T,>(path: string, init: RequestInit = {}, mutation = false): Promise<T> => {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (mutation && csrfToken) headers.set('X-CSRF-Token', csrfToken)
  let response: Response
  try {
    response = await fetch(withShareCodePath(path), { ...init, headers, credentials: 'same-origin' })
  } catch {
    throw new AdminApiError('无法连接后台服务，请检查服务器状态', 0, 'ADMIN_NETWORK_ERROR')
  }
  const data = await response.json().catch(() => ({ ok: false, message: '服务器返回了无法解析的响应' })) as Record<string, unknown>
  if (!response.ok) {
    if (response.status === 401) {
      csrfToken = ''
      window.dispatchEvent(new Event('mate:admin-auth-lost'))
    }
    throw new AdminApiError(String(data.message || '后台请求失败'), response.status, String(data.code || 'ADMIN_REQUEST_FAILED'))
  }
  if (typeof data.csrfToken === 'string') csrfToken = data.csrfToken
  return data as T
}

const request = adminRequest

export const getAdminAuthStatus = async (): Promise<AdminAuthStatus> => {
  const data = await request<{ ok: true } & AdminAuthStatus>('/api/admin/auth/status')
  return data
}

export const getAdminSession = async (): Promise<AdminSession | null> => {
  try {
    const data = await request<{ ok: true; admin: AdminIdentity; expiresAt: number }>('/api/admin/auth/me')
    return { admin: data.admin, expiresAt: data.expiresAt }
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 401) {
      csrfToken = ''
      return null
    }
    throw error
  }
}

export const loginAdmin = async (username: string, password: string): Promise<AdminSession> => {
  const data = await request<{ ok: true; admin: AdminIdentity; expiresAt: number }>('/api/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
  return { admin: data.admin, expiresAt: data.expiresAt }
}

export const logoutAdmin = async () => {
  try {
    await request('/api/admin/auth/logout', { method: 'POST' }, true)
  } finally {
    csrfToken = ''
  }
}

export const getAdminOverview = async (): Promise<AdminOverview> => {
  const data = await request<{ ok: true } & AdminOverview>('/api/admin/overview')
  return data
}

export const getAdminUsers = async (params: { query?: string; status?: string; page?: number; pageSize?: number }) => {
  const search = new URLSearchParams()
  if (params.query) search.set('q', params.query)
  if (params.status && params.status !== 'all') search.set('status', params.status)
  search.set('page', String(params.page || 1))
  search.set('pageSize', String(params.pageSize || 20))
  return request<{ ok: true; items: AdminUser[]; total: number; page: number; pageSize: number; pages: number }>(`/api/admin/users?${search}`)
}

export const updateAdminUserStatus = (username: string, status: 'active' | 'suspended', reason: string) => request<{ ok: true; username: string; status: string }>(
  `/api/admin/users/${encodeURIComponent(username)}/status`,
  { method: 'PATCH', body: JSON.stringify({ status, reason }) },
  true,
)

export const revokeAdminUserSessions = (username: string) => request<{ ok: true; username: string; revoked: number }>(
  `/api/admin/users/${encodeURIComponent(username)}/sessions`,
  { method: 'DELETE' },
  true,
)

export const getAdminAudit = async (action = '') => {
  const search = new URLSearchParams({ limit: '200' })
  if (action) search.set('action', action)
  const data = await request<{ ok: true; items: AdminAuditEvent[] }>(`/api/admin/audit?${search}`)
  return data.items
}

export const getAdminQuestions = (params: { query?: string; subject?: string; source?: string; status?: string; type?: string; practiceType?: string; issues?: string; sort?: string; page?: number; pageSize?: number }) => {
  const search = new URLSearchParams()
  if (params.query) search.set('q', params.query)
  if (params.subject && params.subject !== 'all') search.set('subject', params.subject)
  if (params.source && params.source !== 'all') search.set('source', params.source)
  if (params.status && params.status !== 'all') search.set('status', params.status)
  if (params.type && params.type !== 'all') search.set('type', params.type)
  if (params.practiceType && params.practiceType !== 'all') search.set('practiceType', params.practiceType)
  if (params.issues && params.issues !== 'all') search.set('issues', params.issues)
  if (params.sort && params.sort !== 'updated') search.set('sort', params.sort)
  search.set('page', String(params.page || 1))
  search.set('pageSize', String(params.pageSize || 20))
  return request<{ ok: true; items: AdminQuestionSummary[]; total: number; page: number; pageSize: number; pages: number; stats: AdminQuestionBankStats; facets: AdminQuestionFacets }>(`/api/admin/questions?${search}`)
}

export const getAdminClientErrors = (params: { query?: string; status?: string; source?: string; severity?: string; page?: number; pageSize?: number }) => {
  const search = new URLSearchParams()
  if (params.query) search.set('q', params.query)
  if (params.status && params.status !== 'all') search.set('status', params.status)
  if (params.source && params.source !== 'all') search.set('source', params.source)
  if (params.severity && params.severity !== 'all') search.set('severity', params.severity)
  search.set('page', String(params.page || 1))
  search.set('pageSize', String(params.pageSize || 30))
  return request<{ ok: true; items: AdminClientError[]; total: number; page: number; pageSize: number; pages: number; stats: AdminClientErrorStats }>(`/api/admin/client-errors?${search}`)
}

export const getAdminClientError = async (id: string) => {
  const data = await request<{ ok: true; item: AdminClientError }>(`/api/admin/client-errors/${encodeURIComponent(id)}`)
  return data.item
}

export const updateAdminClientErrorStatus = (id: string, status: AdminClientErrorStatus, note: string) => request<{ ok: true; item: AdminClientError }>(
  `/api/admin/client-errors/${encodeURIComponent(id)}`,
  { method: 'PATCH', body: JSON.stringify({ status, note }) },
  true,
)

export const getAdminQuestion = async (id: string) => {
  const data = await request<{ ok: true; item: AdminQuestionDetail }>(`/api/admin/questions/${encodeURIComponent(id)}`)
  return data.item
}

export const createAdminQuestion = (question: Record<string, unknown>, reason: string) => request<{ ok: true; item: AdminQuestionSummary }>(
  '/api/admin/questions', { method: 'POST', body: JSON.stringify({ id: question.id, question, reason }) }, true,
)

export const updateAdminQuestion = (id: string, question: Record<string, unknown>, reason: string) => request<{ ok: true; item: AdminQuestionSummary }>(
  `/api/admin/questions/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ question, reason }) }, true,
)

export const transitionAdminQuestion = (id: string, action: 'submit' | 'approve' | 'reject' | 'disable' | 'archive', reason = '') => request<{ ok: true; item: AdminQuestionSummary }>(
  `/api/admin/questions/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: JSON.stringify({ reason }) }, true,
)

export const importAdminQuestions = (questions: unknown[], reason: string) => request<{ ok: true; imported: number; errors: number; warnings: number }>(
  '/api/admin/questions/import', { method: 'POST', body: JSON.stringify({ questions, reason }) }, true,
)

export const getAdminReleases = async () => {
  const data = await request<{ ok: true; items: AdminRelease[] }>('/api/admin/releases')
  return data.items
}

export const publishAdminRelease = (label: string, reason: string) => request<{ ok: true; release: AdminRelease }>(
  '/api/admin/releases', { method: 'POST', body: JSON.stringify({ label, reason }) }, true,
)

export const rollbackAdminRelease = (id: string, reason: string) => request<{ ok: true; release: AdminRelease }>(
  `/api/admin/releases/${encodeURIComponent(id)}/rollback`, { method: 'POST', body: JSON.stringify({ reason }) }, true,
)

export const getAdminAiProviders = () => request<{ ok: true; items: AdminAiProvider[]; status: { encryptionReady: boolean; managed: number; enabled: number } }>('/api/admin/ai/providers')

export const createAdminAiProvider = (provider: Record<string, unknown>) => request<{ ok: true; item: AdminAiProvider }>(
  '/api/admin/ai/providers', { method: 'POST', body: JSON.stringify(provider) }, true,
)

export const updateAdminAiProvider = (id: string, provider: Record<string, unknown>) => request<{ ok: true; item: AdminAiProvider }>(
  `/api/admin/ai/providers/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(provider) }, true,
)

export const setAdminAiProviderEnabled = (id: string, enabled: boolean) => request<{ ok: true; item: AdminAiProvider }>(
  `/api/admin/ai/providers/${encodeURIComponent(id)}/enabled`, { method: 'PATCH', body: JSON.stringify({ enabled }) }, true,
)

export const testAdminAiProvider = (id: string) => request<{ ok: true; health: NonNullable<AdminAiProvider['health']> }>(
  `/api/admin/ai/providers/${encodeURIComponent(id)}/test`, { method: 'POST', body: '{}' }, true,
)
