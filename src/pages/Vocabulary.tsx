import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { VOCABULARY_SCOPES, VOCAB_SUFFIX_GROUPS, vocabInScope, vocabList, vocabScopes, vocabSuffixKey, vocabSuffixLabel, type VocabularyScope, type VocabItem } from '../data/vocabulary'
import { pronounce, stopPronunciation } from '../utils/pronounce'
import { Button, Page, PageHeader } from '../components/ui'
import { useAppStore } from '../store/appStore'
import { syncQuiet } from '../utils/sync'
import SpeakerIcon from '../components/SpeakerIcon'
import DictationModePicker from '../components/DictationModePicker'
import { DICTATION_COUNTS, type DictationMode } from '../data/dictationModes'

type Stage = 'learning' | 'mastered'

interface VocabularyProgress {
  favorites: string[]
  stages: Record<string, Stage>
  updatedAt: number
}

const STORAGE_KEY = 'vocabularyLibraryProgress'

const parseProgress = (value?: string): VocabularyProgress => {
  try {
    const parsed = JSON.parse(value || '') as Partial<VocabularyProgress>
    return {
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites.filter((item): item is string => typeof item === 'string') : [],
      stages: parsed.stages && typeof parsed.stages === 'object' ? Object.fromEntries(Object.entries(parsed.stages).filter(([, stage]) => stage === 'learning' || stage === 'mastered')) : {},
      updatedAt: Number(parsed.updatedAt) || 0,
    }
  } catch {
    return { favorites: [], stages: {}, updatedAt: 0 }
  }
}

const scopeLabel = (scope: VocabularyScope) => VOCABULARY_SCOPES.find((item) => item.value === scope)?.label || scope
const stageLabel = (stage?: Stage) => stage === 'mastered' ? '已掌握' : stage === 'learning' ? '学习中' : '未标记'
const suffixText = (suffix: string) => suffix === 'all' ? '全部词尾' : vocabSuffixLabel(suffix)

// 单词错题统一标记，便于区分真题错题并做艾宾浩斯复习提醒。
const WORD_WRONG_TAGS = ['单词卡', '英语默写']

