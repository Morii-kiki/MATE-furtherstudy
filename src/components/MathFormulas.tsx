import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { MATH_FORMULAS, MATH_FORMULA_MODULES, moduleLabel, type MathFormula } from '../data/mathFormulas'
import { pushToast } from '../store/toastStore'

type ModuleFilter = '全部' | (typeof MATH_FORMULA_MODULES)[number]['code']

const searchable = (item: MathFormula) => [
  item.title, item.expression, item.condition || '', item.note || '',
  item.example || '', item.keywords || '', moduleLabel(item.moduleCode), item.moduleCode,
  item.analysis ? Object.values(item.analysis).join(' ') : '',
].join(' ').toLowerCase()

const ANALYSIS_BLOCKS: { key: keyof NonNullable<MathFormula['analysis']>; label: string; hint: string }[] = [
  { key: 'symbols', label: '符号含义', hint: '先认清每个字母表示什么' },
  { key: 'reasoning', label: '推导原理', hint: '公式为什么成立' },
  { key: 'steps', label: '使用步骤', hint: '做题时怎么套、哪里容易错' },
  { key: 'example', label: '例题演算', hint: '代入具体数字走一遍' },
]

export default function MathFormulas() {
  const [query, setQuery] = useState('')
  const [module, setModule] = useState<ModuleFilter>('全部')
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set([MATH_FORMULAS[0].id]))
  const [copiedId, setCopiedId] = useState('')

  const keyword = query.trim().toLowerCase()
  const shown = useMemo(() => MATH_FORMULAS.filter((item) =>
    (module === '全部' || item.moduleCode === module) && (!keyword || searchable(item).includes(keyword))
  ), [module, keyword])

  const applyFilter = (nextQuery: string, nextModule: ModuleFilter) => {
    const nextKeyword = nextQuery.trim().toLowerCase()
    const nextShown = MATH_FORMULAS.filter((item) =>
      (nextModule === '全部' || item.moduleCode === nextModule) && (!nextKeyword || searchable(item).includes(nextKeyword))
    )
    setOpenIds(new Set((nextKeyword || nextModule !== '全部' ? nextShown : nextShown.slice(0, 1)).map((item) => item.id)))
    setQuery(nextQuery)
    setModule(nextModule)
  }

  const toggle = (id: string, open: boolean) => {
    setOpenIds((current) => {
      const next = new Set(current)
      if (open) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const copy = async (item: MathFormula) => {
    try {
      await navigator.clipboard.writeText(item.expression)
      setCopiedId(item.id)
      pushToast({ icon: '📋', title: '已复制公式', desc: item.title })
    } catch {
      pushToast({ icon: '!', title: '复制失败', desc: '请手动选中公式文本复制。' })
    }
  }

  return <div className="academy-list academy-reference">
    <h2 className="mb-1">公式</h2>
    <p className="mb-4 text-sm" style={{ color: 'var(--quiet)' }}>
      浙江专升本《高等数学》公式速查 · 按 M0–M9 考纲模块整理，点击展开查看公式解析、适用条件与易错要点（以当年公告为准）。
    </p>

    <div className="mb-4 flex flex-wrap items-center gap-3">
      <label className="flex min-w-[240px] flex-1 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm"
        style={{ borderColor: 'var(--line)', background: 'white', color: 'var(--quiet)' }}>
        <span className="sr-only">搜索公式名称、表达式或要点</span>
        <input value={query} onChange={(event) => applyFilter(event.target.value, module)}
          placeholder="搜索公式名称、表达式或要点" type="search"
          className="w-full bg-transparent text-sm outline-none placeholder:opacity-60"
          style={{ color: 'var(--ink)' }} />
      </label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="按考纲模块筛选公式">
        {(['全部', ...MATH_FORMULA_MODULES.map((item) => item.code)] as ModuleFilter[]).map((code) => (
          <button key={code} type="button" aria-pressed={module === code}
            onClick={() => applyFilter(query, code)} className="rounded-lg border px-3 py-2 text-xs font-semibold transition"
            style={module === code
              ? { borderColor: 'var(--pine)', background: 'var(--pine)', color: 'white' }
              : { borderColor: 'var(--line)', background: 'white', color: 'var(--quiet)' }}>
            {code === '全部' ? '全部' : `${code} ${moduleLabel(code)}`}
          </button>
        ))}
      </div>
    </div>

    <p className="mb-3 text-xs" style={{ color: 'var(--quiet)' }}>
      {shown.length ? `显示 ${shown.length} / ${MATH_FORMULAS.length} 条公式` : '没有匹配的公式'}
    </p>

    {shown.length ? shown.map((item) => <details key={item.id} data-formula-id={item.id}
      open={openIds.has(item.id)} onToggle={(event) => toggle(item.id, event.currentTarget.open)}
      className="mb-3 rounded-xl border px-5 py-4"
      style={{ borderColor: 'var(--line)', background: 'white' }}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
        <b className="text-base" style={{ color: 'var(--ink)' }}>{item.title}</b>
        <span className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
          style={{ background: 'var(--wash)', color: 'var(--pine)' }}>{item.moduleCode} · {moduleLabel(item.moduleCode)}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-xs opacity-60" style={{ color: 'var(--quiet)' }}>
          {item.expression.split('\n')[0]}
        </span>
      </summary>
      <div className="pt-4 text-sm leading-6" style={{ color: 'var(--ink)' }}>
        <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl border p-4 font-mono text-[15px] leading-7"
          style={{ borderColor: 'var(--line)', background: 'var(--wash)' }}>{item.expression}</pre>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void copy(item)} className="rounded-lg border px-3 py-1.5 text-xs font-semibold transition"
            style={{ borderColor: 'var(--line)', background: 'white', color: 'var(--pine)' }}>
            {copiedId === item.id ? '✓ 已复制' : '复制公式'}
          </button>
        </div>
        {item.analysis && <section className="mt-4" data-formula-analysis={item.id} aria-label={`${item.title} 公式解析`}>
          <div className="mb-3 flex items-center gap-2">
            <b className="text-sm font-bold" style={{ color: 'var(--pine)' }}>公式解析</b>
            <span className="h-px flex-1" style={{ background: 'var(--line)' }} />
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {ANALYSIS_BLOCKS.map((block) => (
              <div key={block.key} className="rounded-lg border px-3.5 py-3"
                data-analysis-block={block.key}
                style={{ borderColor: 'var(--line)', background: 'var(--wash)' }}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <b className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>{block.label}</b>
                  <span className="text-[11px] opacity-70" style={{ color: 'var(--quiet)' }}>{block.hint}</span>
                </div>
                <p className="mt-1.5 text-[13px] leading-6" style={{ color: 'var(--ink)' }}>{item.analysis?.[block.key]}</p>
              </div>
            ))}
          </div>
        </section>}
        {item.condition && <p className="mt-3"><b>适用条件：</b>{item.condition}</p>}
        {item.note && <p className="mt-2"><b>要点提醒：</b>{item.note}</p>}
        {item.example && <p className="mt-2"><b>例题：</b>{item.example}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          {item.lessonId && <Link to={`/lessons/${item.lessonId}`} className="font-semibold hover:underline" style={{ color: 'var(--pine)' }}>
            相关讲课 →
          </Link>}
          {item.topic && <Link to={`/practice?subject=math&topic=${item.topic}`} className="font-semibold hover:underline" style={{ color: 'var(--pine)' }}>
            本章练习 →
          </Link>}
        </div>
      </div>
    </details>) : <div role="status" className="rounded-xl border p-5" style={{ borderColor: 'var(--line)', background: 'white' }}>
      <p>未找到相关公式，请检查关键词或切换模块。</p>
      <button type="button" onClick={() => applyFilter('', '全部')} className="mt-3 rounded-lg px-4 py-2 text-sm font-semibold" style={{ background: 'var(--pine)', color: 'white' }}>清空筛选</button>
    </div>}

    <div className="mt-8 flex flex-wrap gap-3">
      <Link className="academy-action" to="/practice?subject=math">随机练习 →</Link>
      <Link className="academy-action" to="/lessons?subject=math">跟着学 →</Link>
    </div>
  </div>
}
