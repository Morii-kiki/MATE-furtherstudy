import type { PracticeType, Question } from '../db/types'

const PAPER_URL = '/papers/math/paper/2025.pdf'
const ANSWER_URL = '/papers/math/answer/2025.pdf'

const verified = (
  no: number,
  practiceType: PracticeType,
  input: Omit<Question, 'id' | 'subject' | 'source' | 'sourceYear' | 'sourceQuestionNo' | 'sourcePaperUrl' | 'sourceAnswerUrl' | 'practiceType' | 'sourceLabel'>,
): Question => ({
  ...input,
  id: `hist-math-2025-q${String(no).padStart(2, '0')}`,
  subject: 'math',
  source: 'historical',
  sourceLabel: '2025 浙江专升本高数真题',
  sourceYear: 2025,
  sourceQuestionNo: String(no),
  sourcePaperUrl: PAPER_URL,
  sourceAnswerUrl: ANSWER_URL,
  practiceType,
  tag: '2025 真题·原卷核验',
})

const choiceRows: Array<[string, string[], string, string]> = [
  [
    `已知 f(x) = { x²+2，x<0；3，x=0；1+cos x，x>0 }，则 x=0 是 f(x) 的（ ）。`,
    ['连续点', '可去间断点', '跳跃间断点', '第二类间断点'],
    'B',
    '左右极限都等于 2，但 f(0)=3，因此极限存在却不等于函数值，是可去间断点。',
  ],
  [
    '下列等式正确的是（ ）。',
    ['lim(x→∞) x·sin(1/x)=1', 'lim(x→∞) sin x / x=1', 'lim(x→∞) (1+x)^(1/x)=e', 'lim(x→0) (1+1/x)^x=e'],
    'A',
    '令 t=1/x，则 x·sin(1/x)=sin t/t→1。其余各式不满足对应重要极限的形式。',
  ],
  [
    '设 f(x)=4√x+1，则 f(x) 在 x=2 处的微分是（ ）。',
    ['2√2+1', '(2√2+1)dx', '√2', '√2 dx'],
    'D',
    "f′(x)=2/√x，所以 f′(2)=√2，微分 df|ₓ₌₂=√2 dx。",
  ],
  [
    '定积分 ∫₀^π cos²x dx =（ ）。',
    ['π', 'π/2+1', 'π/2', 'π/2−1'],
    'C',
    '用 cos²x=(1+cos2x)/2，积分结果为 π/2。',
  ],
  [
    '对于级数 ∑uₙ，下列结论正确的是（ ）。',
    ['若 lim uₙ=0，则 ∑uₙ 收敛', '若部分和 sₙ=∑|uₙ| 有界，则 ∑uₙ 收敛', '若 ∑uₙ 收敛，则 ∑|uₙ| 发散', '若 ∑|uₙ| 发散，则 ∑uₙ 也发散'],
    'B',
    '∑|uₙ| 的部分和单调递增且有界，因此绝对收敛，从而 ∑uₙ 收敛。',
  ],
]

const choiceQuestions = choiceRows.map(([question, options, answer, analysis], index) => verified(index + 1, 'math-choice', {
  type: 'single', question, options, answer, analysis, section: '选择题', points: 4,
  estimatedMinutes: 3, difficulty: index === 4 ? 'hard' : 'medium',
}))

const fillRows: Array<[string, string, string]> = [
  ['设 f(x)=cos(arcsin x)，则 f(0)=____。', '1', 'arcsin 0=0，cos 0=1。'],
  ['若 lim(x→3) (2x²−5x+a)/(x−3)=7，则 a=____。', '−3', '极限有限要求分子在 x=3 时为 0，代入得 18−15+a=0。'],
  ['当 x→0 时，若 3x−a·sin(x/2) 与 x³/8 是等价无穷小，则 a=____。', '6', '先令一次项消失得 a=6，再用正弦展开验证三次项系数。'],
  ['曲线 y=e^(3/(x−2)) 的水平渐近线为____。', 'y=1', 'x→±∞ 时 3/(x−2)→0，函数趋于 e⁰=1。'],
  ['设 y=5x²+sin 2x，则 y⁽⁵⁾(π/6)=____。', '16', '多项式五阶导为 0；sin2x 的五阶导为 32cos2x，代入 π/6 得 16。'],
  ['参数曲线 x=t·eᵗ+1，y=ln(1+t)，在 t=0 对应点处的法线方程为____。', 'x+y−1=0', 't=0 时点为(1,0)，dy/dx=1，所以法线斜率为−1。'],
  ['函数 y=2x³+3x²−12x+5 的极小值为____。', '−2', "y′=6(x−1)(x+2)，x=1 为极小值点，y(1)=−2。"],
  ['微分方程 y²dx+(x²+1)dy=0，满足 y(0)=1 的特解为____。', 'y=1/(arctan x+1)', '分离变量后积分：−1/y=−arctan x+C，代入初值得结果。'],
  ['已知连续函数 f 满足 ∫₁² f(2−x)dx=4，则 ∫₀¹ x²f(x³)dx=____。', '4/3', '第一式换元得 ∫₀¹f(t)dt=4；第二式令 u=x³，结果为原积分的 1/3。'],
  ['瑕积分 ∫₋₂¹ 1/√(3−2x−x²) dx=____。', '2π/3', '配方为 4−(x+1)²，令 u=x+1 后使用 arcsin 原函数。'],
]

