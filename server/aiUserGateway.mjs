import { assertAiProviderDestination, validateProviderUrl } from './aiProviderStore.mjs'
import { runTutorTurn } from './tutorHarness.mjs'

const MAX_API_KEY_LENGTH = 8192
const MAX_MODEL_LENGTH = 120
const MAX_TEXT_LENGTH = 40000
const MAX_IMAGES = 3
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024

export class AiUserGatewayError extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'AiUserGatewayError'
    this.status = status
    this.code = code
  }
}

const providerInput = (body) => {
  const source = body && typeof body === 'object' ? body : {}
  const checkedUrl = validateProviderUrl(source.baseURL)
  if (!checkedUrl.ok) throw new AiUserGatewayError(400, 'AI_BASE_URL_INVALID', checkedUrl.error)

  const model = String(source.model || '').trim()
  const apiKey = String(source.apiKey || '').trim()
  if (!model) throw new AiUserGatewayError(400, 'AI_MODEL_REQUIRED', '请填写模型名称')
  if (model.length > MAX_MODEL_LENGTH) throw new AiUserGatewayError(400, 'AI_MODEL_INVALID', '模型名称过长')
  if (!apiKey) throw new AiUserGatewayError(400, 'AI_API_KEY_REQUIRED', '请填写用户 API Key')
  if (apiKey.length > MAX_API_KEY_LENGTH) throw new AiUserGatewayError(400, 'AI_API_KEY_INVALID', 'API Key 长度无效')

  return { baseURL: checkedUrl.value, model, apiKey }
}

const normalizedMessages = (body, systemPrompt) => {
  const subject = ['auto', 'english', 'math', 'chinese'].includes(body.subject) ? body.subject : 'auto'
  if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 24) {
    throw new AiUserGatewayError(400, 'AI_MESSAGES_INVALID', '对话内容无效')
  }

  let textTotal = 0
  let imageTotal = 0
  const messages = body.messages.map((message) => {
    if (!['user', 'assistant'].includes(message?.role)) {
      throw new AiUserGatewayError(400, 'AI_MESSAGE_ROLE_INVALID', '对话角色无效')
    }
    const text = String(message.text || '').slice(0, 8000)
    textTotal += text.length
    const images = Array.isArray(message.images) ? message.images.slice(0, MAX_IMAGES) : []
    imageTotal += images.length
    if (images.some((image) => !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(image)) || String(image).length > 2.1 * 1024 * 1024)) {
      throw new AiUserGatewayError(400, 'AI_IMAGE_INVALID', '图片格式或大小无效')
    }
    const content = images.length
      ? [{ type: 'text', text: text || '请分析图片中的题目。' }, ...images.map((image) => ({ type: 'image_url', image_url: { url: image } }))]
      : text
    return { role: message.role, content }
  })

  if (textTotal > MAX_TEXT_LENGTH || imageTotal > MAX_IMAGES) {
    throw new AiUserGatewayError(400, 'AI_MESSAGES_TOO_LARGE', '对话内容过长，请新建对话后重试')
  }

  const mode = subject === 'chinese' ? '当前辅导模式：大学语文。' : subject === 'math'
    ? '当前辅导模式：高等数学。'
    : subject === 'english'
      ? '当前辅导模式：英语。'
      : '当前辅导模式：自动识别语文、英语或高等数学。'
  return [{ role: 'system', content: `${systemPrompt}\n\n${mode}` }, ...messages]
}

const readBoundedText = async (response) => {
  const declaredLength = Number(response.headers.get('content-length') || 0)
  if (declaredLength > MAX_RESPONSE_BYTES) {
    throw new AiUserGatewayError(502, 'AI_RESPONSE_TOO_LARGE', '服务商返回内容过大')
  }
  if (!response.body) return ''

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_RESPONSE_BYTES) {
      await reader.cancel()
      throw new AiUserGatewayError(502, 'AI_RESPONSE_TOO_LARGE', '服务商返回内容过大')
    }
    text += decoder.decode(value, { stream: true })
  }
  return text + decoder.decode()
}

