import { useEffect, useRef, useState } from 'react'
import { Button, Dialog } from './ui'
import type { Check, Unit } from '../data/studyUnits'
import { cacheOwner } from '../db/account'
import { saveStudy } from '../db/studyCenter'
import { changePaper, gradeStep, isOver, TEST_MS, type Paper, type Row, type StepState } from '../utils/studyCenter'

type Props = { unit: Unit; rows: Row[]; close: () => void }
const letters = 'ABCD'
const saveError = '未能保存，可能有其他页面更新了进度。请关闭后重新打开，并检查存档状态。'

function Choices({ check, pick, choose, locked, reveal }: {
  check: Check; pick: number; choose?: (n: number) => void; locked?: boolean; reveal?: boolean
}) {
  return <fieldset className="sc-options">
    <legend>{check.prompt}</legend>
    {check.options.map((option, i) => <button key={i} aria-pressed={i === pick}
      data-result={reveal ? i === check.correct ? 'yes' : i === pick ? 'no' : undefined : undefined}
      disabled={locked || !choose} onClick={() => choose?.(i)}>
      <span>{letters[i]}</span>{option}
    </button>)}
  </fieldset>
}

function Explanation({ check, pick }: { check: Check; pick: number }) {
  return <div className="sc-answer" data-right={pick === check.correct} role="status">
    <b>{pick === check.correct ? '回答正确' : pick < 0 ? '未作答' : '再看一下'} · 正确答案 {letters[check.correct]}</b>
    <p>{check.why}</p>
  </div>
}

export function StudyQuestion({ unit, rows, state, next, close }: Props & {
  state: StepState; next: (retry: boolean) => void
}) {
  const { step, mode, stage, last } = state
  const [pick, setPick] = useState(mode === 'read' ? last!.pick : -1)
  const [shown, setShown] = useState(mode === 'read')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const feedback = useRef<HTMLDivElement>(null)
  const check = step[stage]
  const correct = pick === check.correct
  const isReview = stage === 'delayed'
  const title = mode === 'read' ? '回顾' : mode === 'repair' ? '订正' : isReview ? '隔日复测' : step.kind
  useEffect(() => {
    if (shown && mode !== 'read') feedback.current?.scrollIntoView({ block: 'nearest' })
  }, [shown, mode])

  async function submit() {
    if (busy || shown || pick < 0) return
    setBusy(true)
    try {
      await saveStudy(unit, step.id, rows, now => gradeStep(step, state.log, stage, pick, now))
      setShown(true)
    } catch { setError(saveError) } finally { setBusy(false) }
  }

  return <Dialog title={step.title} description={title + ' · ' + unit.title + (cacheOwner ? '' : ' · 访客仅存本机')} onClose={() => !busy && close()}
    footer={shown ? <>
      <Button variant="secondary" onClick={close}>返回单元</Button>
      {mode !== 'read' && <Button onClick={() => {
        if (!correct && mode === 'repair') { setPick(-1); setShown(false) }
        else next(!correct)
      }}>{correct ? '下一步' : '重新订正'}</Button>}
    </> : <Button onClick={submit} disabled={pick < 0 || busy || !!error}>{busy ? '保存中…' : '核对答案'}</Button>}>
    {step.tip && !isReview && !shown && <div className="sc-note">
      <b>先理解</b><p>{step.tip}</p><b>看例题</b><p>{step.example}</p>
    </div>}
    {mode === 'repair' && !shown && <p className="sc-hint">再试一次。订正会保留原来的作答记录。</p>}
    <Choices check={check} pick={pick} choose={setPick} locked={shown || busy} reveal={shown} />
    {shown && <div ref={feedback}>
      <Explanation check={check} pick={pick} />
      {mode === 'read' && last?.correctedAt && <p className="sc-hint">上面是首次选择，之后已订正。</p>}
      {mode === 'read' && isReview && <details className="sc-hint"><summary>查看原题和首次答案</summary>
        <Choices check={step.initial} pick={state.log.initial!.pick} reveal />
        <Explanation check={step.initial} pick={state.log.initial!.pick} />
      </details>}
    </div>}
    {error && <p role="alert" className="sc-hint">{error}</p>}
  </Dialog>
}

