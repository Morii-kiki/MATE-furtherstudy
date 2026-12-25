import { readStore } from './persistentJson.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import net from 'node:net'
import { DATA_DIR } from './store.mjs'

const PROVIDERS_FILE = path.join(DATA_DIR, 'ai-providers.json')
const MASTER_KEY_SOURCE = process.env.MATE_AI_CONFIG_MASTER_KEY || ''
const MASTER_KEY = MASTER_KEY_SOURCE.length >= 32 ? crypto.createHash('sha256').update(MASTER_KEY_SOURCE).digest() : null

const atomicWrite = (file, data) => {
  const temporary = `${file}.tmp`
  fs.writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(temporary, file)
}
const ensure = () => {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (!fs.existsSync(PROVIDERS_FILE)) atomicWrite(PROVIDERS_FILE, { schemaVersion: 1, providers: [] })
}
ensure()

const getState = () => readStore(PROVIDERS_FILE, state => state.schemaVersion === 1 && Array.isArray(state.providers))
const saveState = (state) => atomicWrite(PROVIDERS_FILE, state)
const encryptSecret = (plain) => {
  if (!MASTER_KEY) throw new Error('服务器尚未配置 API 配置主密钥')
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_KEY, iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return { algorithm: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: encrypted.toString('base64') }
}
const decryptSecret = (secret) => {
  if (!MASTER_KEY || !secret) return ''
  const decipher = crypto.createDecipheriv('aes-256-gcm', MASTER_KEY, Buffer.from(secret.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(secret.tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(secret.ciphertext, 'base64')), decipher.final()]).toString('utf8')
}
const mask = (secret) => secret ? `••••••••${secret.slice(-4)}` : '未配置'
const privateIpv4 = (ip) => {
  const [a, b] = ip.split('.').map(Number)
  return a === 0
    || a === 10
    || a === 127
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && (b === 0 || b === 168))
    || (a === 198 && (b === 18 || b === 19))
    || a >= 224
}
const privateIpv6 = (ip) => {
  const normalized = ip.toLowerCase()
  if (normalized.startsWith('::ffff:')) return true
  return normalized === '::1'
    || normalized === '::'
    || /^f[cd]/.test(normalized)
    || /^fe[89ab]/.test(normalized)
    || /^ff/.test(normalized)
    || normalized.startsWith('2001:db8:')
}
const privateIp = (ip) => net.isIP(ip) === 4 ? privateIpv4(ip) : net.isIP(ip) === 6 ? privateIpv6(ip) : true

export const validateProviderUrl = (value) => {
  if (String(value || '').length > 2048) return { ok: false, error: 'Base URL 过长' }
  let url
  try { url = new URL(String(value || '')) } catch { return { ok: false, error: 'Base URL 格式无效' } }
  if (url.protocol !== 'https:') return { ok: false, error: 'Base URL 必须使用 HTTPS' }
  if (url.username || url.password) return { ok: false, error: 'Base URL 不能包含账号或密码' }
  if (url.search || url.hash) return { ok: false, error: 'Base URL 不能包含查询参数或锚点' }
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(hostname) && privateIp(hostname)) return { ok: false, error: 'Base URL 不能指向本机或私有网络地址' }
  const lowerHostname = hostname.toLowerCase()
  if (['localhost', 'localhost.localdomain'].includes(lowerHostname) || lowerHostname.endsWith('.localhost') || lowerHostname.endsWith('.local')) return { ok: false, error: 'Base URL 不能指向本机地址' }
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '') || '/'
  return { ok: true, value: url.toString().replace(/\/+$/, '') }
}

export const assertAiProviderDestination = async (baseURL) => {
  const hostname = new URL(baseURL).hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(hostname)) {
    if (privateIp(hostname)) throw new Error('目标地址属于私有网络')
    return
  }
  const addresses = await dns.lookup(hostname, { all: true })
  if (!addresses.length || addresses.some((item) => privateIp(item.address))) throw new Error('目标域名解析到了私有或无效地址')
}

const publicProvider = (provider) => ({
  id: provider.id,
  name: provider.name,
  baseURL: provider.baseURL,
  model: provider.model,
  enabled: provider.enabled,
  priority: provider.priority,
  timeoutMs: provider.timeoutMs,
  maxOutputTokens: provider.maxOutputTokens,
  capabilities: provider.capabilities,
  secretMask: provider.secretMask,
  secretConfigured: Boolean(provider.secret),
  health: provider.health || null,
  createdAt: provider.createdAt,
  updatedAt: provider.updatedAt,
  updatedBy: provider.updatedBy,
})

export const aiProviderStatus = () => {
  const state = getState()
  return { encryptionReady: Boolean(MASTER_KEY), managed: state.providers.length, enabled: state.providers.filter((provider) => provider.enabled && provider.secret).length }
}

export const listAiProviders = () => getState().providers.sort((a, b) => a.priority - b.priority).map(publicProvider)

