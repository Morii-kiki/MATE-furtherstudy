import type { CSSProperties } from 'react'
import CreatorSignature from '../CreatorSignature'

export type LessonVisualKind = 'domain' | 'derivative' | 'syntax' | 'reading' | 'classical-words' | 'classical-syntax'

interface SceneVisualProps {
  kind: LessonVisualKind
  step: number
  progress: number
  reducedMotion: boolean
}

const clamp = (value: number) => Math.max(0, Math.min(1, value))

function DomainVisual({ step, progress }: Pick<SceneVisualProps, 'step' | 'progress'>) {
  const rootReveal = step === 0 ? clamp((progress - 0.05) / 0.85) : step === 1 ? clamp(progress) : step === 2 ? 1 : clamp(progress / 0.45)
  const holeReveal = step === 0 ? clamp((progress - 0.55) / 0.3) : step < 2 ? 0 : step === 2 ? clamp((progress - 0.15) / 0.65) : clamp((progress - 0.45) / 0.35)
  const finalVisible = step === 3 && progress >= 0.9
  const overviewComplete = step === 0 && progress >= 0.9
  const x = (value: number) => 95 + value * 95
  const rootEnd = x(1) + (x(5) - x(1)) * rootReveal
  const message = finalVisible ? '最终：[1, 2) ∪ (2, +∞)'
    : overviewComplete ? '两个条件的交集：x ≥ 1 且 x ≠ 2'
    : holeReveal > 0.05 ? '第二道限制：x = 2 必须排除'
      : rootReveal > 0.05 ? '第一道限制：根式要求 x ≥ 1'
        : '先分别列出条件，再取交集'
  return <div className="w-full" role="img" aria-label={`数轴演示：${message}`}>
    <div className="lesson-scene-formula"><span>f(x) = <span className="lesson-fraction"><span>√(x − 1)</span><span>x − 2</span></span></span><small>一个输入，经过两道检查。<br/>条件叠加，不是二选一。</small></div>
    <div className="lesson-scene-metrics"><div><small>01 / 根式内非负</small><strong style={{ opacity: .35 + .65 * rootReveal }}>x ≥ 1</strong></div><div><small>02 / 分母不为零</small><strong style={{ opacity: .35 + .65 * holeReveal, color: '#fda4af' }}>x ≠ 2</strong></div></div>
    <div className="overflow-x-auto pb-1"><svg viewBox="0 0 620 240" className="min-w-[500px] w-full overflow-visible" aria-hidden="true">
      <defs><linearGradient id="domain-range" x1="0" x2="1"><stop offset="0" stopColor="#34d399"/><stop offset="1" stopColor="#2dd4bf"/></linearGradient></defs>
      <line x1="50" y1="128" x2="585" y2="128" stroke="#64748b" strokeWidth="2" />
      <path d="M585 128l-10-6v12z" fill="#64748b" />
      {[0, 1, 2, 3, 4, 5].map((n) => <g key={n}><line x1={x(n)} y1="120" x2={x(n)} y2="137" stroke="#94a3b8"/><text x={x(n)} y="160" fill="#cbd5e1" textAnchor="middle" fontSize="16">{n}</text></g>)}
      <line data-testid="domain-range" x1={x(1)} y1="128" x2={rootEnd} y2="128" stroke="#34d399" strokeWidth="13" strokeLinecap="round" opacity={rootReveal > 0.01 ? 0.9 : 0} />
      <circle cx={x(1)} cy="128" r={10 * rootReveal} fill="#34d399" opacity={rootReveal} />
      {holeReveal > 0.01 && <><circle data-testid="domain-hole-marker" cx={x(2)} cy="128" r={16 * holeReveal} fill="#0f172a" stroke="#fb7185" strokeWidth={4 * holeReveal} /><line x1={x(2)} y1="70" x2={x(2)} y2="101" stroke="#fb7185" strokeWidth="2" strokeDasharray="4 4" opacity={holeReveal}/><text x={x(2)} y="56" fill="#fda4af" textAnchor="middle" fontSize="15" opacity={holeReveal}>x = 2 不可取</text></>}
      <path d="M575 122l10 6-10 6" stroke="#6ee7b7" strokeWidth="3" fill="none" opacity={rootReveal}/>
    </svg></div><p className="rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-sm leading-6 text-slate-100">{message}</p>
  </div>
}

