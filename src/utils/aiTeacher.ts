import type { AiChannel, AiMessage, AiSubject } from '../db/types'
import { getToken } from './sync'
import { monitoredFetch } from './clientErrorReporter'
import { accountStorageKey } from '../db/account'

export interface UserAiConfig { baseURL: string; model: string }
export interface AiServiceStatus {
  ok: boolean
  tutorRuntime?: 'deepseek-harness'
  officialAvailable: boolean
  officialProviders: number
  requiresLogin: boolean
  userGatewayAvailable: boolean
  userGatewayStoresKey: boolean
}

const USER_CONFIG_KEY = accountStorageKey('mate_user_ai_config')
const USER_SESSION_KEY = accountStorageKey('mate_user_ai_key')
const USER_PERSISTENT_KEY = accountStorageKey('mate_user_ai_key_persistent')
const PREFERRED_CHANNEL_KEY = accountStorageKey('mate_ai_preferred_channel')
const REQUEST_TIMEOUT_MS = 65000

const safeStorage = (kind: 'local' | 'session') => {
  try { return kind === 'local' ? window.localStorage : window.sessionStorage } catch { return null }
}

export const normalizeUserAiBaseURL = (value: string) => {
  const trimmed = value.trim()
  if (trimmed.length > 2048) throw new Error('接口地址过长')
  let url: URL
  try { url = new URL(trimmed) } catch { throw new Error('请输入有效的接口地址') }
  if (url.protocol !== 'https:') throw new Error('接口地址必须使用 HTTPS')
  if (url.username || url.password || url.search || url.hash) throw new Error('接口地址不能包含账号、密码、查询参数或锚点')
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '') || '/'
  return url.toString().replace(/\/+$/, '')
}

export const getUserAiConfig = (): UserAiConfig => {
  try {
    const parsed = JSON.parse(safeStorage('local')?.getItem(USER_CONFIG_KEY) || '{}')
    return {
      baseURL: typeof parsed?.baseURL === 'string' ? parsed.baseURL : '',
      model: typeof parsed?.model === 'string' ? parsed.model : '',
    }
  } catch { return { baseURL: '', model: '' } }
}

export const setUserAiConfig = (config: UserAiConfig) => safeStorage('local')?.setItem(USER_CONFIG_KEY, JSON.stringify(config))

export const getUserAiKey = () => safeStorage('session')?.getItem(USER_SESSION_KEY)
  || safeStorage('local')?.getItem(USER_PERSISTENT_KEY)
  || ''

export const isUserAiKeyRemembered = () => Boolean(safeStorage('local')?.getItem(USER_PERSISTENT_KEY))

export const setUserAiKey = (key: string, rememberOnDevice = true) => {
  const value = key.trim()
  const local = safeStorage('local')
  const session = safeStorage('session')
  local?.removeItem(USER_PERSISTENT_KEY)
  session?.removeItem(USER_SESSION_KEY)
  if (!value) return
  if (rememberOnDevice) local?.setItem(USER_PERSISTENT_KEY, value)
  else session?.setItem(USER_SESSION_KEY, value)
}

export const clearUserAiConfig = () => {
  safeStorage('local')?.removeItem(USER_CONFIG_KEY)
  safeStorage('local')?.removeItem(USER_PERSISTENT_KEY)
  safeStorage('session')?.removeItem(USER_SESSION_KEY)
}

export const hasCompleteUserAiConfig = () => {
  const config = getUserAiConfig()
  return Boolean(config.baseURL && config.model && getUserAiKey())
}

export const getPreferredAiChannel = (): AiChannel => {
  const stored = safeStorage('local')?.getItem(PREFERRED_CHANNEL_KEY)
  if (stored === 'official' || stored === 'user') return stored
  return hasCompleteUserAiConfig() ? 'user' : 'official'
}

export const setPreferredAiChannel = (channel: AiChannel) => safeStorage('local')?.setItem(PREFERRED_CHANNEL_KEY, channel)