const fillQuestions = fillRows.map(([question, answer, analysis], index) => verified(index + 6, 'math-fill', {
  type: 'blank', question, answer, analysis: `参考答案：${answer}。${analysis}`, section: '填空题', points: 4,
  estimatedMinutes: 4, difficulty: index < 2 ? 'basic' : 'medium',
}))

const calculationRows: Array<[number, string, string, string]> = [
  [16, '设 f(x)={sin x+ax+2，x>0；x²+b，x≤0} 在 x=0 处可导，求 a、b。', 'a=−1，b=2', '先由连续性得 b=2，再令左右导数相等：1+a=0。'],
  [17, '计算极限：lim(x→0) [∫₀ˣ ln(1+t³)dt] / [x²(√(1+x²)−1)]。', '1/2', '√(1+x²)−1∼x²/2，再用洛必达法则或 ln(1+x³)∼x³，结果为 1/2。'],
  [18, '方程 sin(xy)+(x+y)ln(x+y)−y=0 确定隐函数 y(x)，求 dy/dx。', "−[1+ln(x+y)+y·cos(xy)]/[x·cos(xy)+ln(x+y)]", '方程两边对 x 求导，收集所有含 y′ 的项后移项相除。'],
  [19, '求曲线 y=(x−2)/(x+1)² 的拐点及凹凸区间。', '凸区间：(−∞,−1)、(−1,8)；凹区间：(8,+∞)；拐点：(8,2/27)', "定义域排除 x=−1，计算 y″=2(x−8)/(x+1)⁴，再列符号表。"],
  [20, '求微分方程 y″−4y′−5y=sin x 的通解。', 'y=C₁e^(−x)+C₂e^(5x)+(1/13)cos x−(3/26)sin x', '先解特征方程 (r+1)(r−5)=0，再设非齐次特解 a cosx+b sinx。'],
  [21, '求不定积分 ∫ 3/[x³·∛(1−2x²)] dx。', '(3/40)(1−2x²)^(−5/3)−(3/16)(1−2x²)^(−2/3)+C', '把被积式拆成适合以 1−2x² 换元的两项，再逐项积分。'],
  [22, '求点 P(1,−1,0) 到直线 L：(x+1)/1=(y−1)/1=(z+1)/2 的距离，并求过 P 和 L 的平面方程。', '距离=5√3/3；平面：5x+3y−4z−2=0', '取直线上一点与方向向量，用叉积求距离和所求平面的法向量。'],
  [23, '设 f(x)={x·arcsin(1/x)，x≥1；x²+x√(1+x⁴)，x<1}，求 ∫₋₁² f(x)dx。', '2/3+π/3+1/(2√2)', '在 x=1 处拆分定积分；含 x√(1+x⁴) 的部分换元，另一段对 x·arcsin(1/x) 分部积分。'],
]

const calculationQuestions = calculationRows.map(([no, question, answer, analysis]) => verified(no, 'math-calculation', {
  type: 'blank', question, answer, analysis: `参考结果：${answer}。${analysis}`, section: '计算题',
  points: no <= 19 ? 7 : 8, estimatedMinutes: 8, difficulty: no < 20 ? 'medium' : 'hard',
}))

const comprehensiveRows: Array<[number, string, string, string]> = [
  [24, '曲线 y=|x|³ 与直线 y=1 围成图形 D。\n(1) 求 D 的面积；\n(2) 抛物线 y=ax² 与 y=1 围成图形 D₁，若 D:D₁=9:4，求 a，并求 D₁ 绕 x 轴旋转一周的体积。', '(1) S=3/2；(2) a=4，V=4π/5', '利用偶函数把面积积分化为两倍的 [0,1] 积分；第二问先由面积比求 a，再用垫片法求旋转体体积。'],
  [25, '(1) 将 1/(1−x) 展开为 x 的幂级数；\n(2) 将 arctan x 展开为 x 的幂级数；\n(3) 求级数 ∑ₙ₌₀^∞ (−1)ⁿ·n/[(2n+1)·3ⁿ] 的和。', '(1) ∑xⁿ，|x|<1；(2) ∑(−1)ⁿx^(2n+1)/(2n+1)；(3) 3/8−(√3π)/12', '从几何级数出发，积分得到 arctan 展开，再代入特定 x 并把 n/(2n+1) 拆项求和。'],
  [26, '证明不等式：π/7 > sin(π/7) > 3/7。', '证明见解析', '上界可用 0<x<π/2 时 sinx<x；下界可构造辅助函数并利用单调性或凹凸性。'],
]

const comprehensiveQuestions = comprehensiveRows.map(([no, question, answer, analysis]) => verified(no, 'math-comprehensive', {
  type: 'blank', question, answer, analysis, section: '综合题', points: 10,
  estimatedMinutes: 12, difficulty: 'hard',
}))

export const math2025Questions: Question[] = [
  ...choiceQuestions,
  ...fillQuestions,
  ...calculationQuestions,
  ...comprehensiveQuestions,
]
