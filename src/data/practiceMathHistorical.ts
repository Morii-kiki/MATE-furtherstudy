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
    ['若 lim uₙ=0，则 ∑uₙ 收敛', '若数列 sₙ=∑(k=1→n)|uₖ| 有界，则 ∑(n=1→∞)|uₙ| 收敛', '若 ∑uₙ 收敛，则 ∑|uₙ| 发散', '若 ∑|uₙ| 发散，则 ∑uₙ 也发散'],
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
  [21, '求不定积分 ∫ x³/∛(1−2x²) dx。', '−(3/16)(1−2x²)^(2/3) + (3/40)(1−2x²)^(5/3) + C', '令 t = ∛(1−2x²)，则 x² = (1−t³)/2、dx² = −(3/2)t²dt，原式化为 −(3/8)∫(t−t⁴)dt，回代即得。'],
  [22, '求点 P(1,−1,0) 到直线 L：(x+1)/1=(y−1)/1=(z+1)/2 的距离，并求过 P 和 L 的平面方程。', '距离=5√3/3；平面：5x+3y−4z−2=0', '取直线上一点与方向向量，用叉积求距离和所求平面的法向量。'],
  [23, '设 f(x)={x·arcsin(1/x)，x≥1；x²+x√(1+x⁴)，x<1}，求 ∫₋₁² f(x)dx。', '2/3 + π/12 + √3/2', '在 x=1 处拆分定积分：∫₋₁¹(x²+x√(1+x⁴))dx = 2/3（奇函数项积分为 0）；对 ∫₁² x·arcsin(1/x)dx 分部积分得 π/12 + √3/2。'],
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

// ── 2020–2024 真题：答案取自各年官方「答案速查」页，题面按原卷逐题转录，最终以 PDF 原卷为准
export interface MathHistoricalRow {
  no: number
  question: string
  options?: string[]
  answer: string
  analysis: string
}

const sectionOfNumber = (no: number) => no <= 5 ? '选择题' : no <= 15 ? '填空题' : no <= 23 ? '计算题' : '综合题'
const practiceTypeOfNumber = (no: number): PracticeType => no <= 5 ? 'math-choice' : no <= 15 ? 'math-fill' : no <= 23 ? 'math-calculation' : 'math-comprehensive'
const pointsOfNumber = (no: number) => no <= 15 ? 4 : no <= 19 ? 7 : no <= 23 ? 8 : 10
const minutesOfNumber = (no: number) => no <= 5 ? 3 : no <= 15 ? 4 : no <= 23 ? 8 : 12

const yearQuestions = (year: number, rows: MathHistoricalRow[]): Question[] => rows.map(({ no, question, options, answer, analysis }) => ({
  id: `hist-math-${year}-q${String(no).padStart(2, '0')}`,
  subject: 'math',
  source: 'historical',
  sourceLabel: `${year} 浙江专升本高数真题`,
  sourceYear: year,
  sourceQuestionNo: String(no),
  sourcePaperUrl: `/papers/math/paper/${year}.pdf`,
  sourceAnswerUrl: `/papers/math/answer/${year}.pdf`,
  practiceType: practiceTypeOfNumber(no),
  type: options ? 'single' : 'blank',
  question, options, answer, analysis,
  section: sectionOfNumber(no),
  points: pointsOfNumber(no),
  estimatedMinutes: minutesOfNumber(no),
  difficulty: no <= 5 ? 'basic' : no <= 19 ? 'medium' : 'hard',
  tag: `${year} 真题·答案速查`,
}))

