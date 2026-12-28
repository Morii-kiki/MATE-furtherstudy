import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { units, type StudyStep } from '../data/studyUnits'
import { db } from '../db/db'
import { recordUnitMiss } from '../db/studyCenter'
import { todayStr } from '../utils/date'
import { pushToast } from '../store/toastStore'
import { Button, Dialog } from '../components/ui'
import './companion.css'

const MATH_TABLES: [string, string, string][] = [
  ['极限', '变量趋近某值时的变化趋势', '例：x 趋近 2 时，3x + 1 的极限为 7。'],
  ['左极限', '从小于 a 的一侧趋近 a', '比较两侧极限时，先限定 x < a，再用对应表达式。'],
  ['右极限', '从大于 a 的一侧趋近 a', '若左右极限存在但不相等，则该点的双侧极限不存在。'],
  ['等价无穷小', '两无穷小之比趋于 1', 'x → 0 时，sin x 与 x 等价。相加、相减时不能随意替换。'],
  ['连续', '极限等于函数值', '函数在 a 有定义，且 x → a 时 f(x) → f(a)。'],
  ['可去间断点', '极限存在但函数未定义或取值不同', '例如 f(x) = sin(x) / x 在 0 处未定义，补充 f(0) = 1 即可连续。'],
  ['导数', '差商的极限', 'f′(x) = lim (f(x+h) − f(x)) / h，其中 h → 0。'],
]

type ChineseItem = { step: StudyStep; stage: 'initial' | 'delayed' }
type ChineseAnswer = { pick: number; correct: boolean }

function shuffle<T>(list: T[]): T[] {
  const next = [...list]
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const temp = next[i]
    next[i] = next[j]
    next[j] = temp
  }
  return next
}

function createChineseItems(focusStepId?: string): ChineseItem[] {
  const steps = units.chinese.steps
  const focused = steps.find((step) => step.id === focusStepId)
  const ordered = focused ? [focused, ...shuffle(steps.filter((step) => step.id !== focused.id))] : shuffle(steps)
  return ordered.map((step) => {
    const stage: ChineseItem['stage'] = step.id === focused?.id ? 'initial' : Math.random() < 0.5 ? 'delayed' : 'initial'
    return { step, stage }
  })
}

function nextUnanswered(answers: Record<number, ChineseAnswer>, current: number, total: number) {
  for (let offset = 1; offset < total; offset++) {
    const candidate = (current + offset) % total
    if (!answers[candidate]) return candidate
  }
  return -1
}

