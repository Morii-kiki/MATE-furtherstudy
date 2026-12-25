export type ClientErrorSource = 'react' | 'runtime' | 'promise' | 'api' | 'feedback'
export type ClientErrorSeverity = 'warning' | 'error' | 'fatal'

export interface ClientErrorContext {
  source?: ClientErrorSource
  severity?: ClientErrorSeverity
  feature?: string
  code?: string
  path?: string
  method?: string
  httpStatus?: number
  componentStack?: string
  questionId?: string
  category?: string
  userComment?: string
}

const REPORT_PATH = '/api/client-errors'
const TOKEN_KEY = 'mate_cloud_token'
let installed = false

const safeMessage = (reason: unknown) => {
  if (reason instanceof Error) return reason.message || reason.name
  if (typeof reason === 'string') return reason
  return '客户端发生未知错误'
}

const safeStack = (reason: unknown) => reason instanceof Error ? reason.stack || '' : ''
const currentPath = () => typeof window === 'undefined' ? '/' : window.location.pathname

export const reportClientError = async (reason: unknown, context: ClientErrorContext = {}): Promise<string | null> => {
  if (typeof window === 'undefined') return null
  const token = localStorage.getItem(TOKEN_KEY)
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  try {
    const response = await fetch(REPORT_PATH, {
      method: 'POST',
      headers,
      keepalive: true,
      body: JSON.stringify({
        source: context.source || 'runtime',
        severity: context.severity || 'error',
        feature: context.feature || 'unknown',
        code: context.code || (reason instanceof Error ? reason.name : 'CLIENT_ERROR'),
        message: safeMessage(reason),
        stack: safeStack(reason),
        componentStack: context.componentStack || '',
        path: context.path || currentPath(),
        method: context.method,
        httpStatus: context.httpStatus,
        release: import.meta.env.VITE_APP_VERSION || 'development',
        questionId: context.questionId,
        category: context.category,
        userComment: context.userComment,
      }),
    })
    if (!response.ok) return null
    const data = await response.json().catch(() => null) as { reportId?: unknown } | null
    return typeof data?.reportId === 'string' ? data.reportId : null
  } catch {
    return null
  }
}

export const reportQuestionIssue = (questionId: string, category: string, userComment = '') => reportClientError('用户报告题目内容问题', {
  source: 'feedback',
  severity: 'warning',
  feature: 'question-content',
  code: `QUESTION_${category.toUpperCase()}`,
  questionId,
  category,
  userComment,
})

export const monitoredFetch = async (input: RequestInfo | URL, init: RequestInit = {}, context: Omit<ClientErrorContext, 'source' | 'path' | 'method' | 'httpStatus'> = {}) => {
  const requestUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  const path = (() => { try { return new URL(requestUrl, window.location.origin).pathname } catch { return currentPath() } })()
  const method = String(init.method || (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase()
  try {
    const response = await fetch(input, init)
    if ((response.status >= 500 || (response.status >= 400 && /\/api\/(ai\/|sync\/)/.test(path))) && path !== REPORT_PATH) {
      void reportClientError(new Error(`服务器返回 HTTP ${response.status}`), { ...context, source: 'api', code: `HTTP_${response.status}`, path, method, httpStatus: response.status })
    }
    return response
  } catch (error) {
    if (path !== REPORT_PATH) void reportClientError(error, { ...context, source: 'api', code: 'NETWORK_ERROR', path, method })
    throw error
  }
}

export const installClientErrorReporter = () => {
  if (typeof window === 'undefined' || installed) return
  installed = true
  window.addEventListener('error', (event) => {
    void reportClientError(event.error || event.message, { source: 'runtime', feature: 'global-runtime', code: 'WINDOW_ERROR' })
  })
  window.addEventListener('unhandledrejection', (event) => {
    void reportClientError(event.reason, { source: 'promise', feature: 'unhandled-promise', code: 'UNHANDLED_REJECTION' })
  })
}
