import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { db } from '../db/db'
import type { Question } from '../db/types'
import { VOCABULARY_SCOPES, VOCAB_SUFFIX_GROUPS, vocabInScope, vocabList, vocabScopes, vocabSuffixKey, vocabSuffixLabel, type VocabItem, type VocabularyScope } from '../data/vocabulary'
import { shuffle } from '../data/questions'
import { XP } from '../utils/xp'
import { useAppStore } from '../store/appStore'
import { recordWrongAnswer } from '../utils/wrongbook'
import { pronounce, stopPronunciation } from '../utils/pronounce'
import { unlockAchievement } from '../utils/achievements'
import { syncQuiet } from '../utils/sync'
import { Button, Page } from '../components/ui'
import { todayStr } from '../utils/date'
import DictationModePicker from '../components/DictationModePicker'
import DictationModeIcon from '../components/DictationModeIcon'
import { DICTATION_COUNTS, DICTATION_MODES, type DictationMode } from '../data/dictationModes'

const SCOPE_OPTIONS = VOCABULARY_SCOPES
const normalize = (value: string) => value.trim().toLowerCase().replace(/[\s'-]+/g, '')

// 听写发音走有道真人音源，合成音仅作兜底（见 utils/pronounce.ts）。
const speak = (text: string) => {
  pronounce(text)
}

function AudioButton({ word, compact = false }: { word: string; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => speak(word)}
      aria-label={`朗读 ${word}`}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-full border border-blue-200 bg-blue-50 font-medium text-blue-700 transition hover:border-blue-300 hover:bg-blue-100',
        compact ? 'h-8 w-8' : 'h-11 px-5 text-sm',
      )}
    >
      <DictationModeIcon mode="listen" />
      {!compact && <span>再听一遍</span>}
    </button>
  )
}

