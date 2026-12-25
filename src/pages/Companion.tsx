import { useState } from 'react'
import { Link } from 'react-router-dom'
import { units } from '../data/studyUnits'
import { db } from '../db/db'
import { recordUnitMiss } from '../db/studyCenter'
import { todayStr } from '../utils/date'
import { pushToast } from '../store/toastStore'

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
  ],
  math:[
    ['极限','变量趋近某值时的变化趋势','例：x 趋近 2 时，3x + 1 的极限为 7。'],
    ['左极限','从小于 a 的一侧趋近 a','比较两侧极限时，先限定 x < a，再用对应表达式。'],
    ['右极限','从大于 a 的一侧趋近 a','若左右极限存在但不相等，则该点的双侧极限不存在。'],
    ['等价无穷小','两无穷小之比趋于 1','x → 0 时，sin x 与 x 等价。相加、相减时不能随意替换。'],
    ['连续','极限等于函数值','函数在 a 有定义，且 x → a 时 f(x) → f(a)。'],
    ['可去间断点','极限存在但函数未定义或取值不同','例如 f(x) = sin(x) / x 在 0 处未定义，补充 f(0) = 1 即可连续。'],
    ['导数','差商的极限','f′(x) = lim (f(x+h) − f(x)) / h，其中 h → 0。'],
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
    </div>:<>
      <h2 className="mb-6">{glossary?(subject==='chinese'?'文言字词':'术语与公式'):'文言文阅读'}</h2>
      {(glossary ? tables[subject] : units.chinese.steps.map((s,i)=>[String(i+1).padStart(2,'0'),s.title,s.tip+'　'+s.example])).map(([term,meaning,example],i)=>
        <details key={term} open={i===0}><summary><b>{term}</b>{meaning}</summary><p>{example}</p></details>)}
      <Link className="academy-action mt-8" to={'/practice?subject='+subject}>随机练习 →</Link>
    </>}
  </div>
}