function DerivativeVisual({ step, progress }: Pick<SceneVisualProps, 'step' | 'progress'>) {
  const xPixel = (value: number) => 80 + 160 * value
  const yPixel = (value: number) => 225 - 31 * value * value
  const anchor = step >= 3 ? 2 : 1
  const startH = step >= 3 ? 0.55 : step >= 2 ? 0.65 : 1.15
  const endH = step >= 3 ? 0.06 : step >= 2 ? 0.06 : step === 1 ? 0.28 : 0.55
  const h = startH + (endH - startH) * clamp(progress)
  const xB = anchor + h
  const slope = 2 * anchor + h
  const secantEndX = Math.max(anchor + 0.6, xB + 0.12)
  const lineY = (xValue: number, m: number) => yPixel(anchor) - 31 * m * (xValue - anchor)
  // Include the moving point at x = 2.55 in the final scene's first frame.
  const curve = Array.from({ length: 76 }, (_, index) => {
    const value = index * 0.035
    return `${index ? 'L' : 'M'}${xPixel(value).toFixed(1)} ${yPixel(value).toFixed(1)}`
  }).join(' ')
  return <div className="w-full" role="img" aria-label={`抛物线 f(x) 等于 x 平方，x 等于 ${anchor} 附近的割线斜率约为 ${slope.toFixed(2)}，随着另一点靠近趋向切线斜率 ${2 * anchor}`}>
    <div className="lesson-scene-formula"><span>f(x) = x²</span><small>白点固定 · 绿点靠近<br/>观察割线怎样旋转</small></div>
    <div className="lesson-scene-metrics"><div><small>两点的横向距离 h</small><strong>{h.toFixed(2)}</strong></div><div><small>割线斜率 {2 * anchor} + h</small><strong>{slope.toFixed(2)}</strong></div><div><small>目标切线斜率</small><strong style={{ color: '#fcd34d' }}>{2 * anchor}</strong></div></div>
    <div className="overflow-x-auto pb-1"><svg viewBox="0 0 600 270" className="min-w-[500px] w-full" aria-hidden="true">
      <g className="lesson-graph-grid">{[1,2,3,4,5,6].map(n => <line key={n} x1="80" x2="550" y1={225-n*31} y2={225-n*31} stroke="#bfd4eb"/>)}{[.5,1,1.5,2,2.5].map(n => <line key={n} x1={xPixel(n)} x2={xPixel(n)} y1="20" y2="225" stroke="#bfd4eb"/>)}</g>
      <line x1="60" y1="225" x2="550" y2="225" stroke="#64748b" strokeWidth="2"/><line x1="80" y1="245" x2="80" y2="20" stroke="#64748b" strokeWidth="2"/>
      <path d={`M${xPixel(anchor)} ${yPixel(anchor)}H${xPixel(xB)}V${yPixel(xB)}`} stroke="#6ee7b7" strokeDasharray="4 5" fill="none" opacity=".5"/>
      <path data-testid="derivative-curve" d={curve} stroke="#60a5fa" strokeWidth="4" fill="none"/>
      <line data-testid="derivative-secant" x1={xPixel(anchor - 0.55)} y1={lineY(anchor - 0.55, slope)} x2={xPixel(secantEndX)} y2={lineY(secantEndX, slope)} stroke="#34d399" strokeWidth="3"/>
      {step >= 2 && <line x1={xPixel(anchor - 0.55)} y1={lineY(anchor - 0.55, 2 * anchor)} x2={xPixel(anchor + 0.6)} y2={lineY(anchor + 0.6, 2 * anchor)} stroke="#fbbf24" strokeWidth="2" strokeDasharray="7 5" />}
      <circle data-testid="derivative-fixed-point" cx={xPixel(anchor)} cy={yPixel(anchor)} r="7" fill="#f8fafc"/><circle data-testid="derivative-moving-point" cx={xPixel(xB)} cy={yPixel(xB)} r="7" fill="#34d399"/>
      <text x={xPixel(anchor)} y={yPixel(anchor) + 25} fill="#f8fafc" textAnchor="middle" fontSize="14">固定点</text>
      <text x={xPixel(xB) + 10} y={yPixel(xB) - 8} fill="#6ee7b7" fontSize="14">靠近的点</text>
      <text x="552" y="242" fill="#cbd5e1" fontSize="13">x</text><text x="62" y="21" fill="#cbd5e1" fontSize="13">y</text>
    </svg></div>
    <div className="text-sm leading-6 text-slate-200 sm:text-xs sm:text-slate-300">{step >= 3 ? '同一方法搬到 x = 2：切线斜率趋于 4。' : step >= 2 ? '另一点无限靠近时，割线斜率趋于 2；不需要把 h 直接设为 0。' : '拖动时间轴，观察两点靠近时割线如何旋转。'}</div>
  </div>
}

