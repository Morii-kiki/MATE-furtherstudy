import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mate-session-security-'))
const dataDir = path.join(tempRoot, 'data')
process.env.DATA_DIR = dataDir

try {
  const store = await import('../server/store.mjs?session-security-audit')
  const username = 'security-audit-user'
  assert.equal(store.createUser(username, 'Valid-Password-123').ok, true)
  assert.equal(store.createUser('too-long-password', 'x'.repeat(129)).ok, false)
  const legacyUsername = 'legacy-long-password'
  const legacyPassword = 'x'.repeat(129)
  const legacySalt = crypto.randomBytes(16).toString('hex')
  store.saveUsers({ ...store.getUsers(), [legacyUsername]: {
    salt: legacySalt, passwordHash: store.hashPassword(legacyPassword, legacySalt), status: 'active', createdAt: Date.now(),
  } })
  assert.equal(store.verifyUser(legacyUsername, legacyPassword), true, 'existing long passwords remain usable')

  const token = store.createSession(username)
  assert.equal(store.getSessionUser(token), username)
  const sessionFile = JSON.parse(fs.readFileSync(path.join(dataDir, 'sessions.json'), 'utf8'))
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
  assert.equal(sessionFile[tokenHash].userId, username)
  assert.equal(Object.hasOwn(sessionFile, token), false)

  const legacyToken = 'a'.repeat(48)
  const sessions = store.getSessions()
  sessions[legacyToken] = { userId: username, createdAt: Date.now(), expiresAt: Date.now() + 60_000 }
  store.saveSessions(sessions)
  assert.equal(store.getSessionUser(legacyToken), username)
  const migrated = JSON.parse(fs.readFileSync(path.join(dataDir, 'sessions.json'), 'utf8'))
  assert.equal(Object.hasOwn(migrated, legacyToken), false)
  assert.equal(migrated[crypto.createHash('sha256').update(legacyToken).digest('hex')].userId, username)

  store.deleteSession(legacyToken)
  assert.equal(store.getSessionUser(legacyToken), null)
  if (process.platform !== 'win32') {
    for (const filename of ['users.json', 'sessions.json']) {
      assert.equal(fs.statSync(path.join(dataDir, filename)).mode & 0o777, 0o600)
    }
  }
  console.log(JSON.stringify({ ok: true, tokenStoredHashed: true, legacySessionsMigrated: true, privateFileMode: process.platform !== 'win32', oversizedPasswordRejected: true }))
} finally {
  const resolvedTemp = path.resolve(tempRoot)
  const resolvedOsTemp = `${path.resolve(os.tmpdir())}${path.sep}`
  if (resolvedTemp.startsWith(resolvedOsTemp) && path.basename(resolvedTemp).startsWith('mate-session-security-')) fs.rmSync(resolvedTemp, { recursive: true, force: true })
}
