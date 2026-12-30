import { useEffect, useRef, useState } from 'react'
import type { ExamAsset } from '../../db/types'
import PersistentPad from '../PersistentPad'

/** 每题独立的草稿与思路区：文字 + 手绘画板，按题号自动留存，不参与判分与 AI 建议。 */
export default function QuestionScratch({
  questionNo,
  assets,
  onSaveNote,
  onSaveDrawing,
  readOnly = false,
  defaultOpen = false,
  label = '本题草稿 / 思路',
  openSignal = 0,
}: {
  questionNo: number
  assets: ExamAsset[]
  onSaveNote: (text: string | null) => void | Promise<void>
  onSaveDrawing: (dataUrl: string | null) => void | Promise<void>
  readOnly?: boolean
  defaultOpen?: boolean
  label?: string
  openSignal?: number
}) {
  const note = assets.find(asset => asset.role === 'scratch-note')?.text || ''
  const drawing = assets.find(asset => asset.role === 'scratch')?.dataUrl
  const [open, setOpen] = useState(defaultOpen || Boolean(note || drawing))
  const hasNote = Boolean(note.trim())
  const hasDrawing = Boolean(drawing)
  const hasAny = hasNote || hasDrawing
  const autoOpened = useRef(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const lastSignal = useRef(openSignal)
  const reveal = () => {
    requestAnimationFrame(() => requestAnimationFrame(() => rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })))
  }
  useEffect(() => {
    if (!autoOpened.current && hasAny) {
      autoOpened.current = true
      setOpen(true)
    }
  }, [hasAny])
  useEffect(() => {
    if (openSignal > 0 && openSignal !== lastSignal.current) {
      lastSignal.current = openSignal
      setOpen(true)
      reveal()
    }
  }, [openSignal])

  return (
    <div ref={rootRef} id={`question-scratch-${questionNo}`} className="mt-4 scroll-mt-3 rounded-xl border border-slate-200 bg-slate-50/60">
      <button type="button" aria-expanded={open} onClick={() => { if (!open) reveal(); setOpen(value => !value) }}
        className="flex min-h-10 w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-slate-600">
        <span className="flex flex-wrap items-center gap-2">
          <span>{label}</span>
          {hasNote && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">已写思路</span>}
          {hasDrawing && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">已画草稿</span>}
        </span>
        <span className="shrink-0 text-[11px] text-slate-400">{open ? '收起 ▲' : hasAny ? '回顾 ▾' : '展开 ▾'}</span>
      </button>
      {open && <div className="space-y-3 border-t border-slate-200 px-3 py-3">
        <p className="text-[11px] leading-5 text-slate-400">草稿按题号自动保存在本机，可在交卷后回顾、打印；不算答案，也不参与判分或 AI 建议。</p>
        {readOnly ? hasNote ? <p className="whitespace-pre-line rounded-lg border border-slate-200 bg-white p-3 text-xs leading-6 text-slate-700">{note}</p> : <p className="text-xs text-slate-400">本题未留文字思路。</p> : <>
          <label className="block text-xs font-medium text-slate-600" htmlFor={`scratch-note-${questionNo}`}>文字思路</label>
          <textarea
            id={`scratch-note-${questionNo}`}
            aria-label={`第 ${questionNo} 题文字思路`}
            value={note}
            onChange={event => void onSaveNote(event.target.value || null)}
            placeholder="记录解题步骤、易错点或思路……（自动按题号保存）"
            className="min-h-20 w-full resize-y rounded-lg border border-slate-200 bg-white p-3 text-xs leading-6 text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
          />
        </>}
        {readOnly ? (hasDrawing ? <figure>
          <figcaption className="mb-1 text-[11px] text-slate-500">手绘草稿</figcaption>
          <img src={drawing} alt={`第 ${questionNo} 题草稿`} className="max-h-80 w-full rounded-lg border border-slate-200 bg-white object-contain" />
        </figure> : <p className="text-xs text-slate-400">本题未留手绘草稿。</p>) : <PersistentPad
          key={`${questionNo}:scratch`}
          compact
          initialImage={drawing}
          onSave={data => void onSaveDrawing(data)}
          label="手绘草稿（自动保存）"
        />}
      </div>}
    </div>
  )
}