const syntaxTokens = [
  { text: 'The students', tag: '主语', tone: 'blue' },
  { text: 'who joined the club yesterday', tag: '修饰 students', tone: 'violet' },
  { text: 'prepared', tag: '主句谓语', tone: 'emerald' },
  { text: 'a short presentation.', tag: '宾语', tone: 'amber' },
]

const syntaxExampleTokens = [
  { text: 'The book', tag: '主语', tone: 'blue' },
  { text: 'that Mia borrowed yesterday', tag: '修饰 book', tone: 'violet' },
  { text: 'explains', tag: '主句谓语', tone: 'emerald' },
  { text: 'the topic clearly.', tag: '宾语与状语', tone: 'amber' },
]

function SyntaxVisual({ step, progress, reducedMotion }: Pick<SceneVisualProps, 'step' | 'progress' | 'reducedMotion'>) {
  const tokens = step >= 3 ? syntaxExampleTokens : syntaxTokens
  return <div className="lesson-syntax mx-auto w-full max-w-3xl text-slate-100" role="group" aria-label={step >= 3 ? '句子主干演示：The book 是主语，explains 是主句谓语，中间的 that 从句修饰 book' : '句子主干演示：The students 是主语，prepared 是主句谓语，中间的 who 从句修饰 students'}>
    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-300">Sentence anatomy</p>
    <div className="mt-6 flex flex-wrap items-end gap-2 text-lg font-semibold leading-relaxed sm:text-2xl">
      {tokens.map((token, index) => {
        const visible = step >= 2 || step >= 1 && index !== 1 || step === 0
        const revealOrder = step === 2 ? [1, 0, 2, 3] : [0, 2, 3, 1]
        const offset = revealOrder.indexOf(index) * 0.16
        const reveal = clamp((progress - offset) / (1 - offset))
        const tones: Record<string, string> = { blue: 'border-blue-400 bg-blue-400/15 text-blue-100', violet: 'border-violet-400 bg-violet-400/15 text-violet-100', emerald: 'border-emerald-400 bg-emerald-400/15 text-emerald-100', amber: 'border-amber-400 bg-amber-400/15 text-amber-100' }
        return <div data-testid={`syntax-token-${index}`} key={token.text} className={`rounded-xl border-b-4 px-2 py-2 ${visible ? step === 0 && progress < .5 ? 'border-slate-500 bg-slate-800 text-slate-200' : tones[token.tone] : 'border-slate-600 bg-slate-800/40 text-slate-500'}`} style={{ opacity: visible ? 0.16 + 0.84 * reveal : 1 - .8 * progress, transform: !reducedMotion && visible ? `translateY(${(1 - reveal) * 12}px)` : undefined }}><span>{token.text}</span><span className="mt-1 block text-[10px] font-medium tracking-normal opacity-75 sm:text-xs">{step === 1 && index === 1 ? '修饰部分 · 暂时移开' : progress >= .5 || step >= 2 ? token.tag : index === 1 ? '这部分是什么作用？' : '辨认句子角色'}</span></div>
      })}
    </div>
    <div className="mt-7 rounded-xl border border-white/10 bg-white/5 p-4"><div className="text-[10px] tracking-widest text-slate-400">{progress >= .8 ? '连接主干 / MAIN CLAUSE' : '思考线索 / THINK FIRST'}</div><p className="mt-2 text-base leading-7 text-slate-100">{progress >= .8 ? step >= 3 ? 'The book explains the topic clearly.' : 'The students prepared a short presentation.' : '谁 + 做了什么 + 动作指向什么？'}</p><p className="mt-2 text-xs leading-6 text-slate-400">修饰语补充细节，不能代替主句谓语。</p></div>
  </div>
}

