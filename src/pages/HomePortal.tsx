import { useRecurringCalendar } from '../utils/useRecurringCalendar'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { studyRows, unitProgress } from '../db/studyCenter'
import { units } from '../data/studyUnits'
import { courses, labels, studyUrl } from '../utils/courses'
import { NavIcon } from '../components/Layout'

export default function HomePortal() {
  useRecurringCalendar()
  const rows = useLiveQuery(studyRows, [])
  return <div className="academy-home">
    <section className="academy-scene" aria-labelledby="academy-calligraphy">
      <h2 id="academy-calligraphy">开始学习</h2>
      <span className="academy-seal" aria-hidden="true" />
    </section>
    <nav aria-label="选择学科" className="academy-courses">
      {courses.map(id => {
        const unit = units[id]
        const done = rows && unitProgress(unit,rows,Date.now())?.attempted
        const count = unit.steps.length
        return <Link key={id} to={studyUrl(id)} className="academy-course" data-course={id}>
          <span className="academy-ring" aria-label={done == null ? '进度暂不可用' : '已作答 '+done+' 步，共 '+count+' 步'}>
            <svg aria-hidden="true" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="45" />
              {done ? <circle className="academy-done" cx="50" cy="50" r="45" pathLength="100" strokeDasharray={100*done/count+' 100'} /> : null}
            </svg>
            {done == null ? '–' : done}/{count}
          </span>
          <span className="academy-subject"><b>{labels[id]}</b><span>{unit.title}</span></span>
          <NavIcon name="chevron" />
        </Link>
      })}
    </nav>
  </div>
}
