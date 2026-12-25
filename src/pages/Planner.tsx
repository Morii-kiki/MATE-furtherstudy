import { dailyPresets } from '../utils/studyGuide'
import { useLocation } from 'react-router-dom'
import { useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { format, startOfWeek, addDays, addWeeks, subWeeks } from 'date-fns'
import { db } from '../db/db'
import type { StudyTask, Course, TaskType } from '../db/types'
import { todayStr, weekdayCN } from '../utils'
import { useAppStore } from '../store/appStore'
import { Button, Card, Dialog, Page, PageHeader, SegmentedControl, fieldClass, labelClass } from '../components/ui'
import { subjectMeta } from '../data/subjectMeta'
import { unlockAchievement } from '../utils/achievements'
import { completeTask, reopenTask, removeTaskOccurrence, saveRecurringRule, setRecurringRuleState, ensureRecurringTasks } from '../utils/tasks'
import { syncQuiet } from '../utils/sync'
import { parseRecurringRules, RECURRING_TASKS_KEY, recurringLabel, validTaskDate, validateRecurringInput, type RecurringTaskRule, type TaskFrequency } from '../utils/taskRecurrence'
import { useRecurringCalendar } from '../utils/useRecurringCalendar'

const TASK_TYPES: Record<TaskType, string> = { vocab: '背单词', grammar: '语法', reading: '阅读', math: '数学练习', exam: '模拟考', review: '错题复习', other: '其他' }
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0]