function ReadingVisual({ step, progress }: Pick<SceneVisualProps, 'step' | 'progress'>) {
  const evidence = step >= 1 || progress > 0
  const contrast = step >= 2 && progress >= 0.65
  const highlightStyle: CSSProperties = { backgroundImage: 'linear-gradient(#fef3c7, #fef3c7)', backgroundRepeat: 'no-repeat', backgroundSize: `${Math.round(clamp(progress) * 100)}% 100%` }
  return <div className="mx-auto grid w-full max-w-4xl gap-4 text-slate-900 md:grid-cols-[1.2fr_0.8fr]" role="group" aria-label="阅读证据定位演示：先读问题，再定位文中直接支持答案的句子，最后排除与原文不符的选项">
    <div className="rounded-xl bg-white p-5 shadow-lg"><div className="text-[11px] font-bold uppercase tracking-[0.15em] text-blue-600">Mini passage</div><p className="mt-4 text-sm leading-7 sm:text-base sm:leading-8">On Tuesday, the school library opened a quiet room for students who need to study before class. <span data-testid="reading-evidence" className={step < 3 ? 'rounded px-1 text-amber-900' : ''} style={step < 3 ? highlightStyle : undefined}>The room opens at 7:30 a.m., thirty minutes earlier than the main library.</span> Students must <span className={step >= 3 ? 'rounded px-1 text-amber-900' : ''} style={step >= 3 ? highlightStyle : undefined}>book a seat online by 8 p.m. the previous day.</span> The library will review how often the room is used after four weeks.</p></div>
    <div className="rounded-xl bg-white p-5 shadow-lg"><div className="text-[11px] font-bold uppercase tracking-[0.15em] text-blue-600">Question → evidence</div><p className="mt-4 text-sm font-semibold">{step >= 3 ? 'When must students book a seat?' : step >= 2 ? 'When does the main library open?' : 'When does the quiet room open?'}</p><div className="mt-4 space-y-2 text-sm">{(step >= 3 ? ['By 8 p.m. the previous day', 'At 8 p.m. on the same day', 'Four weeks later'] : step >= 2 ? ['At 8:00 a.m.', 'At 7:30 a.m.', 'At 7:00 a.m.'] : ['At 7:30 a.m.', 'At 8:00 a.m.', 'At 8 p.m.']).map((option, index) => <div key={option} className={`rounded-lg border px-3 py-2 ${contrast && index === 0 ? 'border-emerald-400 bg-emerald-50 text-emerald-900' : contrast ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200'}`}>{String.fromCharCode(65 + index)}. {option}</div>)}</div><p className="mt-4 text-xs text-slate-500">{step >= 3 ? 'by = 不晚于；previous day = 前一天。' : step >= 2 ? '7:30 再过三十分钟，所以主图书馆 8:00 开。' : evidence ? '题干中的 quiet room/open 与第二句对应。' : '先读问题，再在原文找可核对的证据。'}</p></div>
  </div>
}

