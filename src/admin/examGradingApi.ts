import { adminRequest } from './adminApi'
import type { ServerExamAttempt, ServerExamReport } from '../utils/examServer'

export interface GradingCriterion { id: string; label: string; maxPoints: number; rule: string }
export interface GradingQuestion {
  id: string; number: number; label: string; kind: string; section: string; maxPoints: number;
  question: string; passage: string; referenceAnswer: string; analysis: string; optionIds?: string[]; correctOption?: string;
  criteria: GradingCriterion[]; reviewAlways: boolean; blankIsZero: boolean
}
export interface GradingProfile {
  paperId: string; title: string; subject: 'english' | 'math'; year: number; version: number; durationMinutes: number; totalScore: number;
  questions: GradingQuestion[]; reviewedBy?: string; reviewNote?: string
}
export interface GradingProfileRecord { paperId: string; revision: number; active: boolean; draft: GradingProfile; published: GradingProfile | null }
export interface GradingConfig {
  version: number; enabled: boolean; visionEnabled: boolean; mathProviderId: string; englishProviderId: string; reviewProviderId: string;
  samplePercent: number; maxCallsPerAttempt: number; maxCallsPerDay: number
}
export interface GradingQueueItem extends Pick<ServerExamReport, 'total' | 'complete' | 'pendingMax' | 'confirmedPoints' | 'aiPoints'> {
  id: string; username: string; title: string; submittedAt: number; reportVersion: number; pending: Array<{ number: number; status: string; reason: string; code: string }>
}
export interface AdminExamAttempt extends ServerExamAttempt { username: string; gradingProfile: GradingProfile; history: Array<{ version: number; at: number; rows: ServerExamReport['rows'] }> }
const base = '/api/admin/exam-grading'
export const getGradingProfiles = async () => (await adminRequest<{ items: GradingProfileRecord[] }>(`${base}/profiles`)).items
export const getGradingConfig = async () => (await adminRequest<{ config: GradingConfig }>(`${base}/config`)).config
export const putGradingConfig = async (config: GradingConfig) => (await adminRequest<{ item: GradingConfig }>(`${base}/config`, { method: 'PUT', body: JSON.stringify({ ...config, baseVersion: config.version }) }, true)).item
export const putGradingProfile = async (record: GradingProfileRecord) => (await adminRequest<{ item: GradingProfileRecord }>(`${base}/profiles/${record.paperId}`, { method: 'PUT', body: JSON.stringify({ baseRevision: record.revision, profile: record.draft }) }, true)).item
export const publishGradingProfile = async (record: GradingProfileRecord, reviewNote: string) => (await adminRequest<{ item: GradingProfileRecord }>(`${base}/profiles/${record.paperId}/publish`, { method: 'POST', body: JSON.stringify({ baseRevision: record.revision, confirmReviewed: true, reviewNote }) }, true)).item
export const disableGradingProfile = async (record: GradingProfileRecord) => (await adminRequest<{ item: GradingProfileRecord }>(`${base}/profiles/${record.paperId}/disable`, { method: 'POST', body: JSON.stringify({ baseRevision: record.revision }) }, true)).item
export const getGradingQueue = async () => (await adminRequest<{ items: GradingQueueItem[] }>(`${base}/attempts`)).items
export const getGradingAttempt = async (id: string) => (await adminRequest<{ attempt: AdminExamAttempt }>(`${base}/attempts/${id}`)).attempt
export const reviewGradingAttempt = async (id: string, input: Record<string, unknown>) => (await adminRequest<{ item: AdminExamAttempt }>(`${base}/attempts/${id}/review`, { method: 'POST', body: JSON.stringify(input) }, true)).item
