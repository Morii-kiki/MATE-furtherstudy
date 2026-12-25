import type { StudyStep, Unit } from '../data/studyUnits'

export const STUDY_PREFIX = 'studyCenter:v1:'
export const keyFor = (unit: Unit, id: string) => STUDY_PREFIX + unit.subject + ':' + id
export const TEST_MS = 8 * 60 * 1000
export type Answer = { pick: number; at: number; correctedAt?: number }
export type Log = { initial?: Answer; delayed?: Answer }
export type Stage = 'initial' | 'delayed'
export type Paper = { start: number; picks: number[]; finish?: number }
export type Row = { key: string; value: string }

const day = (at: number) => {
  const date = new Date(at)
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
}
const time = (n: number) => Number.isSafeInteger(n) && n > 0 && Number.isFinite(day(n))
const validPick = (n: number) => Number.isInteger(n) && n >= 0 && n < 4
const validAnswer = (a: Answer) => a && validPick(a.pick) && time(a.at)
  && (a.correctedAt === undefined || (time(a.correctedAt) && a.correctedAt >= a.at))

export function readLog(raw: string | undefined): Log {
  if (raw === undefined) return {}
  const entry: Log = JSON.parse(raw)
  if (!entry || !entry.initial || !validAnswer(entry.initial)
    || (entry.delayed !== undefined && (!validAnswer(entry.delayed)
      || day(entry.delayed.at) <= day(entry.initial.correctedAt ?? entry.initial.at)))) throw Error('学习记录格式异常')
  return entry
}

export function status(step: StudyStep, log: Log, now: number) {
  const { initial, delayed } = log
  const ready = !!initial && (initial.pick === step.initial.correct || !!initial.correctedAt)
  const due = ready && !delayed && day(now) > day(initial.correctedAt ?? initial.at)
  const stage: Stage = due || delayed ? 'delayed' : 'initial'
  const last = log[stage]
  const needsFix = !!last && last.pick !== step[stage].correct && !last.correctedAt
  const verified = delayed?.pick === step.delayed.correct
  const mode = needsFix ? 'repair' : due ? 'review' : !initial ? 'start' : 'read'
  const label = needsFix ? '待订正' : due ? '到期复测' : !initial ? '未开始'
    : verified ? '复测通过' : delayed ? '已订正 · 待巩固' : '待隔日复测'
  return { step, log, stage, last, mode, label, due, needsFix, verified, firstRight: initial?.pick === step.initial.correct } as const
}
export type StepState = ReturnType<typeof status>

export function gradeStep(step: StudyStep, log: Log, stage: Stage, pick: number, now: number): Log {
  const state = status(step, log, now)
  if (!time(now) || !validPick(pick) || state.stage !== stage || state.mode === 'read') throw Error('该题状态已更新')
  if (state.needsFix) {
    if (pick !== step[stage].correct) return log
    return { ...log, [stage]: { ...state.last, correctedAt: Math.max(state.last!.at, now) } }
  }
  return { ...log, [stage]: { pick, at: now } }
}

export function readPaper(raw: string | undefined, size: number): Paper | undefined {
  if (raw === undefined) return undefined
  const paper: Paper = JSON.parse(raw)
  if (!paper || !time(paper.start) || !Array.isArray(paper.picks) || paper.picks.length !== size
    || !paper.picks.every(p => p === -1 || validPick(p))
    || (paper.finish !== undefined && (!time(paper.finish) || paper.finish < paper.start || paper.finish > paper.start + TEST_MS))) {
    throw Error('测验记录格式异常')
  }
  return paper
}

export function isOver(paper: Paper, now: number) {
  return !!paper.finish || now >= paper.start + TEST_MS
}

export function changePaper(paper: Paper, action: 'finish' | { index: number; pick: number }, now: number): Paper {
  if (isOver(paper, now) || now < paper.start || !time(now)) throw Error('计时已结束或时间异常')
  if (action === 'finish') return { ...paper, finish: now }
  if (!Number.isInteger(action.index) || paper.picks[action.index] === undefined || !validPick(action.pick)) throw Error('无效选项')
  const picks = [...paper.picks]
  picks[action.index] = action.pick
  return { ...paper, picks }
}

export function summarize(unit: Unit, rows: Row[], now: number) {
  const byKey = new Map(rows.map(r => [r.key, r.value]))
  const states = unit.steps.map(step => status(step, readLog(byKey.get(keyFor(unit, step.id))), now))
  const attempted = states.filter(s => s.log.initial).length
  const firstRight = states.filter(s => s.firstRight).length
  const verified = states.filter(s => s.verified).length
  const today = { initial: 0, delayed: 0, corrections: 0 }
  for (const { log } of states) for (const key of ['initial', 'delayed'] as const) {
    const answer = log[key]
    if (answer && day(answer.at) === day(now)) today[key]++
    if (answer?.correctedAt && day(answer.correctedAt) === day(now)) today.corrections++
  }
  const next = states.find(s => s.needsFix) ?? states.find(s => s.due) ?? states.find(s => !s.log.initial)
  const paper = readPaper(byKey.get(keyFor(unit, 'test')), states.length)
  const score = paper && isOver(paper, now)
    ? states.filter((s, i) => s.step.test.correct === paper.picks[i]).length : null
  const gaps = states.filter((s, i) => s.needsFix || (s.log.initial && !(s.log.delayed ? s.verified : s.firstRight))
    || (paper && score !== null && paper.picks[i] !== s.step.test.correct))
  return { states, today, attempted, firstRight, verified, next, paper, score, gaps }
}