type ClassicalToken = { text: string; focus?: boolean }
type ClassicalScene = {
  lines: ClassicalToken[][]
  notes: { label: string; text: string }[]
  summary: string
  aria: string
}

const classicalScenes: Record<'classical-words' | 'classical-syntax', ClassicalScene[]> = {
  'classical-words': [
    {
      lines: [[{ text: '温' }, { text: '故', focus: true }, { text: '而知' }, { text: '新', focus: true }]],
      notes: [
        { label: '故', text: '旧的，学过的知识' },
        { label: '新', text: '新的理解、新的体会' },
        { label: '方法', text: '把词放回句子，比较相对词' },
      ],
      summary: '“故”与“新”相对，所以“故”指学过的知识。',
      aria: '文言实词演示：温故而知新，故与新相对，故指学过的知识。',
    },
    {
      lines: [[{ text: '学而时习' }, { text: '之', focus: true }]],
      notes: [
        { label: '之', text: '代词，指学过的内容' },
        { label: '习', text: '温习' },
        { label: '方法', text: '代词先往前找对象' },
      ],
      summary: '“之”在动词“习”后面，指代前文说的学过的内容。',
      aria: '文言代词演示：学而时习之，之指代学过的内容。',
    },
    {
      lines: [[{ text: '人不知' }, { text: '而', focus: true }, { text: '不' }, { text: '愠', focus: true }]],
      notes: [
        { label: '而', text: '却，表转折' },
        { label: '愠', text: '生气、恼怒' },
        { label: '方法', text: '换成“却”或“然后”判断关系' },
      ],
      summary: '前后语义相反，所以“而”表示转折，可译作“却”。',
      aria: '文言虚词演示：人不知而不愠，而表示转折，愠是生气恼怒。',
    },
    {
      lines: [[{ text: '择' }, { text: '其', focus: true }, { text: '善者而' }, { text: '从', focus: true }, { text: '之', focus: true }]],
      notes: [
        { label: '其', text: '他们的' },
        { label: '之', text: '别人的优点' },
        { label: '而', text: '顺承：先选择，再跟从' },
      ],
      summary: '把代词换成原词，再连成完整句子：选择他们的优点来学习。',
      aria: '文言词义演示：择其善者而从之，其指他们的，之指别人的优点。',
    },
  ],
  'classical-syntax': [
    {
      lines: [[{ text: '何陋' }, { text: '之' }, { text: '有' }], [{ text: '有何陋', focus: true }]],
      notes: [
        { label: '宾语', text: '“何陋”是“有”的宾语' },
        { label: '标志', text: '“之”是宾语前置的标志' },
        { label: '还原', text: '有何陋：有什么简陋的呢' },
      ],
      summary: '宾语前置：把提前的宾语放回动词后面，再翻译。',
      aria: '文言句式演示：何陋之有的宾语何陋被提前，还原为有何陋。',
    },
    {
      lines: [[{ text: '率' }, { text: '妻子', focus: true }, { text: '邑人来此' }, { text: '绝境', focus: true }]],
      notes: [
        { label: '妻子', text: '妻子和儿女' },
        { label: '绝境', text: '与外界隔绝的地方' },
        { label: '方法', text: '古今异义看上下文' },
      ],
      summary: '“妻子”是两个词，“绝境”也不是今天“无路可走”的意思。',
      aria: '文言古今异义演示：妻子指妻子和儿女，绝境指与外界隔绝的地方。',
    },
    {
      lines: [
        [{ text: '阡陌' }, { text: '交通', focus: true }, { text: '，鸡犬相闻' }],
        [{ text: '乃不知有汉，' }, { text: '无论', focus: true }, { text: '魏晋' }],
      ],
      notes: [
        { label: '交通', text: '交错相通' },
        { label: '无论', text: '更不必说' },
        { label: '方法', text: '熟悉的双音节词也要拆开看' },
      ],
      summary: '“交通”不是运输往来，“无论”也不是不管。',
      aria: '文言古今异义演示：交通指交错相通，无论指更不必说。',
    },
    {
      lines: [
        [{ text: '不积跬步，无以至千里' }],
        [{ text: '三人行，必有我师焉' }],
      ],
      notes: [
        { label: '跬步', text: '半步，比喻日常积累' },
        { label: '师', text: '值得学习的人' },
        { label: '归纳', text: '抓关键动作和结果' },
      ],
      summary: '归纳文意时，要选择同时符合前因和后果的概括。',
      aria: '文言文意归纳演示：不积跬步说明积累重要，三人行说明要虚心学习。',
    },
  ],
}

