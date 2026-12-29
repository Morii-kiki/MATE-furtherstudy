import { Link, Navigate } from 'react-router-dom'
import MathFormulas from '../components/MathFormulas'

export default function Companion({ subject, section }: { subject: 'chinese' | 'math'; section: string }) {
  if (subject === 'chinese') {
    if (section === 'exam') return <div className="academy-list">
      <div className="space-y-6">
        <h2>语文历年真题</h2>
        <p>当前题库还没有语文原卷。</p>
        <Link className="academy-action" to="/practice?subject=chinese">去随机练习 →</Link>
      </div>
    </div>
    return <Navigate to="/study?subject=chinese" replace />
  }

  return <div className="academy-list">
    <MathFormulas />
  </div>
}
