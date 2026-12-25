import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import admissionsRaw from '../data/generated/admissions2026.json'
import { CONTROL_LINES_2026, CONTROL_LINE_SOURCE, admissionScoreText, canUseAdmissionReference, getAdmissionScore, getTargetAdmissionScore } from '../data/admissionScores2026'
import { Badge, Button, Card, Page, PageHeader, fieldClass, labelClass } from '../components/ui'
import { useAppStore } from '../store/appStore'
import { pushToast } from '../store/toastStore'
import { parseVolunteerGoal } from '../utils/volunteerGoal'
import { db } from '../db/db'

interface Plan {
  category: string; institutionCode: string; institutionName: string; majorCode: string; majorName: string
  totalPlan: number; generalPlan: number; exemptPlan: number; tuition: number; englishRequirement: string; notes: string
}
interface Solicitation { category: string; institutionCode: string; majorCode: string; plan: number }
interface SourceMajor { code: string; name: string; categories: string[] }
const admissions = admissionsRaw as { generatedAt: string; sources: Record<string, { page: string }>; plans: Plan[]; solicitation: Solicitation[]; sourceMajors: SourceMajor[] }
const planId = (plan: Pick<Plan, 'category' | 'institutionCode' | 'majorCode'>) => `${plan.category}|${plan.institutionCode}|${plan.majorCode}`

const sourceMajorAllowed = (plan: Plan, sourceMajor: string) => {
  const match = plan.notes.match(/高职高专阶段所学专业为(.+?)的考生可报考/s)
  if (!match) return true
  return match[1].split(/[、，,]/).map((name) => name.trim()).includes(sourceMajor)
}