function ClassicalVisual({ kind, step, progress, reducedMotion }: Pick<SceneVisualProps, 'kind' | 'step' | 'progress' | 'reducedMotion'> & { kind: 'classical-words' | 'classical-syntax' }) {
  const scenes = classicalScenes[kind]
  const scene = scenes[Math.max(0, Math.min(step, scenes.length - 1))]
  const reveal = reducedMotion ? 1 : clamp(progress)
  return <div className="w-full text-slate-100" role="group" aria-label={scene.aria}>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[.18em] text-amber-300">Classical Chinese</div>
        <div className="mt-2 text-xs text-slate-300">{kind === 'classical-words' ? '实词 · 代词 · 虚词' : '句式 · 古今异义 · 文意'}</div>
      </div>
      <span className="text-xs text-slate-400">{step + 1} / {scenes.length}</span>
    </div>
    <div className="mt-5 space-y-2">
      {scene.lines.map((line, lineIndex) => <p key={lineIndex} className="text-[clamp(22px,2.1vw,32px)] font-semibold leading-relaxed" style={{ fontFamily: "STSong, SimSun, 'Songti SC', serif" }}>
        {line.map((token, tokenIndex) => token.focus
          ? <mark key={tokenIndex} className="rounded-md bg-amber-200/90 px-1.5 text-slate-950" style={{ opacity: .35 + .65 * reveal }}>{token.text}</mark>
          : <span key={tokenIndex}>{token.text}</span>)}
      </p>)}
    </div>
    <div className="mt-5 grid gap-3 sm:grid-cols-3">
      {scene.notes.map((note, noteIndex) => <div key={note.label} className="rounded-xl border border-white/10 bg-white/5 px-4 py-3" style={{ opacity: reducedMotion ? 1 : Math.max(.25, Math.min(1, (reveal - noteIndex * .12) / .55)) }}>
        <span className="text-[11px] font-semibold text-amber-200">{note.label}</span>
        <p className="mt-1 text-sm leading-6 text-slate-200">{note.text}</p>
      </div>)}
    </div>
    <p className="mt-4 rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-sm leading-6 text-slate-100" style={{ opacity: reducedMotion ? 1 : .35 + .65 * reveal }}>{scene.summary}</p>
  </div>
}

export default function SceneVisual({ kind, step, progress, reducedMotion }: SceneVisualProps) {
  return <div data-testid={`lesson-visual-${kind}`} className="lesson-canvas relative flex min-h-[250px] items-center overflow-hidden rounded-2xl border border-slate-700 bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 p-5 shadow-[0_20px_45px_rgb(15_23_42/0.15)] sm:min-h-[290px] sm:p-7">
    <div className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full bg-blue-500/10 blur-3xl" />
    <div className="relative w-full">
      {kind === 'domain' && <DomainVisual step={step} progress={progress} />}
      {kind === 'derivative' && <DerivativeVisual step={step} progress={progress} />}
      {kind === 'syntax' && <SyntaxVisual step={step} progress={progress} reducedMotion={reducedMotion} />}
      {kind === 'reading' && <ReadingVisual step={step} progress={progress} />}
      {(kind === 'classical-words' || kind === 'classical-syntax') && <ClassicalVisual kind={kind} step={step} progress={progress} reducedMotion={reducedMotion} />}
      <div className="mt-3 text-right text-xs text-slate-300"><CreatorSignature /></div>
    </div>
  </div>
}
