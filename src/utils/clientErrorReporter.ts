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
const SHARE_CODE_KEY = 'mate_share_code'
let installed = false

// 分享部署的网关要求每个请求携带 sharecode；手机浏览器可能拒绝 HttpOnly 分享 Cookie，
// 因此从首次打开的完整分享链接中记录 sharecode，并给后续所有 API/整页跳转补上。
export const getShareCode = (): string => {
  if (typeof window === 'undefined') return ''
  let fromUrl = ''
  try { fromUrl = new URLSearchParams(window.location.search).get('sharecode')?.trim() || '' } catch { fromUrl = '' }
  if (fromUrl) {
    try { sessionStorage.setItem(SHARE_CODE_KEY, fromUrl); localStorage.setItem(SHARE_CODE_KEY, fromUrl) } catch { /* 隐私模式忽略 */ }
    return fromUrl
  }
  try { return sessionStorage.getItem(SHARE_CODE_KEY) || localStorage.getItem(SHARE_CODE_KEY) || '' } catch { return '' }
}
getShareCode()

export const withShareCodePath = (path: string): string => {
  const code = getShareCode()
  if (!code || !path) return path
  try {
    const url = new URL(path, window.location.origin)
    if (url.searchParams.has('sharecode')) return path
    url.searchParams.set('sharecode', code)
    return url.pathname + url.search + url.hash
  } catch { return path }
}

const withShareCode = (input: RequestInfo | URL): RequestInfo | URL => {
  if (typeof input === 'string') return withShareCodePath(input)
  if (input instanceof URL) return withShareCodePath(input.toString())
  return input
}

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
  if (token) { headers.Authorization = `Bearer ${token}`; headers['X-Mate-Token'] = token }
  try {
    const response = await fetch(withShareCodePath(REPORT_PATH), {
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
    const response = await fetch(withShareCode(input), init)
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
