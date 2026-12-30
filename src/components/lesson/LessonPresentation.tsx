import { useId, useState } from 'react'
import type { LessonVisualKind } from './SceneVisual'
import type { LessonScene, LessonVisualData } from '../../data/lessonUnits'

const cues: Record<Exclude<LessonVisualKind, 'math-step'>, string[][]> = {
  domain: [
    ['观察这个式子：根号和分母各自有什么限制？', '根号内不能为负：先保留 x ≥ 1 的范围。', '分母不能为零：再挖去 2。两个条件要同时满足。'],
    ['只看根号内的 x − 1，先不处理分母。', 'x − 1 ≥ 0，移项得到 x ≥ 1。绿色范围向右展开。', '1 可以取，所以左端点用实心点；右侧一直延伸。'],
    ['已有范围是 x ≥ 1，但还不能直接写答案。', '让分母 x − 2 = 0，找到必须排除的数：2。', '空心点表示不能取。2 在绿色范围内，也必须挖去。'],
    ['先叠加限制：x ≥ 1，同时 x ≠ 2。', '用 2 把可用范围分成左右两段，两侧都不含 2。', '用并集连接：[1, 2) ∪ (2, +∞)。1 可取，2 不可取。'],
  ],
  derivative: [
    ['白点固定，绿点移动。先观察两点连成的割线。', '横向距离 h 在缩小，割线斜率也随之变化。', '两点仍未重合：这时算的是平均变化率。'],
    ['差商的分母是 h；化简前必须记住 h ≠ 0。', '展开分子：(1 + h)² − 1 = 2h + h²。', '约去 h 得到 2 + h。绿点越近，斜率越接近 2。'],
    ['绿色实线是割线，黄色虚线是目标切线。', 'h 趋近 0，割线逐渐靠近切线，但不直接令 h = 0。', '斜率趋于 2。这是 x = 1 处的瞬时变化率。'],
    ['把固定点移到 x = 2，同样观察相邻两点。', '差商化简成 4 + h；h 缩小时，斜率趋近 4。', '因此 f′(2) = 4。导数描述变化快慢，不是函数高度。'],
  ],
  syntax: [
    ['先读全句：主要在说谁？暂时不逐词翻译。', '找到 The students，再观察 joined 和 prepared 的区别。', 'who 引出的部分修饰 students；主句动作是 prepared。'],
    ['who joined the club yesterday 是对学生的补充说明。', '把这段修饰语暂时淡出，连接前后的主句。', 'The students prepared a short presentation. 主句仍完整。'],
    ['先分清主句与修饰语，再给主干标注角色。', '蓝色是主语，绿色是主句谓语，琥珀色是宾语。', '学生们准备了一份简短的展示。紫色从句补充“哪些学生”。'],
    ['换一句：这次主要在说 The book，而不是 Mia。', 'that Mia borrowed yesterday 修饰 book，可以暂时移开。', '主句谓语是 explains；borrowed 是从句里的动作。'],
  ],
  reading: [
    ['先读右侧问题：要找安静自习室的开放时间。', '沿高亮句定位 quiet room 对应的 The room。', '7:30 a.m. 是直接证据；不要和主图书馆或预订时间混淆。'],
    ['抓住题干关键词：quiet room 与 open。', '原文 The room opens 与题干对应，继续读到时间。', '证据给出 7:30 a.m.。用原文核对答案，而不是凭常识。'],
    ['问题换成 main library，不能直接抄自习室的时间。', 'earlier than 表示自习室早 30 分钟：7:30 + 30 分钟。', '主图书馆 8:00 a.m. 开门。先建立比较关系，再计算。'],
    ['定位 book a seat，找到预订的完整截止条件。', 'by 表示不晚于；the previous day 表示前一天。', '前一天晚上 8 点前。只看 8 p.m. 会漏掉日期限定。'],
  ],
  'classical-words': [
    ['先读整句，暂时不要逐字翻译。', '找出「故」和「新」，它们是相对的。', '「故」在这里指学过的知识。'],
    ['看到「之」，先问它替代了什么。', '「之」在动词「习」后面，指前面的内容。', '把原词带回：学过的内容。'],
    ['把「而」换成“却”或“然后”读一遍。', '前后是“别人不了解”与“自己不生气”的反差。', '所以「而」表示转折，译作“却”。'],
    ['把代词先换成前文出现的人或物。', '「其」指他们的，「之」指别人的优点。', '连成完整句子，就是选择别人的优点来学习。'],
  ],
  'classical-syntax': [
    ['先找“有”的宾语在哪里。', '“何陋”是“有”的宾语，却放到了动词前面。', '“之”是宾语前置的标志，还原为“有何陋”。'],
    ['看到“妻子”“绝境”，先别按今义理解。', '“妻子”是妻子和儿女，“绝境”是与外界隔绝的地方。', '把古今不同的词放回上下文，再翻译。'],
    ['“交通”能不能理解成今天的运输往来？', '这里说田间小路彼此交错相通。', '“无论”也不是“不管”，而是“更不必说”。'],
    ['先找句子里的关键动作和结果。', '“不积跬步”与“无以至千里”是前因后果。', '归纳文意时，要选同时符合前因和后果的概括。'],
  ],
}

function mathStepCues(visual?: LessonScene['visual'], step = 0, index = 0): string {
  const data: LessonVisualData | undefined = visual?.data
  const lines = data?.lines ?? []
  const focus = lines[step] ?? data?.caption ?? '先看题目给出的条件与目标。'
  const previous = step > 0 ? lines[step - 1] : data?.caption ?? '先明确这一步要解决的问题。'
  const next = lines[step + 1] ?? lines[step] ?? focus
  if (index === 0) return data?.caption ? `看这一步：${data.caption}` : `观察条件：${previous}`
  if (index === 1) return `跟着推演：${focus}`
  return `抓住结论：${next}`
}

