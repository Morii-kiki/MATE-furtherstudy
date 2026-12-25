import { useState } from 'react'
import { reportQuestionIssue } from '../utils/clientErrorReporter'

const CATEGORIES = [
  { id: 'wrong-answer', label: '答案有误' },
  { id: 'typo', label: '题干 / 选项错字' },
  { id: 'ambiguous', label: '题意不清' },
  { id: 'display', label: '排版 / 公式显示' },
  { id: 'other', label: '其他问题' },
]

export default function QuestionReportButton({ questionId }: { questionId: string }) {
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState('wrong-answer')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reportId, setReportId] = useState('')

  const close = () => {
    setOpen(false)
    setError('')
    setReportId('')
  }

  const submit = async () => {
    if (category === 'other' && comment.trim().length < 4) {
      setError('选择“其他问题”时，请填写至少 4 个字的说明')
      return
    }
    setBusy(true)
    setError('')
    const id = await reportQuestionIssue(questionId, category, comment.trim())
    setBusy(false)
    if (!id) {
      setError('提交失败，请检查网络后重试')
      return
    }
    setReportId(id)
  }

  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={`反馈题目 ${questionId}`} className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-500 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700">
      题目报错
    </button>
    {open && <div role="dialog" aria-modal="true" aria-labelledby="question-report-title" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-4" onMouseDown={close}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 text-left shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
        {!reportId ? <>
          <div className="flex items-start justify-between gap-4">
            <div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-rose-500">Question feedback</p><h2 id="question-report-title" className="mt-1 text-xl font-bold text-slate-950">这道题哪里有问题？</h2><p className="mt-1 font-mono text-[10px] text-slate-400">{questionId}</p></div>
            <button type="button" onClick={close} aria-label="关闭题目反馈" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100">×</button>
          </div>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {CATEGORIES.map((item) => <button type="button" key={item.id} onClick={() => { setCategory(item.id); setError('') }} aria-pressed={category === item.id} className={`rounded-xl border px-3 py-3 text-left text-sm font-medium transition ${category === item.id ? 'border-rose-400 bg-rose-50 text-rose-800 ring-2 ring-rose-100' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>{item.label}</button>)}
          </div>
          <label className="mt-5 block"><span className="text-xs font-semibold text-slate-700">补充说明（选填）</span><textarea value={comment} onChange={(event) => setComment(event.target.value.slice(0, 500))} rows={4} placeholder="例如：正确答案应为 B，第 2 行公式少了负号" className="mt-2 w-full resize-y rounded-xl border border-slate-300 px-3 py-2 text-sm leading-6 outline-none focus:border-rose-400 focus:ring-4 focus:ring-rose-100" /></label>
          <p className="mt-2 text-[10px] leading-5 text-slate-400">仅提交题目 ID、问题类型和你主动填写的说明；请勿填写姓名、手机号、密码或 API Key。</p>
          {error && <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p>}
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={close} className="h-10 rounded-lg px-4 text-xs font-semibold text-slate-500 hover:bg-slate-100">取消</button><button type="button" onClick={() => void submit()} disabled={busy} className="h-10 rounded-lg bg-rose-600 px-5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50">{busy ? '正在提交…' : '提交反馈'}</button></div>
        </> : <div className="py-4 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-xl text-emerald-700">✓</div>
          <h2 id="question-report-title" className="mt-4 text-xl font-bold text-slate-950">反馈已提交</h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">管理员会在后台定位这道题并记录处理结果。相同题目和问题类型会自动合并统计。</p>
          <p className="mt-3 font-mono text-[10px] text-slate-400">反馈编号：{reportId}</p>
          <button type="button" onClick={close} className="mt-6 h-10 rounded-lg bg-slate-950 px-6 text-xs font-semibold text-white">完成</button>
        </div>}
      </div>
    </div>}
  </>
}
