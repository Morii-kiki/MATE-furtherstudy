import { useState } from 'react'
import { Link } from 'react-router-dom'
import { units } from '../data/studyUnits'
import { db } from '../db/db'
import { recordUnitMiss } from '../db/studyCenter'
import { todayStr } from '../utils/date'
import { pushToast } from '../store/toastStore'
import MathFormulas from '../components/MathFormulas'

const tables = {
  chinese:[
    ['故','旧的，原来的','温故而知新。这里指学过的知识。'],
    ['习','温习','学而时习之。这里强调按时温习所学。'],
    ['之','代词','择其善者而从之。指别人的优点。'],
    ['而','连词','人不知而不愠。这里表示转折。'],
    ['愠','生气，恼怒','人不知而不愠。别人不了解我，我也不恼怒。'],
    ['但','只','但闻黄河流水鸣溅溅。译作只听见。'],
    ['交通','交错相通','阡陌交通，鸡犬相闻。这里说田间小路彼此连通。'],
    ['无论','更不必说','乃不知有汉，无论魏晋。不要按今天的意思翻译。']
  ]
}
function ChineseDrill(){
  const [items]=useState(()=>{
    const list=units.chinese.steps.map(s=>({s,stage:(Math.random()<.5?'delayed':'initial') as 'initial'|'delayed'}))
    for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1)); [list[i],list[j]]=[list[j],list[i]]}
    return list
  })
  const [index,move]=useState(0)
  const [pick,choose]=useState(-1)
  const [score,setScore]=useState(0)
  const [show,reveal]=useState(false)
  const [busy,setBusy]=useState(false)
  const [since]=useState(Date.now)
  if(index===items.length)return <div className="space-y-6"><h2>答对 {score} / {items.length} 题</h2><Link className="academy-action" to="/wrongbook?subject=chinese">语文错题本 →</Link></div>
  const {s,stage}=items[index], question=s[stage], correct=pick===question.correct
  async function submit(){
    if(busy || pick<0)return
    if(show){move(index+1);choose(-1);reveal(false);return}
    setBusy(true)
    try {
      await db.transaction('rw',db.sessions,db.wrongQuestions, async()=>{
        if(!correct) await recordUnitMiss(units.chinese,s.id,stage,question,pick)
        if(index===items.length-1)await db.sessions.add({category:'practice',subject:'chinese',date:todayStr(),minutes:Math.max(1,Math.round((Date.now()-since)/60000)),createdAt:Date.now()})
      })
      if(correct)setScore(score+1)
      reveal(true)
    }catch{pushToast({icon:'!',title:'保存失败，请重试'})}finally{setBusy(false)}
  }
  return <>
    <p className="mb-6">随机练习　{index+1} / {items.length}</p>
    <h2>{question.prompt}</h2>
    <div className="academy-options">{question.options.map((o,i)=><button disabled={busy||show} aria-pressed={pick===i} key={i} onClick={()=>choose(i)}>{'ABCD'[i]}　{o}</button>)}</div>
    {show && <p className="mb-6" role="status">{correct?'回答正确':'已加入错题本'}　答案 {'ABCD'[question.correct]}　{question.why}</p>}
    <button disabled={busy || pick<0} onClick={submit} className="academy-action disabled:opacity-50">{show?(index===items.length-1?'查看结果':'下一题'):'提交答案'}</button>
  </>
}
export default function Companion({subject,section}:{subject:'chinese'|'math';section:string}){
  const glossary=section==='vocabulary'
  return <div className="academy-list">
    {section==='practice'? <ChineseDrill/> : section==='exam' ? <div className="space-y-6">
      <h2>语文历年真题</h2><p>当前题库还没有语文原卷。</p>
      <Link className="academy-action" to="/practice?subject=chinese">练习文言文 →</Link>
    </div>:subject==='math' && glossary ? <MathFormulas/> : <>
      <h2 className="mb-6">{glossary?'文言字词':'文言文阅读'}</h2>
      {(glossary ? tables.chinese : units.chinese.steps.map((s,i)=>[String(i+1).padStart(2,'0'),s.title,s.tip+'　'+s.example])).map(([term,meaning,example],i)=>
        <details key={term} open={i===0}><summary><b>{term}</b>{meaning}</summary><p>{example}</p></details>)}
      <Link className="academy-action mt-8" to={'/practice?subject='+subject}>随机练习 →</Link>
    </>}
  </div>
}