export default function Vocabulary() {
  const [lookup,setLookup]=useState('')
  const term=lookup.trim().toLowerCase()
  const inList=term?vocabList.filter(x=>x.word.toLowerCase().startsWith(term)).sort((a,b)=>a.word.length-b.word.length).slice(0,6):[]
  const extra=/^[a-z][a-z'-]{0,39}$/.test(term) && !inList.some(x=>x.word.toLowerCase()===term)
  const matches=extra?[{word:term,meaning:'仅发音',phonetics:''},...inList]:inList
  const [searchParams] = useSearchParams()
  const requestedScope = searchParams.get('scope')
  const requestedSuffix = searchParams.get('suffix')
  const settings = useAppStore((state) => state.settings)
  const setSetting = useAppStore((state) => state.setSetting)
  const progress = useMemo(() => parseProgress(settings[STORAGE_KEY]), [settings])
  const favorites = useMemo(() => new Set(progress.favorites), [progress.favorites])
  const [scope, setScope] = useState<VocabularyScope>(() => VOCABULARY_SCOPES.find((item) => item.value === requestedScope)?.value || 'all')
  const [suffix, setSuffix] = useState(() => requestedSuffix === 'all' || VOCAB_SUFFIX_GROUPS.some((group) => group.key === requestedSuffix) ? requestedSuffix || 'all' : 'all')
  const [mode, setMode] = useState<DictationMode>('cn2en')
  const [dictationCount, setDictationCount] = useState<number>(10)
  const [customCount, setCustomCount] = useState('')
  const [drawnWords, setDrawnWords] = useState<string[]>([])
  const [randomCard, setRandomCard] = useState<VocabItem | null>(null)
  const [cardAnim, setCardAnim] = useState<'out' | 'in' | null>(null)

  const wrongQuestions = useLiveQuery(() => db.wrongQuestions.toArray(), [], [])
  const dueWordWrongs = useMemo(() => wrongQuestions.filter((row) =>
    row.subject === 'english' && WORD_WRONG_TAGS.includes(row.tag || '') && row.nextReviewAt <= Date.now()
  ), [wrongQuestions])

  const counts = useMemo(() => ({
    total: vocabList.length,
    favorite: progress.favorites.length,
    learning: Object.values(progress.stages).filter((item) => item === 'learning').length,
    mastered: Object.values(progress.stages).filter((item) => item === 'mastered').length,
  }), [progress])

  const pool = useMemo(() => vocabList
    .filter((item) => vocabInScope(item, scope) && (suffix === 'all' || vocabSuffixKey(item.word) === suffix)), [scope, suffix])

  useEffect(() => {
    setScope(VOCABULARY_SCOPES.find((item) => item.value === requestedScope)?.value || 'all')
  }, [requestedScope])
  useEffect(() => {
    setSuffix(requestedSuffix === 'all' || VOCAB_SUFFIX_GROUPS.some((group) => group.key === requestedSuffix) ? requestedSuffix || 'all' : 'all')
  }, [requestedSuffix])
  // 范围切换后重置本轮出词进度，每个词只出一次。
  useEffect(() => {
    setDrawnWords([])
    setRandomCard(null)
  }, [scope, suffix])

  const customValue = Number(customCount)
  const sessionCount = Number.isInteger(customValue) && customValue >= 1 && customValue <= 100 ? customValue : dictationCount
  const roundDone = drawnWords.length >= sessionCount
  const startParams = new URLSearchParams({ scope, mode, suffix, count: String(sessionCount), auto: '1' })
  const startHref = `/dictation?${startParams.toString()}`
  const canStart = pool.length > 0

  // 自动出词：本轮还没出满就随机抽一张；已出过的词本轮不再出现。
  useEffect(() => {
    if (randomCard || !pool.length || roundDone) return
    const candidates = pool.filter((item) => !drawnWords.includes(item.word))
    if (!candidates.length) return
    const next = candidates[Math.floor(Math.random() * candidates.length)]
    setDrawnWords((prev) => [...prev, next.word])
    setRandomCard(next)
  }, [randomCard, pool, drawnWords, roundDone])

  const randomCardWord = randomCard?.word

  // 卡片出现后自动朗读一遍；需要重听时点喇叭按钮即可。
  useEffect(() => {
    if (randomCardWord) pronounce(randomCardWord)
    return stopPronunciation
  }, [randomCardWord])

  const saveProgress = (nextFavorites: Set<string>, nextStages: Record<string, Stage>) => {
    void setSetting(STORAGE_KEY, JSON.stringify({ favorites: [...nextFavorites], stages: nextStages, updatedAt: Date.now() } satisfies VocabularyProgress)).then(syncQuiet)
  }

  const toggleFavorite = (word: string) => {
    const next = new Set(favorites)
    if (next.has(word)) next.delete(word)
    else next.add(word)
    saveProgress(next, progress.stages)
  }

  const setStage = (word: string, stage?: Stage) => {
    const next = { ...progress.stages }
    if (stage) next[word] = stage
    else delete next[word]
    saveProgress(favorites, next)
  }

  // 「下一个词」：模仿熏习闪卡的换卡节奏——当前卡小幅左滑淡出（0.22s），
  // 中途换词，新卡从右侧滑入（0.25s）；还没掌握的词自动加入收藏。
  const nextRandomCard = () => {
    if (!randomCard || cardAnim) return
    if (progress.stages[randomCard.word] !== 'mastered' && !favorites.has(randomCard.word)) {
      toggleFavorite(randomCard.word)
    }
    setCardAnim('out')
    window.setTimeout(() => {
      setRandomCard(null)
      setCardAnim('in')
      window.setTimeout(() => setCardAnim(null), 260)
    }, 230)
  }

  return <Page width="wide" className="space-y-6">
    <PageHeader
      eyebrow="VOCABULARY & DICTATION"
      title="单词表"
      description="系统随机出词，每个词只出现一次；还没掌握的词自动加入收藏，默写错词按艾宾浩斯遗忘曲线提醒复习。"
    />

    <section aria-label="单词表与随机单词卡" className="vocab-studio rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-card)] md:p-8">
      <div className="vocab-studio-bar flex flex-wrap items-center gap-4">
        <h2 className="text-xl font-semibold">单词表</h2>
        <input className="min-w-36 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm" type="search" aria-label="查单词" maxLength={48} placeholder="查单词，听发音" value={lookup} onChange={e=>setLookup(e.target.value)} />
        <button className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" disabled={!randomCard && !matches.length} onClick={()=>{
          const item=term ? matches[0] : randomCard
          if(item)pronounce(item.word)
        }} hidden={!!term}><SpeakerIcon className="h-5 w-5" />{term ? matches[0]?.word : randomCard?.word}</button>
      </div>
      {term && <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-5">
        {matches.map(m=><div key={m.word} className="flex flex-wrap items-center gap-3 py-3 text-sm">
          <b className="min-w-24 text-lg">{m.word}</b><span className="text-slate-500">{m.phonetics}</span><span className="flex-1">{m.meaning}</span>
          {(['uk','us'] as const).map(ac=><button key={ac} onClick={()=>pronounce(m.word,ac)} aria-label={(ac==='uk'?'英式发音 ':'美式发音 ')+m.word} className="flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-2 text-blue-700"><SpeakerIcon className="h-4 w-4"/>{ac==='uk'?'英':'美'}</button>)}
        </div>)}
        {!matches.length && <p className="py-3 text-sm text-slate-500">词库里没有找到这个词。</p>}
      </div>}

      <div className="vocab-studio-grid mt-5 grid items-start gap-8">
        <div className="vocab-card-stage min-w-0">
          <div className="vocab-card-slot border-t border-slate-100 pt-6">
            {randomCard ? (
              <div className={clsx('vocab-feature-card mx-auto max-w-2xl overflow-hidden rounded-2xl border border-slate-200 shadow-[var(--shadow-card)]', cardAnim === 'out' && 'vocab-card-out', cardAnim === 'in' && 'vocab-card-in')}>
                <div className="vocab-card-banner bg-indigo-600 py-3.5 text-center text-lg font-bold tracking-[.4em] text-white">单词卡</div>
                <div className="vocab-word-panel bg-slate-950 px-6 py-6 text-white">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-[.15em] text-blue-300">Word reference</p>
                      <h3 className="mt-2 break-words text-5xl font-bold tracking-[-.04em]">{randomCard.word}</h3>
                      <p className="mt-2 break-words font-mono text-base text-slate-400">{randomCard.phonetics || '暂无音标'}</p>
                    </div>
                    <button data-testid="vocabulary-pronunciation" type="button" onClick={() => pronounce(randomCard.word)} aria-label={`朗读 ${randomCard.word}`} title={`朗读 ${randomCard.word}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/5 text-slate-300 transition-[color,background-color,border-color,transform] duration-150 ease-out hover:border-white/20 hover:bg-white/10 hover:text-white active:scale-95 active:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-300 motion-reduce:transition-none motion-reduce:active:scale-100"><SpeakerIcon className="h-[22px] w-[22px]" /></button>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {vocabScopes(randomCard).map((itemScope) => <span key={itemScope} className="rounded-md bg-white/10 px-2.5 py-1 text-[11px] text-slate-300">{scopeLabel(itemScope)}</span>)}
                    <span className={clsx('rounded-md px-2.5 py-1 text-[11px] font-semibold', progress.stages[randomCard.word] === 'mastered' ? 'bg-emerald-400/20 text-emerald-300' : progress.stages[randomCard.word] === 'learning' ? 'bg-blue-400/20 text-blue-300' : 'bg-white/10 text-slate-400')}>{stageLabel(progress.stages[randomCard.word])}</span>
                  </div>
                </div>
                <div className="space-y-6 p-6">
                  <section><p className="text-xs font-semibold uppercase tracking-[.14em] text-slate-400">中文释义</p><p className="mt-2 whitespace-pre-line text-xl font-medium leading-8 text-slate-900">{randomCard.meaning}</p></section>
                  <section><p className="text-xs font-semibold uppercase tracking-[.14em] text-slate-400">双语例句</p>{randomCard.exampleEn ? <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="break-words text-base leading-7 text-slate-800">{randomCard.exampleEn}</p><p className="mt-2 break-words text-sm leading-6 text-slate-500">{randomCard.exampleCn || '暂无中文例句'}</p></div> : <div className="mt-2 rounded-xl border border-dashed border-slate-200 px-4 py-5 text-sm leading-6 text-slate-400">当前词库没有提供可靠例句，暂不自动编造。可通过发音和释义完成基础记忆。</div>}</section>
                  <section><p className="text-xs font-semibold uppercase tracking-[.14em] text-slate-400">我的学习状态</p><div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={() => setStage(randomCard.word, progress.stages[randomCard.word] === 'learning' ? undefined : 'learning')} aria-pressed={progress.stages[randomCard.word] === 'learning'} className={clsx('h-11 rounded-lg border text-sm font-semibold transition', progress.stages[randomCard.word] === 'learning' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50')}>学习中</button><button type="button" onClick={() => setStage(randomCard.word, progress.stages[randomCard.word] === 'mastered' ? undefined : 'mastered')} aria-pressed={progress.stages[randomCard.word] === 'mastered'} className={clsx('h-11 rounded-lg border text-sm font-semibold transition', progress.stages[randomCard.word] === 'mastered' ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50')}>已掌握</button></div><button type="button" onClick={() => toggleFavorite(randomCard.word)} className={clsx('mt-2 h-11 w-full rounded-lg border text-sm font-semibold transition', favorites.has(randomCard.word) ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50')}>{favorites.has(randomCard.word) ? '★ 已加入收藏' : '☆ 加入收藏'}</button></section>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
                  <span className="text-sm text-slate-500">还没掌握的词会自动加入收藏</span>
                  <Button onClick={nextRandomCard} size="lg">下一个词 →</Button>
                </div>
              </div>
            ) : roundDone ? (
              <div className="py-10 text-center">
                <div className="text-3xl">🎉</div>
                <h3 className="mt-3 text-lg font-bold text-slate-950">本轮 {sessionCount} 个词都过完了！</h3>
                <p className="mt-1 text-sm text-slate-500">可以再来一轮，或用上方训练方式默写检验。</p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  {dueWordWrongs.length > 0 && <Link to="/wrongbook" className="inline-flex h-11 items-center justify-center rounded-lg border border-amber-300 bg-amber-50 px-5 text-sm font-semibold text-amber-700 hover:bg-amber-100">先复习 {dueWordWrongs.length} 个到期单词 →</Link>}
                  <Button variant="secondary" onClick={() => { setDrawnWords([]); setRandomCard(null) }}>再出一轮</Button>
                </div>
              </div>
            ) : <p className="py-8 text-center text-sm text-slate-400">{pool.length ? '正在出词…' : '当前范围没有可出的词，请调整词库范围。'}</p>}
          </div>
        </div>

        <aside className="vocab-studio-aside">
          <section className="vocabulary-summary-grid vocab-studio-summary grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ['词库总量', counts.total, '全部可检索词条', 'text-slate-950'],
              ['我的收藏', counts.favorite, '重点词快速回看', 'text-amber-600'],
              ['学习中', counts.learning, '仍需继续巩固', 'text-blue-600'],
              ['已掌握', counts.mastered, '可定期抽查复习', 'text-emerald-600'],
            ].map(([label, value, note, color]) => <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card)]"><span className="text-xs font-medium text-slate-500">{label}</span><strong className={clsx('mt-2 block text-3xl tracking-[-.04em]', color)}>{Number(value).toLocaleString()}</strong><p className="mt-1 text-[11px] text-slate-400">{note}</p></div>)}
          </section>

          <section id="dictation-mode" className="scroll-mt-8 vocab-studio-panel">
            <DictationModePicker mode={mode} onChange={setMode} />
            <div className="vocab-studio-actions mt-5 flex flex-col gap-4 border-t border-slate-100 pt-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span>默写词量 <strong className="text-slate-800">{sessionCount}</strong> 词（在下方随机单词卡区调整）</span>
                <span>范围：{scopeLabel(scope)} · {suffixText(suffix)}</span>
              </div>
              {canStart
                ? <Link to={startHref} className="inline-flex h-11 items-center justify-center rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700">开始本组默写 →</Link>
                : <span className="text-xs text-slate-400">当前范围没有可练词</span>}
            </div>
          </section>

          <div className="vocab-studio-count mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <span className="text-xs font-semibold text-slate-700">本组词量</span>
            <div className="flex flex-wrap items-center gap-2">
              {DICTATION_COUNTS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={!customCount && dictationCount === option}
                  onClick={() => { setDictationCount(option); setCustomCount('') }}
                  className={clsx('h-9 rounded-lg border px-3 text-xs font-semibold transition', !customCount && dictationCount === option ? 'border-slate-950 bg-slate-950 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50')}
                >
                  {option} 词
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={100}
                value={customCount}
                onChange={(event) => setCustomCount(event.target.value)}
                placeholder="自定义"
                aria-label="自定义本组词量"
                className="h-9 w-24 rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
              />
            </div>
            {canStart && drawnWords.length > 0 && <Button variant="secondary" size="sm" onClick={() => { setDrawnWords([]); setRandomCard(null) }}>重新出一轮</Button>}
          </div>
        </aside>
      </div>
    </section>

    {dueWordWrongs.length > 0 && <Link to="/wrongbook" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800 transition hover:border-amber-300">
      <span>⏰ 艾宾浩斯复习提醒：今天有 <strong>{dueWordWrongs.length}</strong> 个到期单词需要复习（默写关卡的错词）。</span>
      <span className="shrink-0 font-semibold">去错题本复习 →</span>
    </Link>}
  </Page>
}