const requestJson = async <T>(path: string, body: unknown, signal?: AbortSignal, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> => {
  const controller = new AbortController()
  const timedOut = { value: false }
  const timer = window.setTimeout(() => {
    timedOut.value = true
    controller.abort()
  }, timeoutMs)
  const relayAbort = () => controller.abort()
  signal?.addEventListener('abort', relayAbort, { once: true })
  if (signal?.aborted) controller.abort()

  try {
    let response: Response
    try {
      response = await monitoredFetch(path, {
        method: 'POST',
        signal: controller.signal,
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }, { feature: 'ai-personal-gateway' })
    } catch (cause) {
      if (controller.signal.aborted) {
        if (timedOut.value) throw new Error('AI 响应超时，请稍后重试')
        throw new Error('已停止生成')
      }
      throw new Error('无法连接 AI 服务，请检查网络和本站服务状态', { cause })
    }

    let data: { ok?: boolean; message?: string } & T
    try { data = await response.json() } catch { throw new Error('AI 服务返回了无法解析的数据') }
    if (!response.ok || !data.ok) throw new Error(data.message || `AI 请求失败（HTTP ${response.status}）`)
    return data
  } finally {
    window.clearTimeout(timer)
    signal?.removeEventListener('abort', relayAbort)
  }
}

export const fetchAiServiceStatus = async (): Promise<AiServiceStatus> => {
  const response = await monitoredFetch('/api/ai/status', { cache: 'no-store' }, { feature: 'ai-status' })
  const data = await response.json()
  if (!response.ok || !data.ok) throw new Error(data.message || 'AI 服务状态不可用')
  return data as AiServiceStatus
}

export const testUserAiConnection = async (config: UserAiConfig, apiKey: string) => {
  const data = await requestJson<{ latencyMs: number }>('/api/ai/user-test', {
    baseURL: normalizeUserAiBaseURL(config.baseURL),
    model: config.model.trim(),
    apiKey: apiKey.trim(),
  }, undefined, 35000)
  return { latencyMs: Number(data.latencyMs) || 0 }
}

export type TutorReply = Pick<AiMessage, 'text' | 'references'>

export async function previewCourse(subject: AiSubject, question: string, practice: boolean, signal: AbortSignal) {
  return requestJson<TutorReply>('/api/ai/preview', { subject, question: question.slice(0, 240), practice }, signal, 5500)
}

export async function askAiTeacher(channel: AiChannel, subject: AiSubject, messages: AiMessage[], signal?: AbortSignal): Promise<TutorReply> {
  let imageBudget = 3
  const history = messages.filter((message) => message.status === 'complete').slice(-20).reverse().map(message => {
    const images = message.images?.slice(0, imageBudget)
    imageBudget -= images?.length || 0
    return { ...message, text: message.text + ((message.images?.length || 0) > (images?.length || 0) ? '\n[较早图片已从本轮上下文移除；需要原图时请要求用户重新附图]' : ''), images }
  }).reverse()
  if (channel === 'official') {
    const token = getToken()
    if (!token) throw new Error('使用官方 AI 需要先登录云存档账号')
    const controller = new AbortController()
    const relayAbort = () => controller.abort()
    signal?.addEventListener('abort', relayAbort, { once: true })
    if (signal?.aborted) controller.abort()
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      let response: Response
      try {
        response = await monitoredFetch('/api/ai/chat', {
          method: 'POST',
          signal: controller.signal,
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Mate-Token': token },
          body: JSON.stringify({ subject, messages: history.map((message) => ({ role: message.role, text: message.text, images: message.images })) }),
        }, { feature: 'ai-official-chat' })
      } catch {
        if (controller.signal.aborted) throw new Error(signal?.aborted ? '已停止生成' : '官方 AI 响应超时，请稍后重试')
        throw new Error('无法连接官方 AI 服务')
      }
      const data = await response.json()
      if (!response.ok || !data.ok) throw new Error(data.message || '官方 AI 暂时不可用')
      return { text: String(data.text || ''), references: data.references }
    } finally {
      window.clearTimeout(timer)
      signal?.removeEventListener('abort', relayAbort)
    }
  }

  const config = getUserAiConfig()
  const apiKey = getUserAiKey()
  if (!config.baseURL || !config.model || !apiKey) throw new Error('请先在设置中完整配置用户 API')
  const data = await requestJson<TutorReply>('/api/ai/user-chat', {
    baseURL: config.baseURL,
    model: config.model,
    apiKey,
    subject,
    messages: history.map((message) => ({ role: message.role, text: message.text, images: message.images })),
  }, signal)
  if (!data.text) throw new Error('模型没有返回可显示的内容')
  return { text: String(data.text), references: data.references }
}