export default function Planner() {
  const { state } = useLocation()
  const preset = dailyPresets.find(item => item.type === state?.daily)
  const [weekStart, setWeekStart] = useState<Date>(startOfWeek(new Date(), { weekStartsOn: 1 }))
  const [selectedDate, setSelectedDate] = useState(todayStr())
  const [showAdd, setShowAdd] = useState(Boolean(preset))
  const [editingRule, setEditingRule] = useState<RecurringTaskRule | null>(null)
  const [addDate, setAddDate] = useState(todayStr())
  const [title, setTitle] = useState<string>(preset?.title ?? '')
  const [subject, setSubject] = useState<Course>(preset?.subject ?? 'english')
  const [type, setType] = useState<TaskType>(preset?.type ?? 'vocab')
  const [duration, setDuration] = useState<number>(preset?.duration ?? 30)
  const [repeat, setRepeat] = useState<'once' | TaskFrequency>(preset ? 'daily' : 'once')
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5])
  const [endDate, setEndDate] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [endingRule, setEndingRule] = useState<RecurringTaskRule | null>(null)
  const addXp = useAppStore((s) => s.addXp)
  const weekDates = useMemo(() => Array.from({ length: 7 }, (_, i) => format(addDays(weekStart, i), 'yyyy-MM-dd')), [weekStart])
  const { today, error: generationError } = useRecurringCalendar(weekDates)
  const tasks = useLiveQuery(() => db.tasks.toArray(), [], [])
  const ruleRaw = useLiveQuery(async () => (await db.settings.get(RECURRING_TASKS_KEY))?.value, [])
  const rules = useMemo(() => parseRecurringRules(ruleRaw), [ruleRaw])
  const availableRules = rules.filter(rule => rule.state !== 'ended')
  const recent14 = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const date = format(addDays(new Date(`${today}T12:00:00`), i - 13), 'yyyy-MM-dd')
    const list = tasks.filter(task => task.date === date)
    return { date, total: list.length, done: list.filter(task => task.status === 'done').length }
  }), [tasks, today])
  const selectedTasks = tasks.filter(task => task.date === selectedDate).sort((a, b) => ({ todo: 0, done: 1, skipped: 2 }[a.status] - { todo: 0, done: 1, skipped: 2 }[b.status]))
  const selectedDone = selectedTasks.filter(task => task.status === 'done').length
  const selectedMinutes = selectedTasks.filter(task => task.status !== 'skipped').reduce((sum, task) => sum + task.duration, 0)
  const weekLabel = `${format(weekStart, 'M月d日')} - ${format(addDays(weekStart, 6), 'M月d日')}`

  const run = async (work: () => Promise<unknown>) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError('')
    try { await work() } catch (reason) { setError(reason instanceof Error ? reason.message : '任务保存失败，请重试') }
    finally { busyRef.current = false; setBusy(false) }
  }
  const openAdd = (date: string, daily = false) => {
    setEditingRule(null); setAddDate(date); setTitle(''); setSubject('english'); setType('vocab'); setDuration(30)
    setRepeat(daily ? 'daily' : 'once'); setWeekdays([1, 2, 3, 4, 5]); setEndDate(''); setError(''); setShowAdd(true)
  }
  const openEdit = (rule: RecurringTaskRule) => {
    setEditingRule(rule); setAddDate(rule.startDate); setTitle(rule.title); setSubject(rule.subject); setType(rule.type); setDuration(rule.duration)
    setRepeat(rule.frequency); setWeekdays(rule.weekdays); setEndDate(rule.endDate || ''); setError(''); setShowAdd(true)
  }
  const input = { title, subject, type, duration, frequency: repeat === 'once' ? 'daily' as const : repeat, weekdays, startDate: addDate, endDate: repeat === 'once' ? undefined : endDate || undefined }
  const validation = validateRecurringInput(input)
  const save = () => run(async () => {
    if (validation) throw new Error(validation)
    if (repeat === 'once') {
      if (!validTaskDate(addDate)) throw new Error('请选择有效日期')
      await db.tasks.add({ date: addDate, title: title.trim(), subject, type, duration, status: 'todo', createdAt: Date.now() })
    } else {
      await saveRecurringRule(input, editingRule?.id)
      await ensureRecurringTasks([today, ...weekDates], today)
    }
    setShowAdd(false); setSelectedDate(addDate >= today || repeat === 'once' ? addDate : today); syncQuiet()
  })
  const toggleTask = (task: StudyTask) => run(async () => { if (task.status === 'done') await reopenTask(task); else await completeTask(task, addXp) })
  const skipTask = (task: StudyTask) => run(async () => {
    await db.transaction('rw', db.tasks, async () => {
      const latest = await db.tasks.get(task.id!)
      if (!latest || latest.status === 'done') return
      await db.tasks.update(task.id!, { status: latest.status === 'skipped' ? 'todo' : 'skipped' })
    })
    if (task.status !== 'skipped') await unlockAchievement('first_skip')
    syncQuiet()
  })
  const changeState = (rule: RecurringTaskRule, state: RecurringTaskRule['state']) => run(async () => {
    await setRecurringRuleState(rule.id, state)
    await ensureRecurringTasks([today, ...weekDates], today)
    setEndingRule(null)
  })

  return (
    <Page width="wide" className="space-y-5">
      <PageHeader eyebrow="STUDY RHYTHM" title="计划任务" description="一次安排，保持每日学习节奏。重复任务自动进入今日计划。" actions={<><Button onClick={() => openAdd(selectedDate)} size="sm">+ 添加任务</Button><Button onClick={() => openAdd(today, true)} variant="secondary" size="sm">设定日常任务</Button></>} />
      {(error || generationError) && !showAdd && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error || generationError}</p>}

      <Card title="日常与周期任务" action={<span className="text-xs text-slate-400">{availableRules.length} 条规则</span>}>
        <p className="mb-3 text-xs leading-5 text-slate-500">登录后规则随账号保存到服务器。打开首页或计划页时生成当天任务；周视图仅预览未来 90 天内，不补生成离线期间的历史任务，也不会发送定时提醒。</p>
        {availableRules.length === 0 ? <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">不用每天重复添加。<button onClick={() => openAdd(today, true)} className="ml-1 font-medium text-blue-600">建立第一条日常任务 →</button></div> : <div className="space-y-2">
          {availableRules.map(rule => <div key={rule.id} data-testid="recurring-rule" className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 p-3">
            <div className="min-w-0 flex-1 basis-40"><div className="break-words text-sm font-semibold text-slate-800">{rule.title} <span className={`text-[11px] font-normal ${rule.state === 'paused' ? 'text-amber-600' : rule.endDate && rule.endDate < today ? 'text-slate-400' : 'text-blue-600'}`}>{rule.state === 'paused' ? '已暂停' : rule.endDate && rule.endDate < today ? '已到期' : '重复中'}</span></div><div className="mt-1 text-xs leading-5 text-slate-500">{subjectMeta[rule.subject].label} · {recurringLabel(rule)} · {rule.duration} 分钟<br />{rule.startDate} 起{rule.endDate ? `，至 ${rule.endDate}` : '，持续重复'}</div></div>
            <div className="flex flex-wrap gap-1.5"><Button size="sm" variant="quiet" disabled={busy} onClick={() => openEdit(rule)}>编辑</Button><Button size="sm" variant="secondary" disabled={busy} onClick={() => changeState(rule, rule.state === 'active' ? 'paused' : 'active')}>{rule.state === 'active' ? '暂停' : '恢复'}</Button><Button size="sm" variant="quiet" disabled={busy} onClick={() => setEndingRule(rule)}>结束</Button></div>
          </div>)}
        </div>}
      </Card>

      <section aria-label="周计划">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold text-slate-700">{weekLabel}</h2><div className="flex gap-1"><Button size="sm" variant="quiet" onClick={() => setWeekStart(subWeeks(weekStart, 1))}>← 上周</Button><Button size="sm" variant="secondary" onClick={() => { setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 })); setSelectedDate(today) }}>本周</Button><Button size="sm" variant="quiet" onClick={() => setWeekStart(addWeeks(weekStart, 1))}>下周 →</Button></div></div>
        <div className="grid grid-cols-7 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {weekDates.map(date => {
            const list = tasks.filter(task => task.date === date)
            const done = list.filter(task => task.status === 'done').length
            const selected = date === selectedDate
            return <button key={date} aria-label={`${date} 周${weekdayCN(date)} ${done}/${list.length} 项`} aria-pressed={selected} onClick={() => setSelectedDate(date)} className={`min-w-0 border-r border-slate-200 px-1 py-3 text-center last:border-r-0 sm:p-3 ${selected ? 'bg-blue-50 text-blue-700 shadow-[inset_0_-3px_0_#2563eb]' : 'text-slate-600 hover:bg-slate-50'}`}><span className="block text-[11px]">{date === today ? '今天' : `周${weekdayCN(date)}`}</span><span className="mt-1 block text-base font-bold">{date.slice(8)}</span><span className="mt-1 block text-[10px] tabular-nums text-slate-400">{done}/{list.length}</span></button>
          })}
        </div>
      </section>

      <Card padding="none" title={<span className="block min-w-0 break-words">{selectedDate} · 周{weekdayCN(selectedDate)}{selectedDate === today ? '（今天）' : ''}<span className="mt-1 block text-xs font-normal text-slate-400">{selectedDone}/{selectedTasks.length} 完成 · 预计 {selectedMinutes} 分钟{selectedDate > today ? ' · 未来预览，暂不能完成' : ''}</span></span>} action={<Button onClick={() => openAdd(selectedDate)} size="sm">+ 添加</Button>}>
        <div className="px-3 pb-4 sm:px-5">{selectedTasks.length === 0 ? <div className="py-10 text-center"><div className="mb-3 text-3xl">🗓️</div><p className="text-sm text-slate-400">这一天还没有安排任务</p><Button variant="quiet" className="mt-3" onClick={() => openAdd(selectedDate)}>+ 为这一天添加任务</Button></div> : <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {selectedTasks.map(task => <div key={task.id} data-testid="planner-task" className={`flex flex-wrap items-start gap-3 border-l-[3px] p-3 sm:p-4 ${task.subject === 'english' ? 'border-l-blue-500' : 'border-l-emerald-500'} ${task.status === 'done' ? 'bg-emerald-50/50' : task.status === 'skipped' ? 'bg-slate-50' : 'bg-white'}`}>
            <button aria-label={`${task.status === 'done' ? '撤销完成' : '完成任务'}：${task.title}`} disabled={busy || task.status === 'skipped' || task.date > today} onClick={() => toggleTask(task)} className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-xs disabled:opacity-50 ${task.status === 'done' ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 hover:border-blue-500'}`}>{task.status === 'done' && '✓'}</button>
            <div className="min-w-0 flex-1 basis-32"><div className={`break-words text-sm font-medium ${task.status === 'done' ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{task.title}</div><div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400"><span className={`rounded px-1.5 py-0.5 ${subjectMeta[task.subject].color}`}>{subjectMeta[task.subject].label}</span><span>{TASK_TYPES[task.type]}</span><span>{task.duration} 分钟</span>{task.recurrenceId && <span className="text-blue-500">↻ 周期任务</span>}{task.status === 'skipped' && <span className="text-amber-600">仅本次已跳过</span>}{task.completedAt && <span>完成于 {new Date(task.completedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>}</div></div>
            <div className="ml-9 flex w-full flex-wrap gap-1.5 sm:ml-0 sm:w-auto"><Button size="sm" variant="secondary" disabled={busy || task.status === 'done'} onClick={() => skipTask(task)}>{task.status === 'skipped' ? '恢复本次' : '跳过本次'}</Button>{(!task.recurrenceId || task.status === 'todo') && <Button size="sm" variant="quiet" disabled={busy} onClick={() => run(() => removeTaskOccurrence(task))}>{task.recurrenceId ? '移除本次' : '删除'}</Button>}</div>
          </div>)}
        </div>}</div>
      </Card>

      <Card title="任务量与完成率（近 14 天）">
        <div className="flex h-28 items-end gap-1">{recent14.map(day => { const height = day.total ? Math.max(12, day.total / Math.max(1, ...recent14.map(item => item.total)) * 64) : 0; return <div key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${day.date}：${day.done}/${day.total} 完成`}><span className="text-[9px] text-slate-400">{day.done}/{day.total}</span><div className="relative flex h-16 w-full items-end rounded-t bg-slate-100"><div className="w-full rounded-t bg-blue-300" style={{ height }} />{day.done > 0 && <div className="absolute bottom-0 w-full bg-emerald-400" style={{ height: height * day.done / day.total }} />}</div><span className={`text-[9px] ${day.date === today ? 'text-blue-600' : 'text-slate-400'}`}>{day.date.slice(8)}</span></div> })}</div><p className="mt-3 text-xs text-slate-400">蓝色：计划任务 · 绿色：已完成。不回填未使用网站时的任务。</p>
      </Card>

      {showAdd && <Dialog title={editingRule ? '编辑周期任务' : '添加学习任务'} description={editingRule ? '修改仅影响明日起未完成的任务，今天与已完成/跳过的历史保持不变。' : '日常任务只需设置一次；单次跳过不会影响下一次。'} onClose={() => { if (!busyRef.current) setShowAdd(false) }} footer={<><Button variant="secondary" disabled={busy} onClick={() => setShowAdd(false)}>取消</Button><Button disabled={busy || !!validation} onClick={save}>{busy ? '正在保存…' : editingRule ? '保存规则' : '添加任务'}</Button></>}>
        <div className="space-y-4">
          {error && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error}</p>}
          <div><label htmlFor="task-title" className={labelClass}>任务内容</label><input id="task-title" autoFocus maxLength={160} value={title} onChange={event => setTitle(event.target.value)} placeholder="如：背 20 个单词并复习昨天的生词" className={fieldClass} /></div>
          <div className="grid grid-cols-2 gap-3"><div><label htmlFor="task-subject" className={labelClass}>科目</label><select id="task-subject" value={subject} onChange={event => setSubject(event.target.value as Course)} className={fieldClass}><option value="english">英语</option><option value="math">高数</option><option value="chinese">语文</option></select></div><div><label htmlFor="task-type" className={labelClass}>任务类型</label><select id="task-type" value={type} onChange={event => setType(event.target.value as TaskType)} className={fieldClass}>{Object.entries(TASK_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div></div>
          <div><label htmlFor="task-duration" className={labelClass}>预计时长（分钟，5–480）</label><input id="task-duration" type="number" min={5} max={480} step={5} value={duration} onChange={event => setDuration(Number(event.target.value))} className={fieldClass} /></div>
          <div><div className={labelClass}>重复方式</div>{editingRule ? <select aria-label="重复方式" value={repeat} onChange={event => setRepeat(event.target.value as TaskFrequency)} className={fieldClass}><option value="daily">每天</option><option value="weekdays">工作日</option><option value="custom">自选周几</option></select> : <SegmentedControl value={repeat} onChange={setRepeat} options={[{ value: 'once', label: '仅一次' }, { value: 'daily', label: '每天' }, { value: 'weekdays', label: '工作日' }, { value: 'custom', label: '自选周几' }]} />}</div>
          {repeat === 'custom' && <div><div className={labelClass}>每周执行日期</div><div className="flex flex-wrap gap-1.5">{WEEKDAYS.map(day => <button key={day} type="button" aria-pressed={weekdays.includes(day)} onClick={() => setWeekdays(list => list.includes(day) ? list.filter(item => item !== day) : [...list, day])} className={`h-9 rounded-lg border px-2.5 text-xs ${weekdays.includes(day) ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-500'}`}>周{['日', '一', '二', '三', '四', '五', '六'][day]}</button>)}</div></div>}
          <div className={`grid gap-3 ${repeat === 'once' ? '' : 'sm:grid-cols-2'}`}><div><label htmlFor="task-date" className={labelClass}>{repeat === 'once' ? '任务日期' : '开始日期'}</label><input id="task-date" type="date" value={addDate} onChange={event => setAddDate(event.target.value)} className={`${fieldClass} min-w-0`} /></div>{repeat !== 'once' && <div><label htmlFor="task-end-date" className={labelClass}>结束日期（可不填）</label><input id="task-end-date" type="date" min={addDate} value={endDate} onChange={event => setEndDate(event.target.value)} className={`${fieldClass} min-w-0`} /></div>}</div>
          {validation && title.trim() && <p role="status" className="text-xs text-amber-700">{validation}</p>}
          {repeat !== 'once' && <p className="text-xs leading-5 text-slate-500">打开首页/计划页时自动生成今天任务；只有限预览未来，不自动补历史。暂停/结束保留今天与已完成、已跳过的记录。</p>}
        </div>
      </Dialog>}
      {endingRule && <Dialog title="结束这条周期规则？" description={`“${endingRule.title}”将停止生成。明日起未完成的预览任务会移除，今天及已完成/跳过的历史不会删除；之后可新建规则。`} onClose={() => { if (!busyRef.current) setEndingRule(null) }} footer={<><Button variant="secondary" disabled={busy} onClick={() => setEndingRule(null)}>取消</Button><Button variant="danger" disabled={busy} onClick={() => changeState(endingRule, 'ended')}>结束规则</Button></>}><p className="text-sm text-slate-600">这不会清空学习记录，也不会取消已获得的奖励。</p></Dialog>}
    </Page>
  )
}
