import assert from 'node:assert/strict'
import { AiUserGatewayError, callUserAiGateway } from '../server/aiUserGateway.mjs'
import { validateProviderUrl } from '../server/aiProviderStore.mjs'

const sample = {
  baseURL: 'https://provider.example/v1/chat/completions',
  model: 'mate-test-model',
  apiKey: 'test-key-never-log',
  subject: 'math',
  messages: [{ role: 'user', text: '求函数的导数。', images: [] }],
}

const normalized = validateProviderUrl(sample.baseURL)
assert.deepEqual(normalized, { ok: true, value: 'https://provider.example/v1' })
assert.equal(validateProviderUrl('http://127.0.0.1:8787/v1').ok, false)
assert.equal(validateProviderUrl('https://localhost/v1').ok, false)
assert.equal(validateProviderUrl('https://[::ffff:127.0.0.1]/v1').ok, false)
assert.equal(validateProviderUrl('https://provider.example/v1?token=bad').ok, false)

let capturedUrl = ''
let capturedOptions = null
const success = await callUserAiGateway(sample, {
  systemPrompt: 'Tutor prompt',
  destinationGuard: async () => {},
  fetchImpl: async (url, options) => {
    capturedUrl = url
    capturedOptions = options
    return new Response(JSON.stringify({ choices: [{ message: { content: '测试回答' } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  },
})
assert.equal(capturedUrl, 'https://provider.example/v1/chat/completions')
assert.equal(capturedOptions.redirect, 'manual')
assert.equal(capturedOptions.headers.Authorization, `Bearer ${sample.apiKey}`)
assert.equal(JSON.parse(capturedOptions.body).messages[0].role, 'system')
assert.equal(success.text, '测试回答')
assert.equal(Object.hasOwn(success, 'apiKey'), false)

let testPayload = null
await callUserAiGateway(sample, {
  test: true,
  destinationGuard: async () => {},
  fetchImpl: async (_url, options) => {
    testPayload = JSON.parse(options.body)
    return new Response(JSON.stringify({ choices: [{ message: { content: 'MATE_OK' } }] }), { status: 200 })
  },
})
assert.equal(testPayload.messages.length, 1)
assert.equal(testPayload.max_tokens, 16)

await assert.rejects(
  callUserAiGateway(sample, {
    destinationGuard: async () => {},
    fetchImpl: async () => new Response('{}', { status: 401 }),
  }),
  (error) => error instanceof AiUserGatewayError && error.code === 'AI_UPSTREAM_AUTH_FAILED' && error.status === 401,
)

await assert.rejects(
  callUserAiGateway({ ...sample, messages: [] }, { destinationGuard: async () => {} }),
  (error) => error instanceof AiUserGatewayError && error.code === 'AI_MESSAGES_INVALID',
)

await assert.rejects(
  callUserAiGateway(sample, { destinationGuard: async () => { throw new Error('private target') } }),
  (error) => error instanceof AiUserGatewayError && error.code === 'AI_DESTINATION_REJECTED' && error.status === 400,
)

console.log('AI gateway tests passed: URL safety, request relay, connection test, upstream errors, message validation')
