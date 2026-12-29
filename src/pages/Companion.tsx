import { Link, Navigate } from 'react-router-dom'

const MATH_TABLES: [string, string, string][] = [
  ['极限', '变量趋近某值时的变化趋势', '例：x 趋近 2 时，3x + 1 的极限为 7。'],
  ['左极限', '从小于 a 的一侧趋近 a', '比较两侧极限时，先限定 x < a，再用对应表达式。'],
  ['右极限', '从大于 a 的一侧趋近 a', '若左右极限存在但不相等，则该点的双侧极限不存在。'],
  ['等价无穷小', '两无穷小之比趋于 1', 'x → 0 时，sin x 与 x 等价。相加、相减时不能随意替换。'],
  ['连续', '极限等于函数值', '函数在 a 有定义，且 x → a 时 f(x) → f(a)。'],
  ['可去间断点', '极限存在但函数未定义或取值不同', '例如 f(x) = sin(x) / x 在 0 处未定义，补充 f(0) = 1 即可连续。'],
  ['导数', '差商的极限', 'f′(x) = lim (f(x+h) − f(x)) / h，其中 h → 0。'],
]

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
    <h2 className="mb-6">术语与公式</h2>
    {MATH_TABLES.map(([term, meaning, example], index) =>
      <details key={term} open={index === 0}><summary><b>{term}</b>{meaning}</summary><p>{example}</p></details>)}
    <Link className="academy-action mt-8" to="/practice?subject=math">随机练习 →</Link>
  </div>
}
