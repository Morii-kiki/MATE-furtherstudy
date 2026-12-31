import { getToken } from './sync'
import { monitoredFetch } from './clientErrorReporter'

export interface GradeResult {
  ok: boolean
  verdict?: 'correct' | 'partial' | 'wrong'
  score?: number
  comment?: string
  error?: string
  message?: string
  raw?: string
}

const gradeHeaders = () => {
  const token = getToken()
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}`, 'X-Mate-Token': token } : {}),
  }
}

export const gradeImage = async (
  dataUrl: string,
  mime: string,
  question: string,
  answer: string,
): Promise<GradeResult> => {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
  try {
    const res = await monitoredFetch('/api/grade', {
      method: 'POST',
      headers: gradeHeaders(),
      body: JSON.stringify({ imageBase64: base64, mime, question, answer }),
    }, { feature: 'ai-grade-image' })
    return (await res.json()) as GradeResult
  } catch {
    return {
      ok: false,
      error: 'NETWORK',
      message: '无法连接批改服务，请确认已运行 npm run server（端口 8787）',
    }
  }
}

export interface GradeSubmission {
  images?: { dataUrl: string; mime: string; label: string }[]
  studentText?: string
  question: string
  answer?: string
}

export const gradeSubmission = async ({ images = [], studentText, question, answer = '' }: GradeSubmission): Promise<GradeResult> => {
  try {
    const res = await monitoredFetch('/api/grade', {
      method: 'POST',
      headers: gradeHeaders(),
      body: JSON.stringify({
        images: images.map((image) => ({
          imageBase64: image.dataUrl.includes(',') ? image.dataUrl.split(',')[1] : image.dataUrl,
          mime: image.mime,
          label: image.label,
        })),
        studentText,
        question,
        answer,
      }),
    }, { feature: 'ai-grade-text' })
    return (await res.json()) as GradeResult
  } catch {
    return { ok: false, error: 'NETWORK', message: '无法连接批改服务，请检查模型服务配置' }
  }
}

export const testModelConnection = async (): Promise<{ ok: boolean; message: string }> => {
  try {
    const res = await monitoredFetch('/api/test', { method: 'POST' }, { feature: 'legacy-ai-test' })
    return await res.json()
  } catch {
    return { ok: false, message: '无法连接本地服务' }
  }
}
