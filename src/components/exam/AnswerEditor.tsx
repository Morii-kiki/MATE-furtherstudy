import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { ExamAsset } from '../../db/types'
import type { HistoricalPaper } from '../../data/papers'
import { countEnglishWords, examResponse, QUESTION_KIND_LABELS, responseText, type ExamQuestionSpec, type ExamResponse, type MathResponse } from '../../data/examResponses'
import { optionsForQuestion } from '../../utils/examAttempt'
import { compressImage } from '../../utils/image'
import { gradeSubmission } from '../../utils/grade'
import PersistentPad from '../PersistentPad'

const templates = [
  { label: '极限', value: 'lim(x→a) f(x) = ' }, { label: '导数', value: "f′(x) = " },
  { label: '积分', value: '∫ f(x) dx = ' }, { label: '定积分', value: '∫[a,b] f(x) dx = ' },
  { label: '分式', value: '(分子)/(分母)' }, { label: '根式', value: '√(表达式)' },
]
const symbols = ['π', '∞', '∫', '√', '∑', '±', '≤', '≥', '≠', '→', '²', '³', '∈', '∪']
const control = 'min-h-11 min-w-11 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 hover:border-blue-300 hover:text-blue-700'

export default function AnswerEditor({ paper, attemptId, question, value, onChange, onAssetActivity, allowGrading = false, readOnly = allowGrading, usedChoices = [], submitted = false, legacyChoiceOnly = false }: {
  paper: HistoricalPaper; attemptId: string; question: ExamQuestionSpec; value?: ExamResponse;
  onChange: (value: MathResponse) => void; onAssetActivity?: (delta: 1 | -1) => void; allowGrading?: boolean; readOnly?: boolean; usedChoices?: string[]; submitted?: boolean; legacyChoiceOnly?: boolean;
}) {
  const originalResponse = examResponse(value, question.kind)
  const response = legacyChoiceOnly ? { ...originalResponse, text: undefined, choice: undefined } : originalResponse
  const liveResponse = useRef(response)
  liveResponse.current = response
  const [attachments, setAttachments] = useState(false)
  const [scratch, setScratch] = useState(false)
  const [grading, setGrading] = useState(false)
  const [error, setError] = useState('')
  const [activeStep, setActiveStep] = useState(0)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const stepRefs = useRef<(HTMLTextAreaElement | null)[]>([])
  const photoRef = useRef<HTMLInputElement>(null)
  const questionRef = useRef<HTMLInputElement>(null)
  const assets = useLiveQuery(() => db.examAssets.where('[attemptId+questionNo]').equals([attemptId, question.number]).toArray(), [attemptId, question.number], [])
  const byRole = (role: ExamAsset['role']) => assets.find(asset => asset.role === role)
  const update = (patch: Partial<MathResponse>) => onChange({ ...liveResponse.current, ...patch, grade: undefined })
  const saveAsset = async (role: ExamAsset['role'], dataUrl: string | null, mime = 'image/jpeg') => {
    setError(''); onAssetActivity?.(1)
    try {
      const id = `${attemptId}:${question.number}:${role}`
      await db.transaction('rw', db.examAssets, db.table('examAttempts'), async () => {
        const attempt = await db.table('examAttempts').get(attemptId)
        if ((role === 'answer-photo' || role === 'answer-drawing') && attempt?.submittedAt) throw new Error('Original answer is frozen')
        if (attempt?.serverExamId && (role === 'answer-photo' || role === 'answer-drawing')) {
          await db.table('examAttempts').update(attemptId, { draftToken: crypto.randomUUID(), updatedAt: Date.now() })
        }
        if (dataUrl) await db.examAssets.put({ id, attemptId, questionNo: question.number, role, dataUrl, mime, updatedAt: Date.now() })
        else await db.examAssets.delete(id)
      })
      if (role === 'answer-photo') update({ hasPhoto: Boolean(dataUrl) })
      if (role === 'answer-drawing') update({ hasDrawing: Boolean(dataUrl) })
      if (role === 'question-image') update({ hasQuestionImage: Boolean(dataUrl) })
    } catch { setError('附件未能保存或原答卷已冻结，请保留当前页面核对。') }
    finally { onAssetActivity?.(-1) }
  }
  const upload = async (file: File | undefined, role: 'answer-photo' | 'question-image') => {
    if (!file) return
    if (!file.type.startsWith('image/')) { setError('请选择图片文件。'); return }
    onAssetActivity?.(1)
    try { const image = await compressImage(file, 1600); await saveAsset(role, image.dataUrl, image.mime) }
    catch { setError('图片读取失败，请重试。') }
    finally { onAssetActivity?.(-1) }
  }
  const process = paper.subject === 'math' && (question.kind === 'calculation' || question.kind === 'comprehensive')
  const options = optionsForQuestion(question)
  const legacyOption = !options && (legacyChoiceOnly || Boolean(response.choice && !response.text?.trim() && !response.steps?.some(step => step.trim())))
  const steps = response.steps?.length ? response.steps : ['']
  const insert = (text: string) => {
    const element = process ? stepRefs.current[activeStep] : inputRef.current
    const value = process ? steps[activeStep] || '' : response.text || ''
    const start = element?.selectionStart ?? value.length
    const end = element?.selectionEnd ?? value.length
    const next = value.slice(0, start) + text + value.slice(end)
    if (process) update({ steps: steps.map((step, index) => index === activeStep ? next : step) })
    else update({ text: next })
    requestAnimationFrame(() => { element?.focus(); element?.setSelectionRange(start + text.length, start + text.length) })
  }
  const grade = async () => {
    const questionImage = byRole('question-image')
    if (!questionImage) { setError('需要原题截图，AI 不能仅凭题号猜测题面。'); return }
    const text = responseText(liveResponse.current, question.kind)
    if (!text && !byRole('answer-photo') && !byRole('answer-drawing')) { setError('请先写入答案。'); return }
    setGrading(true); setError('')
    try {
      const grade = await gradeSubmission({ question: `${paper.title} · 原卷题号 ${question.label}，题面见截图。请给学习建议，不生成官方考试成绩。`, studentText: text,
        images: assets.filter(asset => asset.role !== 'scratch').map(asset => ({ dataUrl: asset.dataUrl, mime: asset.mime, label: asset.role === 'question-image' ? '原题截图' : '学生答案' })) })
      onChange({ ...liveResponse.current, grade })
    } catch { setError('AI 建议暂不可用，答卷与自评不受影响。') }
    finally { setGrading(false) }
  }
  return <div data-testid="exam-answer-editor" className="space-y-4">
    {legacyOption && <p className="rounded-lg bg-amber-50 p-3 text-xs leading-6 text-amber-800">旧记录为字母“{typeof value === 'string' ? value : originalResponse.choice ?? originalResponse.text}”，尚未确认是正式文字答案，已保留但不计为本题已答。{readOnly ? '已交卷记录不自动改写。' : '请在下方补录实际答案，或使用手写 / 图片作答。'}</p>}
    {response.legacyNote && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{response.legacyNote}。{allowGrading ? '已交卷的历史记录保留原样。' : '可在下方补录；旧记录不会被自动删除。'}</p>}
    <div className="text-xs leading-5 text-slate-500">{QUESTION_KIND_LABELS[question.kind]} · 题目与材料请查看原卷区；窄屏可用上方标签切换。{!question.verified && '当前题型由你按原卷确认，不用于自动判分。'}</div>
    {question.note && <p className="rounded-lg bg-blue-50 p-3 text-xs leading-6 text-blue-800">{question.note}</p>}
    {readOnly && <p className="text-xs font-medium text-slate-400">{allowGrading || submitted ? '已交卷 · 原始答案只读' : '考试时间已到 · 答案锁定，等待交卷保存'}</p>}
    <fieldset disabled={readOnly} className={`min-w-0 space-y-4 ${readOnly ? 'pointer-events-none' : ''}`}>
    {options && <fieldset><legend className="mb-2 text-xs font-medium text-slate-600">选择本题答案</legend><div className="grid grid-cols-5 gap-2 sm:grid-cols-7">{options.map(letter => <button key={letter} disabled={question.kind === 'word-bank' && usedChoices.includes(letter) && response.choice !== letter} title={question.kind === 'word-bank' && usedChoices.includes(letter) && response.choice !== letter ? '该词库选项已用于其他空格' : undefined} aria-pressed={response.choice === letter} onClick={() => update({ choice: letter })} className={`h-11 rounded-xl border text-sm font-semibold ${response.choice === letter ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 disabled:cursor-not-allowed disabled:opacity-30'}`}>{letter}</button>)}</div>{response.choice && <button onClick={() => update({ choice: undefined })} className="mt-2 text-xs text-slate-500 underline">清除选项</button>}</fieldset>}
    {question.kind === 'word-bank' && <p className="text-[11px] leading-5 text-slate-400">词库字母按原卷不可重复使用；灰色字母已用于其他空格，请先返回对应题号清除，才能更换到本题。</p>}
    {(!options || question.kind === 'unverified' || response.text || response.steps?.length) && <div>
      {paper.subject === 'math' && <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="mb-2 text-[11px] text-slate-500">常用公式模板 / 符号（支持普通文本，如 x^2、(a+b)/c）</div><div className="flex flex-wrap gap-1.5">{templates.map(item => <button key={item.label} onClick={() => insert(item.value)} className={control}>{item.label}</button>)}{symbols.map(symbol => <button key={symbol} onClick={() => insert(symbol)} className={control}>{symbol}</button>)}</div></div>}
      {process ? <div className="space-y-3"><div className="text-xs font-semibold text-slate-700">解题过程 · 分步输入</div>{response.text && <textarea aria-label="原有文字答案" value={response.text} onChange={event => update({ text: event.target.value })} className="w-full min-w-0 rounded-xl border border-slate-200 bg-white p-3 text-base" />}{steps.map((step, index) => <div key={index}><div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-slate-500"><label htmlFor={`exam-step-${question.number}-${index}`}>步骤 {index + 1}</label>{steps.length > 1 && <button onClick={() => { if (!step.trim() || window.confirm('移除这个步骤及其内容？')) { update({ steps: steps.filter((_, i) => i !== index) }); setActiveStep(0) } }} className="min-h-11 text-slate-400">移除步骤</button>}</div><textarea data-testid={index === 0 ? "exam-answer-input" : `exam-step-${index + 1}`} id={`exam-step-${question.number}-${index}`} ref={element => { stepRefs.current[index] = element }} onFocus={() => setActiveStep(index)} value={step} onChange={event => update({ steps: steps.map((old, i) => i === index ? event.target.value : old) })} rows={3} placeholder={index === 0 ? '写出思路、公式或第一个计算步骤…' : '继续推导，最后写明结论…'} className="w-full min-w-0 resize-y rounded-xl border border-slate-200 bg-white p-3 font-mono text-base leading-6 outline-none focus:border-blue-400" /></div>)}<button onClick={() => update({ steps: [...steps, ''] })} className={control}>＋ 添加步骤</button></div>
        : <div><label htmlFor={`exam-text-${question.number}`} className="mb-2 block text-xs font-semibold text-slate-700">{question.kind === 'writing' ? '作文正文' : question.kind === 'translation' ? '翻译答案' : question.kind === 'fill' ? '填空答案 / 表达式' : '文字答案'}</label><textarea data-testid="exam-answer-input" id={`exam-text-${question.number}`} ref={inputRef} value={response.text || ''} onChange={event => update({ text: event.target.value })} rows={question.kind === 'writing' ? 10 : question.kind === 'fill' ? 3 : 6} placeholder={paper.subject === 'english' ? '直接用键盘输入答案；也可展开手写 / 图片作答。' : '输入最终答案或过程；可使用上方公式模板。'} spellCheck={false} className={`w-full min-w-0 resize-y rounded-xl border border-slate-200 bg-white p-3 text-base leading-7 outline-none focus:border-blue-400 ${paper.subject === 'math' ? 'font-mono' : ''}`} />{paper.subject === 'english' && <div className={`mt-1.5 text-right text-xs tabular-nums ${question.maxWords && countEnglishWords(response.text || '') > question.maxWords ? 'text-amber-700' : 'text-slate-400'}`}>{countEnglishWords(response.text || '')} 个英文词 · {question.maxWords ? `原卷要求不超过 ${question.maxWords} 词${countEnglishWords(response.text || '') > question.maxWords ? '，当前已超出，请检查' : ''}` : question.suggestedWords ? `原卷要求约 ${question.suggestedWords} 词` : '词数要求以原卷为准'}</div>}</div>}
    </div>}
    {question.kind === 'unverified' && <div className="flex flex-wrap gap-1.5">{['A', 'B', 'C', 'D'].map(letter => <button key={letter} disabled={question.kind === 'word-bank' && usedChoices.includes(letter) && response.choice !== letter} title={question.kind === 'word-bank' && usedChoices.includes(letter) && response.choice !== letter ? '该词库选项已用于其他空格' : undefined} aria-pressed={response.choice === letter} onClick={() => update({ choice: letter })} className={`${control} ${response.choice === letter ? '!border-blue-500 !bg-blue-50 !text-blue-700' : ''}`}>{letter}</button>)}<span className="self-center text-[11px] text-slate-400">或先选择正确题型</span></div>}
    <div className="border-t border-slate-100 pt-3"><button onClick={() => setAttachments(!attachments)} aria-expanded={attachments} className={!options && question.kind !== 'unverified' ? `${control} !border-blue-200 !bg-blue-50 !text-blue-700` : 'text-xs font-medium text-blue-600'}>{attachments ? '收起' : '展开'}{!options && question.kind !== 'unverified' ? '手写作答 / 答案图片' : '可选画板 / 答案图片'}</button>{attachments && <div className="mt-3 space-y-3"><p className="text-[11px] leading-5 text-slate-400">文字与正式手写 / 图片可同时保存。草稿不算答案；自动阅卷是否支持图片以本卷评分配置为准。</p><input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={event => { void upload(event.target.files?.[0], 'answer-photo'); event.target.value = '' }} /><button onClick={() => photoRef.current?.click()} className={control}>{byRole('answer-photo') ? '替换答案图片' : '添加答案图片'}</button>{byRole('answer-photo') && <div><img src={byRole('answer-photo')!.dataUrl} alt="答案图片" className="max-h-48 w-full rounded-xl object-contain" /><button onClick={() => void saveAsset('answer-photo', null)} className="mt-2 text-xs text-slate-500">移除图片</button></div>}<PersistentPad key={`${attemptId}:${question.number}:answer`} initialImage={byRole('answer-drawing')?.dataUrl} onSave={data => void saveAsset('answer-drawing', data)} label="可选正式答案画板" /></div>}</div>
    <div><button onClick={() => setScratch(!scratch)} aria-expanded={scratch} className="text-xs text-slate-500">{scratch ? '收起' : '展开'}电脑草稿板（不参与 AI 建议）</button>{scratch && <div className="mt-3"><PersistentPad compact key={`${attemptId}:${question.number}:scratch`} initialImage={byRole('scratch')?.dataUrl} onSave={data => void saveAsset('scratch', data)} label="草稿区" /></div>}</div>
    </fieldset>
    {(allowGrading || submitted) && assets.filter(asset => asset.role === 'answer-photo' || asset.role === 'answer-drawing' || asset.role === 'scratch').map(asset => <figure key={asset.id}><figcaption className="mb-2 text-xs text-slate-500">{asset.role === 'scratch' ? '保存的草稿（不参与评分）' : '提交的答案图片'}</figcaption><img src={asset.dataUrl} alt={asset.role === 'scratch' ? '保存的草稿' : '已提交答案图片'} className="max-h-80 w-full rounded-xl border border-slate-200 object-contain" /></figure>)}
    {allowGrading && !options && <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3"><p className="text-xs font-semibold text-blue-800">可选 AI 学习建议（非官方评分）</p><p className="mt-1 text-[11px] leading-5 text-slate-500">需上传原题截图；结果不自动计入本卷自评分，可能出错，请结合解析核验。</p><input ref={questionRef} type="file" accept="image/*" className="hidden" onChange={event => { void upload(event.target.files?.[0], 'question-image'); event.target.value = '' }} />{byRole('question-image') && <img src={byRole('question-image')!.dataUrl} alt="原题截图" className="mt-2 max-h-28 w-full object-contain" />}<div className="mt-3 flex gap-2"><button onClick={() => questionRef.current?.click()} className={control}>{byRole('question-image') ? '更换原题截图' : '上传原题截图'}</button><button disabled={grading} onClick={() => void grade()} className="rounded-lg bg-blue-600 px-3 py-2 text-xs text-white disabled:opacity-50">{grading ? '获取建议中…' : '获取 AI 建议'}</button></div></div>}
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}
    {response.grade && <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs leading-6"><div className="font-semibold">{response.grade.ok ? 'AI 学习建议 · 非官方评分' : 'AI 建议失败'}</div>{response.grade.ok && response.grade.score !== undefined && <div className="text-slate-500">AI 内部参考值 {response.grade.score}/100，不代表本题或本卷考试分值。</div>}<p className="whitespace-pre-wrap">{response.grade.comment || response.grade.message}</p></div>}
  </div>
}
