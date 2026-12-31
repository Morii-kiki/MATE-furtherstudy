import { getToken, getUsername } from './sync'
import { withShareCodePath } from './clientErrorReporter'
import type { ExamQuestionSpec, MathResponse } from '../data/examResponses'
import type { Subject } from '../db/types'

export interface ServerExamProfile {
  paperId: string; title: string; subject: Subject; year: number; version: number; totalScore: number; durationMinutes: number;
  choicePoints: number; rubricPoints: number; questions: ExamQuestionSpec[]
}
export interface ExamCriterionResult {
  criterionId: string; label: string; points: number; maxPoints: number; reason: string;
  evidence: Array<{ type: string; quote: string; index?: number; assetId?: string; box?: number[] }>
}
export interface ExamGradeRow {
  number: number; label: string; kind: string; maxPoints: number; points: number | null;
  source: 'rule' | 'ai' | 'human' | null; status: string; reason: string; code?: string; criteria: ExamCriterionResult[];
  reading?: { status: string; text: string }; appealPending?: boolean; appealReason?: string;
}
export interface ServerExamReport {
  version: number; engineVersion: string; confirmedPoints: number; confirmedMax: number; aiPoints: number; aiMax: number;
  pendingMax: number; completed: number; questionCount: number; total: number | null; complete: boolean;
  rows: ExamGradeRow[]; references: Array<{ number: number; referenceAnswer: string; analysis: string }>
}
export interface FormalExamAsset { id?: string; questionNo: number; role: 'answer-photo' | 'answer-drawing'; dataUrl: string }
export interface ServerExamAttempt {
  id: string; profile: ServerExamProfile; revision: number; startedAt: number; endsAt: number; submittedAt: number | null;
  answers: Record<string, MathResponse>; assets: FormalExamAsset[]; current: number; marks: string[]; lateSubmission?: boolean;
  report: ServerExamReport | null
}
export interface ServerExamHistory { id: string; paperId: string; subject?: Subject; totalScore?: number; title: string; startedAt: number; endsAt: number; submittedAt: number | null; report: Pick<ServerExamReport, 'total' | 'complete' | 'pendingMax'> | null }
export class ExamApiError extends Error {
  code: string
  status: number
  constructor(message: string, code: string, status: number) { super(message); this.code = code; this.status = status }
}
const request = async <T,>(path: string, init: RequestInit = {}, publicRead = false): Promise<T> => {
  const token = getToken(), user = getUsername()
  if (!publicRead && !token) throw new ExamApiError('请登录账号后使用服务器阅卷', 'EXAM_LOGIN_REQUIRED', 401)
  let response: Response
  try { response = await fetch(withShareCodePath(path), { ...init, cache: 'no-store', signal: AbortSignal.timeout(30000), headers: { ...(token ? { Authorization: `Bearer ${token}`, 'X-Mate-Token': token } : {}), ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers } }) }
  catch { throw new ExamApiError('服务器暂未确认保存，答案仍保留在本机；重连后重试', 'EXAM_NETWORK_ERROR', 0) }
  if (!publicRead && (token !== getToken() || user !== getUsername())) throw new ExamApiError('账号已切换，旧答卷请求已取消', 'EXAM_ACCOUNT_CHANGED', 409)
  const data = await response.json().catch(() => null)
  if (!response.ok || !data?.ok) throw new ExamApiError(data?.message || '阅卷服务暂不可用', data?.code || 'EXAM_REQUEST_FAILED', response.status)
  return data as T
}
export const fetchExamCatalog = async () => (await request<{ items: ServerExamProfile[] }>('/api/exams/catalog', {}, true)).items
export const fetchExamHistory = async () => (await request<{ items: ServerExamHistory[] }>('/api/exams/attempts')).items
export const fetchServerExam = async (id: string) => (await request<{ attempt: ServerExamAttempt }>(`/api/exams/attempts/${encodeURIComponent(id)}`)).attempt
export const startServerExam = async (profile: ServerExamProfile) => (await request<{ attempt: ServerExamAttempt }>('/api/exams/start', { method: 'POST', body: JSON.stringify({ paperId: profile.paperId, profileVersion: profile.version }) })).attempt
export const saveServerExam = async (id: string, value: Record<string, unknown>, submit = false) => (await request<{ attempt: ServerExamAttempt }>(`/api/exams/attempts/${encodeURIComponent(id)}${submit ? '/submit' : ''}`, { method: submit ? 'POST' : 'PUT', body: JSON.stringify(value) })).attempt
export const appealServerExam = async (id: string, number: number, reason: string) => (await request<{ attempt: ServerExamAttempt }>(`/api/exams/attempts/${encodeURIComponent(id)}/review`, { method: 'POST', body: JSON.stringify({ number, reason }) })).attempt