export function Checkpoint({ unit, rows, paper, close, question }: Props & { paper?: Paper; question?: number }) {
  const [now, setNow] = useState(Date.now)
  const [index, setIndex] = useState(question ?? Math.max(0, paper?.picks.indexOf(-1) ?? 0))
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const size = unit.steps.length
  const over = !!paper && isOver(paper, now)
  const remaining = paper ? Math.max(0, Math.ceil((paper.start + TEST_MS - now) / 1000)) : 0
  const clock = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0')
  const unanswered = paper?.picks.filter(p => p < 0).length ?? size
  const score = unit.steps.filter(({ test }, i) => test.correct === paper?.picks[i]).length

  useEffect(() => {
    if (!paper || over) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [paper, over])

  async function update(action: 'start' | 'finish' | number) {
    if (busy || over || error) return
    setBusy(true)
    try {
      await saveStudy(unit, 'test', rows, at => {
        if (!paper && action === 'start') return { start: at, picks: Array(size).fill(-1) }
        if (!paper || action === 'start') throw Error('测验记录已变化')
        return changePaper(paper, action === 'finish' ? action : { index, pick: action }, at)
      })
      setNow(Date.now())
      setConfirming(false)
      if (action === 'finish') setIndex(0)
    } catch { setError(saveError) } finally { setBusy(false) }
  }

  const check = unit.steps[index].test
  const locked = busy || !!error
  return <Dialog title={over ? '测验报告' : '单元限时测验'}
    description={unit.title + ' · 自编题 · ' + size + ' 题 / ' + TEST_MS / 60000 + ' 分钟'} onClose={() => !busy && close()}
    footer={!paper ? <Button onClick={() => update('start')} disabled={locked}>开始计时</Button>
      : over ? <Button onClick={close}>返回单元</Button>
        : confirming ? <>
          <Button onClick={() => setConfirming(false)} variant="secondary" disabled={busy}>继续答题</Button>
          <Button onClick={() => update('finish')} disabled={locked}>确认交卷</Button>
        </> : <>
          <Button onClick={() => setConfirming(true)} variant="secondary" disabled={locked}>交卷</Button>
          {index < size - 1 && <Button onClick={() => setIndex(index + 1)} disabled={locked}>下一题</Button>}
        </>}>
    {!paper ? <div className="sc-note"><b>独立完成一次新题测验</b>
      {!cacheOwner && <p>访客测验只保存在本设备，不会自动并入账号。</p>}
      <p>每题 1 分，未答不得分。交卷后可逐题看解析，成绩仅反映本单元这一次作答。</p>
      <p>每次选择都会保存。关闭页面仍会计时，到时按已保存的答案结算。本单元仅保留一次测验，请准备好再开始。</p></div>
      : <>
        <div className="sc-exam">
          <b>{over ? '答对 ' + score + ' / ' + size + ' 题' : '剩余 ' + clock}</b>
          <span>{over ? paper.finish ? '已交卷' : '时间到' : '已答 ' + (size - unanswered) + ' 题'}</span>
        </div>
        <div className="sc-sheet">{paper.picks.map((pick, i) =>
          <button key={i} aria-label={'第 ' + (i + 1) + ' 题，' + (pick < 0 ? '未答' : over ? pick === unit.steps[i].test.correct ? '答对' : '答错' : '已答')}
            aria-pressed={index === i} data-state={pick < 0 ? 'empty' : over && unit.steps[i].test.correct !== pick ? 'miss' : 'done'}
            disabled={busy} onClick={() => { setIndex(i); setConfirming(false) }}>{i + 1}</button>)}</div>
        {confirming && !over ? <p className="sc-hint">{unanswered ? '还有 ' + unanswered + ' 题未答。' : '已完成全部题目。'}交卷后不能修改，确定交卷吗？</p>
          : <div key={index}>
            {over && <b className="sc-hint">{unit.steps[index].title}</b>}
            <Choices check={check} pick={paper.picks[index]} choose={update} locked={over || locked} reveal={over} />
            {over && <Explanation check={check} pick={paper.picks[index]} />}
          </div>}
      </>}
    {error && <p role="alert" className="sc-hint">{error}</p>}
  </Dialog>
}