function ChinesePractice() {
  const [params] = useSearchParams()
  const focusStep = params.get('step') ?? undefined
  const [items, setItems] = useState<ChineseItem[]>(() => createChineseItems(focusStep))
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<number, ChineseAnswer>>({})
  const [busy, setBusy] = useState(false)
  const [finished, setFinished] = useState(false)
  const [showResults, setShowResults] = useState(false)
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const lastFocus = useRef(focusStep)
  const finalizing = useRef(false)

  useEffect(() => {
    if (lastFocus.current === focusStep) return
    lastFocus.current = focusStep
    setItems(createChineseItems(focusStep))
    setIndex(0)
    setAnswers({})
    setBusy(false)
    setFinished(false)
    setShowResults(false)
    setStartedAt(Date.now())
  }, [focusStep])

  const item = items[index] ?? items[0]
  if (!item) return <div className="mx-auto w-full max-w-[1100px] px-[clamp(24px,4vw,65px)] py-10 text-sm text-[#506078]">暂无可练习的语文题目。</div>

  const { step, stage } = item
  const question = step[stage]
  const answer = answers[index] as ChineseAnswer | undefined
  const answeredCount = Object.keys(answers).length
  const score = items.reduce((count, _, itemIndex) => count + (answers[itemIndex]?.correct ? 1 : 0), 0)
  const wrongCount = items.length - score

  const finalize = async (finalAnswers: Record<number, ChineseAnswer>) => {
    if (busy || finished || finalizing.current) return
    finalizing.current = true
    setBusy(true)
    try {
      await db.transaction('rw', db.sessions, db.wrongQuestions, async () => {
        for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
          const selected = finalAnswers[itemIndex]
          if (!selected || selected.correct) continue
          const entry = items[itemIndex]
          await recordUnitMiss(units.chinese, entry.step.id, entry.stage, entry.step[entry.stage], selected.pick)
        }
        await db.sessions.add({ category: 'practice', subject: 'chinese', date: todayStr(), minutes: Math.max(1, Math.round((Date.now() - startedAt) / 60000)), createdAt: Date.now() })
      })
      setAnswers(finalAnswers)
      setFinished(true)
      setShowResults(true)
    } catch {
      pushToast({ icon: '!', title: '保存失败，请重试' })
    } finally {
      finalizing.current = false
      setBusy(false)
    }
  }

  const choose = async (optionIndex: number) => {
    if (busy || finished || finalizing.current) return
    if (answer?.pick === optionIndex) return
    const nextAnswer = { pick: optionIndex, correct: optionIndex === question.correct }
    const updated = { ...answers, [index]: nextAnswer }
    const next = nextUnanswered(updated, index, items.length)
    if (next === -1) {
      await finalize(updated)
      return
    }
    setAnswers(updated)
    setIndex(next)
  }

  const switchTo = (next: number) => {
    if (busy || next === index) return
    setIndex(next)
  }

  const reset = () => {
    setItems(createChineseItems(focusStep))
    setIndex(0)
    setAnswers({})
    setBusy(false)
    setFinished(false)
    setShowResults(false)
    setStartedAt(Date.now())
  }

  return <div className="mx-auto w-full max-w-[1100px] px-[clamp(24px,4vw,65px)] py-[clamp(24px,4vw,65px)]">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <h2 className="text-[clamp(24px,2vw,42px)] font-bold leading-tight text-slate-950">随机练习</h2>
      <Link to="/lessons?subject=chinese" className="shrink-0 rounded-lg border border-[#d8e3e8] bg-white px-4 py-2 text-sm text-[#245476] transition-colors hover:bg-[#e8f2f5]">← 返回讲课</Link>
    </div>

    {finished && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b6dfd5] bg-[#edf8f5] px-5 py-4">
      <div>
        <p className="text-sm font-semibold text-[#116454]">本轮练习已完成</p>
        <p className="mt-0.5 text-xs leading-5 text-[#3d6b61]">答对 {score} / {items.length} 题{wrongCount > 0 ? '，' + wrongCount + ' 题已记录到语文错题本' : '，全部答对'}。</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setShowResults(true)}>查看答案解析</Button>
        {wrongCount > 0 && <Link to="/wrongbook?subject=chinese" className="rounded-lg border border-[#9ad6c6] bg-white px-4 py-2 text-sm text-[#116454] transition-colors hover:bg-[#f3fbf8]">去语文错题本 →</Link>}
        <button type="button" className="academy-action" onClick={reset}>再练一轮 →</button>
      </div>
    </div>}

    <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
      <section className="rounded-2xl border border-[#d8e3e8] bg-white p-5 shadow-[var(--shadow-card)] sm:p-7">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md bg-[#e3eef2] px-2 py-0.5 font-semibold text-[#245476]">{step.kind}</span>
          <span className="text-[#506078]">{step.title}</span>
          <span className="text-[#506078]">· 第 {index + 1} / {items.length} 题</span>
        </div>
        <h3 className="mt-4 text-[clamp(20px,1.65vw,28px)] font-bold leading-snug text-slate-950">{question.prompt}</h3>
        <div className="academy-options" role="group" aria-label="答案选项">
          {question.options.map((option, optionIndex) => <button key={optionIndex} type="button" disabled={busy || finished} aria-pressed={(answer?.pick ?? -1) === optionIndex} onClick={() => void choose(optionIndex)}>{'ABCD'[optionIndex]}　{option}</button>)}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <button type="button" disabled={index === 0 || busy} onClick={() => switchTo(index - 1)} className="rounded-lg border border-[#d8e3e8] bg-white px-4 py-2 text-sm text-[#245476] transition-colors hover:bg-[#e8f2f5] disabled:cursor-not-allowed disabled:opacity-40">← 返回上一题</button>
          <span className="text-xs leading-5 text-[#506078]">{busy ? '正在保存本轮结果…' : finished ? '本轮已完成，可查看答案与解析。' : '选择答案后自动进入下一题，全部完成后查看答案与解析。'}</span>
        </div>
      </section>

      <aside className="rounded-2xl border border-[#d8e3e8] bg-white p-4 shadow-[var(--shadow-card)] lg:sticky lg:top-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-950">题目切换</h3>
          <span className="text-xs text-[#506078]">已答 {answeredCount} / {items.length}</span>
        </div>
        <div className="mt-3 grid gap-2">
          {items.map((entry, itemIndex) => {
            const state = answers[itemIndex] as ChineseAnswer | undefined
            const active = itemIndex === index
            return <button key={entry.step.id} type="button" disabled={busy} aria-current={active ? 'step' : undefined} onClick={() => switchTo(itemIndex)} className={clsx('flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed', active ? 'border-[#245476] bg-[#e3eef2]' : state ? 'border-[#d8e3e8] bg-[#f7fafb]' : 'border-transparent hover:bg-[#f2f7f8]')}>
              <span className={clsx('grid h-6 w-6 shrink-0 place-items-center rounded-md text-[11px] font-semibold', active ? 'bg-[#245476] text-white' : state ? 'bg-[#e3eef2] text-[#245476]' : 'bg-[#eef2f5] text-[#506078]')}>{itemIndex + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium text-[#182c45]">{entry.step.title}</span>
                <span className="block text-[10px] text-[#6b7c8d]">{state ? '已作答' : '未作答'}</span>
              </span>
            </button>
          })}
        </div>
      </aside>
    </div>

    {finished && showResults && <Dialog
      title="练习结果"
      description={`答对 ${score} / ${items.length} 题${wrongCount > 0 ? '，' + wrongCount + ' 题已记录到语文错题本' : '，全部答对'}。`}
      onClose={() => setShowResults(false)}
      footer={<>
        {wrongCount > 0 && <Link to="/wrongbook?subject=chinese" className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">去语文错题本</Link>}
        <Button variant="secondary" onClick={() => setShowResults(false)}>关闭</Button>
        <Button onClick={reset}>再练一轮</Button>
      </>}
    >
      <div className="chinese-practice-results grid gap-3">
        {items.map((entry, itemIndex) => {
          const selected = answers[itemIndex] as ChineseAnswer | undefined
          const entryQuestion = entry.step[entry.stage]
          return <article key={entry.step.id} className="rounded-xl border border-[#d8e3e8] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#245476]">第 {itemIndex + 1} 题 · {entry.step.title}</span>
              <span className={clsx('rounded-full px-2 py-0.5 text-[11px] font-semibold', selected?.correct ? 'bg-[#e6f6f1] text-[#116454]' : 'bg-[#fff2e3] text-[#934713]')}>{selected?.correct ? '答对' : '答错'}</span>
            </div>
            <p className="mt-2 text-sm font-semibold leading-6 text-slate-950">{entryQuestion.prompt}</p>
            <div className="mt-3 grid gap-1 text-sm leading-6 text-[#182c45]">
              <p><span className="text-[#506078]">你的答案：</span>{selected ? `${'ABCD'[selected.pick]}. ${entryQuestion.options[selected.pick]}` : '未作答'}</p>
              <p><span className="text-[#506078]">正确答案：</span>{'ABCD'[entryQuestion.correct]}. {entryQuestion.options[entryQuestion.correct]}</p>
            </div>
            <p className="mt-2 rounded-lg bg-[#f2f7f8] px-3 py-2 text-sm leading-6 text-[#182c45]"><span className="font-medium text-[#245476]">解析：</span>{entryQuestion.why}</p>
          </article>
        })}
      </div>
    </Dialog>}
  </div>
}

export default function Companion({ subject, section }: { subject: 'chinese' | 'math'; section: string }) {
  if (subject === 'chinese') {
    if (section === 'practice') return <ChinesePractice />
    if (section === 'exam') return <div className="academy-list">
      <div className="space-y-6">
        <h2>语文历年真题</h2>
        <p>当前题库还没有语文原卷。</p>
        <Link className="academy-action" to="/practice?subject=chinese">练习文言文 →</Link>
      </div>
    </div>
    return <Navigate to="/study?subject=chinese" replace />
  }

  return <div className="academy-list">
    <h2 className="mb-6">术语与公式</h2>
    {MATH_TABLES.map(([term, meaning, example], index) =>
      <details key={term} open={index === 0}><summary><b>{term}</b>{meaning}</summary><p>{example}</p></details>)}
    <Link className="academy-action mt-8" to="/practice?subject=math">随机练习 →</Link>
  </div>
}