export const saveAiProvider = ({ id, input, actor }) => {
  const state = getState()
  const existing = state.providers.find((provider) => provider.id === id)
  if (id && !existing) return { ok: false, code: 'PROVIDER_NOT_FOUND', error: '服务商配置不存在' }
  const url = validateProviderUrl(input.baseURL)
  if (!url.ok) return { ok: false, code: 'INVALID_PROVIDER_URL', error: url.error }
  const name = String(input.name || '').trim().slice(0, 80)
  const model = String(input.model || '').trim().slice(0, 120)
  const apiKey = String(input.apiKey || '').trim()
  if (!name || !model) return { ok: false, code: 'INVALID_PROVIDER', error: '服务商名称和模型不能为空' }
  if (!existing && !apiKey) return { ok: false, code: 'MISSING_SECRET', error: '新服务商必须填写 API Key' }
  if (apiKey && !MASTER_KEY) return { ok: false, code: 'ENCRYPTION_NOT_READY', error: '服务器尚未配置 MATE_AI_CONFIG_MASTER_KEY，不能安全保存密钥' }
  const now = new Date().toISOString()
  const provider = {
    id: existing?.id || `provider-${crypto.randomBytes(8).toString('hex')}`,
    name,
    baseURL: url.value,
    model,
    enabled: input.enabled !== false,
    priority: Math.min(100, Math.max(1, Number(input.priority) || 10)),
    timeoutMs: Math.min(120000, Math.max(5000, Number(input.timeoutMs) || 60000)),
    maxOutputTokens: Math.min(16000, Math.max(100, Number(input.maxOutputTokens) || 1600)),
    capabilities: Array.isArray(input.capabilities) ? input.capabilities.filter((item) => ['text', 'vision', 'json'].includes(item)).slice(0, 3) : ['text'],
    secret: apiKey ? encryptSecret(apiKey) : existing.secret,
    secretMask: apiKey ? mask(apiKey) : existing.secretMask,
    health: existing?.health || null,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    updatedBy: actor,
  }
  if (existing) state.providers[state.providers.indexOf(existing)] = provider
  else state.providers.push(provider)
  saveState(state)
  return { ok: true, item: publicProvider(provider), secretRotated: Boolean(apiKey) }
}

export const setAiProviderEnabled = ({ id, enabled, actor }) => {
  const state = getState()
  const provider = state.providers.find((item) => item.id === id)
  if (!provider) return { ok: false, code: 'PROVIDER_NOT_FOUND', error: '服务商配置不存在' }
  provider.enabled = Boolean(enabled)
  provider.updatedAt = new Date().toISOString()
  provider.updatedBy = actor
  saveState(state)
  return { ok: true, item: publicProvider(provider) }
}

export const testAiProvider = async ({ id }) => {
  const state = getState()
  const provider = state.providers.find((item) => item.id === id)
  if (!provider) return { ok: false, code: 'PROVIDER_NOT_FOUND', error: '服务商配置不存在' }
  let key
  try { key = decryptSecret(provider.secret) } catch { return { ok: false, code: 'SECRET_DECRYPT_FAILED', error: '密钥无法解密，请检查主密钥或轮换 API Key' } }
  if (!key) return { ok: false, code: 'SECRET_MISSING', error: '服务商尚未配置密钥' }
  const startedAt = Date.now()
  let result
  try {
    await assertAiProviderDestination(provider.baseURL)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.min(provider.timeoutMs, 30000))
    try {
      const response = await fetch(`${provider.baseURL}/chat/completions`, {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: provider.model, messages: [{ role: 'user', content: 'Reply with exactly: MATE_OK' }], max_tokens: 16 }),
      })
      await response.arrayBuffer()
      result = response.ok ? { ok: true } : { ok: false, error: `上游返回 HTTP ${response.status}` }
    } finally { clearTimeout(timer) }
  } catch (error) {
    result = { ok: false, error: error?.name === 'AbortError' ? '连通性测试超时' : String(error.message || '连通性测试失败') }
  }
  const latest = getState()
  const target = latest.providers.find((item) => item.id === id)
  if (!target || JSON.stringify(target) !== JSON.stringify(provider)) return { ok: false, error: '配置在测试期间已变更，请重新测试' }
  target.health = { status: result.ok ? 'healthy' : 'failed', checkedAt: new Date().toISOString(), latencyMs: Date.now() - startedAt, message: result.ok ? '固定安全提示测试成功' : result.error.slice(0, 240) }
  saveState(latest)
  return { ...result, health: target.health }
}

export const getManagedEffectiveProviders = () => getState().providers
  .filter((provider) => provider.enabled && provider.secret)
  .sort((a, b) => a.priority - b.priority)
  .flatMap((provider) => {
    try {
      const apiKey = decryptSecret(provider.secret)
      return apiKey ? [{ baseURL: provider.baseURL, apiKey, model: provider.model, timeoutMs: provider.timeoutMs, maxOutputTokens: provider.maxOutputTokens, managed: true }] : []
    } catch { return [] }
  })

// Explicit subject binding; exam grading never silently falls back to a tutor
// provider or a client-supplied personal key.
export const getManagedGradingProvider = (id) => {
  const provider = getState().providers.find(p => p.id === id && p.enabled && p.secret)
  if (!provider) return null
  try {
    const apiKey = decryptSecret(provider.secret)
    return apiKey ? { id: provider.id, baseURL: provider.baseURL, apiKey, model: provider.model, timeoutMs: provider.timeoutMs, maxOutputTokens: provider.maxOutputTokens, capabilities: provider.capabilities } : null
  } catch { return null }
}
