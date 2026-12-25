import { db } from './db'
import { keyFor, STUDY_PREFIX, summarize, type Row } from '../utils/studyCenter'
import { recordWrongAnswer } from '../utils/wrongbook'
import type { Log, Paper } from '../utils/studyCenter'
import type { Unit, Check } from '../data/studyUnits'

export const studyRows = () => db.settings.where('key').startsWith(STUDY_PREFIX).toArray()

// Check the version the learner actually saw, not just the current key. A second
// tab or a server restore may already have committed a different answer.
export async function saveStudy(unit: Unit, id: string, rows: Row[], update: (now: number) => object) {
  const key = keyFor(unit, id)
  const expected = rows.find(row => row.key === key)?.value
  await db.transaction('rw', db.settings, db.wrongQuestions, async () => {
    const row = await db.settings.get(key)
    if (row?.value !== expected) throw Error('学习记录已更新，请重新打开')
    const value = JSON.stringify(update(Date.now()))
    if (expected === value) return
    await db.settings.put({ key, value })
    const result = JSON.parse(value)
    if(id==='test'){
      const exam = result as Paper
      if(exam.finish) for(const [i,pick] of exam.picks.entries()){
        const step=unit.steps[i]
        if(pick>=0 && pick!==step.test.correct) await recordUnitMiss(unit,step.id,'test',step.test,pick)
      }
    } else {
      const step=unit.steps.find(item=>item.id===id)
      if(!step) return
      const previous: Log=expected ? JSON.parse(expected) : {}
      for(const stage of ['initial','delayed'] as const){
        const answer=(result as Log)[stage]
        if(!previous[stage] && answer && answer.pick!==step[stage].correct)
          await recordUnitMiss(unit,step.id,stage,step[stage],answer.pick)
      }
    }
  })
}

export function unitProgress(unit: Unit, rows: Row[], now: number) {
  try {
    return summarize(unit, rows, now)
  } catch {
    return null // never replace an unreadable save with a fresh record
  }
}

export function recordUnitMiss(unit:Unit,stepId:string,stage:string,question:Check,pick:number) {
  const keys='ABCD'
  return recordWrongAnswer({
    id:['academy',unit.subject,stepId,stage].join('-'),subject:unit.subject,
    type:'single',question:question.prompt,options:question.options,
    answer:keys[question.correct],analysis:question.why,tag:unit.title
  },keys[pick])
}
