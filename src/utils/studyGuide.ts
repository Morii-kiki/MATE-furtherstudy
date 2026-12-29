import type { LessonProgress, Subject } from '../db/types'

export const guideLessons = [
  { id: 'math-algebra-bridge', node: 'math-prerequisite', subject: 'math', title: '分式、有理化与常用恒等式', goal: '通分、约分与有理化时保住限制条件。', minutes: 16 },
  { id: 'math-domain-constraints', node: 'math-prerequisite', subject: 'math', title: '函数定义域', goal: '从根式和分母出发，找出 x 能取哪些值。', minutes: 15 },
  { id: 'math-function-composite', node: 'math-prerequisite', subject: 'math', title: '函数性质、分段与复合', goal: '判断定义域与奇偶性，拆清复合函数内外层。', minutes: 17 },
  { id: 'math-limit-existence', node: 'math-limit', subject: 'math', title: '左右极限、极限存在与连续', goal: '用左右极限判断存在性，区分极限值与函数值。', minutes: 18 },
  { id: 'math-limit-computation', node: 'math-limit', subject: 'math', title: '极限计算、等价无穷小与重要极限', goal: '先判未定式，再选择合法变形求极限。', minutes: 20 },
  { id: 'math-derivative-meaning', node: 'math-derivative', subject: 'math', title: '导数的意义', goal: '移动一个点，观察割线怎样变成切线。', minutes: 18 },
  { id: 'math-derivative-rules', node: 'math-derivative', subject: 'math', title: '求导法则、复合与隐函数求导', goal: '用四则、链式、隐函数与对数求导算导数。', minutes: 22 },
  { id: 'math-lhopital-mean', node: 'math-application', subject: 'math', title: '洛必达法则与中值定理', goal: '验证未定式与定理条件后再求极限或证明。', minutes: 21 },
  { id: 'math-monotonic-extrema', node: 'math-application', subject: 'math', title: '单调性、极值最值与渐近线', goal: '用导数符号表读出单调、极值与渐近线。', minutes: 22 },
  { id: 'math-indefinite-integral', node: 'math-indefinite', subject: 'math', title: '原函数与不定积分方法', goal: '用基本公式、换元与分部积分求原函数族。', minutes: 21 },
  { id: 'math-definite-integral', node: 'math-definite', subject: 'math', title: '定积分、变限积分与几何应用', goal: '用牛顿-莱布尼茨、换元与变限求导算累积量。', minutes: 22 },
  { id: 'math-series', node: 'math-series-ode', subject: 'math', title: '数项级数判别与幂级数', goal: '选择判别法并单独核查幂级数端点。', minutes: 20 },
  { id: 'math-ode', node: 'math-series-ode', subject: 'math', title: '常微分方程', goal: '识别可分离、一阶线性与二阶常系数方程。', minutes: 22 },
  { id: 'math-vector-geometry', node: 'math-vector', subject: 'math', title: '向量运算、平面与直线', goal: '用数量积、向量积与法向量算位置与距离。', minutes: 19 },
  { id: 'english-sentence-core', node: 'english-grammar', subject: 'english', title: '英语句子主干', goal: '先找谁做了什么，再看修饰成分。', minutes: 14 },
  { id: 'english-reading-evidence', node: 'english-reading', subject: 'english', title: '阅读证据定位', goal: '用原文证据排除干扰项。', minutes: 16 },
] as const

export const passedReview = (row?: LessonProgress) => !!row && row.status === 'mastered'
  && row.contentVersion === 'lesson-content-v1' && row.reviewStage === 3 && !!row.completedAt && !!row.independentPassedAt

export function nextLessonFor(rows: LessonProgress[], math: boolean, now = Date.now()) {
  const available = guideLessons.filter(lesson => math || lesson.subject === 'english')
  const progress = (id: string) => rows.find(row => row.lessonId === id && row.contentVersion === 'lesson-content-v1')
  const due = available.find(({ id }) => {
    const row = progress(id)
    return row?.independentPassedAt && row.nextReviewAt && row.nextReviewAt <= now
      && (row.status === 'awaiting-review' || row.status === 'needs-practice')
  })
  const ongoing = available.find(({ id }) => {
    const row = progress(id)
    return row?.status === 'in-progress' || (row?.status === 'needs-practice' && !row.independentPassedAt)
  })
  const fresh = available.find(({ id }) => !progress(id))
  return { lesson: due ?? ongoing ?? fresh ?? available[0], action: due ? '复测' : ongoing ? '续学' : fresh ? '新课' : '回顾' }
}

export const subjectTitle = (s: Subject) => s === 'math' ? '高数' : '英语'

export const dailyPresets = [
  { type: 'vocab', subject: 'english', title: '听读并默写 10 个单词', duration: 10, route: '/dictation' },
  { type: 'math', subject: 'math', title: '完成 5 道高数练习', duration: 20, route: '/practice?subject=math&preset=warmup' },
  { type: 'reading', subject: 'english', title: '英语阅读与证据定位', duration: 15, route: '/practice?subject=english&types=english-reading-choice&count=5' },
] as const
