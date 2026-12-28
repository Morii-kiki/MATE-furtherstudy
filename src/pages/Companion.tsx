import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { units, type StudyStep } from '../data/studyUnits'
import { db } from '../db/db'
import { recordUnitMiss } from '../db/studyCenter'
import { todayStr } from '../utils/date'
import { pushToast } from '../store/toastStore'

const tables = {
  chinese:[
    ['故','旧的，原来的','温故而知新。这里指学过的知识。'],
    ['习','温习','学而时习之。这里强调按时温习所学。'],
    ['之','代词','择其善者而从之。指别人的优点。'],
    ['而','连词','人不知而不愠。这里表示转折。'],
    ['愠','生气，恼怒','人不知而不愠。别人不了解我，我也不恼怒。'],
    ['但','只','但闻黄河流水鸣溅溅。译作只听见。'],
    ['交通','交错相通','阡陌交通，鸡犬相闻。这里说田间小路彼此连通。'],
    ['无论','更不必说','乃不知有汉，无论魏晋。不要按今天的意思翻译。']
  ],
  math:[
    ['极限','变量趋近某值时的变化趋势','例：x 趋近 2 时，3x + 1 的极限为 7。'],
    ['左极限','从小于 a 的一侧趋近 a','比较两侧极限时，先限定 x < a，再用对应表达式。'],
    ['右极限','从大于 a 的一侧趋近 a','若左右极限存在但不相等，则该点的双侧极限不存在。'],
    ['等价无穷小','两无穷小之比趋于 1','x → 0 时，sin x 与 x 等价。相加、相减时不能随意替换。'],
    ['连续','极限等于函数值','函数在 a 有定义，且 x → a 时 f(x) → f(a)。'],
    ['可去间断点','极限存在但函数未定义或取值不同','例如 f(x) = sin(x) / x 在 0 处未定义，补充 f(0) = 1 即可连续。'],
    ['导数','差商的极限','f′(x) = lim (f(x+h) − f(x)) / h，其中 h → 0。'],
  ]
}

type ChineseTerm = { word: string; meaning: string; example: string; stepId: string }
type ChineseItem = { step: StudyStep; stage: 'initial' | 'delayed' }
type ChineseAnswer = { pick: number; correct: boolean }

// Map the short glossary to the knowledge point each term supports.
const CHINESE_TERM_STEPS: Record<string, string> = {
  '故': 'word', '但': 'word',
  '习': 'reference', '之': 'reference',
  '而': 'link', '愠': 'link',
  '交通': 'render', '无论': 'render',
}
const chineseTerms: ChineseTerm[] = tables.chinese.map(([word, meaning, example]) => ({
  word, meaning, example, stepId: CHINESE_TERM_STEPS[word] ?? '',
}))
const termsForStep = (stepId: string) => chineseTerms.filter((term) => term.stepId === stepId)
const termHref = (word: string) => '/vocabulary?subject=chinese&term=' + encodeURIComponent(word)
const practiceHref = (stepId?: string) => '/practice?subject=chinese' + (stepId ? '&step=' + encodeURIComponent(stepId) : '')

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