const rows2020: MathHistoricalRow[] = [
  { no: 1, question: '已知函数 f(x) = { ln(2+x)，−2 < x < 0；√(2+x)，x ≥ 0 }，则 x=0 是 f(x) 的（　）。', options: ['连续点', '可去间断点', '跳跃间断点', '第二类间断点'], answer: 'C', analysis: '左极限为 ln2、右极限为 √2，左右极限不等，故为跳跃间断点。' },
  { no: 2, question: '已知 f(x+3)=x³+8，则 f′(x) 等于（　）。', options: ['3x²', '3(x−3)²', '3(x+3)²', '3x²+6x'], answer: 'B', analysis: '令 t=x+3 得 f(t)=(t−3)³+8，故 f′(x)=3(x−3)²。' },
  { no: 3, question: '当 x→0 时，∛(1+ax²)−1 与 tan²x 是等价无穷小，则 a 的值为（　）。', options: ['1', '2', '3', '4'], answer: 'C', analysis: '∛(1+ax²)−1 ∼ (a/3)x²，与 tan²x ∼ x² 等价，得 a/3=1。' },
  { no: 4, question: '下列结论不正确的是（　）。', options: ['设函数 f(x) 在闭区间 [a,b] 上连续，且在区间端点有不同的函数值 f(a)=A，f(b)=B，则对于 A 与 B 之间的任意一个数 C，至少存在一点 ξ，使得 f(ξ)=C（a<ξ<b）。', '若函数 f(x) 在闭区间 [a,b] 上连续，开区间 (a,b) 内可导，那么在 (a,b) 内至少存在一点 ξ，使等式 f(b)−f(a)=f′(ξ)(b−a) 成立。', '若函数 f(x) 在闭区间 [a,b] 上连续，那么在 [a,b] 上至少存在一个点 ξ，使得 ∫ₐᵇ f(x)dx = f(ξ)(b−a)。', '若函数 f(x) 在闭区间 [a,b] 上连续，那么 f(x) 在 (a,b) 内一定能取得最大值和最小值。'], answer: 'D', analysis: 'A 为介值定理，B 为拉格朗日中值定理，C 为积分中值定理；D 错在应为闭区间 [a,b] 上取到最值。' },
  { no: 5, question: '若 y(x)=e^(3x)·cos x 为微分方程 y″+py′+qy=0 的解，则常数 p 和 q 的值为（　）。', options: ['p=−6，q=10', 'p=−6，q=−10', 'p=6，q=−10', 'p=6，q=10'], answer: 'A', analysis: '特征根为 3±i，特征方程 r²+pr+q=0 得 p=−6，q=10。' },
  { no: 6, question: '求极限 lim(x→+∞) ((x−2)/(x+3))^(2x)。', answer: 'e^(−10)', analysis: '化为 (1−5/(x+3))^(2x)，由重要极限得 e^(−10)。' },
  { no: 7, question: '若函数 f(x) 在 x=5 处可导，并且极限 lim(x→5) [f(x)−f(5)]/(x−5)³ = 3，则 f′(5) = ____。', answer: '0', analysis: 'f′(5)=lim[f(x)−f(5)]/(x−5)=3·lim(x−5)²=0。' },
  { no: 8, question: '极限 lim(x→0⁺) 2ˣ/(3+ln(1+x)) = ____。', answer: '1/3', analysis: 'x→0⁺ 时 2ˣ→1、ln(1+x)→0，故极限为 1/(3+0)=1/3。' },
  { no: 9, question: '设参数方程 { x=2t+cos t；y=ln(3+t²) }，则 dy/dx = ____。', answer: '(2t)/((3+t²)(2−sin t))', analysis: 'dy/dt=2t/(3+t²)，dx/dt=2−sin t，二者相除。' },
  { no: 10, question: '函数 f(x)=x³−3x²−9x+1 在闭区间 [0,3] 上的最大值为 ____。', answer: '1', analysis: '端点与驻点比较，f(0)=1 最大（f(3)=−26）。' },
  { no: 11, question: '定积分 ∫₀¹ x·e^(x²−1) dx = ____。', answer: '1/2 − 1/(2e)', analysis: '凑微分得 (1/2)e^(x²−1)，代入上下限为 (1−e⁻¹)/2。' },
  { no: 12, question: '设 y=y(x) 是方程 2x+3y+sin(xy)=0 确定的隐函数，则 dy = ____。', answer: '−(2+y·cos(xy))/(3+x·cos(xy)) dx', analysis: '两边微分，解出 dy 即得，注意 xy 的全微分。' },
  { no: 13, question: '设函数 f(x) 连续，则 d/dx ∫₁ˣ e^t·f(t) dt = ____。', answer: 'eˣ·f(x)', analysis: '变上限积分求导直接得 e^x f(x)；答案速查页写作 2xe^(x²)f(x²)，与原卷上限 x 不符。' },
  { no: 14, question: '由曲线 y=√(2x) 及直线 y=x/2 所围成的封闭平面图形面积等于 ____。', answer: '16/3', analysis: '交点 x=8，面积 ∫₀⁸(√(2x)−x/2)dx=64/3−16=16/3。' },
  { no: 15, question: '广义积分 ∫₈^(+∞) 1/(x−7)² dx = ____。', answer: '1', analysis: '原函数为 −1/(x−7)，上限趋于 0，结果为 1。' },
  { no: 16, question: '求极限 lim(x→0) (1−cos2x)/(√(1+cos x)·tan x²)。', answer: '√2', analysis: '1−cos2x∼2x²，√(1+cos x)→√2，tan x²∼x²，极限为 √2。' },
  { no: 17, question: '求函数 f(x)=e^(3x)·sin 2x 在 x=0 处的二阶导数 f″(0)。', answer: '12', analysis: "f′(x)=e^(3x)(3sin2x+2cos2x)，f″(x)=e^(3x)(5sin2x+12cos2x)，故 f″(0)=12；原卷误印为「三阶导数」，以 f″(0) 及官方答案 12 为准。" },
  { no: 18, question: '求不定积分 ∫ x/√(x+6) dx。', answer: '(2/3)(√(x+6))³ − 12√(x+6) + C', analysis: '令 u=√(x+6)，x=u²−6，积分化为 2∫(u²−6)du。' },
  { no: 19, question: '设 f(x) = { x³+ax+3，x ≤ 0；eˣ−2x+b，x > 0 }，确定常数 a，b，使得 f(x) 在 x=0 处可导。', answer: 'a=−1，b=2', analysis: '先由连续得 b=2，再由左右导数相等得 a=−1。' },
  { no: 20, question: '求定积分 ∫[−π²,π²] (cos√|x| + sin x/(1+x⁴)) dx。', answer: '−8', analysis: '奇函数项积分为 0；偶函数项换元 u=√x 得 4[u·sin u+cos u]₀^π=−8。' },
  { no: 21, question: '求过点 M₀(1,2,3) 且平行于平面 2x+3y−z+1=0，又与直线 L：(x+2)/1=(y−1)/3=z/4 垂直的直线方程。', answer: '(x−1)/5 = (y−2)/(−3) = (z−3)/1', analysis: '方向向量取平面法向量 (2,3,−1) 与 L 方向 (1,3,4) 的叉积 (5,−3,1)。' },
  { no: 22, question: '求微分方程 y′ − y/(x+3) = 1/(x+2) 的通解。', answer: 'y=(x+3)[C+ln|x+2|−ln|x+3|]', analysis: '一阶线性方程，积分因子为 1/(x+3)，积分后整理即得。' },
  { no: 23, question: '确定函数 y=x²(ln x−3/2) 的单调区间，并求该函数图形的拐点及凹凸区间。', answer: '减区间 (0,e)，增区间 (e,+∞)；凸区间 (0,1)，凹区间 (1,+∞)；拐点 (1,−3/2)', analysis: 'y′=2x(ln x−1)，y″=2ln x，按零点 e 与 1 分段定号。' },
  { no: 24, question: '求幂级数 ∑(n=1→∞) ((−1)^(n+1)/n)·(x^(n+1)/5^n) 的收敛半径及和函数，并计算 ∑(n=1→∞) ((−1)^(n+1)/n)·(1/10^n) 的值。', answer: '收敛半径 R=5；s(x)=x·ln(1+x/5)，x∈(−5,5]；所求和为 ln(11/10)', analysis: '由比值法得 R=5，逐项求导或积分求和函数，所求和即 ln(1+1/10)。' },
  { no: 25, question: '设 D 是由曲线 y=eˣ−1 和直线 x=b（b>0）、y=0 所围成的在第一象限内的平面区域，记 D 绕 x 轴旋转一周所成的旋转体体积为 V₁，D 绕 y 轴旋转一周的旋转体体积为 V₂，求极限 lim(b→+∞) V₂/V₁ 的值。', answer: '0', analysis: 'V₁∼(π/2)e^(2b)，V₂∼2πb·e^b，比值 ∼4b·e^(−b)→0。' },
  { no: 26, question: '设 f(x) 在闭区间 [0,2] 上二阶可导，且 f(0)=0，f(1)=1，f(2)=−1，证明：至少存在一点 ξ∈(0,2)，使得 f′(ξ)+2ξf′(ξ)+ξf″(ξ)=0。', answer: '构造 F(x)=x·e^(2x)·f′(x)，用罗尔定理（证明略）', analysis: '先由 f(1) 为最大值点得 f′(c)=0，F(0)=F(c)=0，再对 F 用罗尔定理。' },
]

