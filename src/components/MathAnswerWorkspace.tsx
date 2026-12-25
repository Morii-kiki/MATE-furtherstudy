import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { compressImage } from '../utils/image'
import { gradeSubmission } from '../utils/grade'
import { mathQuestionKind, mathQuestionLabel, type HistoricalPaper } from '../data/papers'
import type { ExamAsset } from '../db/types'
import PersistentPad from './PersistentPad'
import type { MathResponse } from '../data/examResponses'

const assetId = (attemptId: string, questionNo: number, role: ExamAsset['role']) => `${attemptId}:${questionNo}:${role}`

export default function MathAnswerWorkspace({
  paper,
  attemptId,
  questionNo,
  response,
  onChange,
  allowGrading = false,
}: {
  paper: HistoricalPaper
  attemptId: string
  questionNo: number
  response: MathResponse
  onChange: (next: MathResponse) => void
  allowGrading?: boolean
}) {
  const kind = mathQuestionKind(questionNo)
  const [openScratch, setOpenScratch] = useState(false)
  const [grading, setGrading] = useState(false)
  const [error, setError] = useState('')
  const photoRef = useRef<HTMLInputElement>(null)
  const questionRef = useRef<HTMLInputElement>(null)
  const assets = useLiveQuery(
    () => db.examAssets.where('[attemptId+questionNo]').equals([attemptId, questionNo]).toArray(),
    [attemptId, questionNo],
    [],
  )
  const byRole = (role: ExamAsset['role']) => assets.find((asset) => asset.role === role)

  const saveAsset = async (role: ExamAsset['role'], dataUrl: string | null, mime = 'image/jpeg') => {
    const id = assetId(attemptId, questionNo, role)
    if (!dataUrl) {
      await db.examAssets.delete(id)
    } else {
      await db.examAssets.put({ id, attemptId, questionNo, role, dataUrl, mime, updatedAt: Date.now() })
    }
    if (role === 'answer-photo') onChange({ ...response, hasPhoto: Boolean(dataUrl), grade: undefined })
    if (role === 'answer-drawing') onChange({ ...response, hasDrawing: Boolean(dataUrl), grade: undefined })
    if (role === 'question-image') onChange({ ...response, hasQuestionImage: Boolean(dataUrl), grade: undefined })
  }

  const upload = async (file: File | undefined, role: 'answer-photo' | 'question-image') => {
    if (!file || !file.type.startsWith('image/')) return
    setError('')
    try {
      const image = await compressImage(file, 1800)
      await saveAsset(role, image.dataUrl, image.mime)
    } catch (cause) {
      setError((cause as Error).message || '图片读取失败')
    }
  }

  const grade = async () => {
    const questionImage = byRole('question-image')
    const photo = byRole('answer-photo')
    const drawing = byRole('answer-drawing')
    if (!questionImage) {
      setError('请先上传当前题目的截图，模型需要看到原题才能可靠批改。')
      return
    }
    if (!photo && !drawing && !response.text?.trim()) {
      setError('还没有可供批改的答案。')
      return
    }
    setError('')
    setGrading(true)
    const result = await gradeSubmission({
      question: `${paper.title}第 ${questionNo} 题（完整题面见“题目截图”）`,
      studentText: response.text,
      images: [
        { dataUrl: questionImage.dataUrl, mime: questionImage.mime, label: '题目截图' },
        ...(photo ? [{ dataUrl: photo.dataUrl, mime: photo.mime, label: '上传的手写答案' }] : []),
        ...(drawing ? [{ dataUrl: drawing.dataUrl, mime: drawing.mime, label: '画板答案' }] : []),
      ],
    })
    setGrading(false)
    onChange({ ...response, grade: result })
  }

  const photo = byRole('answer-photo')
  const drawing = byRole('answer-drawing')
  const scratch = byRole('scratch')
  const questionImage = byRole('question-image')

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><div><div className="text-[10px] font-semibold tracking-[.15em] text-[#285f87]">{mathQuestionLabel(questionNo)}</div><div className="mt-1 font-serif text-xl font-semibold">第 {questionNo} 题作答</div></div><span className="rounded bg-slate-100 px-2 py-1 text-[10px] text-slate-500">{kind === 'choice' ? '选项作答' : kind === 'fill' ? '填空作答' : '过程作答'}</span></div>

      {kind === 'choice' && <div className="grid grid-cols-4 gap-2">{['A', 'B', 'C', 'D'].map((letter) => <button key={letter} onClick={() => onChange({ ...response, choice: letter, grade: undefined })} className={`h-11 rounded-md border text-sm font-bold ${response.choice === letter ? 'border-[#183e63] bg-[#183e63] text-white' : 'border-slate-300 bg-white hover:border-[#285f87]'}`}>{letter}</button>)}</div>}

      {kind === 'fill' && <div><label htmlFor={`fill-${questionNo}`} className="text-xs font-medium text-slate-600">填空答案</label><input id={`fill-${questionNo}`} value={response.text || ''} onChange={(event) => onChange({ ...response, text: event.target.value, grade: undefined })} placeholder="输入最终答案或表达式" className="mt-2 h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#285f87]" /></div>}

      {kind !== 'choice' && (
        <div>
          <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={(event) => upload(event.target.files?.[0], 'answer-photo')} />
          {photo ? <div className="rounded-md border border-slate-300 bg-white p-2"><img src={photo.dataUrl} alt="上传的手写答案" className="max-h-48 w-full object-contain" /><div className="mt-2 flex justify-between"><button onClick={() => photoRef.current?.click()} className="text-xs text-[#285f87]">重新上传</button><button onClick={() => saveAsset('answer-photo', null)} className="text-xs text-slate-500">移除照片</button></div></div> : <button onClick={() => photoRef.current?.click()} className="w-full rounded-md border border-dashed border-slate-400 bg-white px-4 py-4 text-sm font-medium text-slate-700 hover:border-[#285f87]"><span className="block text-lg">上传手写答案照片</span><span className="mt-1 block text-[10px] font-normal text-slate-400">支持手机拍照或电脑图片，自动压缩</span></button>}
        </div>
      )}

      {(kind === 'calculation' || kind === 'comprehensive') && <PersistentPad key={`${attemptId}-${questionNo}-answer`} initialImage={drawing?.dataUrl} onSave={(dataUrl) => saveAsset('answer-drawing', dataUrl)} label="正式答案画板（会提交给 AI）" />}

      <div className="border-t border-slate-200 pt-3"><button onClick={() => setOpenScratch((value) => !value)} className="flex w-full items-center justify-between text-xs font-medium text-slate-600"><span>电脑草稿板</span><span>{openScratch ? '收起' : scratch ? '继续草稿' : '展开'}</span></button>{openScratch && <div className="mt-3"><PersistentPad key={`${attemptId}-${questionNo}-scratch`} compact initialImage={scratch?.dataUrl} onSave={(dataUrl) => saveAsset('scratch', dataUrl)} label="草稿区（不会提交给 AI）" /></div>}</div>

      {allowGrading && kind !== 'choice' && <div className="rounded-md border border-[#b9cad7] bg-[#edf3f6] p-3"><input ref={questionRef} type="file" accept="image/*" className="hidden" onChange={(event) => upload(event.target.files?.[0], 'question-image')} /><div className="text-xs font-semibold text-[#183e63]">AI 读图批改</div><p className="mt-1 text-[10px] leading-4 text-slate-500">请截取原卷中的当前题目。模型将同时读取题目截图、文字答案、答案照片和正式画板。</p>{questionImage && <img src={questionImage.dataUrl} alt="题目截图" className="mt-2 max-h-32 w-full rounded border border-slate-200 bg-white object-contain" />}<div className="mt-3 flex gap-2"><button onClick={() => questionRef.current?.click()} className="flex-1 rounded border border-[#7da0ba] bg-white py-2 text-xs font-medium text-[#183e63]">{questionImage ? '更换题目截图' : '上传题目截图'}</button><button onClick={grade} disabled={grading} className="flex-1 rounded bg-[#183e63] py-2 text-xs font-semibold text-white disabled:opacity-50">{grading ? '模型阅卷中…' : '开始 AI 批改'}</button></div></div>}

      {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {response.grade && <div className={`rounded-md border p-3 text-sm ${response.grade.ok ? response.grade.verdict === 'correct' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : response.grade.verdict === 'partial' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-red-200 bg-red-50 text-red-800' : 'border-red-200 bg-red-50 text-red-700'}`}><div className="font-semibold">{response.grade.ok ? `AI 评分 ${response.grade.score ?? 0}/100 · ${response.grade.verdict === 'correct' ? '正确' : response.grade.verdict === 'partial' ? '部分正确' : '错误'}` : '批改失败'}</div><div className="mt-1 whitespace-pre-line text-xs leading-5">{response.grade.comment || response.grade.message}</div></div>}
    </div>
  )
}
