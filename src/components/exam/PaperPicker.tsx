import { useEffect, useRef, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { isUiMotionReduced } from '../../utils/uiMotion'

export type PaperSummary =
  | { kind: 'new' }
  | { kind: 'doing'; answered: number; total: number; remaining: number | null }
  | { kind: 'submitted' }
  | { kind: 'scored'; result: { score: number; total: number; date: string }; unit?: '题' }

export const formatTime = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60].map(part => String(part).padStart(2, '0')).join(':')
const timeLabel = ({ remaining }: Extract<PaperSummary, { kind: 'doing' }>) =>
  remaining === null ? '练习 · 不计时' : '剩余 ' + formatTime(remaining)

function Progress({ answered, total }: { answered: number; total: number }) {
  return <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100">
    <span className="block h-full rounded-full bg-blue-500" style={{ width: (total ? Math.round(answered / total * 100) : 0) + '%' }} />
  </div>
}

function YearCard({ id, year, status, selected, missing, onSelect }: {
  id: string; year: number; status: PaperSummary; selected: boolean; missing?: boolean; onSelect: () => void
}) {
  const badge = status.kind === 'doing' ? { label: '进行中', tone: 'bg-blue-50 text-blue-700' }
    : status.kind === 'submitted' ? { label: '已交卷 · 待核分', tone: 'bg-amber-50 text-amber-700' }
    : status.kind === 'scored' ? { label: `已核分 ${status.result.score} / ${status.result.total}${status.unit ? ' ' + status.unit : ''}`, tone: 'bg-emerald-50 text-emerald-700' }
    : { label: '未开始', tone: 'bg-slate-100 text-slate-500' }
  return <button type="button" aria-pressed={selected} data-testid={`exam-paper-${id}`} onClick={onSelect} className={`rounded-2xl border bg-white p-5 text-left ${selected ? 'border-blue-300 ring-2 ring-blue-100' : 'border-slate-200 hover:border-blue-200'}`}>
    <div className="flex items-start justify-between gap-2">
      <div className="text-3xl font-semibold">{year}</div>
      <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold leading-none ${badge.tone}`}><i aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />{badge.label}</span>
    </div>
    {status.kind === 'doing' && <div className="mt-3 border-t border-dashed border-slate-200 pt-2.5 text-xs text-slate-500">
      <div>已答 {status.answered} / {status.total} 题 · {timeLabel(status)}</div>
      <Progress {...status} />
      {missing && <div className="mt-2 text-[11px] text-rose-600">原卷 PDF 未挂载，仍可继续作答</div>}
    </div>}
    {status.kind === 'submitted' && <div className="mt-3 border-t border-dashed border-slate-200 pt-2.5 text-xs text-slate-500">答案已锁定 · 等待自主核分{missing && <span className="text-rose-600"> · 解析 PDF 未挂载</span>}</div>}
    {status.kind === 'scored' && <div className="mt-3 border-t border-dashed border-slate-200 pt-2.5 text-xs text-slate-500">{status.result.date} 记录成绩{missing && <span className="text-rose-600"> · 解析 PDF 未挂载</span>}</div>}
    {status.kind === 'new' && missing && <div className="mt-3 border-t border-dashed border-slate-200 pt-2.5 text-xs text-rose-600">原卷未挂载，补齐后才能开始计时</div>}
  </button>
}

function ChoiceStatus({ status }: { status: PaperSummary }) {
  if (status.kind === 'doing') return <div className="mt-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-3 text-xs text-blue-800">
    <div className="flex items-center justify-between">
      <span className="font-semibold">进行中</span><span className="tabular-nums">{timeLabel(status)}</span>
    </div>
    <div className="mt-1.5">已答 {status.answered} / {status.total} 题</div>
    <Progress {...status} />
  </div>
  if (status.kind === 'submitted') return <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
    <span className="font-semibold">已交卷 · 待核分</span>
    <p className="mt-1.5">答案已锁定，可对照解析自主核分。</p>
  </div>
  if (status.kind === 'scored') return <div className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-800">
    <div className="flex items-center justify-between"><span className="font-semibold">已核分</span><span>{status.result.date}</span></div>
    <div className="mt-1 text-2xl font-semibold text-emerald-900">{status.result.score}<span className="ml-1 text-xs font-normal text-emerald-700">/ {status.result.total}{status.unit && ' ' + status.unit}</span></div>
  </div>
  return null
}

export default function PaperPicker<P extends { year: number; durationMinutes: number; totalScore: number }>({
  papers, selectedPaper, label, countLabel, warn, identify, statusOf, isMissing, onSelect, children,
}: {
  papers: P[]; selectedPaper: P; label: string; countLabel: string; warn?: boolean
  identify: (paper: P) => string; statusOf: (paper: P) => PaperSummary; isMissing?: (paper: P) => boolean
  onSelect: (paper: P) => void; children: ReactNode
}) {
  const choiceCardRef = useRef<HTMLDivElement>(null)
  const choiceMotion = useRef<{ animations: Animation[]; pending?: () => void }>({ animations: [] })
  useEffect(() => () => {
    const motion = choiceMotion.current
    motion.animations.forEach(animation => animation.cancel())
    motion.animations = []
    motion.pending = undefined
  }, [])
  const cancelChoiceMotion = (commitPending = false) => {
    const motion = choiceMotion.current
    const pending = motion.pending
    motion.pending = undefined
    motion.animations.forEach(animation => animation.cancel())
    motion.animations = []
    if (choiceCardRef.current?.parentElement) choiceCardRef.current.parentElement.style.overflowX = ''
    if (pending && commitPending) flushSync(pending)
  }
  const choosePaper = (paper: P) => {
    const commit = () => onSelect(paper)
    const card = choiceCardRef.current
    if (paper.year === selectedPaper.year) { cancelChoiceMotion(); commit(); return }
    cancelChoiceMotion(true)
    if (!card || typeof card.animate !== 'function' || isUiMotionReduced() || document.hidden) { commit(); return }
    const host = card.parentElement
    if (host) host.style.overflowX = 'clip'
    // 与页面转场同款：离开 190ms；再从右侧 60px / 缩放 .925 / 透明度 .16 进入 380ms（UI 规范第 6 页）。
    const out = card.animate([
      { opacity: 1, transform: 'translateX(0) scale(1)' },
      { opacity: 0, transform: 'translateX(-28.8px) scale(.975)' },
    ], { duration: 190, easing: 'ease-in-out', fill: 'forwards' })
    choiceMotion.current = { animations: [out], pending: commit }
    out.finished.then(() => {
      if (choiceMotion.current.animations[0] !== out) return
      out.cancel()
      choiceMotion.current.pending = undefined
      flushSync(commit)
      const enter = card.animate([
        { opacity: .16, transform: 'translateX(60px) scale(.925)' },
        { opacity: 1, transform: 'translateX(0) scale(1)' },
      ], { duration: 380, easing: 'cubic-bezier(.2,.76,.24,1)' })
      choiceMotion.current = { animations: [enter] }
      enter.finished.then(() => {
        if (choiceMotion.current.animations[0] !== enter) return
        choiceMotion.current = { animations: [] }
        if (host) host.style.overflowX = ''
      }, () => {})
    }, () => {})
  }

  return <div className="mt-7 grid gap-7 lg:grid-cols-[minmax(0,1fr)_300px]">
    <section>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">选择一套原卷</h2>
        <span className={warn ? 'text-xs text-amber-600' : 'text-xs text-slate-500'}>{countLabel}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {papers.map(paper => <YearCard key={identify(paper)} id={identify(paper)} year={paper.year}
          selected={paper.year === selectedPaper.year} status={statusOf(paper)} missing={isMissing?.(paper)}
          onSelect={() => choosePaper(paper)} />)}
      </div>
    </section>
    <aside>
      <div ref={choiceCardRef} className="sticky top-6 rounded-2xl border border-slate-200 bg-white p-6">
        <p className="text-xs font-semibold text-blue-600">当前选择</p>
        <p className="mt-4 text-5xl font-semibold">{selectedPaper.year}</p>
        <h2 className="mt-3 font-semibold">浙江专升本 · {label}</h2>
        <p className="mt-5 text-sm leading-7 text-slate-500">{selectedPaper.durationMinutes} 分钟 · {selectedPaper.totalScore} 分<br />自动保存 · 题号导航 · 电子作答</p>
        <ChoiceStatus status={statusOf(selectedPaper)} />
        {children}
      </div>
    </aside>
  </div>
}