const rows2021: MathHistoricalRow[] = [
  { no: 1, question: '下列结论不正确的是', options: ['lim(x→0) (sin x)/x = 1', 'lim(x→∞) (1 + 1/x)^x = e', 'lim(x→0) x sin(1/x) = 0', 'lim(x→+∞) e^x = 0'], answer: 'D', analysis: 'x→+∞ 时 e^x 趋于 +∞，故 D 错；A、B、C 均为基本极限结论。' },
  { no: 2, question: '设抛物线 y = x²，则抛物线在点 M(3,9) 处的切线方程为', options: ['y − 9 = 6(x − 3)', 'y − 9 = −(1/6)(x − 3)', 'y − 3 = 6(x − 9)', 'y − 3 = −(1/6)(x − 9)'], answer: 'A', analysis: 'y′ = 2x，x = 3 处切线斜率为 6，点斜式即得 A 项。' },
  { no: 3, question: '记 I₁ = ∫[0,2] sin²x dx，I₂ = ∫[0,2] sin⁴x dx，则', options: ['I₁ < I₂', 'I₁ = I₂', 'I₁ > I₂', 'I₁ 和 I₂ 的大小无法确定'], answer: 'C', analysis: '在 [0,2] 上 0 ≤ sin²x ≤ 1，故 sin⁴x ≤ sin²x 且不恒等，积分得 I₁ > I₂。' },
  { no: 4, question: '下列结论不正确的是', options: ['在自变量的同一变化过程中，如果函数 f(x) 为无穷大，那么 1/f(x) 为无穷小', '初等函数在其定义域内不一定是连续的', '设 f(x) 是连续的周期函数，周期为 T，则 ∫[a,a+T] f(x)dx = ∫[0,T] f(x)dx', '如果级数 ∑(n=1,∞) uₙ 收敛，那么它的一般项 uₙ 趋于零'], answer: 'B', analysis: '初等函数在其定义区间内必连续，故 B 的说法错误。' },
  { no: 5, question: '已知 y = f(x) 为微分方程 xy′ − y = 0 的解，且 y|x=1 = 4，则 y|x=2 的值为', options: ['0', '8', '16', '32'], answer: 'B', analysis: '分离变量得 y = Cx，由 y(1) = 4 得 C = 4，故 y(2) = 8。' },
  { no: 6, question: '极限 lim(x→1) (x² + 2x + 3)/(2x² + 3x − 1) =', answer: '3/2', analysis: '分母极限为 4 不为 0，直接代入得 (1+2+3)/(2+3−1) = 3/2。' },
  { no: 7, question: '已知 f′(x₀) = 6，则极限 lim(h→0) [f(x₀ + 3h) − f(x₀)]/h =', answer: '18', analysis: '凑导数定义，原式等于 3f′(x₀) = 18。' },
  { no: 8, question: '极限 lim(x→0) sin(x²⁰²¹)/x =', answer: '0', analysis: 'sin(x²⁰²¹) 与 x²⁰²¹ 等价，比 x 高阶无穷小，故极限为 0。' },
  { no: 9, question: '设 x = t³ + 1，y = e^(2t) + arctan t，则 dy/dx =', answer: '(2e^(2t) + 2t²e^(2t) + 1)/(3t⁴ + 3t²)', analysis: '参数方程求导后再将分子分母同乘 1 + t² 化简即得。' },
  { no: 10, question: '函数 f(x) = 2x − √(3x) 在闭区间 [3,12] 上的最小值为', answer: '3', analysis: 'f′(x) 在 [3,12] 上恒大于 0，函数单调递增，故最小值 f(3) = 3。' },
  { no: 11, question: '定积分 ∫[0,5] (2x + √(25 − x²)) dx =', answer: '25 + (25π)/4', analysis: '拆成两项，后一项是四分之一圆面积，前一项积分为 25。' },
  { no: 12, question: '求函数 y = (2/3)x³ − 3x 当 x = 2，Δx = 0.005 时的微分 dy =', answer: '0.025', analysis: 'dy = (2x² − 3)dx，代入 x = 2、dx = 0.005 得 0.025。' },
  { no: 13, question: '设函数 f(x) 连续，F(x) = ∫[1,x³] f(t)dt 且 F′(1) = 6，则 f(1) =', answer: '2', analysis: 'F′(x) = 3x²f(x³)，令 x = 1 得 3f(1) = 6。' },
  { no: 14, question: '写出由平面图形 0 ≤ a ≤ x ≤ b，0 ≤ y ≤ f(x) 绕 y 轴旋转一周所成的旋转体的体积公式：', answer: 'V = 2π∫[a,b] x f(x)dx', analysis: '用柱壳法，体积微元为 2πx·f(x)dx，从 a 到 b 积分。' },
  { no: 15, question: '瑕积分 ∫[2,29] 1/∛(x − 2) dx =', answer: '27/2', analysis: '原函数为 (3/2)(x − 2)^(2/3)，代入上下限得 27/2。' },
  { no: 16, question: '求极限 lim(x→0) [(x − sin 3x)·arctan 2x]/x²。', answer: '−4', analysis: 'x→0 时 arctan 2x ∼ 2x，原式 = lim[(x − sin 3x)/x]·[arctan 2x/x] = 2(1 − 3) = −4。' },
  { no: 17, question: '求函数 f(x) = x³ + ln(x + 5) 在 x = −3 处的四阶导 f⁽⁴⁾(−3)。', answer: '−3/8', analysis: '逐阶求导得 f⁽⁴⁾(x) = −6/(x + 5)⁴，代入 x = −3 得 −3/8。' },
  { no: 18, question: '求不定积分 ∫ arctan 5x dx。', answer: 'x arctan 5x − (1/10)ln(1 + 25x²) + C', analysis: '分部积分取 u = arctan 5x，第二项化为 (1/10)ln(1 + 25x²)。' },
  { no: 19, question: '设 f(x) = (1 − cos 3x)/(2x)（x > 0），f(x) = ax + b + sin x（x ≤ 0），确定常数 a 和 b，使得 f(x) 在 x = 0 处可导。', answer: 'a = 5/4，b = 0', analysis: '由连续得 b = 0，由左右导数相等得 a + 1 = 9/4。' },
  { no: 20, question: '求定积分 ∫[−1,1] [4/(2x + 3)³ + x⁶ln(√(x² + 1) + x)]dx。', answer: '24/25', analysis: '奇函数项积分为 0，只剩 ∫[−1,1] 4/(2x + 3)³ dx = 24/25。' },
  { no: 21, question: '直线 L₁ 的方程为 (x + 2)/3 = (y − 3)/1 = z/(−2)，记向量 a = (3,1,−2)，直线 L₂ 过点 M(3,2,1) 且与向量 b = (0,2,3) 平行，计算 a × b，且求这两条直线之间的距离。', answer: 'a × b = (7,−9,6)，两直线间距离为 50/√166', analysis: '先算 a × b = (7,−9,6)，再用向量点积除以 |a × b| 求两直线距离。' },
  { no: 22, question: '求微分方程 y″ + 9y = 52e^x sin 2x 的通解。', answer: 'y = C₁cos 3x + C₂sin 3x + e^x(−4cos 2x + 6sin 2x)', analysis: '特征根为 ±3i，设 e^x(Acos 2x + Bsin 2x) 为特解待定系数。' },
  { no: 23, question: '确定函数 y = (2x² − 3x + 8)/(2x − 3) 的单调区间，并求该函数图形的凹、凸的区间。', answer: '在 (−∞,−1/2) 和 (7/2,+∞) 上单调递增，在 (−1/2,3/2) 和 (3/2,7/2) 上单调递减；在 (−∞,3/2) 上为凸，在 (3/2,+∞) 上为凹', analysis: '求 y′、y″ 的零点与符号变化，据此写出单调区间和凹凸区间。' },
  { no: 24, question: '将函数 f(x) = e^x 展开成 x 的幂级数，并求幂级数 ∑(n=0,∞) (an² + b)/n! · xⁿ 的收敛半径及和函数，其中 a，b 为非零常数。', answer: '收敛半径 R = +∞，S(x) = (ax² + ax + b)e^x（−∞ < x < +∞）', analysis: '由 e^x = ∑xⁿ/n! 拆项逐项求和，合并同类项得 S(x)。' },
  { no: 25, question: '设抛物线 y = ax² + (4 − a)x，其中 a < 0，记 D₁ 是该抛物线和直线 y = 0，x = 0，x = 2 所围成的封闭平面区域，记 D₂ 是该抛物线和直线 y = (5/2)x 所围成的封闭平面区域。(1) 当 a = −2 时，求 D₁ 绕 x 轴旋转一周所成的旋转体体积；(2) 求当 a 取何值时，使得 D₂ 的面积最小。', answer: '(1) V = (128/5)π；(2) a = −3', analysis: '用圆盘法计算 V_x；D₂ 面积先求交点再定积分，对 a 求导取极值。' },
  { no: 26, question: '设函数 f(x) 在闭区间 [0,2] 上具有连续的导数，且 f(0) = f(2) = 4，f(1) = 1。证明：(1) 至少存在一点 ξ ∈ (1,2)，使得 f′(ξ) = 3；(2) 至少存在一点 η ∈ (0,2)，使得 f′(η) + η = 2。', answer: '(1) 用拉格朗日中值定理；(2) 用罗尔定理（证明略）', analysis: '第(1)问在 [1,2] 上用拉格朗日中值定理，第(2)问构造辅助函数用罗尔定理。' },
]