export function TeachingCue({ kind, step, progress, visual }: { kind: LessonVisualKind; step: number; progress: number; visual?: LessonScene['visual'] }) {
  const index = progress < .3 ? 0 : progress < .8 ? 1 : 2
  const cueKey = `${kind}:${step}:${index}`
  const text = kind === 'math-step' ? mathStepCues(visual, step, index) : cues[kind][step][index]
  // Playback may render 30 times a second; only a new teaching cue animates.
  return <div key={cueKey} className="lesson-cue" data-cue-key={cueKey}>
    <span className="lesson-cue-label">{['观察问题', '跟着推演', '抓住结论'][index]}</span>
    <p>{text}</p>
    <span className="lesson-cue-count">{index + 1} / 3</span>
  </div>
}

export function LessonTranscript({ narration }: { narration: string }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  return <div className="lesson-transcript">
    <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)} className="lesson-transcript-toggle">
      <span>展开完整讲解 · 随时对照</span><span aria-hidden="true" className="lesson-transcript-chevron">⌄</span>
    </button>
    <div id={panelId} className="lesson-transcript-panel" data-open={open} aria-hidden={!open} inert={!open}>
      <div className="lesson-transcript-content"><p>{narration}</p></div>
    </div>
  </div>
}

export function LessonArtwork({ kind, formula }: { kind: LessonVisualKind; formula?: string }) {
  const classical = kind === 'classical-words' || kind === 'classical-syntax'
  const kicker = kind === 'classical-words' ? '把文言字词，放回句子' : kind === 'classical-syntax' ? '把文言句式，先还原再翻译' : kind === 'domain' || kind === 'derivative' || kind === 'math-step' ? '把抽象概念，看明白' : '把解题思路，拆开看'
  return <div className={`lesson-artwork lesson-artwork-${kind}`} aria-hidden="true" style={classical ? { background: 'radial-gradient(ellipse at 90% 0,#5b6f4f,transparent 65%),#24352f' } : undefined}>
    <span className="lesson-artwork-kicker">{kicker}</span>
    {kind === 'domain' && <><div className="lesson-art-formula">f(x) = <span className="lesson-fraction"><span>√(x − 1)</span><span>x − 2</span></span></div><svg viewBox="0 0 360 70"><path d="M20 35H340" stroke="#879bb8"/><path d="M100 35H330" stroke="#6ee7b7" strokeWidth="7" strokeLinecap="round"/><circle cx="100" cy="35" r="7" fill="#6ee7b7"/><circle cx="195" cy="35" r="8" fill="#142844" stroke="#fda4af" strokeWidth="3"/><text x="100" y="62" textAnchor="middle" fill="#cbd5e1">1</text><text x="195" y="62" textAnchor="middle" fill="#fda4af">2</text></svg></>}
    {kind === 'derivative' && <><div className="lesson-art-formula">距离更近，变化更清晰。</div><svg viewBox="0 0 360 100"><path d="M30 80H330M65 94V5" stroke="#879bb8"/><path d="M75 78Q195 84 275 8" stroke="#93c5fd" strokeWidth="3" fill="none"/><path d="M135 89L285 17" stroke="#6ee7b7" strokeWidth="2"/><circle cx="183" cy="66" r="5" fill="white"/><circle cx="255" cy="31" r="5" fill="#6ee7b7"/><text x="87" y="25" fill="#cbd5e1">y = x²</text></svg></>}
    {kind === 'syntax' && <div className="lesson-art-sentence"><span>The students<small>谁 · 主语</small></span><span>prepared<small>做什么 · 谓语</small></span><span>a presentation.<small>宾语</small></span></div>}
    {kind === 'reading' && <div className="lesson-art-reading"><span>When does the room open?</span><p>The room opens at <mark>7:30 a.m.</mark></p><small>问题关键词 → 原文证据 → 答案</small></div>}
    {kind === 'classical-words' && <div className="mt-5">
      <p className="text-[11px] font-semibold tracking-[.16em] text-amber-200">文言实词 · 代词 · 虚词</p>
      <p className="mt-2 text-[25px] font-semibold leading-relaxed text-white" style={{ fontFamily: "STSong, SimSun, 'Songti SC', serif" }}>温<mark className="rounded bg-amber-200 px-1 text-slate-900">故</mark>而知<mark className="rounded bg-amber-200 px-1 text-slate-900">新</mark></p>
      <p className="mt-2 text-xs leading-5 text-slate-300">把词放回句子，先找相对词与前文对象。</p>
    </div>}
    {kind === 'classical-syntax' && <div className="mt-5">
      <p className="text-[11px] font-semibold tracking-[.16em] text-amber-200">文言句式 · 古今异义</p>
      <p className="mt-2 text-[24px] font-semibold leading-relaxed text-white" style={{ fontFamily: "STSong, SimSun, 'Songti SC', serif" }}><span className="text-amber-200">何陋</span>之有 <span className="text-slate-400">→</span> 有<span className="text-amber-200">何陋</span></p>
      <p className="mt-2 text-xs leading-5 text-slate-300">先还原宾语位置，再把古今异义词放回上下文。</p>
    </div>}
    {kind === 'math-step' && <div className="lesson-art-math"><div className="lesson-art-formula">{formula ?? '一步一步，看清推导'}</div><div className="lesson-art-math-steps"><span>条件</span><span>方法</span><span>计算</span><span>检验</span></div><small>浙江专升本高等数学 · 分步互动讲解</small></div>}
    <span className="lesson-art-play">↗ 分步互动讲解</span>
  </div>
}
