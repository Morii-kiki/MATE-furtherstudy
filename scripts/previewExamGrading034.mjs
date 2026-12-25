// Disposable UI-QA service. No production accounts, no live model request.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-grading-034-ui-'))
process.env.DATA_DIR = temporary
process.env.HOST = '127.0.0.1'
process.env.PORT = String(await new Promise(resolve => { const probe = http.createServer(); probe.listen(0, '127.0.0.1', () => { const port = probe.address().port; probe.close(() => resolve(port)) }) }))
process.env.MATE_ADMIN_BOOTSTRAP_USERNAME = 'gradingqa'
process.env.MATE_ADMIN_BOOTSTRAP_PASSWORD = 'Synthetic-034-Admin-Only'
process.env.ADMIN_COOKIE_SECURE = 'false'
process.env.MATE_AI_CONFIG_MASTER_KEY = 'synthetic-only-034-master-key-not-real'
const store = await import('../server/examStore.mjs')
const providers = await import('../server/aiProviderStore.mjs')
const users = await import('../server/store.mjs')
// Reserved documentation address: deterministic, no external DNS. The fetch
// stub below still rejects every request except the exact synthetic endpoint.
const providerId = providers.saveAiProvider({ actor: 'synthetic-qa', input: { name: '合成测试模型（无外部请求）', baseURL: 'https://203.0.113.52/v1', model: 'synthetic-ui-only', apiKey: 'fake-key-never-sent', capabilities: ['text', 'vision'], maxOutputTokens: 4000 } }).item.id
for (const record of store.getExamProfiles()) {
  for (const q of record.draft.questions) if ((record.paperId.startsWith('english') && [56, 61, 71].includes(q.number)) || (record.paperId.startsWith('math') && [6, 16].includes(q.number))) q.criteria = [{ id: 'synthetic-content', label: '合成流程测试', maxPoints: q.maxPoints, rule: '仅核验UI和接口；不是实际学科评分细则' }]
  const saved = store.saveExamProfile(record.paperId, { baseRevision: record.revision, profile: record.draft }, 'synthetic-qa')
  store.publishExamProfile(saved.paperId, { baseRevision: saved.revision, confirmReviewed: true, reviewNote: '隔离合成UI流程核验，未做人工学科审核或真实模型标定' }, 'synthetic-qa')
}
store.saveGradingConfig({ ...store.getGradingConfig(), baseVersion: 1, enabled: true, visionEnabled: true, mathProviderId: providerId, englishProviderId: providerId, reviewProviderId: providerId, samplePercent: 0, maxCallsPerAttempt: 90, maxCallsPerDay: 200 }, 'synthetic-qa')
users.createUser('gradingqa-user', 'Synthetic-034-User-Only')
// Fail closed for EVERY outgoing fetch: only synthetic provider responses are
// constructed. Browser requests are handled by the local HTTP server normally.
globalThis.fetch = async (url, options) => {
  if (String(url) !== 'https://203.0.113.52/v1/chat/completions') throw new Error('External fetch blocked in disposable UI QA')
  const request = JSON.parse(options.body), payload = JSON.parse(request.messages[1].content[0].text)
  const raw = { reading: { status: 'readable', text: payload.suppliedText }, needsReview: false, reviewReason: '', criteria: payload.rubric.map(c => ({ criterionId: c.id, points: Math.min(1, c.maxPoints), reason: '合成响应，用于验证界面展示，不是实际评分', evidence: payload.suppliedText ? [{ type: payload.steps?.length ? 'step' : 'text', ...(payload.steps?.length ? { index: 0, quote: payload.steps[0] } : { quote: payload.suppliedText }) }] : [] })) }
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(raw) }, finish_reason: 'stop' }] }), { headers: { 'Content-Type': 'application/json' } })
}
console.log(`DISPOSABLE_GRADING_QA_URL=http://127.0.0.1:${process.env.PORT}`)
console.log(`DISPOSABLE_GRADING_DATA_DIR=${temporary}`)
console.log('Synthetic login: gradingqa-user / Synthetic-034-User-Only; admin gradingqa / Synthetic-034-Admin-Only')
await import('../server/server.mjs')
const clean = () => {
  const target = path.resolve(temporary), parent = path.resolve(os.tmpdir()) + path.sep
  if (target.startsWith(parent) && /^mate-grading-034-ui-/.test(path.basename(target))) fs.rmSync(target, { recursive: true, force: true })
}
process.on('SIGINT', () => { clean(); process.exit(0) })
process.on('SIGTERM', () => { clean(); process.exit(0) })
