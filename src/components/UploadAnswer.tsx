import { useRef, useState } from 'react'
import { compressImage } from '../utils/image'
import { gradeImage, type GradeResult } from '../utils/grade'
import MathPad from './MathPad'
import { withShareCodePath } from '../utils/clientErrorReporter'

export default function UploadAnswer({
  question,
  answer,
  onGraded,
}: {
  question: string
  answer: string
  onGraded?: (verdict: 'correct' | 'partial' | 'wrong') => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<'photo' | 'pad'>('photo')
  const [image, setImage] = useState<{ dataUrl: string; mime: string } | null>(null)
  const [grading, setGrading] = useState(false)
  const [result, setResult] = useState<GradeResult | null>(null)

  const pickFile = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return
    try {
      const compressed = await compressImage(file)
      setImage(compressed)
      setResult(null)
    } catch (e) {
      setResult({ ok: false, error: 'COMPRESS', message: (e as Error).message })
    }
  }

  const grade = async () => {
    if (!image || grading) return
    setGrading(true)
    setResult(null)
    const r = await gradeImage(image.dataUrl, image.mime, question, answer)
    setResult(r)
    setGrading(false)
    if (r.ok && r.verdict) onGraded?.(r.verdict)
  }

  const verdictStyle =
    result?.verdict === 'correct'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
      : result?.verdict === 'partial'
        ? 'bg-amber-50 border-amber-200 text-amber-800'
        : result?.verdict === 'wrong'
          ? 'bg-rose-50 border-rose-200 text-rose-800'
          : 'bg-slate-50 border-slate-200 text-slate-700'

  const verdictLabel =
    result?.verdict === 'correct' ? '✓ 批改结果：正确' :
    result?.verdict === 'partial' ? '◐ 批改结果：部分正确' :
    result?.verdict === 'wrong' ? '✗ 批改结果：错误' : ''

  return (
    <div className="rounded-xl border-2 border-dashed border-slate-200 p-4">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => pickFile(e.target.files?.[0])}
      />

      <div className="flex gap-1.5 mb-3">
        <button
          onClick={() => { setMode('photo'); setImage(null); setResult(null) }}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            mode === 'photo' ? 'bg-slate-800 text-white' : 'bg-white border border-slate-200 text-slate-500 hover:bg-slate-50'
          }`}
        >
          📷 上传照片
        </button>
        <button
          onClick={() => { setMode('pad'); setImage(null); setResult(null) }}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            mode === 'pad' ? 'bg-slate-800 text-white' : 'bg-white border border-slate-200 text-slate-500 hover:bg-slate-50'
          }`}
        >
          🖊️ 画板手写
        </button>
      </div>

      {!image && mode === 'photo' && (
        <div className="flex flex-col items-center py-4 text-center">
          <div className="text-3xl mb-2">📷</div>
          <button
            onClick={() => fileRef.current?.click()}
            className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm hover:bg-slate-700"
          >
            上传手写答案照片
          </button>
          <div className="text-xs text-slate-400 mt-2">支持拍照/相册，自动压缩，AI 智能批改</div>
        </div>
      )}

      {!image && mode === 'pad' && (
        <MathPad
          onImage={(dataUrl, mime) => { setImage({ dataUrl, mime }); setResult(null) }}
        />
      )}

      {image && (
        <div className="space-y-3">
          <img src={image.dataUrl} alt="手写答案" className="max-h-64 rounded-lg border border-slate-200 bg-white" />
          <div className="flex items-center gap-2">
            <button
              onClick={grade}
              disabled={grading}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-500 disabled:opacity-50"
            >
              {grading ? '🤖 批改中…' : '🤖 AI 批改'}
            </button>
            {mode === 'photo' && (
              <button
                onClick={() => fileRef.current?.click()}
                className="px-4 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-500 hover:bg-slate-50"
              >
                重新上传
              </button>
            )}
            {mode === 'pad' && (
              <button
                onClick={() => { setImage(null); setResult(null) }}
                className="px-4 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-500 hover:bg-slate-50"
              >
                重新书写
              </button>
            )}
            <button
              onClick={() => { setImage(null); setResult(null) }}
              className="text-sm text-slate-400 hover:text-slate-600"
            >
              移除
            </button>
          </div>
          {result && (
            <div className={`rounded-xl border p-3.5 text-sm leading-relaxed ${verdictStyle}`}>
              {result.ok ? (
                <>
                  <div className="font-semibold mb-1">
                    {verdictLabel}
                    {result.score !== undefined && <span className="ml-2 text-lg font-bold">{result.score} 分</span>}
                  </div>
                  <div className="whitespace-pre-line">{result.comment || '模型未返回点评'}</div>
                </>
              ) : (
                <div>
                  <div className="font-semibold mb-1 text-slate-700">⚠️ 批改失败</div>
                  <div className="text-slate-600">{result.message}</div>
                  {result.error === 'MODEL_NOT_CONFIGURED' && (
                    <a href={withShareCodePath('/settings')} className="inline-block mt-2 text-blue-600 hover:underline">
                      去设置页配置 →
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