export default function VolunteerGoal() {
  const settings = useAppStore((state) => state.settings)
  const setSetting = useAppStore((state) => state.setSetting)
  const initial = parseVolunteerGoal(settings.volunteerGoalV1)
  const [sourceQuery, setSourceQuery] = useState(initial.sourceMajorName ? `${initial.sourceMajorCode} ${initial.sourceMajorName}` : '')
  const [sourceMajor, setSourceMajor] = useState<SourceMajor | null>(() => admissions.sourceMajors.find((major) => major.code === initial.sourceMajorCode && major.name === initial.sourceMajorName) || null)
  const [category, setCategory] = useState(initial.category)
  const [targetSchool, setTargetSchool] = useState(settings.targetSchool || '')
  const [targetMajor, setTargetMajor] = useState(settings.targetMajor || '')
  const [targetScore, setTargetScore] = useState(settings.targetScore || '')
  const [targetIdentity, setTargetIdentity] = useState(settings.targetAdmissionPlanId || '')
  const [selections, setSelections] = useState(initial.selections)
  const [mode, setMode] = useState<'general' | 'solicitation'>('general')
  const [filter, setFilter] = useState('')
  const [scoreFilter, setScoreFilter] = useState('all')
  const [pendingTarget, setPendingTarget] = useState<string | null>(null)
  const targetWriteRef = useRef(false)

  const suggestions = sourceQuery.trim().length > 0
    ? admissions.sourceMajors.filter((major) => `${major.code}${major.name}`.toLowerCase().includes(sourceQuery.replace(/\s/g, '').toLowerCase())).slice(0, 8)
    : []
  const solicitationMap = new Map(admissions.solicitation.map((item) => [`${item.category}|${item.institutionCode}|${item.majorCode}`, item.plan]))
  const eligible = sourceMajor && category
    ? admissions.plans.filter((plan) => plan.category === category && sourceMajorAllowed(plan, sourceMajor.name))
    : []
  const visible = eligible.filter((plan) => {
    if (mode === 'solicitation' && !solicitationMap.has(planId(plan))) return false
    const score = getAdmissionScore(plan, mode === 'solicitation' ? 'solicitation' : 'first_parallel')
    if (scoreFilter === 'verified' && !canUseAdmissionReference(score)) return false
    if (scoreFilter === 'pending' && (!score || score.score === null || canUseAdmissionReference(score))) return false
    if (scoreFilter === 'missing' && score?.score != null) return false
    const query = filter.trim().toLowerCase()
    return !query || `${plan.institutionName}${plan.majorName}`.toLowerCase().includes(query)
  })
  const selectedPlans = selections.map((id) => admissions.plans.find((plan) => planId(plan) === id)).filter((plan): plan is Plan => Boolean(plan))
  const targetPlanScore = getTargetAdmissionScore(targetSchool, targetMajor, targetIdentity || undefined)
  const savedTargetPlans = admissions.plans.filter(item => item.institutionName === settings.targetSchool && item.majorName === settings.targetMajor)
  const savedTargetId = settings.targetAdmissionPlanId || (savedTargetPlans.length === 1 ? planId(savedTargetPlans[0]) : '')

  const chooseMajor = (major: SourceMajor) => {
    setSourceMajor(major)
    setSourceQuery(`${major.code} ${major.name}`)
    setCategory(major.categories.length === 1 ? major.categories[0] : '')
  }
  const toggleSelection = (id: string) => {
    if (selections.includes(id)) return setSelections((items) => items.filter((item) => item !== id))
    if (selections.length >= 8) return pushToast({ icon: '⚠️', title: '模拟志愿最多 8 个' })
    setSelections((items) => [...items, id])
  }
  const move = (index: number, delta: number) => {
    const next = [...selections]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    setSelections(next)
  }
  const setAsTarget = async (plan: Plan) => {
    if (targetWriteRef.current) return
    targetWriteRef.current = true
    setPendingTarget(planId(plan))
    const previousSettings = useAppStore.getState().settings
    try {
      // One target is a single local commit; the existing sync hooks queue it normally.
      await db.transaction('rw', db.settings, async () => {
        await Promise.all([
          setSetting('targetSchool', plan.institutionName),
          setSetting('targetMajor', plan.majorName),
          setSetting('targetAdmissionPlanId', planId(plan)),
        ])
      })
      setTargetSchool(plan.institutionName)
      setTargetMajor(plan.majorName)
      setTargetIdentity(planId(plan))
      pushToast({ icon: '✓', title: '已设为志愿目标', desc: `${plan.institutionName} · ${plan.majorName}；学习目标分不会被历史分数覆盖。` })
    } catch {
      // setSetting updates memory optimistically, so restore the committed state on failure.
      try { await useAppStore.getState().load() } catch {
        useAppStore.setState((state) => ({ settings: { ...state.settings, targetSchool: previousSettings.targetSchool || '', targetMajor: previousSettings.targetMajor || '', targetAdmissionPlanId: previousSettings.targetAdmissionPlanId || '' } }))
      }
      pushToast({ icon: '⚠️', title: '志愿目标未保存', desc: '请稍后重试；原目标没有被替换。' })
    } finally {
      targetWriteRef.current = false
      setPendingTarget(null)
    }
  }
  const save = async () => {
    if (targetWriteRef.current) return
    const score = targetScore.trim()
    if (score && (!Number.isFinite(Number(score)) || Number(score) < 0 || Number(score) > 300)) {
      return pushToast({ icon: '⚠️', title: '目标分数需在 0 到 300 之间' })
    }
    const previousSettings = useAppStore.getState().settings
    targetWriteRef.current = true
    setPendingTarget('__save__')
    try {
      await db.transaction('rw', db.settings, async () => {
        await Promise.all([
          setSetting('targetSchool', targetSchool.trim()),
          setSetting('targetMajor', targetMajor.trim()),
          setSetting('targetScore', score),
          setSetting('targetAdmissionPlanId', targetIdentity),
          setSetting('volunteerGoalV1', JSON.stringify({ schemaVersion: 1, sourceMajorCode: sourceMajor?.code || '', sourceMajorName: sourceMajor?.name || '', category, selections })),
        ])
      })
      pushToast({ icon: '✓', title: '志愿目标与模拟表已保存' })
    } catch {
      try { await useAppStore.getState().load() } catch { useAppStore.setState({ settings: previousSettings }) }
      pushToast({ icon: '⚠️', title: '方案未保存', desc: '请稍后重试；不会用部分设置替换原方案。' })
    } finally { targetWriteRef.current = false; setPendingTarget(null) }
  }

  return <Page width="wide" className="space-y-6">
    <PageHeader eyebrow="VOLUNTEER DESK" title="志愿目标" description="按浙江省教育考试院 2026 年专业对照表和招生计划筛选可报专业，并在网站内模拟志愿顺序。" actions={<><Link to="/score-lines" className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">分数线参考</Link><Button disabled={Boolean(pendingTarget)} onClick={save}>保存方案</Button></>} />

    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        <Card title="1. 确认生源专业与类别">
          <label htmlFor="source-major" className={labelClass}>高职高专专业名称或 6 位国标码</label>
          <input id="source-major" className={fieldClass} value={sourceQuery} onChange={(event) => { setSourceQuery(event.target.value); setSourceMajor(null); setCategory('') }} placeholder="如：510204 数字媒体技术" autoComplete="off" />
          {!sourceMajor && suggestions.length > 0 && <div className="mt-2 overflow-hidden rounded-lg border border-slate-200">{suggestions.map((major) => <button type="button" key={`${major.code}-${major.name}`} onClick={() => chooseMajor(major)} className="flex w-full items-center justify-between border-b border-slate-100 px-3 py-2 text-left text-sm last:border-0 hover:bg-blue-50"><span><span className="font-mono text-slate-400">{major.code}</span> {major.name}</span><span className="text-xs text-slate-400">{major.categories.join(' / ')}</span></button>)}</div>}
          {sourceQuery && !sourceMajor && suggestions.length === 0 && <p className="mt-2 text-xs text-amber-600">未在 2026 官方应届毕业生专业对照表中找到精确匹配，请核对学籍专业名称或国标码。</p>}
          {sourceMajor && <div className="mt-4 rounded-lg bg-blue-50 p-4"><div className="text-sm font-medium text-slate-900">{sourceMajor.code} {sourceMajor.name}</div><div className="mt-3 flex flex-wrap gap-2">{sourceMajor.categories.map((item) => <button type="button" key={item} onClick={() => setCategory(item)} className={`rounded-lg border px-3 py-2 text-sm font-medium ${category === item ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-200 bg-white text-blue-700'}`}>{item}</button>)}</div>{sourceMajor.categories.length > 1 && !category && <p className="mt-2 text-xs text-blue-700">该专业可对应多个类别。报名时只能选择其中 1 类，请先确认。</p>}</div>}
        </Card>

        <Card title="2. 可报院校与专业" action={<div className="flex rounded-lg bg-slate-100 p-1"><button type="button" onClick={() => setMode('general')} className={`rounded-md px-3 py-1.5 text-xs ${mode === 'general' ? 'bg-white font-medium shadow-sm' : 'text-slate-500'}`}>普通计划</button><button type="button" onClick={() => setMode('solicitation')} className={`rounded-md px-3 py-1.5 text-xs ${mode === 'solicitation' ? 'bg-white font-medium shadow-sm' : 'text-slate-500'}`}>征求计划</button></div>} padding="none">
          <div className="border-b border-slate-200 px-5 pb-4">
            <div className="flex flex-col gap-2 sm:flex-row"><input aria-label="筛选院校或本科专业" className={`${fieldClass} min-w-0 flex-1`} value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="筛选院校或本科专业" /><select aria-label="分数核验状态" className={`${fieldClass} sm:w-40`} value={scoreFilter} onChange={event => setScoreFilter(event.target.value)}><option value="all">全部核验状态</option><option value="verified">官网已核验</option><option value="pending">分数待核验</option><option value="missing">缺失或待匹配</option></select></div>
            {category && <p className="mt-2 text-xs text-slate-500">{category}省控线 {CONTROL_LINES_2026[category]} 分 · 当前筛选 {visible.length} 项</p>}
            {mode === 'solicitation' && <p role="status" className="mt-2 text-xs leading-5 text-amber-700">征求志愿是独立批次；当前没有已核验的征求分数，不沿用首轮分数。</p>}
          </div>
          <div className="max-h-[700px] overflow-y-auto">
            {visible.map((plan) => {
              const id = planId(plan)
              const score = getAdmissionScore(plan, mode === 'solicitation' ? 'solicitation' : 'first_parallel')
              const solicitationCount = solicitationMap.get(id)
              const isTarget = pendingTarget !== id && savedTargetId === id
              return <div key={id} data-testid="volunteer-plan" data-plan-id={id} data-school={plan.institutionName} data-major={plan.majorName} className={`border-b border-slate-100 px-5 py-4 last:border-0 ${isTarget ? 'bg-blue-50/50' : ''}`}>
                <div className="flex flex-col items-stretch gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-slate-900">{plan.institutionName}</span><Badge>{plan.institutionCode}</Badge>{solicitationCount !== undefined && <Badge color="bg-amber-100 text-amber-700">征求 {solicitationCount} 人</Badge>}{isTarget && <Badge color="bg-blue-100 text-blue-700">当前目标</Badge>}</div>
                    <div className="mt-1 text-sm text-slate-700">{plan.majorName} <span className="font-mono text-xs text-slate-400">{plan.majorCode}</span></div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500"><span>普通计划 {plan.generalPlan}</span><span>学费参考 ¥{plan.tuition.toLocaleString()}/年</span></div>
                    <div data-testid="admission-score" data-verification={score?.verification || 'missing'} className={`mt-2 text-xs leading-5 ${canUseAdmissionReference(score) ? 'text-emerald-700' : score?.score != null ? 'text-amber-700' : 'text-slate-500'}`}>
                      {score?.source ? <a href={score.source} target="_blank" rel="noreferrer" className="font-medium hover:underline">{admissionScoreText(score)}</a> : <span>{mode === 'solicitation' ? '2026 征求批次院校线暂缺' : admissionScoreText(score)}</span>}
                      {score?.campus && <p>{score.campus}</p>}
                      {score?.notes && <details className="mt-1"><summary className="cursor-pointer">来源与核验说明</summary><p>{score.sourceLabel} · 发布 {score.publishedAt} · 核对 {score.checkedAt}</p><p>{score.notes}</p></details>}
                    </div>
                    {plan.englishRequirement !== '无' && <p className="mt-2 text-xs text-amber-700">英语要求：{plan.englishRequirement}</p>}
                    {plan.notes && <details className="mt-2 text-xs text-slate-500"><summary className="cursor-pointer">查看官方备注</summary><p className="mt-1 leading-5">{plan.notes}</p></details>}
                  </div>
                  <div className="grid w-full shrink-0 grid-cols-1 gap-2 sm:w-auto sm:min-w-[148px]">
                    {isTarget ? <span data-testid="current-volunteer-target" role="status" aria-label={`当前志愿目标：${plan.institutionName} · ${plan.majorName}`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-100 px-4 text-sm font-semibold text-blue-800">
                      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4 shrink-0"><path d="m5 12 4 4L19 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      已设为目标
                    </span> : <Button data-testid="set-volunteer-target" variant="primary" size="lg" className="w-full whitespace-nowrap shadow-sm" aria-label={`设为志愿目标：${plan.institutionName} · ${plan.majorName}`} disabled={Boolean(pendingTarget)} aria-busy={pendingTarget === id} onClick={() => setAsTarget(plan)}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4 shrink-0"><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><path d="M12 10v4m-2-2h4" strokeLinecap="round" /></svg>
                      {pendingTarget === id ? '设置中…' : '设为志愿目标'}
                    </Button>}
                    <Button variant="secondary" size="md" className="w-full whitespace-nowrap" aria-label={`${selections.includes(id) ? '移除志愿' : '加入志愿'}：${plan.institutionName} · ${plan.majorName}`} onClick={() => toggleSelection(id)}>{selections.includes(id) ? '移除志愿' : '加入志愿'}</Button>
                  </div>
                </div>
              </div>
            })}
            {visible.length === 0 && <div className="px-5 py-8 text-center text-sm text-slate-400">{category ? '当前条件下没有匹配计划' : '完成上一步后显示可报计划'}</div>}
          </div>
        </Card>
      </div>

      <div className="space-y-6 xl:sticky xl:top-8">
        <Card title="志愿目标">
          <div className="space-y-4">
            <div><label htmlFor="target-school" className={labelClass}>目标院校</label><input id="target-school" className={fieldClass} value={targetSchool} onChange={(event) => { setTargetSchool(event.target.value); setTargetMajor(''); setTargetIdentity('') }} placeholder="从左侧选择或手动填写" /></div>
            <div><label htmlFor="target-major" className={labelClass}>目标专业</label><input id="target-major" className={fieldClass} value={targetMajor} onChange={(event) => { setTargetMajor(event.target.value); setTargetIdentity('') }} placeholder="从左侧选择后自动填写" /></div>
            <div><label htmlFor="target-score" className={labelClass}>目标分数（满分 300）</label><input id="target-score" type="number" min={0} max={300} className={fieldClass} value={targetScore} onChange={(event) => setTargetScore(event.target.value)} /></div>
            <div className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600"><p>{admissionScoreText(targetPlanScore)}</p>{targetPlanScore?.campus && <p>{targetPlanScore.campus}</p>}{targetPlanScore?.notes && <p className="mt-1">{targetPlanScore.notes}</p>}{canUseAdmissionReference(targetPlanScore) && <button type="button" data-testid="use-admission-reference" onClick={() => setTargetScore(String(targetPlanScore.score))} className="mt-2 rounded-md px-2 py-1.5 font-medium text-blue-700 hover:bg-blue-50">使用已核验参考分作为目标</button>}</div>
          </div>
        </Card>
        <Card title={`3. 模拟志愿表 ${selections.length}/8`}>
          <div className="space-y-2">{selectedPlans.map((plan, index) => <div key={planId(plan)} className="rounded-lg border border-slate-200 p-3"><div className="flex items-start gap-2"><span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-slate-900 text-xs font-bold text-white">{index + 1}</span><div className="min-w-0 flex-1"><div className="truncate text-sm font-medium text-slate-900">{plan.institutionName}</div><div className="truncate text-xs text-slate-500">{plan.majorName}</div></div></div><div className="mt-2 flex justify-end gap-1"><button type="button" aria-label="上移" onClick={() => move(index, -1)} disabled={index === 0} className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 disabled:opacity-30">↑</button><button type="button" aria-label="下移" onClick={() => move(index, 1)} disabled={index === selections.length - 1} className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 disabled:opacity-30">↓</button><button type="button" onClick={() => toggleSelection(planId(plan))} className="rounded px-2 py-1 text-xs text-rose-600 hover:bg-rose-50">移除</button></div></div>)}{selectedPlans.length === 0 && <div className="py-8 text-center text-sm text-slate-400">从左侧加入院校专业</div>}</div>
          <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-400">仅供模拟，不会提交至考试院；登录后保存的方案随账号自动同步。征求志愿官方规则为最多 8 个，一所学校的一个专业作为一个志愿单位。</p>
        </Card>
        <Card title="数据依据" variant="subtle"><div className="space-y-2 text-xs leading-5"><a className="block text-blue-600 hover:underline" href={admissions.sources.mapping.page} target="_blank" rel="noreferrer">2026 专业对照表</a><a className="block text-blue-600 hover:underline" href={admissions.sources.plan.page} target="_blank" rel="noreferrer">2026 招生计划</a><a className="block text-blue-600 hover:underline" href={admissions.sources.solicitation.page} target="_blank" rel="noreferrer">2026 征求志愿计划</a><a className="block text-blue-600 hover:underline" href={CONTROL_LINE_SOURCE} target="_blank" rel="noreferrer">2026 各类别省控线</a></div></Card>
      </div>
    </div>
  </Page>
}
