import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Dialog } from '../components/ui'
import { NavIcon } from '../components/Layout'
import { Checkpoint, StudyQuestion } from '../components/StudyQuiz'
import { units } from '../data/studyUnits'
import { db } from '../db/db'
import { studyRows, unitProgress } from '../db/studyCenter'
import { LEARNING_PATH_NODES } from '../utils/learningPath'
import { guideLessons } from '../utils/studyGuide'
import { labels, selectedCourse } from '../utils/courses'
import { TEST_MS, type StepState, type Row } from '../utils/studyCenter'
import './studyCenter.css'

const num = (n: number) => String(n).padStart(2,'0')
type Active = { state: StepState; rows: Row[] }
export default function StudyCenter() {
  const [params]=useSearchParams()
  const subject=selectedCourse('?'+params.toString()) || 'english'
  return <UnitPanel key={subject} subject={subject} />
}

function UnitPanel({ subject }: { subject: keyof typeof units }) {
  const unit = units[subject]
  const rows = useLiveQuery(studyRows, [])
  const lessons = useLiveQuery(() => db.lessonProgress.toArray(), [], [])
  const [question, setQuestion] = useState<number>()
  const [active, setActive] = useState<Active>()
  const [layer, setLayer] = useState<'test' | 'map' | 'progress' | 'summary' | 'prepare'>()
  const [now, setNow] = useState(Date.now)
  const progress = rows && unitProgress(unit, rows, now)
  const deadline = progress?.paper && !progress.paper.finish ? progress.paper.start + TEST_MS : undefined
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    // No background polling. Refresh on return, at local midnight, or on expiry.
    const tomorrow = new Date(now)
    tomorrow.setHours(24, 0, 0, 0)
    const until = deadline && deadline > now ? Math.min(deadline, +tomorrow) : +tomorrow
    const id = window.setTimeout(refresh, Math.max(0, until - Date.now()) + 30)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [now, deadline])
  if (!rows) return <p role="status">正在读取学习记录…</p>
  if (!progress) return <p role="alert">单元记录无法读取，原记录已保留。请检查<Link to="/settings#cloud">存档状态</Link>。</p>

  const { states, today, attempted, next, firstRight, verified, gaps, score, paper } = progress
  const size = states.length
  const testing = !!paper && score === null
  const nodes = subject==='chinese' ? [] : LEARNING_PATH_NODES[subject]
  const topic = nodes.find(n => n.id === unit.topic)
  const companions = [unit.before, unit.after].filter(Boolean).map(id => ({
    lesson: guideLessons.find(l => l.id === id)!,
    passed: lessons.some(l => l.lessonId === id && l.contentVersion === 'lesson-content-v1' && l.independentPassedAt),
  }))
  const ready = states.filter(s => s.log.delayed ? s.verified : s.firstRight).length + companions.filter(c => c.passed).length
  const total = size + companions.length
  const position = next ? states.indexOf(next) + 1 : size
  const cta = testing ? '继续测验' : next?.needsFix ? '去订正' : next?.due ? '开始复测' : next
    ? (attempted ? '继续学习' : '开始学习') : paper ? '查看测验报告' : '开始单元测验'
  const close = () => { setQuestion(undefined); setLayer(undefined); setActive(undefined); setNow(Date.now()) }
  const open = (state?: StepState) => {
    setLayer(undefined)
    if (testing || !state) setLayer('test')
    else setActive({ state, rows })
  }
  const advance = (retry: boolean) => {
    const upcoming = retry ? states.find(s => s.step.id === active?.state.step.id) : next
    setActive(undefined)
    if (upcoming) open(upcoming)
    else setLayer('summary')
  }
  const play = (s: StepState) => s === next && !testing
  const gapAction = (item: StepState) => {
    const i = states.indexOf(item)
    if (paper && score !== null && paper.picks[i] !== item.step.test.correct && !item.needsFix && !item.due) {
      return { label: paper.picks[i] === -1 ? '测验漏答' : '测验错题', select: () => { setQuestion(i); setLayer('test') } }
    }
    return { label: testing ? '继续测验' : item.needsFix ? '去订正' : item.due ? '去复测' : '查看练习', select: () => open(item) }
  }
  const testText = score !== null ? '答对 ' + score + ' / ' + size + ' 题' : testing ? '计时中' : '未测'
  const after = companions[1]?.lesson

  return <>
    <section className="academy-unit">
      <div className="academy-scene">
        <span>单元 01</span>
        <h2>{unit.title}</h2>
        <p>{testing ? '限时测验进行中，离开页面不会暂停计时。' : next ? '第 '+position+' 步　'+next.step.title : testText==='未测' ? '单元学习已完成' : testText}</p>
        <button className="academy-action" onClick={()=>open(next)}>{cta}<span aria-hidden="true">→</span></button>
      </div>
      <div className="academy-meter">
        <button onClick={()=>setLayer('progress')} title="查看进度说明">单元进度</button>
        <span>{states.map(x=><i key={x.step.id} className={x.log.initial?'filled':''}/>)}</span>
        <b>{attempted} / {size}</b>
        <button onClick={()=>setLayer('summary')}>学习报告 →</button>
      </div>
      <div className="academy-shortcuts">
        <button onClick={()=>setLayer('prepare')}><NavIcon name="book"/>单元准备<NavIcon name="chevron"/></button>
        <button onClick={()=>setLayer('test')}><NavIcon name="target"/>{testing?'继续测验':'单元测验'}<NavIcon name="chevron"/></button>
        <Link to={'/wrongbook?subject='+subject}><NavIcon name="notebook"/>{labels[subject]}错题本<NavIcon name="chevron"/></Link>
      </div>
    </section>
    {layer==='prepare' && <Dialog title="单元准备" description={'阶段准备 '+ready+' / '+total} onClose={close}>
      <div className="sc-map">
        {states.map((s,i)=><button key={s.step.id} onClick={()=>open(s)} aria-current={play(s)?'step':undefined}>
          <span>{num(i+1)}</span><b>{s.step.title}</b>{s.label} →</button>)}
        {companions.map(({lesson,passed},i)=><Link key={lesson.id} to={'/lessons/'+lesson.id}>
          <span>{i?'进阶':'先修'}</span><b>{lesson.title}</b>{passed?'已通过':'去学习'} →</Link>)}
      </div>
      <div className="sc-links">
        {nodes.length>0 && <button onClick={()=>setLayer('map')}>学习地图 →</button>}
        <Link to={'/lessons?subject='+subject}>跟着学 →</Link>
        {subject==='math' && <Link to={'/vocabulary?subject=math'}>公式 →</Link>}
        <Link to={'/practice?subject='+subject}>专项练习 →</Link>
        {subject==='chinese' && <Link to="/vocabulary?subject=chinese">文言字词 →</Link>}
      </div>
    </Dialog>}
    {active && <StudyQuestion key={active.state.step.id + active.state.mode + active.state.stage}
      unit={unit} rows={active.rows} state={active.state} next={advance} close={close} />}
    {layer === 'test' && <Checkpoint question={question} unit={unit} rows={rows} paper={paper} close={close} />}
    {layer === 'map' && <Dialog title={labels[subject] + ' · 学习地图'} description="蓝色为本次体验单元，其余章节可直接前往专项练习。" onClose={close}>
      <div className="sc-map">{nodes.map((node, index) => node.id === unit.topic
        ? <button key={node.id} onClick={close}><span>{num(index + 1)}</span><b>{unit.title}</b>返回单元</button>
        : <Link key={node.id} to={node.route}><span>{num(index + 1)}</span><b>{node.title}</b>前往 →</Link>)}</div>
    </Dialog>}
    {layer === 'progress' && <Dialog title="如何计算学习进度？" onClose={close}>
      <div className="sc-note">
        <b>作答与首答</b><p>提交一次算走完一步。首答正确只看第一次作答，订正不改分。点开课程、看完视频或打卡都不算答对。</p>
        <b>隔日复测</b><p>答对或订正后的下一自然日会换一道新题。独立答对才算通过。错题可订正，仍标为需要巩固。</p>
        <b>阶段准备</b><p>六步各取最近一次独立作答（有复测时优先复测），有配套课时再计入独立练习，通过一项记一项。</p>
        <b>学习报告</b><p>独立作答未通过或限时测验失分的步骤按知识点去重。这里只统计本单元，不预测考试分数。</p>
      </div>
    </Dialog>}
    {layer === 'summary' && <Dialog title="学习报告" description={unit.title + ' · 本单元累计'} onClose={close}>
      <div className="sc-note">
        <b>今天的学习</b>
        <p>新答 {today.initial} 题 · 订正 {today.corrections} 题 · 复测 {today.delayed} 题</p>
        <b>{attempted ? '完成 ' + attempted + ' 步，首次答对 ' + firstRight + ' 题' : '还没有作答'}</b>
        <p>隔日复测通过 {verified} / {size} · 限时测验{testText}</p>
        <b>需要巩固</b>
        {!gaps.length && <p>{attempted || score !== null ? '当前没有记录到失分项。' : '提交答案后，这里会列出需要巩固的知识点。'}</p>}
        <div className="sc-map">{gaps.map(s => {
          const action = gapAction(s)
          return <button key={s.step.id} onClick={action.select}><b>{s.step.title}</b>{action.label} →</button>
        })}</div>
        <b>下一步</b>
        <p>{testing ? '先完成正在计时的测验。' : next ? next.step.title + '：' + next.step.goal
          : verified < size && states.some(s => !s.log.delayed) ? '已完成本轮练习。隔日回来用新题复测，或先做限时测验。'
            : gaps.length ? '到专项练习中继续巩固薄弱项。' : after ? '可以进阶学习「' + after.title + '」。' : '可以开始文言文专项练习。'}</p>
        <div className="sc-links">{after && !next && score !== null && !gaps.length
          ? <Link to={'/lessons/' + after.id}>学习{after.title} →</Link>
          : <button onClick={() => open(next)}>{cta} →</button>}<Link to={topic?.route || '/practice?subject='+subject}>专项练习 →</Link></div>
      </div>
    </Dialog>}
  </>
}