export default function Dictation() {
  const [searchParams] = useSearchParams()
  const requestedScope = searchParams.get('scope')
  const requestedMode = searchParams.get('mode')
  const requestedSuffix = searchParams.get('suffix')
  const requestedCount = Number(searchParams.get('count'))
  const autoStart = searchParams.get('auto') === '1'
  const suffix = requestedSuffix && (requestedSuffix === 'all' || VOCAB_SUFFIX_GROUPS.some((group) => group.key === requestedSuffix)) ? requestedSuffix : 'all'
  const autoStarted = useRef(false)
  const [mode, setMode] = useState<DictationMode>(() => DICTATION_MODES.find((option) => option.value === requestedMode)?.value || 'cn2en')
  const [scope, setScope] = useState<VocabularyScope>(() => VOCABULARY_SCOPES.find((option) => option.value === requestedScope)?.value || 'cet4')
  const [count, setCount] = useState<number>(() => Number.isFinite(requestedCount) && requestedCount > 0 ? Math.min(Math.floor(requestedCount), 100) : 10)
  const [phase, setPhase] = useState<'setup' | 'doing' | 'result'>('setup')
  const [items, setItems] = useState<VocabItem[]>([])
  const [input, setInput] = useState('')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [results, setResults] = useState<Record<string, { correct?: boolean; input: string }>>({})
  const [current, setCurrent] = useState(0)
  const [xpGained, setXpGained] = useState(0)
  const [finishing, setFinishing] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const addXp = useAppStore((state) => state.addXp)

  const modeMeta = DICTATION_MODES.find((option) => option.value === mode) ?? DICTATION_MODES[0]
  const scopeMeta = SCOPE_OPTIONS.find((option) => option.value === scope) ?? SCOPE_OPTIONS[0]
  const pool = useMemo(
    () => vocabList.filter((item) => vocabInScope(item, scope) && (suffix === 'all' || vocabSuffixKey(item.word) === suffix)),
    [scope, suffix],
  )

  const item = items[current]
  const answered = item ? results[item.word] : undefined
  const answeredCount = items.filter((word) => results[word.word]?.correct !== undefined).length
  const correctCount = items.filter((word) => results[word.word]?.correct === true).length
  const wrongCount = items.filter((word) => results[word.word]?.correct === false).length

  useEffect(() => {
    setScope(VOCABULARY_SCOPES.find((option) => option.value === requestedScope)?.value || 'cet4')
  }, [requestedScope])

  useEffect(() => {
    const next = DICTATION_MODES.find((option) => option.value === requestedMode)
    if (next) setMode(next.value)
  }, [requestedMode])

  useEffect(() => {
    if (phase !== 'doing' || !item) return
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 80)
    if (mode === 'listen' && !answered) speak(item.word)
    return () => clearTimeout(focusTimer)
  }, [phase, current, mode, item, answered])

  useEffect(() => () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    stopPronunciation()
  }, [])

  const start = (list: VocabItem[]) => {
    setItems(list)
    setResults({})
    setDrafts({})
    setCurrent(0)
    setInput('')
    setXpGained(0)
    setPhase('doing')
  }

  useEffect(() => {
    if (!autoStart || autoStarted.current || phase !== 'setup') return
    autoStarted.current = true
    if (pool.length) start(shuffle(pool).slice(0, count))
  }, [autoStart, count, phase, pool])

  const saveDraft = (value: string) => {
    setInput(value)
    if (!item) return
    setDrafts((previous) => ({ ...previous, [item.word]: value }))
  }

  const queueAdvance = () => {
    if (current >= items.length - 1) return
    advanceTimer.current = setTimeout(() => {
      const next = current + 1
      setCurrent(next)
      setInput(drafts[items[next]?.word] || '')
    }, 650)
  }

  const submit = () => {
    if (!item || answered || !input.trim()) return
    const correct = mode !== 'en2cn' && normalize(input) === normalize(item.word)
    setResults((previous) => ({ ...previous, [item.word]: { correct, input: input.trim() } }))
    if (correct) queueAdvance()
  }

  const revealForSelfReview = () => {
    if (!item || answered || !input.trim()) return
    setResults((previous) => ({ ...previous, [item.word]: { correct: undefined, input: input.trim() } }))
  }

  const selfJudge = (correct: boolean) => {
    if (!item || !answered || answered.correct !== undefined) return
    setResults((previous) => ({ ...previous, [item.word]: { ...answered, correct } }))
    if (correct) queueAdvance()
  }

  const goTo = (index: number) => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    advanceTimer.current = null
    const next = Math.max(0, Math.min(items.length - 1, index))
    setCurrent(next)
    setInput(results[items[next]?.word]?.input || drafts[items[next]?.word] || '')
  }

  const finish = async () => {
    if (finishing || answeredCount === 0) return
    setFinishing(true)
    const attemptedItems = items.filter((word) => results[word.word]?.correct !== undefined)
    const correctItems = attemptedItems.filter((word) => results[word.word]?.correct === true)
    const wrongItems = attemptedItems.filter((word) => results[word.word]?.correct === false)

    for (const word of wrongItems) {
      const question: Question = {
        id: `dict_${word.word}`,
        subject: 'english',
        type: 'blank',
        question: mode === 'cn2en'
          ? `默写·看义拼词：${word.meaning}`
          : mode === 'listen'
            ? `默写·听写：${word.phonetics || word.word}`
            : `默写·看词写义：${word.word}`,
        answer: mode === 'en2cn' ? word.meaning : word.word,
        analysis: `${word.word} ${word.meaning}${word.phonetics ? `（${word.phonetics}）` : ''}${word.exampleEn ? `\n例句：${word.exampleEn}${word.exampleCn ? ` ${word.exampleCn}` : ''}` : ''}`,
        tag: '英语默写',
      }
      await recordWrongAnswer(question, results[word.word]?.input)
    }

    const isPerfectGroup = attemptedItems.length === items.length && correctItems.length === items.length
    const xp = correctItems.length * XP.practiceQuestion + (isPerfectGroup ? XP.practicePerfect : 0)
    setXpGained(xp)
    await addXp(xp)
    const previousDone = Number((await db.settings.get('vocabDone'))?.value || 0)
    await db.settings.put({ key: 'vocabDone', value: String(previousDone + attemptedItems.length) })
    await db.sessions.add({
      date: todayStr(),
      subject: 'english',
      minutes: Math.max(1, Math.round(attemptedItems.length * 0.8)),
      category: 'study',
      createdAt: Date.now(),
    })
    if (isPerfectGroup && items.length >= 5) await unlockAchievement('dictation_perfect')
    setPhase('result')
    syncQuiet()
    setFinishing(false)
  }

  if (phase === 'doing' && item) {
    const progress = Math.round((answeredCount / items.length) * 100)
    const responseTone = answered?.correct === true
      ? 'border-emerald-200 bg-emerald-50/80'
      : answered?.correct === false
        ? 'border-rose-200 bg-rose-50/80'
        : 'border-amber-200 bg-amber-50/80'

    return (
      <Page width="wide" className="space-y-5">
        <header className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-[var(--shadow-card)] md:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                <DictationModeIcon mode={mode} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h1 className="font-semibold text-slate-950">{modeMeta.label}</h1>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">{scopeMeta.label}</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-400">第 {current + 1} 个，共 {items.length} 个单词</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="hidden items-center gap-4 text-xs sm:flex">
                <span className="text-emerald-600"><strong className="text-sm">{correctCount}</strong> 正确</span>
                <span className="text-rose-600"><strong className="text-sm">{wrongCount}</strong> 待复习</span>
              </div>
              <Button onClick={finish} disabled={finishing || answeredCount === 0} variant="quiet" size="sm">
                {finishing ? '正在结算…' : '结束训练'}
              </Button>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-blue-600 transition-[width] duration-300" style={{ width: `${progress}%` }} />
            </div>
            <span className="w-9 text-right text-xs font-semibold tabular-nums text-slate-500">{progress}%</span>
          </div>
        </header>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_304px]">
          <main className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[var(--shadow-card)]">
            <div className="border-b border-slate-100 px-6 py-4 md:px-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="text-xs font-medium text-slate-500">{modeMeta.instruction}</p>
                <span className="text-[11px] text-slate-400">{vocabScopes(item).map((itemScope) => SCOPE_OPTIONS.find((option) => option.value === itemScope)?.label || itemScope).join(' · ')}</span>
              </div>
            </div>

            <div className="px-6 py-8 md:px-10 md:py-10">
              <div className="flex min-h-[205px] flex-col items-center justify-center text-center">
                {mode === 'cn2en' && (
                  <>
                    <span className="mb-5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-blue-600">Meaning</span>
                    <div className="max-w-2xl whitespace-pre-line text-2xl font-bold leading-[1.55] tracking-[-0.02em] text-slate-950 md:text-[32px]">{item.meaning}</div>
                    {item.phonetics && <p className="mt-4 text-sm text-slate-400">音标将在作答后显示</p>}
                  </>
                )}
                {mode === 'en2cn' && (
                  <>
                    <span className="mb-5 rounded-full bg-violet-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-violet-600">Word</span>
                    <div className="text-4xl font-bold tracking-[-0.03em] text-slate-950 md:text-5xl">{item.word}</div>
                    {item.phonetics && <p className="mt-4 font-mono text-sm text-slate-400">{item.phonetics}</p>}
                  </>
                )}
                {mode === 'listen' && (
                  <>
                    <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-blue-600 text-white shadow-[0_14px_32px_rgb(37_99_235/0.28)]">
                      <DictationModeIcon mode="listen" />
                    </div>
                    <AudioButton word={item.word} />
                    <p className="mt-4 text-sm text-slate-400">单词与音标将在作答后显示</p>
                  </>
                )}
              </div>

              {!answered ? (
                <div className="mx-auto mt-3 max-w-2xl">
                  <label htmlFor="dictation-answer" className="mb-2 block text-xs font-medium text-slate-600">你的答案</label>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <input
                      ref={inputRef}
                      id="dictation-answer"
                      value={input}
                      onChange={(event) => saveDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' || !input.trim()) return
                        if (mode === 'en2cn') revealForSelfReview()
                        else submit()
                      }}
                      placeholder={mode === 'en2cn' ? '输入中文释义' : '输入英文单词'}
                      autoComplete="off"
                      spellCheck={false}
                      className="h-12 min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-4 text-base text-slate-950 outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:bg-white focus:shadow-[var(--focus-ring)]"
                    />
                    <Button onClick={mode === 'en2cn' ? revealForSelfReview : submit} disabled={!input.trim()} size="lg" className="h-12 px-7">
                      提交答案 <span aria-hidden="true">↵</span>
                    </Button>
                  </div>
                  <p className="mt-2 text-xs text-slate-400">按 Enter 快速提交；切换题目时草稿会自动保留。</p>
                </div>
              ) : (
                <div className={clsx('mx-auto mt-3 max-w-2xl rounded-2xl border p-5', responseTone)} aria-live="polite">
                  <div className="flex items-start gap-4">
                    <span className={clsx(
                      'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white',
                      answered.correct === true ? 'bg-emerald-600' : answered.correct === false ? 'bg-rose-600' : 'bg-amber-500',
                    )}>
                      {answered.correct === true ? '✓' : answered.correct === false ? '×' : '?'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="font-semibold text-slate-950">
                        {answered.correct === true ? '回答正确' : answered.correct === false ? '这次没有写对' : '请对照答案完成自评'}
                      </h2>
                      <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                        <div><span className="block text-xs text-slate-400">你的答案</span><span className="mt-0.5 block break-words font-medium text-slate-700">{answered.input}</span></div>
                        <div><span className="block text-xs text-slate-400">参考答案</span><span className="mt-0.5 block whitespace-pre-line break-words font-semibold text-slate-950">{mode === 'en2cn' ? item.meaning : item.word}</span></div>
                      </div>
                      <div className="mt-4 border-t border-slate-900/5 pt-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-base text-slate-950">{item.word}</strong>
                          {item.phonetics && <span className="font-mono text-xs text-slate-500">{item.phonetics}</span>}
                          <AudioButton word={item.word} compact />
                        </div>
                        {item.exampleEn && <p className="mt-2 text-sm leading-6 text-slate-600">{item.exampleEn}</p>}
                        {item.exampleCn && <p className="mt-0.5 text-xs leading-5 text-slate-400">{item.exampleCn}</p>}
                      </div>
                      {mode === 'en2cn' && answered.correct === undefined && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          <Button onClick={() => selfJudge(true)} variant="success" size="sm">✓ 基本一致</Button>
                          <Button onClick={() => selfJudge(false)} variant="danger" size="sm">× 需要复习</Button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <footer className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-6 py-4 md:px-8">
              <Button onClick={() => goTo(current - 1)} disabled={current === 0} variant="secondary">← 上一个</Button>
              <span className="hidden text-xs text-slate-400 sm:block">已完成 {answeredCount} / {items.length}</span>
              {current < items.length - 1
                ? <Button onClick={() => goTo(current + 1)}>下一个 →</Button>
                : <Button onClick={finish} disabled={finishing || answeredCount === 0}>{finishing ? '正在结算…' : '完成训练'}</Button>}
            </footer>
          </main>

          <aside className="space-y-4 lg:sticky lg:top-8">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">本组进度</h2>
                <span className="text-xs text-slate-400">点击题号跳转</span>
              </div>
              <div className="mt-4 grid grid-cols-5 gap-2">
                {items.map((word, index) => {
                  const result = results[word.word]
                  return (
                    <button
                      key={word.word}
                      type="button"
                      onClick={() => goTo(index)}
                      aria-label={`第 ${index + 1} 词${result?.correct === true ? '，正确' : result?.correct === false ? '，错误' : ''}`}
                      className={clsx(
                        'h-9 rounded-lg border text-xs font-semibold transition',
                        index === current && 'border-blue-600 bg-blue-600 text-white shadow-sm',
                        index !== current && result?.correct === true && 'border-emerald-200 bg-emerald-50 text-emerald-700',
                        index !== current && result?.correct === false && 'border-rose-200 bg-rose-50 text-rose-700',
                        index !== current && result?.correct === undefined && result && 'border-amber-200 bg-amber-50 text-amber-700',
                        index !== current && !result && 'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-600',
                      )}
                    >
                      {index + 1}
                    </button>
                  )
                })}
              </div>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-100 pt-4 text-[11px] text-slate-500">
                <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-500" />正确</span>
                <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-rose-500" />待复习</span>
                <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-slate-300" />未作答</span>
              </div>
            </section>

            <section className="rounded-2xl bg-slate-950 p-5 text-white shadow-[0_16px_32px_rgb(15_23_42/0.14)]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-300">Session insight</p>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <div><strong className="block text-xl tabular-nums">{answeredCount}</strong><span className="text-[11px] text-slate-400">已作答</span></div>
                <div><strong className="block text-xl tabular-nums text-emerald-300">{correctCount}</strong><span className="text-[11px] text-slate-400">已掌握</span></div>
                <div><strong className="block text-xl tabular-nums text-rose-300">{wrongCount}</strong><span className="text-[11px] text-slate-400">需复习</span></div>
              </div>
              <p className="mt-4 border-t border-white/10 pt-4 text-xs leading-5 text-slate-400">答错的词会在结算后自动加入错题本，未作答的词不会计入本次成绩。</p>
            </section>
          </aside>
        </div>
      </Page>
    )
  }

  if (phase === 'result') {
    const attempted = items.filter((word) => results[word.word]?.correct !== undefined)
    const correctItems = attempted.filter((word) => results[word.word]?.correct === true)
    const wrongItems = attempted.filter((word) => results[word.word]?.correct === false)
    const skipped = items.length - attempted.length
    const percentage = Math.round((correctItems.length / Math.max(1, attempted.length)) * 100)
    const summary = percentage >= 90
      ? { label: '掌握得很扎实', note: '保持这个节奏，下一组可以尝试听音写词。', color: 'text-emerald-300' }
      : percentage >= 60
        ? { label: '基础已经稳住', note: '重练错词，会比立刻换一组更有效。', color: 'text-blue-300' }
        : { label: '先把错词吃透', note: '少量重复，比一次塞入更多新词更有效。', color: 'text-amber-300' }

    return (
      <Page width="wide" className="space-y-6">
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-8 text-white shadow-[0_18px_48px_rgb(15_23_42/0.18)] md:px-10 md:py-10">
          <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl" />
          <div className="relative grid items-center gap-8 md:grid-cols-[180px_minmax(0,1fr)]">
            <div className="mx-auto flex h-40 w-40 flex-col items-center justify-center rounded-full border-[10px] border-white/10 bg-white/5 shadow-inner">
              <strong className="text-5xl tracking-[-0.05em]">{percentage}</strong>
              <span className="mt-1 text-xs font-medium text-slate-400">正确率 %</span>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-300">Session complete</p>
              <h1 className={clsx('mt-2 text-3xl font-bold tracking-[-0.03em]', summary.color)}>{summary.label}</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">{summary.note}</p>
              <div className="mt-6 grid max-w-xl grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ['已作答', attempted.length, 'text-white'],
                  ['正确', correctItems.length, 'text-emerald-300'],
                  ['待复习', wrongItems.length, 'text-rose-300'],
                  ['获得 XP', `+${xpGained}`, 'text-amber-300'],
                ].map(([label, value, color]) => (
                  <div key={label} className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3">
                    <strong className={clsx('block text-xl tabular-nums', color)}>{value}</strong>
                    <span className="mt-0.5 block text-[11px] text-slate-400">{label}</span>
                  </div>
                ))}
              </div>
              {skipped > 0 && <p className="mt-3 text-xs text-slate-500">另有 {skipped} 个未作答单词，本次未计分。</p>}
            </div>
          </div>
        </section>

        <div className="flex flex-wrap gap-3">
          {wrongItems.length > 0 && <Button onClick={() => start(shuffle(wrongItems))} variant="danger" size="lg">重练 {wrongItems.length} 个错词</Button>}
          <Button onClick={() => start(shuffle(pool).slice(0, count))} size="lg">再来一组</Button>
          <button type="button" onClick={() => setPhase('setup')} className="h-11 rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 transition hover:bg-slate-50">调整训练设置</button>
          <Link to="/wrongbook" className="inline-flex h-11 items-center justify-center rounded-lg px-4 text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900">查看错题本 →</Link>
        </div>

        {wrongItems.length > 0 ? (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div><h2 className="font-semibold text-slate-950">本组错词</h2><p className="mt-0.5 text-xs text-slate-400">已自动加入错题本，可立即集中重练。</p></div>
              <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-600">{wrongItems.length} 个</span>
            </div>
            <div className="divide-y divide-slate-100">
              {wrongItems.map((word, index) => (
                <div key={word.word} className="grid gap-3 px-6 py-4 transition hover:bg-slate-50/70 sm:grid-cols-[32px_180px_minmax(0,1fr)_36px] sm:items-center">
                  <span className="text-xs font-medium tabular-nums text-slate-300">{String(index + 1).padStart(2, '0')}</span>
                  <div><strong className="text-base text-slate-950">{word.word}</strong>{word.phonetics && <span className="ml-2 font-mono text-xs text-slate-400">{word.phonetics}</span>}</div>
                  <div className="min-w-0"><p className="whitespace-pre-line text-sm text-slate-600">{word.meaning}</p><p className="mt-1 truncate text-xs text-rose-500">你的答案：{results[word.word]?.input || '（空）'}</p></div>
                  <AudioButton word={word.word} compact />
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50 px-6 py-5 text-sm text-emerald-800">
            <strong>本组没有错词。</strong><span className="ml-2 text-emerald-700">状态很好，可以继续下一组或切换训练模式。</span>
          </section>
        )}
      </Page>
    )
  }

  return (
    <Page width="wide" className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div><div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-600">Vocabulary studio</div><h1 className="mt-1 text-[30px] font-bold tracking-[-0.03em] text-slate-950">英语默写</h1><p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">用主动回忆代替重复浏览。选择一种训练方式，完成一组短而专注的词汇练习。</p></div>
        <Link to={`/vocabulary?scope=${scope}${suffix === 'all' ? '' : `&suffix=${encodeURIComponent(suffix)}`}`} className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50">先查看单词表</Link>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[var(--shadow-card)]">
          <div className="dictation-intro relative overflow-hidden bg-slate-50 px-6 py-7 text-slate-800 md:px-9 md:py-8">
            <div className="relative max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[11px] font-medium text-blue-200">
                <span className="h-1.5 w-1.5 rounded-full bg-blue-400" /> 主动回忆训练
              </span>
              <h2 className="mt-5 text-3xl font-bold leading-tight tracking-[-0.035em] md:text-[38px]">把“见过”练成<br className="hidden sm:block" />随时都能想起来</h2>
              <p className="mt-4 max-w-xl text-sm leading-6 text-slate-400">每次只练一小组，立刻判断、立刻反馈。答错的单词会自动进入错题复习，不让薄弱点悄悄溜走。</p>
              <div className="mt-7 flex flex-wrap gap-6 text-xs text-slate-400">
                <span><strong className="mr-1.5 text-lg text-white">{vocabList.length.toLocaleString()}</strong>可练词汇</span>
                <span><strong className="mr-1.5 text-lg text-white">3</strong>种训练方式</span>
                <span><strong className="mr-1.5 text-lg text-white">≈ 8</strong>分钟 / 10 词</span>
              </div>
            </div>
          </div>

          <div className="p-6 md:p-8">
            <DictationModePicker mode={mode} onChange={setMode} />
          </div>
        </section>

        <aside className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-card)] xl:sticky xl:top-8">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-600">Quick setup</p>
            <h2 className="mt-1 text-lg font-bold text-slate-950">设置本组训练</h2>
          </div>

          <div className="mt-6">
            <div className="mb-3 flex items-center justify-between"><label className="text-xs font-semibold text-slate-700">词库范围</label><span className="text-[11px] text-slate-400">{scopeMeta.count.toLocaleString()} 词</span></div>
            <div className="space-y-2">
              {SCOPE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={scope === option.value}
                  onClick={() => setScope(option.value)}
                  className={clsx(
                    'flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition',
                    scope === option.value ? 'border-blue-300 bg-blue-50' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50',
                  )}
                >
                  <span className={clsx('flex h-5 w-5 items-center justify-center rounded-full border', scope === option.value ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white')}>
                    {scope === option.value && <span className="text-[10px]">✓</span>}
                  </span>
                  <span className="min-w-0 flex-1"><strong className="block text-sm text-slate-800">{option.label}</strong><span className="block text-[11px] text-slate-400">{option.detail}</span></span>
                  <span className="text-xs tabular-nums text-slate-400">{option.count.toLocaleString()}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6">
            <label className="mb-3 block text-xs font-semibold text-slate-700">本组词量</label>
            <div className="grid grid-cols-3 gap-2">
              {DICTATION_COUNTS.map((option) => (
                <button key={option} type="button" aria-pressed={count === option} onClick={() => setCount(option)} className={clsx('h-11 rounded-xl border text-sm font-semibold transition', count === option ? 'border-slate-950 bg-slate-950 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50')}>{option}<span className="ml-1 text-[10px] font-normal opacity-70">词</span></button>
              ))}
            </div>
          </div>

          <div className="mt-6 rounded-2xl bg-slate-50 p-4">
            <div className="flex items-center justify-between text-xs"><span className="text-slate-500">训练方式</span><strong className="text-slate-800">{modeMeta.label}</strong></div>
            <div className="mt-2 flex items-center justify-between text-xs"><span className="text-slate-500">词尾范围</span><strong className="text-slate-800">{vocabSuffixLabel(suffix)}</strong></div>
            <div className="mt-2 flex items-center justify-between text-xs"><span className="text-slate-500">预计用时</span><strong className="text-slate-800">约 {Math.max(3, Math.round(Math.min(count, pool.length) * 0.8))} 分钟</strong></div>
            <div className="mt-2 flex items-center justify-between text-xs"><span className="text-slate-500">答错处理</span><strong className="text-slate-800">自动加入错题本</strong></div>
          </div>
          <p className="mt-3 text-[11px] text-slate-400">当前范围：{scopeMeta.label} · {vocabSuffixLabel(suffix)} · {pool.length} 词</p>

          <Button onClick={() => start(shuffle(pool).slice(0, count))} disabled={pool.length === 0} size="lg" className="mt-5 h-12 w-full text-base">开始本组训练 <span aria-hidden="true">→</span></Button>
          <p className="mt-3 text-[11px] leading-5 text-slate-400">词库用于学习参考，不代表浙江专升本官方考纲分级。六级拓展采用公开词典的六级标签范围，基础词可回四级复习。</p>
          {mode === 'listen' && <p className="mt-3 text-xs leading-5 text-slate-400">发音使用有道真人音源，需要联网；断网时自动回退浏览器合成音。</p>}
        </aside>
      </div>
    </Page>
  )
}
