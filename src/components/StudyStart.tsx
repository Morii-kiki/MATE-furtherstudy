import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { StudyTask } from '../db/types'
import { parseVolunteerGoal } from '../utils/volunteerGoal'
import { isMathTrackCategory } from '../utils/learningPath'
import { dailyPresets, nextLessonFor, subjectTitle } from '../utils/studyGuide'
import { useAppStore } from '../store/appStore'
import './studyStart.css'

export default function StudyStart({ due, task, days }: { due: number; task?: StudyTask; days: number | null }) {
  const settings = useAppStore(s => s.settings)
  const rows = useLiveQuery(() => db.lessonProgress.toArray(), [], [])
  const category = parseVolunteerGoal(settings.volunteerGoalV1).category
  const math = !category || isMathTrackCategory(category)
  const { lesson, action } = nextLessonFor(rows, math)
  const preset = dailyPresets.find(item => item.type === task?.type && item.subject === task.subject && item.title === task.title)
  const plan = action === '复测' ? null : due ? {
    title: `复习到期的 ${due} 道错题`, desc: '先独立作答，再核对解析和下次复习时间。', label: '开始复习', route: '/wrongbook',
  } : task ? {
    title: task.title, desc: `今日计划 · ${task.duration} 分钟`, label: preset ? '开始练习' : '查看任务', route: preset?.route ?? '/planner',
  } : null
  const english = lesson.subject === 'english'
  const alternate = !math || plan ? null : english ? 'math-domain-constraints' : 'english-sentence-core'
  return <section className="study-start" aria-label="今日学习建议">
    <div className="study-lead">
      <div className="study-kicker"><span />{plan ? '优先完成' : `${subjectTitle(lesson.subject)} · ${action} · 约 ${lesson.minutes} 分钟`}</div>
      <h2>{plan?.title ?? lesson.title}</h2>
      <p>{plan?.desc ?? lesson.goal}</p>
      <div className="study-actions">
        <Link to={plan?.route ?? `/lessons/${lesson.id}`}>{plan?.label ?? (action === '新课' ? '开始学习' : action === '续学' ? '继续学习' : `开始${action}`)} <span aria-hidden="true">→</span></Link>
        <Link to={alternate ? `/lessons/${alternate}` : '/lessons'}>{alternate ? (english ? '先学高数' : '先学英语') : '查看课程'}</Link>
      </div>
    </div>
    <div className="study-example" aria-hidden="true">
      {plan ? <div className="study-list">{(due ? ['独立作答', '对照解析', '复习跟进'] : ['专注学习', '检查理解', '记录完成']).map((item, i) => <div key={item}><b>0{i+1}</b>{item}</div>)}</div>
        : english ? <div className="study-sentence"><strong>She <em>reads</em> books.</strong><span>主语　　谓语　　宾语</span></div>
        : lesson.id === 'math-domain-constraints' ? <>
          <strong>f(x) = √(x − 1) / (x − 2)</strong>
          <svg viewBox="0 0 260 50" fill="none">
            <path d="M9 20H250l-6 -4m6 4 -6 4" stroke="#8fa8ca" strokeWidth="1.5" />
            <path d="M65 20H232l-6 -4m6 4 -6 4" stroke="#2c67c9" strokeWidth="4" strokeLinecap="round"/>
            <circle cx="65" cy="20" r="5" fill="#2c67c9" />
            <circle cx="144" cy="20" r="5" fill="white" stroke="#2c67c9" strokeWidth="3"/>
            <g fill="#304f75" fontSize="13" textAnchor="middle"><text x="65" y="43">1</text><text x="144" y="43">2</text><text x="247" y="43">x</text></g>
          </svg>
        </> : <strong>f′(x) = lim<sub>Δx → 0</sub> Δy / Δx</strong>}
    </div>
    <div className="study-target">
      <Link to="/study">学习中心 · 查看进度 →</Link>
      <Link to="/volunteer-goal">{settings.targetSchool || '设置志愿目标'} →</Link>
      <Link to="/settings#exam-date">{days === null || !Number.isFinite(days) ? '设置考试日期' : days < 0 ? '考试日期已过 · 更新' : days === 0 ? '今天考试' : `距考试 ${days} 天`} →</Link>
    </div>
  </section>
}
