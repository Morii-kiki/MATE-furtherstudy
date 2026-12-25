import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..')
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-sync-test-'))
const getPort = () => new Promise((resolve, reject) => {
  const server = http.createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const address = server.address()
    server.close(() => resolve(address.port))
  })
})

const port = await getPort()
const origin = `http://127.0.0.1:${port}`
const child = spawn(process.execPath, ['server/server.mjs'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
  env: {
    ...process.env,
    DATA_DIR: tempRoot,
    PORT: String(port),
    HOST: '127.0.0.1',
    MATE_SYNC_HISTORY_LIMIT: '5',
    MATE_SYNC_SNAPSHOT_MAX_BYTES: String(5 * 1024 * 1024),
  },
})

let serverError = ''
child.stderr.on('data', (chunk) => { serverError += chunk.toString() })

const waitForServer = async () => {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`${origin}/api/question-bank`)
      if (response.ok) return
    } catch { /* server still starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`隔离同步测试服务启动失败：${serverError.slice(0, 500)}`)
}

let token = ''
const request = async (pathname, { method = 'GET', body, headers = {} } = {}) => {
  const response = await fetch(`${origin}${pathname}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  return { response, data }
}

const emptyData = () => ({
  checkins: [],
  tasks: [],
  sessions: [],
  wrongQuestions: [],
  wrongReviews: [],
  examResults: [],
  scoreRecords: [],
  achievements: [],
  settings: [],
})

const versionedWrite = (state, data, mutationId) => request('/api/sync/snapshot', {
  method: 'PUT',
  headers: { 'If-Match': state.etag },
  body: { schemaVersion: 5, baseRevision: state.revision, deviceId: 'isolated-test-device', clientMutationId: mutationId, data },
})

try {
  await waitForServer()

  const registration = await request('/api/auth/register', { method: 'POST', body: { username: 'sync-user', password: 'SyncPassword-123' } })
  assert.equal(registration.response.status, 200)
  token = registration.data.token

  const legacyData = emptyData()
  legacyData.settings.push({ key: 'nickname', value: 'Legacy learner' })
  const legacyUpload = await request('/api/sync/upload', { method: 'POST', body: { data: legacyData } })
  assert.equal(legacyUpload.response.status, 200)
  const legacyFile = path.join(tempRoot, 'saves', 'sync-user.json')
  assert.equal(fs.existsSync(legacyFile), true)

  const migratedStateResult = await request('/api/sync/state')
  assert.equal(migratedStateResult.response.status, 200)
  assert.equal(migratedStateResult.data.state.revision, 1)
  assert.equal(migratedStateResult.data.state.migrated, true)
  assert.ok(migratedStateResult.data.state.etag)
  assert.equal(fs.existsSync(legacyFile), true, '迁移后必须保留旧存档')

  const blockedLegacyUpload = await request('/api/sync/upload', { method: 'POST', body: { data: emptyData() } })
  assert.equal(blockedLegacyUpload.response.status, 409)
  assert.equal(blockedLegacyUpload.data.code, 'SYNC_CLIENT_UPGRADE_REQUIRED')

  const initialSnapshot = await request('/api/sync/snapshot')
  assert.equal(initialSnapshot.response.status, 200)
  assert.deepEqual(initialSnapshot.data.snapshot.data, legacyData)
  const conditionalSnapshot = await request('/api/sync/snapshot', { headers: { 'If-None-Match': initialSnapshot.data.snapshot.etag } })
  assert.equal(conditionalSnapshot.response.status, 304)

  const revision2Data = structuredClone(legacyData)
  revision2Data.tasks.push({ id: 1, date: '2026-08-22', subject: 'english', title: 'revision 2', type: 'vocab', duration: 20, status: 'todo', createdAt: Date.now() })
  revision2Data.settings.push({ key: 'vocabularyLibraryProgress', value: JSON.stringify({ favorites: ['abandon'], stages: { abandon: 'learning' }, updatedAt: Date.now() }) })
  const revision2 = await versionedWrite(migratedStateResult.data.state, revision2Data, 'mutation-revision-2')
  assert.equal(revision2.response.status, 201)
  assert.equal(revision2.data.state.revision, 2)

  const idempotentRetry = await versionedWrite(migratedStateResult.data.state, revision2Data, 'mutation-revision-2')
  assert.equal(idempotentRetry.response.status, 200)
  assert.equal(idempotentRetry.data.idempotent, true)
  assert.equal(idempotentRetry.data.state.revision, 2)

  const staleData = structuredClone(legacyData)
  staleData.tasks.push({ id: 2, date: '2026-08-22', subject: 'math', title: 'stale overwrite', type: 'math', duration: 30, status: 'todo', createdAt: Date.now() })
  const staleWrite = await versionedWrite(migratedStateResult.data.state, staleData, 'mutation-stale-write')
  assert.equal(staleWrite.response.status, 412)
  assert.equal(staleWrite.data.code, 'SYNC_VERSION_CONFLICT')
  assert.equal(staleWrite.data.current.revision, 2)

  const concurrentAData = structuredClone(revision2Data)
  const concurrentBData = structuredClone(revision2Data)
  concurrentAData.checkins.push({ date: '2026-08-22', createdAt: Date.now() })
  concurrentBData.checkins.push({ date: '2026-08-23', createdAt: Date.now() })
  const [concurrentA, concurrentB] = await Promise.all([
    versionedWrite(revision2.data.state, concurrentAData, 'mutation-concurrent-a'),
    versionedWrite(revision2.data.state, concurrentBData, 'mutation-concurrent-b'),
  ])
  assert.deepEqual([concurrentA.response.status, concurrentB.response.status].sort(), [201, 412])

  const revision3State = (await request('/api/sync/state')).data.state
  assert.equal(revision3State.revision, 3)
  const historyBeforeRestore = await request('/api/sync/history')
  assert.deepEqual(historyBeforeRestore.data.items.map((item) => item.revision), [3, 2, 1])

  const restored = await request('/api/sync/restore', {
    method: 'POST',
    headers: { 'If-Match': revision3State.etag },
    body: { revision: 1, baseRevision: 3, deviceId: 'isolated-test-device', clientMutationId: 'mutation-restore-r1' },
  })
  assert.equal(restored.response.status, 201)
  assert.equal(restored.data.state.revision, 4)
  const restoredSnapshot = await request('/api/sync/snapshot')
  assert.deepEqual(restoredSnapshot.data.snapshot.data, legacyData)

  const remoteAdvanceData = structuredClone(legacyData)
  remoteAdvanceData.achievements.push({ key: 'remote-advance', unlockedAt: Date.now() })
  const revision5 = await versionedWrite(restored.data.state, remoteAdvanceData, 'mutation-revision-5')
  assert.equal(revision5.data.state.revision, 5)

  const staleResolution = await request('/api/sync/resolve', {
    method: 'POST',
    headers: { 'If-Match': restored.data.state.etag },
    body: { strategy: 'use-local', reason: '隔离测试解决冲突', baseRevision: 4, schemaVersion: 5, deviceId: 'isolated-test-device', clientMutationId: 'mutation-stale-resolve', data: revision2Data },
  })
  assert.equal(staleResolution.response.status, 412)

  const resolved = await request('/api/sync/resolve', {
    method: 'POST',
    headers: { 'If-Match': revision5.data.state.etag },
    body: { strategy: 'use-local', reason: '隔离测试采用本机版本', baseRevision: 5, schemaVersion: 5, deviceId: 'isolated-test-device', clientMutationId: 'mutation-resolve-local', data: revision2Data },
  })
  assert.equal(resolved.response.status, 201)
  assert.equal(resolved.data.state.revision, 6)

  const missingPrecondition = await request('/api/sync/snapshot', {
    method: 'PUT',
    body: { schemaVersion: 5, baseRevision: 6, deviceId: 'isolated-test-device', clientMutationId: 'mutation-no-precondition', data: revision2Data },
  })
  assert.equal(missingPrecondition.response.status, 428)

  const unsupportedSchema = await request('/api/sync/snapshot', {
    method: 'PUT',
    headers: { 'If-Match': resolved.data.state.etag },
    body: { schemaVersion: 99, baseRevision: 6, deviceId: 'isolated-test-device', clientMutationId: 'mutation-bad-schema', data: revision2Data },
  })
  assert.equal(unsupportedSchema.response.status, 422)
  assert.equal(unsupportedSchema.data.code, 'SYNC_SCHEMA_UNSUPPORTED')

  const invalidData = { ...emptyData(), unexpectedTable: [] }
  const invalidWrite = await versionedWrite(resolved.data.state, invalidData, 'mutation-invalid-table')
  assert.equal(invalidWrite.response.status, 422)
  assert.equal(invalidWrite.data.code, 'SYNC_UNKNOWN_TABLE')

  const oversizedData = emptyData()
  oversizedData.settings.push({ key: 'oversized', value: 'x'.repeat(5 * 1024 * 1024) })
  const oversizedWrite = await versionedWrite(resolved.data.state, oversizedData, 'mutation-oversized-snapshot')
  assert.equal(oversizedWrite.response.status, 413)
  assert.equal(oversizedWrite.data.code, 'SYNC_SNAPSHOT_TOO_LARGE')
  assert.equal((await request('/api/sync/state')).data.state.revision, 6, '被拒绝的超限快照不能产生新版本')

  const legacyDownload = await request('/api/sync/download')
  assert.equal(legacyDownload.response.status, 200)
  assert.deepEqual(Object.fromEntries(Object.entries(legacyDownload.data.data).filter(([key]) => key !== 'updatedAt')), revision2Data)
  assert.equal(legacyDownload.data.data.settings.some((item) => item.key === 'vocabularyLibraryProgress'), true)

  const userDirectories = fs.readdirSync(path.join(tempRoot, 'saves-v2'), { withFileTypes: true }).filter((entry) => entry.isDirectory())
  assert.equal(userDirectories.length, 1)
  const revisionFiles = fs.readdirSync(path.join(tempRoot, 'saves-v2', userDirectories[0].name, 'revisions')).filter((name) => name.endsWith('.json.gz'))
  assert.equal(revisionFiles.length, 5, '历史版本应按配置保留最近 5 个')

  const lessonData = {
    ...revision2Data,
    examAssets: [], aiConversations: [], aiMessages: [], examAttempts: [],
    lessonProgress: [{ lessonId: 'math-functions-01', contentVersion: 'lesson-content-v1', subject: 'math', status: 'awaiting-review', completedExerciseIds: ['math-functions-01-independent-a'], independentRound: 1, reviewStage: 0, independentPassedAt: Date.now(), nextReviewAt: Date.now() + 86400000, updatedAt: Date.now() }],
    lessonAttempts: [{ id: 'lesson-attempt-01', lessonId: 'math-functions-01', contentVersion: 'lesson-content-v1', exerciseId: 'math-functions-01-independent-a', kind: 'independent', round: 1, response: 'x >= 1', isCorrect: true, createdAt: Date.now() }],
  }
  const lessonWrite = await request('/api/sync/snapshot', {
    method: 'PUT',
    headers: { 'If-Match': resolved.data.state.etag },
    body: { schemaVersion: 7, baseRevision: 6, deviceId: 'lesson-device', clientMutationId: 'mutation-lesson-schema-7', data: lessonData },
  })
  assert.equal(lessonWrite.response.status, 201)
  assert.equal(lessonWrite.data.state.schemaVersion, 7)
  assert.equal((await request('/api/sync/snapshot')).data.snapshot.data.lessonAttempts.length, 1)

  const oldClientOverwrite = await request('/api/sync/snapshot', {
    method: 'PUT', headers: { 'If-Match': lessonWrite.data.state.etag },
    body: { schemaVersion: 6, baseRevision: 7, deviceId: 'old-device', clientMutationId: 'mutation-v6-downgrade', data: { ...revision2Data, examAssets: [], aiConversations: [], aiMessages: [], examAttempts: [] } },
  })
  assert.equal(oldClientOverwrite.response.status, 409)
  assert.equal(oldClientOverwrite.data.code, 'SYNC_CLIENT_UPGRADE_REQUIRED')

  const partialLessonOverwrite = await request('/api/sync/snapshot', {
    method: 'PUT', headers: { 'If-Match': lessonWrite.data.state.etag },
    body: { schemaVersion: 7, baseRevision: 7, deviceId: 'partial-device', clientMutationId: 'mutation-partial-v7', data: revision2Data },
  })
  assert.equal(partialLessonOverwrite.response.status, 422)
  assert.equal(partialLessonOverwrite.data.code, 'SYNC_MISSING_TABLE')

  const staleLessonWrite = await request('/api/sync/snapshot', {
    method: 'PUT', headers: { 'If-Match': resolved.data.state.etag },
    body: { schemaVersion: 7, baseRevision: 6, deviceId: 'stale-lesson-device', clientMutationId: 'mutation-stale-lesson', data: lessonData },
  })
  assert.equal(staleLessonWrite.response.status, 412)

  const lessonRecovery = await request('/api/sync/recovery', { method: 'POST', body: { data: lessonData, reason: 'Lesson schema verification' } })
  assert.equal(lessonRecovery.response.status, 200)
  const savedRecovery = await request(`/api/sync/recovery?id=${lessonRecovery.data.item.id}`)
  assert.equal(savedRecovery.data.item.schemaVersion, 7)
  assert.equal(savedRecovery.data.item.data.lessonAttempts.length, 1)

  const lessonRollback = await request('/api/sync/restore', {
    method: 'POST', headers: { 'If-Match': lessonWrite.data.state.etag },
    body: { revision: 3, baseRevision: 7, deviceId: 'lesson-device', clientMutationId: 'mutation-lesson-rollback' },
  })
  assert.equal(lessonRollback.response.status, 201)
  assert.equal(lessonRollback.data.state.schemaVersion, 7, '恢复旧记录不能降级现场 Schema')
  const rollbackSnapshot = await request('/api/sync/snapshot')
  assert.deepEqual(rollbackSnapshot.data.snapshot.data.lessonAttempts, [])
  assert.deepEqual(rollbackSnapshot.data.snapshot.data.lessonProgress, [])

  const primaryToken = token
  const secondRegistration = await request('/api/auth/register', { method: 'POST', body: { username: 'sync-other-user', password: 'SyncPassword-123' } })
  assert.equal(secondRegistration.response.status, 200)
  token = secondRegistration.data.token
  const otherSnapshot = await request('/api/sync/snapshot')
  assert.equal(otherSnapshot.data.snapshot, null, '其他账号不能读取课程进度或作答')

  // A real Schema 6 account has attachment, AI and exam records. Upgrading
  // adds the lesson tables without rebuilding or discarding those 13 tables.
  const schema6Data = {
    ...structuredClone(revision2Data),
    examResults: [{ id: 101, attemptId: 'v6-exam-01', subject: 'english', score: 100, date: '2026-10-08' }],
    scoreRecords: [{ id: 101, attemptId: 'v6-exam-01', subject: 'english', score: 100, date: '2026-10-08' }],
    examAssets: [{ id: 'v6-photo-01', attemptId: 'v6-exam-01', questionNo: 1, role: 'answer-photo', dataUrl: 'data:image/png;base64,aGVsbG8=', mime: 'image/png', updatedAt: 1000 }],
    aiConversations: [{ id: 'v6-chat-01', title: 'Existing AI history', subject: 'english', channel: 'user', createdAt: 1000, updatedAt: 1001 }],
    aiMessages: [{ id: 'v6-message-01', conversationId: 'v6-chat-01', role: 'user', text: 'Keep my question', images: ['data:image/png;base64,aGVsbG8='], status: 'done', createdAt: 1000 }],
    examAttempts: [{ id: 'v6-exam-01', paperId: 'english-2025', startedAt: 1000, submittedAt: 2000, answers: { 1: 'B' }, marks: ['1'], score: 100 }],
  }
  const schema6Write = await request('/api/sync/snapshot', {
    method: 'PUT', headers: { 'If-Match': '*' },
    body: { schemaVersion: 6, baseRevision: 0, deviceId: 'existing-v6-device', clientMutationId: 'mutation-existing-v6', data: schema6Data },
  })
  assert.equal(schema6Write.response.status, 201)
  assert.equal(schema6Write.data.state.schemaVersion, 6)
  const schema6Snapshot = (await request('/api/sync/snapshot')).data.snapshot
  assert.deepEqual(schema6Snapshot.data, schema6Data)

  const upgradedData = { ...structuredClone(schema6Snapshot.data), lessonProgress: [], lessonAttempts: [] }
  const schema6Upgrade = await request('/api/sync/snapshot', {
    method: 'PUT', headers: { 'If-Match': schema6Snapshot.etag },
    body: { schemaVersion: 7, baseRevision: schema6Snapshot.revision, deviceId: 'upgraded-v7-device', clientMutationId: 'mutation-v6-to-v7', data: upgradedData },
  })
  assert.equal(schema6Upgrade.response.status, 201)
  assert.equal(schema6Upgrade.data.state.schemaVersion, 7)
  const upgradedSnapshot = (await request('/api/sync/snapshot')).data.snapshot
  assert.deepEqual(upgradedSnapshot.data, upgradedData)
  for (const table of Object.keys(schema6Data)) {
    assert.deepEqual(upgradedSnapshot.data[table], schema6Snapshot.data[table], `Schema 6→7 必须完整保留 ${table}`)
  }
  const schema6History = await request(`/api/sync/snapshot?revision=${schema6Snapshot.revision}`)
  assert.equal(schema6History.response.status, 200)
  assert.deepEqual(schema6History.data.snapshot, schema6Snapshot, '升级不能改写旧 Schema 6 历史及完整性字段')

  for (const schemaVersion of [5, 6]) {
    const oldWrite = await request('/api/sync/snapshot', {
      method: 'PUT', headers: { 'If-Match': upgradedSnapshot.etag },
      body: { schemaVersion, baseRevision: upgradedSnapshot.revision, deviceId: 'old-v6-device', clientMutationId: `mutation-block-old-${schemaVersion}`, data: schemaVersion === 6 ? schema6Data : revision2Data },
    })
    assert.equal(oldWrite.response.status, 409)
    assert.equal(oldWrite.data.code, 'SYNC_CLIENT_UPGRADE_REQUIRED')
  }
  assert.deepEqual((await request('/api/sync/snapshot')).data.snapshot, upgradedSnapshot, '拒绝旧客户端后升级存档必须保持不变')
  token = primaryToken

  console.log(JSON.stringify({
    ok: true,
    migratedRevision: 1,
    finalRevision: lessonRollback.data.state.revision,
    staleOverwriteStatus: staleWrite.response.status,
    concurrentStatuses: [concurrentA.response.status, concurrentB.response.status],
    oversizedSnapshotStatus: oversizedWrite.response.status,
    retainedHistoryFiles: revisionFiles.length,
    legacyFilePreserved: fs.existsSync(legacyFile),
    vocabularyProgressSynced: true,
    lessonProgressSyncedAndIsolated: true,
    oldClientBlockedAfterSchema7: true,
    schema6AttachmentsAiAndExamPreserved: true,
  }, null, 2))
} finally {
  child.kill()
  await new Promise((resolve) => child.once('exit', resolve))
  const resolvedTemp = path.resolve(tempRoot)
  const resolvedOsTemp = `${path.resolve(os.tmpdir())}${path.sep}`
  if (resolvedTemp.startsWith(resolvedOsTemp) && path.basename(resolvedTemp).startsWith('mate-sync-test-')) {
    fs.rmSync(resolvedTemp, { recursive: true, force: true })
  }
}
