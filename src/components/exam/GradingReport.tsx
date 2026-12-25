import { useState } from 'react'
import { appealServerExam, type ServerExamAttempt } from '../../utils/examServer'

export default function GradingReport({ attempt, current, onChange }: { attempt: ServerExamAttempt; current: number; onChange: (value: ServerExamAttempt) => void }) {
  const report = attempt.report
  const [reason, setReason] = useState(''), [appealing, setAppealing] = useState(false), [error, setError] = useState('')
  if (!report) return null
  const row = report.rows.find(r => r.number === current), reference = report.references.find(r => r.number === current)
  const appeal = async () => {
    setAppealing(true); setError('')
    try { onChange(await appealServerExam(attempt.id, current, reason)); setReason('') }
    catch (cause) { setError((cause as Error).message) }
    finally { setAppealing(false) }
  }
  return <section data-testid="exam-grading-report" className="space-y-4 rounded-2xl border border-blue-100 bg-blue-50/50 p-4">
    <div className="flex items-start justify-between gap-3"><div><h2 className="text-base font-semibold">服务器阅卷报告</h2><p className="mt-1 text-[11px] text-slate-500">报告 v{report.version} · 评分档案 v{attempt.profile.version}</p></div><span className="rounded-full bg-white px-2.5 py-1 text-[11px] text-blue-700">{report.complete ? '参考评分完成' : `${report.completed}/${report.questionCount} 已判`}</span></div>
    {report.total !== null ? <p className="text-3xl font-semibold tabular-nums">{report.total}<span className="text-sm font-normal text-slate-500"> / {attempt.profile.totalScore} · 参考总分</span></p> : <p className="text-xs leading-6 text-slate-600">还有 {report.pendingMax} 分待处理，暂不显示整卷总分，待判题不计零分。</p>}
    <div className="grid grid-cols-2 gap-2 text-xs"><div className="rounded-xl bg-white p-3"><p className="text-slate-500">规则／人工确认</p><p className="mt-1 font-semibold">{report.confirmedPoints} / {report.confirmedMax}</p></div><div className="rounded-xl bg-white p-3"><p className="text-slate-500">AI 暂评</p><p className="mt-1 font-semibold">{report.aiPoints} / {report.aiMax}</p></div></div>
    <p className="text-[11px] leading-5 text-slate-500">AI 教师 Agent 不是真人教师，结果用于复习参考，不是官方考试成绩。{attempt.lateSubmission && '本卷为离线／超时迟交参考，按服务器实际接收时间记录。'}</p>
    {row && <div className="border-t border-blue-100 pt-4" data-testid="exam-current-grade"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{row.label === '作文' ? '作文' : `第 ${row.label} 题`}反馈</h3><span className="text-sm font-semibold">{row.points === null ? '待判' : `${row.points} / ${row.maxPoints}`}</span></div><p className="mt-2 text-xs leading-6 text-slate-600">{row.reason || (row.status === 'queued' ? '等待服务器评分任务，关闭页面不取消阅卷' : '评分处理中')}</p>{row.source && <p className="mt-1 text-[11px] text-blue-700">来源：{row.source === 'ai' ? 'AI 参考暂评' : row.source === 'human' ? '授权管理员复核' : '服务器规则'}</p>}
      {row.criteria.map(c => <div key={c.criterionId} className="mt-3 rounded-xl bg-white p-3 text-xs"><div className="flex justify-between gap-2 font-semibold"><span>{c.label}</span><span>{c.points}/{c.maxPoints}</span></div><p className="mt-2 leading-6 text-slate-600">{c.reason}</p>{c.evidence.map((e, i) => <blockquote key={i} className="mt-2 border-l-2 border-blue-200 pl-3 leading-6 text-slate-500">{e.type === 'step' ? `步骤 ${(e.index || 0) + 1} · ` : e.type === 'image' ? '原图转写 · ' : ''}{e.quote}</blockquote>)}</div>)}
      {row.reading && <details className="mt-3 text-xs"><summary className="cursor-pointer text-blue-700">查看模型读取的正式答案</summary><p className="mt-2 whitespace-pre-wrap rounded-xl bg-white p-3 leading-6 text-slate-600">{row.reading.text}</p></details>}
      {reference && <details className="mt-3 text-xs"><summary className="cursor-pointer text-blue-700">审核参考答案与解析</summary><p className="mt-2 whitespace-pre-wrap rounded-xl bg-white p-3 leading-6 text-slate-600">{reference.referenceAnswer}<br />{reference.analysis}</p></details>}
      <details key={current} className="mt-4 text-xs"><summary className="cursor-pointer text-slate-600">{row.appealPending ? '复核申请处理中（当前有效分保留）' : '对读取或评分有疑问？申请复核'}</summary><p className="mt-2 leading-6 text-slate-500">复核由网站授权管理员处理，不保证即时真人响应。原答卷不变，裁分会产生新报告版本。</p>{!row.appealPending && <><textarea aria-label="复核原因" value={reason} onChange={event => setReason(event.target.value)} maxLength={1000} rows={3} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3" placeholder="请说明识别错误或评分依据的问题…" /><button onClick={() => void appeal()} disabled={appealing || reason.trim().length < 5} className="mt-2 rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-40">{appealing ? '提交中…' : '提交复核申请'}</button></>}</details>
    </div>}{error && <p role="alert" className="text-xs text-red-600">{error}</p>}
  </section>
}
