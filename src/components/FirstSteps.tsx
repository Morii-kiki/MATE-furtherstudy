import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAppStore } from '../store/appStore'
import { courses,labels,studyUrl,routeCourse } from '../utils/courses'
import { Dialog, Button, SegmentedControl } from './ui'

export function StageChoice(){
  const { homeStage, setHomeStage, setSetting } = useAppStore()
  return <div className="flex flex-wrap items-center gap-3"><span>年级</span>
    <SegmentedControl value={homeStage || 'junior'} onChange={v=>{ setHomeStage(v); void setSetting('academyStage',v) }}
      options={[{value:'basic',label:'大一 / 大二'},{value:'junior',label:'大三'}]}/>
  </div>
}

export default function FirstSteps({onClose,replay}:{onClose:()=>void;replay:boolean}) {
  const loc=useLocation()
  const navigate=useNavigate()
  const [step,setStep]=useState(0)
  const [subject,choose]=useState(routeCourse(loc.pathname,loc.search) || 'math')
  const setSetting=useAppStore(s=>s.setSetting)
  function finish(go:boolean){
    void setSetting('academyIntro','1')
    onClose()
    if(go && (!loc.pathname.startsWith('/lessons/') || replay)) navigate(studyUrl(subject))
  }
  return <Dialog title={['先选一门课','从当前单元开始','回到错题本'][step]} onClose={()=>finish(false)}
    footer={<><Button variant="quiet" onClick={()=>finish(false)}>跳过引导</Button>
    {step>0 && <Button variant="secondary" onClick={()=>setStep(step-1)}>上一步</Button>}
    <Button onClick={()=>step===2?finish(true):setStep(step+1)}>{step===2?'进入'+labels[subject]:'下一步'}</Button></>}>
    <div className="space-y-6 py-3 text-sm">
      <div aria-label={'第 '+(step+1)+' 步，共 3 步'} className="flex gap-2">{[0,1,2].map(i=><span key={i} className={'h-1.5 flex-1 rounded '+(i<=step?'bg-blue-600':'bg-slate-100')}/>)}</div>
      {step===0?<><StageChoice/><SegmentedControl value={subject} onChange={choose} options={courses.map(id=>({value:id,label:labels[id]}))}/></>:
      <p className="text-base leading-8">{step===1?'点「开始学习」进入第一步。下次打开这门课，点「继续学习」接着做。':'在「'+labels[subject]+'错题本」查看这门课的错题。右上角的错题本汇总三科记录。'}</p>}
    </div>
  </Dialog>
}