const rows2022: MathHistoricalRow[] = [
  { no: 1, question: '已知函数 f(x) = tan x/x（x < 0），f(x) = e^x（x ≥ 0），则 x = 0 是 f(x) 的', options: ['连续点', '可去间断点', '跳跃间断点', '间断点'], answer: 'A', analysis: '左极限 tan x/x → 1，右极限与函数值均为 e⁰ = 1，故为连续点。' },
  { no: 2, question: '当 x → 0 时，ln(1 + ax²) 与 1 − cos x 是等价无穷小量，则 a 的值为', options: ['−1', '−1/2', '1/2', '1'], answer: 'C', analysis: 'ln(1+ax²) ~ ax²，1−cos x ~ x²/2，等价得 a = 1/2。' },
  { no: 3, question: '下列结论中错误的是', options: ['如果函数 f(x) 在闭区间 [a,b] 上连续，且 f(a)·f(b) < 0，则至少存在一点 ξ ∈ (a,b)，使得 f(ξ) = 0', '如果函数 f(x) 在开区间 (a,b) 内连续，则 f(x) 在 (a,b) 内可导', '如果函数 f(x) 在闭区间 [a,b] 上连续，则 f(x) 在 [a,b] 上有最大值和最小值', '如果函数 f(x) 在开区间 (a,b) 内可导，且 x₀ ∈ (a,b) 是其极值点，则 f′(x₀) = 0'], answer: 'B', analysis: '连续推不出可导，如 y = |x| 在 x = 0 处，故 B 错误。' },
  { no: 4, question: '记 I₁ = ∫[0,1] e^x/(1 + sin x) dx，I₂ = ∫[0,1] (e^(2x)/(1 + sin x))² dx，I₃ = ∫[0,1] (e^(3x)/(1 + sin x))³ dx，则', options: ['I₁ < I₂ < I₃', 'I₁ < I₃ < I₂', 'I₂ < I₁ < I₃', 'I₃ < I₂ < I₁'], answer: 'A', analysis: '0 < x < 1 时三个被积函数均大于 1 且逐级放大，故 I₁ < I₂ < I₃。' },
  { no: 5, question: '下列级数中发散的是', options: ['∑(n=1,∞) (−1)ⁿ/n', '∑(n=1,∞) 1/n²', '∑(n=1,∞) (n + 1)/n!', '∑(n=1,∞) 1/√n'], answer: 'D', analysis: '∑1/√n 是 p = 1/2 ≤ 1 的 p 级数，发散，故选 D。' },
  { no: 6, question: '极限 lim(x→∞) (1 + 2/(x + 3))^x =', answer: 'e²', analysis: '凑重要极限，指数化为 2x/(x + 3) → 2，故极限为 e²。' },
  { no: 7, question: '已知函数 f(x) 在 x = 0 处可导，且 f′(0) = 2，则极限 lim(x→0) [f(x) − f(0)]/(√(1 + x) − 1) =', answer: '4', analysis: '分母 √(1 + x) − 1 ~ x/2，凑导数定义得 2f′(0) = 4。' },
  { no: 8, question: '函数 y = y(x) 由参数方程 x = 1 + t²，y = cos t 所确定，则 dy/dx =', answer: '−(sin t)/(2t)', analysis: 'dy/dx = (dy/dt)/(dx/dt) = (−sin t)/(2t)。' },
  { no: 9, question: '设函数 f(x) = ∫[0,x] (t² − 2t − 3)dt（x ≥ 0），f(x) = x²（x < 0），则 f(x) 在 x = ______ 处取得极小值。', answer: '3', analysis: 'x ≥ 0 时 f′(x) = x² − 2x − 3，x = 3 处取极小值。' },
  { no: 10, question: '定积分 ∫[0,1] x(1 − x)² dx =', answer: '1/12', analysis: '展开被积函数后逐项积分，得 1/2 − 2/3 + 1/4 = 1/12。' },
  { no: 11, question: '函数 y = y(x) 由方程 ln y − xy² = 1 所确定，则 dy =', answer: '(y³/(1 − 2xy²))dx', analysis: '两边对 x 求导解出 y′，再写成微分形式 dy = y′dx。' },
  { no: 12, question: '瑕积分 ∫[0,1] (1 + cos√x)/√x dx =', answer: '2 + 2sin 1', analysis: '令 u = √x 换元，化为 2∫(1 + cos u)du，积出 2 + 2sin 1。' },
  { no: 13, question: '曲线 y = (x² + x + 1)/(3 − x) 的垂直渐近线是', answer: 'x = 3', analysis: '分母 3 − x 趋于 0 而分子不为 0，故垂直渐近线为 x = 3。' },
  { no: 14, question: '已知 sin x 是函数 f(x) 的一个原函数，则 ∫ x f(x)dx =', answer: 'x sin x + cos x + C', analysis: '由题意 f(x) = cos x，分部积分得 x sin x + cos x + C。' },
  { no: 15, question: '曲线 y = x³ + e^x 在点 (0,1) 处的切线方程为', answer: 'y = x + 1', analysis: 'y′ = 3x² + e^x，在 x = 0 处斜率为 1，故切线为 y = x + 1。' },
  { no: 16, question: '计算极限 lim(x→0) (e^x − x − 1)/(x sin x)。', answer: '1/2', analysis: '分子等价于 x²/2，分母 x sin x ~ x²，故极限为 1/2。' },
  { no: 17, question: '设函数 f(x) = x(x + 1)(x + 2)(x + 3)，求 f′(0)，f⁽⁴⁾(0)。', answer: 'f′(0) = 6，f⁽⁴⁾(0) = 24', analysis: '展开得 f(x)=x⁴+6x³+11x²+6x，故 f′(0)=6；四次多项式最高次项系数为 1，四阶导恒为 4! = 24（答案速查只印出 24）。' },
  { no: 18, question: '求不定积分 ∫ 1/(√(x − 5) + 1) dx。', answer: '2√(x − 5) − 2ln(√(x − 5) + 1) + C', analysis: '令 u = √(x − 5)，化为 ∫2u/(u + 1)du 后再积分还原。' },
  { no: 19, question: '设函数 f(x) = x²（x ≥ 0），f(x) = −x²（x < 0），问 f(x) 在 x = 0 处是否连续？是否可导？请说明理由。', answer: 'f(x) 在 x = 0 处连续并且可导', analysis: '两段在 0 的极限与函数值均为 0，左右导数也均为 0。' },
  { no: 20, question: '计算定积分 ∫[−2,2] (sin⁷x/(1 + x⁶) + x²e^|x|)dx。', answer: '4e² − 4', analysis: '奇函数项积分为 0，化为 2∫[0,2] x²e^x dx 后分部积分。' },
  { no: 21, question: '求过点 A(2,1,2) 且垂直于直线 x + y + z = 0，x − 2y − z + 1 = 0 的平面方程。', answer: 'x + 2y − 3z + 2 = 0', analysis: '两平面法向量的叉积 (1,2,−3) 即平面法向量，代入点 A 得方程。' },
  { no: 22, question: '求微分方程 y″ − 5y′ + 6y = e^x(x + 1) 的通解。', answer: 'y = C₁e^(2x) + C₂e^(3x) + e^x(x/2 + 5/4)，C₁，C₂ 为任意常数', analysis: '特征根 2、3，设特解 e^x(Ax + B)，待定得 A = 1/2、B = 5/4。' },
  { no: 23, question: '求函数 y = (1/3)x³ + 1/x 的单调区间和凹凸区间。', answer: '单增区间 (−∞,−1) 和 (1,+∞)，单减区间 (−1,0) 和 (0,1)；凹区间 (0,+∞)，凸区间 (−∞,0)', analysis: 'y′ = x² − 1/x²，y″ = 2x + 2/x³，据此划分单调与凹凸区间。' },
  { no: 24, question: '已知 1/(1 − x) = ∑(n=0,∞) xⁿ（|x| < 1）。(1) 求幂级数 ∑(n=0,∞) x^(n+1) 的收敛半径和函数；(2) 求级数 ∑(n=0,∞) (n + 1)/2ⁿ 的和。', answer: '(1) 收敛半径 R = 1，S(x) = x/(1 − x)，−1 < x < 1；(2) ∑(n=0,∞) (n + 1)/2ⁿ = 4', analysis: '前问乘 x 得和函数；后问由 ∑(n+1)xⁿ = 1/(1−x)² 取 x = 1/2。' },
  { no: 25, question: '曲线 y = √x 与直线 x = t（t > 0）及 x 轴所围成的平面图形为 D，其面积记为 S；图形 D 分别绕 x 轴、y 轴旋转一周所得的几何体体积记为 V₁，V₂。(1) 当 t = 4 时，计算 S 的值；(2) 当 V₁ = V₂ 时，求 t 的值。', answer: '(1) 16/3；(2) t = 25/64', analysis: 'S 用定积分；V₁ 用圆盘法、V₂ 用柱壳法，令两体积相等解出 t。' },
  { no: 26, question: '已知 g(x) 是闭区间 [−1,1] 上的连续奇函数，且在开区间 (−1,1) 内可导。设函数 f(x) = ∫[−1,x] g(t)dt。证明：(1) f′(0) = 0；(2) 至少存在一点 ξ ∈ (−1,1)，使得 f(ξ) + ξf′(ξ) = 0；(3) 至少存在一点 η ∈ (0,1)，使得 f″(η) = g(1)。', answer: '罗尔定理（证明略）', analysis: '第(2)问对 x·f(x) 用罗尔定理，第(3)问对 g 用拉格朗日中值定理。' },
]

