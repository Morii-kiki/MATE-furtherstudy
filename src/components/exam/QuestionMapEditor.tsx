import { useState } from 'react'
import type { Course } from '../../db/types'
import { QUESTION_KIND_LABELS, type ExamQuestionKind, type ExamQuestionSpec, type ExamResponse } from '../../data/examResponses'
import { configureQuestionRange, questionKindsForSubject, resizeQuestionMap } from '../../utils/examAttempt'

const field = 'mt-1 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-400'
export default function QuestionMapEditor({ subject, map, onChange, answers = {}, marks = [], protectedNumbers = [] }: {
  subject: Course; map: ExamQuestionSpec[]; onChange: (map: ExamQuestionSpec[]) => void; answers?: Record<string, ExamResponse>; marks?: string[]; protectedNumbers?: number[];
}) {
  const [count, setCount] = useState(String(Math.max(...map.map(question => question.number))))
  const [from, setFrom] = useState('1')
  const [to, setTo] = useState('1')
  const [kind, setKind] = useState<ExamQuestionKind>('choice')
  const [section, setSection] = useState('')
  const [message, setMessage] = useState('')
  const applyCount = () => {
    try {
      const next = resizeQuestionMap(map, Number(count), answers, marks, protectedNumbers)
      onChange(next)
      const protectedCount = next.filter(question => question.number > Number(count)).length
      setMessage(protectedCount ? `已调整；另保留 ${protectedCount} 条有答案 / 标记的历史记录，未删除任何作答。` : `现在有 ${next.length} 条答题记录。仅删除范围外空白记录。`)
    } catch (error) { setMessage((error as Error).message) }
  }
  const applyRange = () => {
    try { onChange(configureQuestionRange(map, Number(from), Number(to), kind, section || QUESTION_KIND_LABELS[kind])); setMessage(`已设置记录 ${from}—${to}；已有答案保留。${kind === 'writing' || kind === 'essay' ? '作文记录已标为“作文”。' : ''}`) }
    catch (error) { setMessage((error as Error).message) }
  }
  return <section data-testid="exam-question-map-editor" className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
    <h3 className="text-sm font-semibold text-amber-900">按原卷配置电子答题卡（开始计时前可设置）</h3>
    <p className="mt-2 text-xs leading-6 text-amber-800">只配置导航与输入方式，不改写题面、不推断分值。先按原卷设置记录数，再批量指定题型；作文无原卷数字题号时用“作文”标识。</p>
    <div className="mt-4 flex items-end gap-2"><label className="min-w-0 flex-1 text-xs text-amber-900">总答题记录数（1—200）<input data-testid="exam-map-count" type="number" min="1" max="200" value={count} onChange={event => setCount(event.target.value)} className={field} /></label><button data-testid="exam-map-resize" onClick={applyCount} className="shrink-0 rounded-lg bg-white px-3 py-2.5 text-xs font-semibold text-blue-700">应用记录数</button></div>
    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><label className="text-xs text-amber-900">起始记录<input data-testid="exam-map-from" type="number" min="1" max="200" value={from} onChange={event => setFrom(event.target.value)} className={field} /></label><label className="text-xs text-amber-900">结束记录<input data-testid="exam-map-to" type="number" min="1" max="200" value={to} onChange={event => setTo(event.target.value)} className={field} /></label><label className="text-xs text-amber-900">题型<select data-testid="exam-map-kind" value={kind} onChange={event => setKind(event.target.value as ExamQuestionKind)} className={field}>{questionKindsForSubject(subject).map(value => <option key={value} value={value}>{QUESTION_KIND_LABELS[value]}</option>)}</select></label><label className="text-xs text-amber-900">分区名称<input data-testid="exam-map-section" value={section} onChange={event => setSection(event.target.value)} maxLength={40} placeholder="可留空" className={field} /></label></div>
    <button data-testid="exam-map-apply-range" onClick={applyRange} className="mt-3 rounded-lg bg-white px-3 py-2.5 text-xs font-semibold text-blue-700">应用此题型到范围</button>
    <p className="mt-3 text-[11px] leading-5 text-amber-700">配置仅用于当前答卷。减少数量不会删除已有答案、图片或已标记记录；这些记录会额外保留。当前 {map.length} 条：{map.filter(question => question.kind !== 'unverified').length} 条已指定题型。</p>
    {message && <p role="status" className="mt-3 rounded-lg bg-white/70 p-2 text-xs leading-6 text-amber-900">{message}</p>}
  </section>
}