const upstreamFailure = (status) => {
  if (status === 401 || status === 403) return new AiUserGatewayError(401, 'AI_UPSTREAM_AUTH_FAILED', 'API Key 无效或没有该模型的访问权限')
  if (status === 404) return new AiUserGatewayError(400, 'AI_UPSTREAM_NOT_FOUND', '接口地址或模型名称不正确')
  if (status === 429) return new AiUserGatewayError(429, 'AI_UPSTREAM_RATE_LIMITED', '服务商额度不足或请求过于频繁')
  if (status >= 500) return new AiUserGatewayError(502, 'AI_UPSTREAM_UNAVAILABLE', 'AI 服务商暂时不可用')
  return new AiUserGatewayError(400, 'AI_UPSTREAM_REJECTED', `AI 服务商拒绝了请求（HTTP ${status}）`)
}

const responseText = (data) => {
  const content = data?.choices?.[0]?.message?.content
  if (typeof content === 'string') return content.trim()
  if (Array.isArray(content)) {
    return content
      .map((part) => typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : '')
      .filter(Boolean)
      .join('\n')
      .trim()
  }
  return ''
}

// All provider traffic remains behind the existing destination checks and response limit.
export async function callTutorProvider(body, provider, {
  systemPrompt,
  test = false,
  timeoutMs = 60000,
  destinationGuard = assertAiProviderDestination,
  fetchImpl = fetch,
  signal,
} = {}) {
  const messages = test
    ? [{ role: 'user', content: 'Reply with exactly: MATE_OK' }]
    : normalizedMessages(body, String(systemPrompt || 'You are a helpful tutor.'))
  if (!test && messages.at(-1)?.role !== 'user') {
    throw new AiUserGatewayError(400, 'AI_MESSAGES_INVALID', '对话应以学生提问结束')
  }

  const endpoint = provider.baseURL.replace(/\/+$/, '') + '/chat/completions'
  const deadline = AbortSignal.timeout(Math.min(120000, Math.max(5000, Number(timeoutMs) || 60000)))
  const turnSignal = signal ? AbortSignal.any([signal, deadline]) : deadline
  const startedAt = Date.now()

  const request = async (payload, requestSignal) => {
    try { await destinationGuard(provider.baseURL) }
    catch { throw new AiUserGatewayError(400, 'AI_DESTINATION_REJECTED', '接口地址解析到了不安全或不可用的网络目标') }
    requestSignal.throwIfAborted()
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: requestSignal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.apiKey}` },
      body: JSON.stringify({
        model: provider.model, ...payload,
        max_tokens: test ? 16 : Number(provider.maxOutputTokens) || 1600,
      }),
    })
    if (response.status >= 300 && response.status < 400) {
      throw new AiUserGatewayError(400, 'AI_UPSTREAM_REDIRECTED', '接口地址发生重定向，请填写最终的 HTTPS Base URL')
    }
    if (!response.ok) {
      // Retain plain chat for compatible providers which explicitly reject function calling.
      if (payload.tools && !payload.tool_choice && [400, 422].includes(response.status)) {
        const details = await readBoundedText(response)
        if (/tool(s|_choice)?|function.?call/i.test(details) && /unsupported|not support|not allowed|unknown (parameter|field)|不支持/i.test(details)) {
          return request({ messages: payload.messages }, requestSignal)
        }
      }
      throw upstreamFailure(response.status)
    }
    const raw = await readBoundedText(response)
    let data
    try { data = JSON.parse(raw) } catch { throw new AiUserGatewayError(502, 'AI_UPSTREAM_INVALID_JSON', '服务商返回了无法解析的数据') }
    const message = data?.choices?.[0]?.message
    const content = responseText(data)
    if (!content && (test || !message?.tool_calls?.length)) throw new AiUserGatewayError(502, 'AI_UPSTREAM_EMPTY', '模型没有返回可显示的内容')
    return { content, tool_calls: message?.tool_calls, reasoning_content: message?.reasoning_content }
  }

  try {
    const result = test
      ? { text: (await request({ messages }, turnSignal)).content }
      : await runTutorTurn({ messages, subject: body.subject, complete: request, signal: turnSignal })
    return { ...result, latencyMs: Date.now() - startedAt }
  } catch (error) {
    if (error instanceof AiUserGatewayError) throw error
    if (turnSignal.aborted || error?.name === 'AbortError') throw new AiUserGatewayError(504, 'AI_UPSTREAM_TIMEOUT', 'AI 服务商响应超时，请稍后重试')
    throw new AiUserGatewayError(502, 'AI_UPSTREAM_CONNECT_FAILED', '无法完成辅导请求，请检查接口或稍后重试')
  }
}

export async function callUserAiGateway(body, options) {
  return callTutorProvider(body, providerInput(body), options)
}