const rows2023: MathHistoricalRow[] = [
  { no: 1, question: '已知函数 f(x) = { 1 + sin x, x ≥ 0 ; −sin x, x < 0 }，则 x = 0 是函数 f(x) 的', options: ['连续点', '跳跃间断点', '可去间断点', '无穷间断点'], answer: 'B', analysis: '左极限为 0，右极限与函数值均为 1，两者不等，故是跳跃间断点' },
  { no: 2, question: '设函数 f(x) = tan x − 20，则 f′(π/4) =', options: ['2', '0', '−18', '−20'], answer: 'A', analysis: 'f′(x) = sec²x，代入 x = π/4 得 sec²(π/4) = 2' },
  { no: 3, question: '下列四个命题正确的是', options: ['若函数 f(x) 在 (a,b) 内连续，则函数 f(x) 在 (a,b) 内可导', '若函数 f(x) 在 (a,b) 内连续，则函数 f(x) 在 (a,b) 内必有最大值和最小值', '若函数 f(x) 在 [a,b] 上连续，则函数 f(x) 在 [a,b] 内必存在原函数', '若函数 f(x),g(x) 在 [a,b] 上导数相等，则 f(x) = g(x)'], answer: 'C', analysis: '闭区间上连续的函数必有原函数，A、B、D 三个命题均不成立' },
  { no: 4, question: '微分方程 y″ + 2y′ + 10y = 0 的通解', options: ['y = e^(3x)(C₁cos x + C₂sin x)', 'y = e^(−3x)(C₁cos x + C₂sin x)', 'y = e^x(C₁cos 3x + C₂sin 3x)', 'y = e^(−x)(C₁cos 3x + C₂sin 3x)'], answer: 'D', analysis: '特征根为 r = −1 ± 3i，故通解含 e^(−x) 与 cos 3x、sin 3x' },
  { no: 5, question: '下列四个级数中收敛的是', options: ['∑(n=1→∞) 1/√n', '∑(n=1→∞) (−1)ⁿ/√n', '∑(n=1→∞) 1/∛n', '∑(n=1→∞) (−1)ⁿ/∛n'], answer: 'B', analysis: 'B 是交错级数，1/√n 单调递减趋于 0，由莱布尼茨判别法收敛' },
  { no: 6, question: '若函数 f(x) = { 1/6, |x| ≥ 1 ; 0, |x| < 1 }，则 f[f(x)] =', answer: '0', analysis: 'f(x) 只取 1/6 与 0，两者绝对值都小于 1，故 f[f(x)] = 0' },
  { no: 7, question: '极限 lim(x→∞) ((2x+4)/(2x+3))^(x+4) =', answer: '√e', analysis: '化为 (1 + 1/(2x+3))^(x+4)，用重要极限得 e^(1/2)' },
  { no: 8, question: '当 x → 0 时，若 1 − cos ax (a > 0) 与 x² 是等价无穷小，则 a =', answer: '√2', analysis: '1 − cos ax ~ (a²/2)x²，与 x² 等价得 a² = 2，a = √2' },
  { no: 9, question: '设函数 f(x) = √(4x+1)，则 f″(2) =', answer: '−4/27', analysis: 'f′(x) = 2(4x+1)^(−1/2)，再求导并代入 x = 2 得 −4/27' },
  { no: 10, question: '设函数 y = sin(1 + ln x)，则 dy =', answer: 'cos(1+ln x)/x dx', analysis: '复合函数求导，外层导数为 cos(1+ln x)，内层导数为 1/x' },
  { no: 11, question: '若函数 f(x) 满足 f′(2) = 1，则 lim(h→0) [f(2 + h/2) − f(2 − h/2)]/h = ____。', answer: '1', analysis: '令 Δ = h/2，原式 = lim[f(2+Δ) − f(2−Δ)]/(2Δ) = f′(2) = 1' },
  { no: 12, question: '曲线 { x = e^t sin t ; y = 1 + t + arctan t } 在 t = 0 相应的点处切线方程是', answer: 'y = 2x + 1', analysis: 't = 0 时点为 (0,1)，dx/dt = 1、dy/dt = 2，故切线为 y = 2x + 1' },
  { no: 13, question: '设函数 f(x) 在 (−∞,+∞) 上连续，且 ∫₀⁹ f(x)dx = 10，则 ∫₀³ x f(x²)dx = ____。', answer: '5', analysis: '令 t = x²，则 dt = 2x dx，原式 = (1/2)∫₀⁹ f(t)dt = 5' },
  { no: 14, question: '极限 lim(x→3) (x/(x−3))·∫[3,x] (sin t)/t dt =', answer: 'sin 3', analysis: '用洛必达法则，极限化为 3·(sin 3)/3 = sin 3' },
  { no: 15, question: '广义积分 ∫[0,+∞) 2/√((x+1)³) dx =', answer: '4', analysis: '被积函数为 2(x+1)^(−3/2)，原函数为 −4(x+1)^(−1/2)，积分得 4' },
  { no: 16, question: '求极限 lim(x→0) (e^(2x) + 2e^(−x) − 3)/(x ln(1+x))', answer: '3', analysis: '分子泰勒展开得 3x²，分母与 x² 等价，故极限为 3' },
  { no: 17, question: '求由方程 sin(x + y) + e^(xy) − 3 = 0 所确定的隐函数的导数 dy/dx', answer: 'y′ = −(y·e^(xy) + cos(x+y))/(cos(x+y) + x·e^(xy))', analysis: '两边对 x 求导，把 y 看成 x 的函数，再解出 y′' },
  { no: 18, question: '求定积分 ∫[0,π/6] √(sin x − sin³x) dx', answer: '√2/6', analysis: '被积式化为 √(sin x)·cos x，凑微分得 (2/3)sin^(3/2)x' },
  { no: 19, question: '求由曲线 y = sin x 与直线 y = 2x 及 x = π 所围成的图形的面积', answer: 'π² − 2', analysis: '所围面积 = ∫[0,π](2x − sin x)dx = π² − 2' },
  { no: 20, question: '求不定积分 ∫ (1 + ln²x)/x² dx', answer: '−(3 + ln²x + 2ln x)/x + C', analysis: '拆为 ∫x⁻²dx + ∫(ln²x)x⁻²dx，后一项分部积分两次（取 u=ln²x、dv=x⁻²dx）即得' },
  { no: 21, question: '求过点 p(1,−1,−1) 且与直线 { x − 2y + 4z − 7 = 0 ; 3x − 5y + 3z + 2 = 0 } 平行的直线方程，并求点 p 到平面 3x − 2y + 2z + 3 = 0 的距离', answer: '直线方程：(x − 1)/14 = (y + 1)/9 = (z + 1)/1；距离 = 6√17/17', analysis: '两平面法向量 (1,−2,4) 与 (3,−5,3) 叉积得方向向量 (14,9,1)；点到平面距离 d = |3·1−2(−1)+2(−1)+3|/√17 = 6√17/17' },
  { no: 22, question: '求微分方程 y′ + 2/(x+2)·y = e^x 的通解', answer: 'y = e^x − 2e^x/(x+2) + 2e^x/(x+2)² + C/(x+2)²，C 为任意常数', analysis: '一阶线性方程，积分因子为 (x+2)²，再分部积分求通解；答案速查页分母误写为 (x+1)，此处按方程本身给出正确结果' },
  { no: 23, question: '设函数 y = 2x²/(3x+1)，试确定函数的单调区间，并求曲线 y = 2x²/(3x+1) 的渐近线', answer: '增区间 (−∞,−2/3) 和 (0,+∞)，减区间 (−2/3,−1/3) 和 (−1/3,0)；垂直渐近线 x = −1/3，斜渐近线 y = (2/3)x − 2/9', analysis: 'y′=2x(3x+2)/(3x+1)²，按 −2/3、−1/3、0 分段定号；答案速查的单调区间印刷有误，此处按函数本身求解' },
  { no: 24, question: '设曲线 y = √(x−1) 与直线 y = a(0 < a < 2) 及 x = 0, y = 0 所围成的平面图形为 S₁，由曲线 y = √(x−1) 与直线 y = a 及 x = 5 所围成的平面图形为 S₂：(1) 求 S₁, S₂ 分别绕 x 轴旋转一周而成的旋转体的体积 V₁, V₂（用 a 表示）；(2) 当 a 为何值时，V₁ + V₂ 取得最小值？并求出最小值', answer: '(1) V₁ = πa² + (1/2)πa⁴，V₂ = 8π − 4πa² + (1/2)πa⁴；(2) a = √6/2 时 V₁ + V₂ 取得最小值 (23/4)π', analysis: '用旋转体体积公式分别积分，再对 a 求导求最小值' },
  { no: 25, question: '(1) 将函数 ln(1 + x) 展开成的幂级数；(2) 求幂级数 ∑(n=1→∞) (−1)ⁿ/(n(n+1))·xⁿ 的收敛区间；(3) 求 ∑(n=1→∞) (−1)ⁿ/(n(n+1))·(1/4)ⁿ 的值', answer: '(1) ln(1+x) = ∑(n=1→∞) (−1)^(n−1)·xⁿ/n，−1 < x ≤ 1；(2) 收敛区间为 (−1,1)；(3) −5ln(5/4) + 1', analysis: '由 ln(1+x) 的展开式逐项积分得幂级数，再取 x = 1/4 求和' },
  { no: 26, question: '设函数 f(x) 在区间 (0,2) 内具有二阶导数，且 f(1) = 0, f″(x) ≥ 0：(1) 在区间 (0,2) 内写出 f(x) 在 x₀ 处带有拉格朗日型余项的一阶泰勒公式，并证明：f(x) ≤ f′(x)(x−1) (0 < x < 2)；(2) 证明：当 0 < x < 1/2 时，有 (1−x)f(x + 1/2) ≤ (1/2 − x)f(x)', answer: '证明略', analysis: '用带拉格朗日余项的一阶泰勒公式，结合 f″ ≥ 0 与 f(1) = 0 放缩证明' },
]