function ChineseLessons() {
  const steps = units.chinese.steps
  const [openId, setOpenId] = useState(steps[0]?.id ?? '')

  return <div className="mx-auto w-full max-w-[1100px] px-[clamp(24px,4vw,65px)] py-[clamp(24px,4vw,65px)]">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 className="text-[clamp(24px,2vw,42px)] font-bold leading-tight text-slate-950">文言文阅读</h2>
        <p className="mt-2 text-sm text-[#506078]">{steps.length} 个知识点</p>
      </div>
      <Link to="/practice?subject=chinese" className="academy-action shrink-0">随机练习 →</Link>
    </div>
    <div className="mt-6 grid gap-3">
      {steps.map((step, index) => {
        const open = openId === step.id
        const related = termsForStep(step.id)
        return <article key={step.id} className={clsx('overflow-hidden rounded-2xl border bg-white transition-colors', open ? 'border-[#9bbbc7] shadow-[var(--shadow-card)]' : 'border-[#d8e3e8] hover:border-[#b8ccd4]')}>
          <button type="button" onClick={() => setOpenId(open ? '' : step.id)} aria-expanded={open} aria-controls={'lesson-' + step.id} className="flex w-full items-center gap-3 px-4 py-4 text-left sm:gap-4 sm:px-6">
            <span className="w-8 shrink-0 font-mono text-sm font-semibold text-[#126B78]">{String(index + 1).padStart(2, '0')}</span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[17px] font-semibold text-slate-950">{step.title}</span>
                <span className="rounded-md bg-[#e3eef2] px-2 py-0.5 text-[11px] font-medium text-[#245476]">{step.kind}</span>
              </span>
              <span className="mt-1 block text-[13px] leading-6 text-[#506078]">{step.goal}</span>
            </span>
            <span aria-hidden="true" className="text-xl leading-none text-[#126B78]">{open ? '−' : '＋'}</span>
          </button>
          {open && <div id={'lesson-' + step.id} className="border-t border-[#edf2f5] px-4 pb-5 pt-4 sm:px-6">
            <div className="grid gap-3 sm:grid-cols-2">
              {step.tip && <div className="rounded-xl bg-[#f2f7f8] px-4 py-3">
                <span className="text-xs font-semibold text-[#126B78]">先理解</span>
                <p className="mt-1 text-sm leading-7 text-[#182c45]">{step.tip}</p>
              </div>}
              {step.example && <div className="rounded-xl bg-[#f2f7f8] px-4 py-3">
                <span className="text-xs font-semibold text-[#126B78]">看例句</span>
                <p className="mt-1 text-sm leading-7 text-[#182c45]">{step.example}</p>
              </div>}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
              <Link to={practiceHref(step.id)} className="academy-action">去练这个知识点 →</Link>
              {related.length > 0 ? <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-[#506078]">相关词条</span>
                {related.map((term) => <Link key={term.word} to={termHref(term.word)} className="inline-flex min-h-8 items-center rounded-full border border-[#cadbe2] bg-white px-3 text-xs font-medium text-[#245476] transition-colors hover:border-[#245476] hover:bg-[#e8f2f5]">{term.word}</Link>)}
              </div> : <Link to="/vocabulary?subject=chinese" className="text-sm text-[#245476] underline-offset-4 hover:underline">查看文言字词 →</Link>}
            </div>
          </div>}
        </article>
      })}
    </div>
  </div>
}

function ChineseVocabulary() {
  const [params] = useSearchParams()
  const focusWord = params.get('term') ?? ''
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const visibleTerms = useMemo(() => {
    const ordered = focusWord
      ? [...chineseTerms].sort((a, b) => a.word === focusWord ? -1 : b.word === focusWord ? 1 : 0)
      : chineseTerms
    return ordered.filter((term) => !needle || [term.word, term.meaning, term.example].some((text) => text.toLowerCase().includes(needle)))
  }, [focusWord, needle])

  return <div className="mx-auto w-full max-w-[1100px] px-[clamp(24px,4vw,65px)] py-[clamp(24px,4vw,65px)]">
    <h2 className="text-[clamp(24px,2vw,42px)] font-bold leading-tight text-slate-950">文言字词</h2>
    <label className="mt-6 flex items-center gap-2 rounded-xl border border-[#d8e3e8] bg-white px-4 py-3 focus-within:border-[#245476] focus-within:ring-4 focus-within:ring-[#245476]/10">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#506078]" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索字词、释义或例句" aria-label="搜索文言字词" autoComplete="off" className="min-w-0 flex-1 bg-transparent text-sm text-[#182c45] outline-none placeholder:text-[#8a9aa8]" />
    </label>
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#506078]">
      <span>{needle ? '找到 ' + visibleTerms.length + ' 个词条' : '共 ' + visibleTerms.length + ' 个词条'}</span>
      {needle && <button type="button" onClick={() => setQuery('')} className="text-[#245476] underline-offset-4 hover:underline">清空搜索</button>}
    </div>
    {visibleTerms.length === 0 ? <div className="mt-5 rounded-2xl border border-dashed border-[#cadbe2] bg-white px-5 py-10 text-center">
      <p className="text-sm text-[#506078]">没有找到匹配的字词，试试搜索释义或例句。</p>
      <button type="button" onClick={() => setQuery('')} className="mt-3 text-sm text-[#245476] underline-offset-4 hover:underline">清空搜索</button>
    </div> : <div className="mt-5 overflow-hidden rounded-2xl border border-[#d8e3e8] bg-white shadow-[var(--shadow-card)]">
      {visibleTerms.map((term, index) => {
        const focused = term.word === focusWord
        return <article key={term.word} className={clsx('px-4 py-4 sm:px-6', index > 0 && 'border-t border-[#edf2f5]', focused && 'bg-[#eef6f7]')}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className="shrink-0 text-[22px] font-semibold leading-none text-[#245476]">{term.word}</h3>
              {focused && <span className="rounded-full bg-[#d8ebee] px-2 py-0.5 text-[11px] text-[#126B78]">当前词条</span>}
              <p className="min-w-0 text-sm leading-6 text-[#182c45]">{term.meaning}</p>
            </div>
            <Link to={practiceHref(term.stepId)} className="shrink-0 text-xs font-medium text-[#245476] underline-offset-4 hover:underline">去练一练 →</Link>
          </div>
          <p className="mt-2 text-sm leading-7 text-[#506078]">{term.example}</p>
        </article>
      })}
    </div>}
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
      <Link to="/practice?subject=chinese" className="academy-action">随机练习 →</Link>
      <Link to="/lessons?subject=chinese" className="text-sm text-[#506078] underline-offset-4 hover:text-[#245476] hover:underline">← 返回讲课</Link>
    </div>
  </div>
}

function ChinesePractice() {
  const [params] = useSearchParams()
  const focusStep = params.get('step') ?? undefined
  const [items, setItems] = useState<ChineseItem[]>(() => createChineseItems(focusStep))
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<number, ChineseAnswer>>({})
  const [pick, setPick] = useState(-1)
  const [busy, setBusy] = useState(false)
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const sessionSaved = useRef(false)
  const lastFocus = useRef(focusStep)

  useEffect(() => {
    if (lastFocus.current === focusStep) return
    lastFocus.current = focusStep
    sessionSaved.current = false
    setItems(createChineseItems(focusStep))
    setIndex(0)
    setAnswers({})
    setPick(-1)
    setBusy(false)
    setStartedAt(Date.now())
  }, [focusStep])

  const nextIndex = useMemo(() => {
    for (let offset = 1; offset < items.length; offset++) {
      const candidate = (index + offset) % items.length
      if (!answers[candidate]) return candidate
    }
    return -1
  }, [answers, index, items.length])

  const item = items[index] ?? items[0]
  if (!item) return <div className="mx-auto w-full max-w-[1100px] px-[clamp(24px,4vw,65px)] py-10 text-sm text-[#506078]">暂无可练习的语文题目。</div>

  const { step, stage } = item
  const question = step[stage]
  const answer = answers[index] as ChineseAnswer | undefined
  const answerCount = Object.keys(answers).length
  const score = Object.values(answers).filter((value) => value.correct).length
  const wrongCount = answerCount - score
  const allDone = answerCount === items.length
  const related = termsForStep(step.id)

  const switchTo = (next: number) => {
    if (busy || next === index) return
    setIndex(next)
    setPick(-1)
  }

  const reset = () => {
    sessionSaved.current = false
    setItems(createChineseItems(focusStep))
    setIndex(0)
    setAnswers({})
    setPick(-1)
    setBusy(false)
    setStartedAt(Date.now())
  }

  const submit = async () => {
    if (busy || answer || pick < 0) return
    setBusy(true)
    const correct = pick === question.correct
    const willFinish = answerCount + 1 === items.length
    try {
      await db.transaction('rw', db.sessions, db.wrongQuestions, async () => {
        if (!correct) await recordUnitMiss(units.chinese, step.id, stage, question, pick)
        if (willFinish && !sessionSaved.current) {
          await db.sessions.add({ category: 'practice', subject: 'chinese', date: todayStr(), minutes: Math.max(1, Math.round((Date.now() - startedAt) / 60000)), createdAt: Date.now() })
        }
      })
      if (willFinish) sessionSaved.current = true
      setAnswers((previous) => ({ ...previous, [index]: { pick, correct } }))
    } catch {
      pushToast({ icon: '!', title: '保存失败，请重试' })
    } finally {
      setBusy(false)
    }
  }

  const optionStyle = (optionIndex: number): CSSProperties | undefined => {
    if (!answer) return undefined
    if (optionIndex === question.correct) return { borderColor: '#62bb9f', backgroundColor: '#edfaf6', color: '#116454' }
    if (optionIndex === answer.pick) return { borderColor: '#e4ac70', backgroundColor: '#fff6eb', color: '#934713' }
    return undefined
  }

  return <div className="mx-auto w-full max-w-[1100px] px-[clamp(24px,4vw,65px)] py-[clamp(24px,4vw,65px)]">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <h2 className="text-[clamp(24px,2vw,42px)] font-bold leading-tight text-slate-950">随机练习</h2>
      <Link to="/lessons?subject=chinese" className="shrink-0 rounded-lg border border-[#d8e3e8] bg-white px-4 py-2 text-sm text-[#245476] transition-colors hover:bg-[#e8f2f5]">← 返回讲课</Link>
    </div>

    {allDone && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b6dfd5] bg-[#edf8f5] px-5 py-4">
      <div>
        <p className="text-sm font-semibold text-[#116454]">本轮练习已完成</p>
        <p className="mt-0.5 text-xs leading-5 text-[#3d6b61]">答对 {score} / {items.length} 题{wrongCount > 0 ? '，' + wrongCount + ' 题已记录到语文错题本' : '，全部答对'}。</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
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
          {question.options.map((option, optionIndex) => <button key={optionIndex} type="button" disabled={busy || !!answer} aria-pressed={(answer ? answer.pick : pick) === optionIndex} style={optionStyle(optionIndex)} onClick={() => { if (!answer) setPick(optionIndex) }}>{'ABCD'[optionIndex]}　{option}</button>)}
        </div>
        {answer && <div role="status" className={clsx('mt-2 rounded-xl border px-4 py-3 text-sm leading-7', answer.correct ? 'border-[#9ad6c6] bg-[#edfaf6] text-[#116454]' : 'border-[#e4c08f] bg-[#fff6eb] text-[#934713]')}>
          <p className="font-semibold">{answer.correct ? '回答正确' : '答错了，已记录到语文错题本'}　正确答案 {'ABCD'[question.correct]}</p>
          <p className="mt-1">{question.why}</p>
        </div>}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {!answer && <button type="button" className="academy-action disabled:cursor-not-allowed disabled:opacity-50" disabled={busy || pick < 0} onClick={submit}>{busy ? '保存中…' : '提交答案'}</button>}
          {answer && nextIndex >= 0 && <button type="button" className="academy-action" onClick={() => switchTo(nextIndex)}>下一题 →</button>}
          {answer && allDone && <span className="text-sm text-[#506078]">本轮题目已全部完成，可在题目切换中回看。</span>}
        </div>
      </section>

      <aside className="rounded-2xl border border-[#d8e3e8] bg-white p-4 shadow-[var(--shadow-card)] lg:sticky lg:top-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-950">题目切换</h3>
          <span className="text-xs text-[#506078]">已答 {answerCount} / {items.length}</span>
        </div>
        <div className="mt-3 grid gap-2">
          {items.map((entry, itemIndex) => {
            const state = answers[itemIndex] as ChineseAnswer | undefined
            const active = itemIndex === index
            return <button key={entry.step.id} type="button" disabled={busy} aria-current={active ? 'step' : undefined} onClick={() => switchTo(itemIndex)} className={clsx('flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed', active ? 'border-[#245476] bg-[#e3eef2]' : state ? (state.correct ? 'border-[#b6dfd5] bg-[#f1faf7]' : 'border-[#f0d5b5] bg-[#fff8ef]') : 'border-transparent hover:bg-[#f2f7f8]')}>
              <span className={clsx('grid h-6 w-6 shrink-0 place-items-center rounded-md text-[11px] font-semibold', active ? 'bg-[#245476] text-white' : state ? (state.correct ? 'bg-[#dff2ec] text-[#116454]' : 'bg-[#f7e4cc] text-[#934713]') : 'bg-[#eef2f5] text-[#506078]')}>{itemIndex + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium text-[#182c45]">{entry.step.title}</span>
                <span className="block text-[10px] text-[#6b7c8d]">{state ? (state.correct ? '已答对' : '答错 · 待复习') : '未作答'}</span>
              </span>
            </button>
          })}
        </div>
        <div className="mt-4 grid gap-2">
          <Link to={related.length ? termHref(related[0].word) : '/vocabulary?subject=chinese'} className="rounded-lg border border-[#cadbe2] px-3 py-2 text-center text-xs text-[#245476] transition-colors hover:bg-[#e8f2f5]">查看相关词条 →</Link>
        </div>
      </aside>
    </div>
  </div>
}

export default function Companion({ subject, section }: { subject: 'chinese' | 'math'; section: string }) {
  if (subject === 'chinese') {
    if (section === 'lessons') return <ChineseLessons />
    if (section === 'practice') return <ChinesePractice />
    if (section === 'vocabulary') return <ChineseVocabulary />
  }

  return <div className="academy-list">
    {section === 'exam' ? <div className="space-y-6">
      <h2>语文历年真题</h2><p>当前题库还没有语文原卷。</p>
      <Link className="academy-action" to="/practice?subject=chinese">练习文言文 →</Link>
    </div> : <>
      <h2 className="mb-6">{subject === 'math' ? '术语与公式' : '文言文阅读'}</h2>
      {(subject === 'math' ? tables.math : []).map(([term, meaning, example], i) =>
        <details key={term} open={i === 0}><summary><b>{term}</b>{meaning}</summary><p>{example}</p></details>)}
      <Link className="academy-action mt-8" to={'/practice?subject=' + subject}>随机练习 →</Link>
    </>}
  </div>
}
