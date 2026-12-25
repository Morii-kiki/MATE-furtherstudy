import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import test from 'node:test'
import ts from 'typescript'

const root = path.resolve(import.meta.dirname, '..')
const identity = Object.freeze({ release: 'MATE-20261009-031', builtAt: '2026-10-09T00:00:00.000Z', bundleRevision: 1, snapshotSchema: 7 })
const source = ts.transpileModule(fs.readFileSync(path.join(root, 'src/utils/appRelease.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const load = ({ loaded = identity, online = true, fetch = async () => new Response(JSON.stringify({ ...identity, createdUtc: identity.builtAt }), { headers: { 'Content-Type': 'application/json' } }) } = {}) => {
  const result = {}
  vm.runInNewContext(source, { exports: result, require: () => ({ APP_RELEASE: loaded }), navigator: { onLine: online }, fetch })
  return result
}

test('release parser requires a safe publishing identity and ignores unrelated server fields', () => {
  const util = load()
  const server = util.parsePublishedRelease({ release: identity.release, candidate: 'DO-NOT-USE', apiKey: 'DO-NOT-COPY', bundleRevision: 1, snapshotSchema: 7, createdUtc: identity.builtAt })
  assert.equal(server.release, identity.release)
  assert.equal(server.bundleRevision, 1)
  assert.equal(server.candidate, undefined)
  assert.equal(server.apiKey, undefined)
  for (const value of [null, [], {}, { release: 'latest' }, { release: '<script>bad</script>' }]) assert.throws(() => util.parsePublishedRelease(value))
})

test('each loaded build identity field is compared without adopting server values', () => {
  const util = load()
  const server = { release: identity.release, createdUtc: identity.builtAt, bundleRevision: 1, snapshotSchema: 7 }
  assert.equal(util.comparePublishedRelease(server), 'same')
  for (const changes of [{ release: 'MATE-20261008-030' }, { bundleRevision: 2 }, { snapshotSchema: 8 }, { createdUtc: '2026-10-09T01:00:00.000Z' }]) {
    assert.equal(util.comparePublishedRelease({ ...server, ...changes }), 'different')
    assert.equal(identity.release, 'MATE-20261009-031')
    assert.equal(identity.bundleRevision, 1)
  }
  assert.equal(util.comparePublishedRelease({ release: identity.release }), 'unverified')
  assert.equal(load({ loaded: { release: identity.release } }).comparePublishedRelease(server), 'unverified')
})

test('version fetch is uncached, credential-free and rejects HTML fallback', async () => {
  let request
  const controller = new AbortController()
  const util = load({ fetch: async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify({ release: identity.release }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } })
  } })
  assert.equal((await util.fetchPublishedRelease(controller.signal)).release, identity.release)
  assert.equal(request.url, '/release-info.json')
  assert.equal(request.options.cache, 'no-store')
  assert.equal(request.options.credentials, 'omit')
  assert.equal(request.options.signal, controller.signal)
  await assert.rejects(load({ fetch: async () => new Response('<html>SPA</html>', { headers: { 'Content-Type': 'text/html' } }) }).fetchPublishedRelease(controller.signal))
  await assert.rejects(load({ fetch: async () => new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } }) }).fetchPublishedRelease(controller.signal))
})

test('copied diagnostics are a narrow allowlist and do not claim offline means current', () => {
  const summary = load({ online: false }).releaseSummary({ release: identity.release, apiKey: 'DO-NOT-COPY', username: 'DO-NOT-COPY' }, '离线未确认', 'system / 减少动态')
  assert.ok(summary.includes(identity.release))
  assert.ok(summary.includes('浏览器报告离线'))
  assert.ok(summary.includes('页面路径：/settings'))
  assert.ok(!summary.includes('DO-NOT-COPY'))
  assert.ok(!summary.includes('已是最新'))
})