const rows2024: MathHistoricalRow[] = [
  { no: 1, question: '已知函数 f(x) = { 3cos x − 2, x < 0 ; x² + 1, x ≥ 0 }，则 x = 0 是函数 f(x) 的', options: ['连续点', '可去间断点', '跳跃间断点', '无穷间断点'], answer: 'A', analysis: '左、右极限都等于 1 且等于 f(0)，故 x = 0 是连续点' },
  { no: 2, question: '若 lim(x→0) ln(1 − ax²)/x² = −3，则 a =', options: ['1', '2', '3', '4'], answer: 'C', analysis: 'ln(1 − ax²) ~ −ax²，得 −a = −3，即 a = 3' },
  { no: 3, question: '设函数 f(x) 的一个原函数为 (x − 1)e^x，则 f(x) =', options: ['xe^x', '(x − 1)e^x + C', '(x − 2)e^x', '(x − 2)e^x + C'], answer: 'A', analysis: '对原函数求导即得 f(x) = e^x + (x − 1)e^x = xe^x' },
  { no: 4, question: '微分方程 y″ + 4y′ + 8y = e^(2x)sin x 的特解 y* 应该设为', options: ['e^(−2x)(a cos x + b sin x)', 'e^(2x)(a cos x + b sin x)', 'e^(−2x)(a cos 2x + b sin 2x)', 'e^(2x)(a cos 2x + b sin 2x)'], answer: 'B', analysis: '特征根为 −2 ± 2i，右端指数 2 不是特征根，故设为 B 型' },
  { no: 5, question: '下列四个级数中绝对收敛的是', options: ['∑(n=1→∞) 1/ⁿ√2', '∑(n=1→∞) 1/(n+1)', '∑(n=1→∞) (−1)ⁿ/√(n+1)', '∑(n=1→∞) (−1)ⁿ·n^π/(2ⁿ+1)'], answer: 'D', analysis: 'A 的一般项 2^(−1/n)→1 不趋于 0，发散；B 发散；C 条件收敛；D 取绝对值后与 n^π/2ⁿ 同阶，由比值法知其绝对收敛' },
  { no: 6, question: '已知函数 f(x) = x² + 2，则 f[f(1)] =', answer: '11', analysis: '先算 f(1) = 3，再把 3 代入 f 得 f(3) = 11' },
  { no: 7, question: '极限 lim(x→0) (x² + x)/sin 3x =', answer: '1/3', analysis: '分子与 x 等价，分母与 3x 等价，故极限为 1/3' },
  { no: 8, question: '设函数满足 lim(h→0) (1/h)[f(5 − h/3) − f(5)] = 2，则 f′(5) =', answer: '−6', analysis: '该极限等于 −(1/3)f′(5) = 2，故 f′(5) = −6' },
  { no: 9, question: '设函数 y = tan(x³ − 1)，则 dy =', answer: '3x²sec²(x³−1) dx', analysis: '复合函数求导，外层为 sec²(x³−1)，内层为 3x²' },
  { no: 10, question: '曲线 x³y³ + 3x + e^y = 4 在点 (1,0) 处的切线方程为', answer: 'y = −3x + 3', analysis: '隐函数求导得 y′(1) = −3，用点斜式写出切线方程' },
  { no: 11, question: '曲线 y = x²/(1−x) 的斜渐近线方程为', answer: 'y = −x − 1', analysis: '长除法得 y = −x − 1 + 1/(1−x)，故斜渐近线为 y = −x − 1' },
  { no: 12, question: '设 ∫f(x)dx = sin√x + C，则 ∫x³f(1 + x⁴)dx =', answer: '(1/4)sin√(x⁴+1) + C', analysis: '凑微分 d(x⁴+1) = 4x³dx，代回原积分即得结果' },
  { no: 13, question: '设函数 f(x) = x − 2√(x+2) 在闭区间 [−2,2] 内的最小值为', answer: '−3', analysis: 'f′(x) = 1 − 1/√(x+2)，驻点 x = −1，与端点比较得最小值 −3' },
  { no: 14, question: '设函数 f(x) 连续，且 F(x) = ∫[8,x³] x f(t)dt，f(8) = 3，则 F′(2) =', answer: '72', analysis: '把 x 提到积分号外再求导，代入 x = 2 得 2·3·4·f(8) = 72' },
  { no: 15, question: '广义积分 ∫[0,+∞) 1/(x² + 6x + 18) dx =', answer: 'π/12', analysis: '配方为 (x+3)² + 9，用反正切求广义积分得 π/12' },
  { no: 16, question: '求极限 lim(x→0) (e^x − sin x − 1)/(√(1 − x²) − 1)', answer: '−1', analysis: '分子、分母泰勒展开分别得 x²/2 与 −x²/2，故极限为 −1' },
  { no: 17, question: '已知函数 f(x) = { 1 + arctan x, x < 0 ; ax + b, x ≥ 0 } 在 x = 0 处可导，求 a, b 的值', answer: 'a = 1, b = 1', analysis: '由连续性得 b = 1，再由左右导数相等得 a = 1' },
  { no: 18, question: '已知函数 y = (x² + 1)e^x，求 y⁽⁵⁾(1)', answer: '32e', analysis: '用莱布尼茨公式求五阶导数，代入 x = 1 得 32e' },
  { no: 19, question: '求不定积分 ∫ x²(3 − 2cos²x)dx。', answer: '(2/3)x³ − (1/2)x²sin 2x − (1/2)xcos 2x + (1/4)sin 2x + C', analysis: '先用 3 − 2cos²x = 2 − cos 2x 化简，再对 ∫2x²dx 与 ∫x²cos 2x dx（分部积分两次）分别求积。' },
  { no: 20, question: '已知函数 f(x) = { 2x, x < 0 ; x³/√(1+x²), x ≥ 0 }，求定积分 ∫[−2,1] f(x)dx', answer: '−√2/3 − 10/3', analysis: '分段积分，x³/√(1+x²) 部分令 u = √(1+x²) 换元' },
  { no: 21, question: '已知三点 O(0,0,0), A(3,−5,4), B(−1,1,t) 满足 |OA→ + OB→| = |AB→|，求 t，并求过 O, A, B 三点的平面方程', answer: 't = 2；平面方程：7x + 5y + z = 0', analysis: '由 |OA→+OB→|² = 20+(4+t)² 与 |AB→|² = 52+(t−4)² 相等得 t = 2；再由 OA→×OB→ = (−14,−10,−2) 取法向量 (7,5,1)，得平面 7x+5y+z=0' },
  { no: 22, question: '将函数 y = 1/(x² + x − 6) 展开成 x + 2 的幂级数，并写出收敛区间', answer: '(1/5)[−(1/4)∑(n=0→∞) (x+2)ⁿ/4ⁿ − ∑(n=0→∞) (−1)ⁿ(x+2)ⁿ]，x ∈ (−3,−1)', analysis: '令 u = x+2，1/(x²+x−6) = 1/[(u+1)(u−4)] = (1/5)[−1/(u+1) + 1/(u−4)]，再用 1/(1−t) 的展开式逐项展开（答案速查第二项符号印错）' },
  { no: 23, question: '求曲线 { x = 2t³ + 3t ; y = te^(t²) } 的拐点和凹凸区间', answer: '凹区间为 (0,+∞)，凸区间为 (−∞,0)，拐点为 (0,0)', analysis: '参数方程求一、二阶导数，由 d²y/dx² 的符号定凹凸与拐点' },
  { no: 24, question: '设 D 是由曲线 y = x² 与直线 x = 0, y = 3 所围成的在第一象限内的平面图形：(1) 求平面图形的面积；(2) 直线 y = kx 把平面图形 D 分为平面图形 D₁ 与平面图形 D₂，若 D₁ 与 D₂ 分别绕 x 轴旋转一周所成的旋转体的体积相等，求 k 的值', answer: '(1) 2√3；(2) k = 5√3/3', analysis: '先积分求面积，再由两块旋转体体积相等解出 k' },
  { no: 25, question: '设可导函数 f(x) 满足 f(x) = ∫[0,x−1] (t + 2)f(t + 1)dt + (x + 1)²，(1) 求 f(1) 的值；(2) 求 f(x)。', answer: '(1) f(1) = 4；(2) f(x) = −2 + 6e^(x²/2 + x − 3/2)', analysis: '代入 x=1 得 f(1)=4；两边求导得 f′(x) = (x+1)f(x) + 2(x+1) = (x+1)[f(x)+2]，令 g = f+2 得 g′ = (x+1)g，结合 g(1)=6 解出 f(x)。' },
  { no: 26, question: '设函数 f(x) = a₀xⁿ + a₁x^(n−1) + ⋯ + a_(n−1)x + a_n (a₀ ≠ 0, n ≥ 2) 有 n 个不同的零点，证明：(1) f(x) 的零点都不是 f′(x) 的零点；(2) f(x)f″(x) < [f′(x)]²', answer: '证明略', analysis: '先用罗尔定理证第一问，再由 f′/f 的导数证明第二问' },
]

export const mathHistoricalQuestions: Question[] = [
  ...math2025Questions,
  ...yearQuestions(2020, rows2020),
  ...yearQuestions(2021, rows2021),
  ...yearQuestions(2022, rows2022),
  ...yearQuestions(2023, rows2023),
  ...yearQuestions(2024, rows2024),
]
