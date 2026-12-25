import { ExamError } from './examGrading.mjs'
import { getExamCatalog, getExamProfiles, saveExamProfile, publishExamProfile, disableExamProfile, getGradingConfig, saveGradingConfig, listExamAttempts, startExam, getExamAttempt, saveExamDraft, submitExam, requestExamReview, listExamReviews, getAdminExamAttempt, manuallyReviewExam } from './examStore.mjs'

const rateBuckets = new Map()
const allow = user => {
  const now = Date.now(), bucket = rateBuckets.get(user)
  if (!bucket || bucket.until < now) { rateBuckets.set(user, { until: now + 60000, count: 1 }); return true }
  return ++bucket.count <= 240
}
export const handleExamRoutes = async (req, res, url, helpers) => {
  const isAdmin = url.pathname.startsWith('/api/admin/exam-grading')
  if (!isAdmin && !url.pathname.startsWith('/api/exams/')) return false
  const { sendJson, readBody, requireAuth, requireAdmin, requireAdminMutation, sameOrigin, audit, context } = helpers
  const send = (code, value) => sendJson(res, code, value, { 'Cache-Control': 'no-store' })
  try {
    const mutation = !['GET', 'HEAD'].includes(req.method)
    if (mutation && !sameOrigin(req)) { send(403, { ok: false, code: 'EXAM_ORIGIN_REJECTED', message: '请求来源校验失败' }); return true }
    if (!isAdmin && url.pathname === '/api/exams/catalog' && req.method === 'GET') { send(200, { ok: true, items: getExamCatalog() }); return true }
    const permission = url.pathname.includes('/attempts') && mutation ? 'grading:review' : mutation ? 'grading:write' : 'grading:read'
    const identity = isAdmin ? mutation ? requireAdminMutation(req, res, permission) : requireAdmin(req, res, permission) : requireAuth(req, res)
    if (!identity) return true
    if (!isAdmin && mutation && !allow(identity)) { send(429, { ok: false, code: 'EXAM_RATE_LIMITED', message: '答卷保存过于频繁，请稍后重试' }); return true }
    const body = async (limit = 6 * 1024 * 1024) => {
      const value = JSON.parse(await readBody(req, limit))
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ExamError(400, 'EXAM_JSON_INVALID', '阅卷请求格式无效')
      return value
    }
    let value, action, target
    if (isAdmin) {
      const base = '/api/admin/exam-grading'
      const profile = /^\/api\/admin\/exam-grading\/profiles\/([a-z]+-\d{4})(?:\/(publish|disable))?$/.exec(url.pathname)
      const attempt = /^\/api\/admin\/exam-grading\/attempts\/([0-9a-f-]{36})(?:\/(review))?$/.exec(url.pathname)
      if (url.pathname === `${base}/profiles` && req.method === 'GET') { send(200, { ok: true, items: getExamProfiles() }); return true }
      if (url.pathname === `${base}/config` && req.method === 'GET') { send(200, { ok: true, config: getGradingConfig() }); return true }
      if (url.pathname === `${base}/config` && req.method === 'PUT') { value = saveGradingConfig(await body(128 * 1024), identity.username); action = 'config.update' }
      else if (profile && req.method === 'PUT' && !profile[2]) { value = saveExamProfile(profile[1], await body(1024 * 1024), identity.username); action = 'profile.update'; target = profile[1] }
      else if (profile && req.method === 'POST' && profile[2]) { value = profile[2] === 'publish' ? publishExamProfile(profile[1], await body(128 * 1024), identity.username) : disableExamProfile(profile[1], await body(128 * 1024)); action = `profile.${profile[2]}`; target = profile[1] }
      else if (url.pathname === `${base}/attempts` && req.method === 'GET') { send(200, { ok: true, items: listExamReviews() }); return true }
      else if (attempt && req.method === 'GET' && !attempt[2]) { send(200, { ok: true, attempt: getAdminExamAttempt(attempt[1]) }); return true }
      else if (attempt && req.method === 'POST' && attempt[2]) { value = manuallyReviewExam(attempt[1], await body(128 * 1024), identity.username); action = 'attempt.review'; target = attempt[1] }
      else { send(404, { ok: false, code: 'EXAM_ROUTE_NOT_FOUND', message: '阅卷管理接口不存在' }); return true }
      audit({ actor: identity.username, action: `exam.${action}`, targetType: 'exam-grading', targetId: target || null, result: 'success', details: { revision: value.revision || value.version || value.report?.version }, ...context(req) })
      send(200, { ok: true, item: value })
    } else {
      const match = /^\/api\/exams\/attempts\/([0-9a-f-]{36})(?:\/(submit|review))?$/.exec(url.pathname)
      if (url.pathname === '/api/exams/attempts' && req.method === 'GET') { send(200, { ok: true, items: listExamAttempts(identity) }); return true }
      if (url.pathname === '/api/exams/start' && req.method === 'POST') value = startExam(identity, await body(128 * 1024))
      else if (match && req.method === 'GET' && !match[2]) value = getExamAttempt(identity, match[1])
      else if (match && req.method === 'PUT' && !match[2]) value = saveExamDraft(identity, match[1], await body())
      else if (match && req.method === 'POST' && match[2]) value = match[2] === 'submit' ? submitExam(identity, match[1], await body()) : requestExamReview(identity, match[1], await body(128 * 1024))
      else { send(404, { ok: false, code: 'EXAM_ROUTE_NOT_FOUND', message: '答卷接口不存在' }); return true }
      send(200, { ok: true, attempt: value })
    }
  } catch (error) {
    const status = error instanceof ExamError ? error.status : error?.message === 'body too large' ? 413 : error instanceof SyntaxError ? 400 : 500
    send(status, { ok: false, code: error instanceof ExamError ? error.code : status === 413 ? 'EXAM_REQUEST_TOO_LARGE' : status === 400 ? 'EXAM_JSON_INVALID' : 'EXAM_INTERNAL_ERROR', message: error instanceof ExamError ? error.message : status === 413 ? '答卷超过请求大小限制，尚未交卷' : status === 400 ? '阅卷请求不是有效 JSON' : '阅卷暂不可用，原答案保留，请稍后重试' })
  }
  return true
}
