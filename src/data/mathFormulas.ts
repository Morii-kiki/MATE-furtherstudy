/**
 * 浙江专升本《高等数学》公式手册（参考现行大纲，以当年公告为准）。
 * 表达式采用纯文本数学记号，便于检索、复制与在任意设备上稳定显示。
 */
import { FORMULA_ANALYSES, type FormulaAnalysis } from './mathFormulaAnalysis.ts'

export interface MathFormula {
  id: string
  moduleCode: string
  title: string
  expression: string
  condition?: string
  note?: string
  example?: string
  keywords?: string
  lessonId?: string
  topic?: string
  /** 符号含义、推导原理、使用步骤与例题演算 */
  analysis?: FormulaAnalysis
}

export const MATH_FORMULA_MODULES = [
  { code: 'M0', label: '基础代数' },
  { code: 'M1', label: '函数' },
  { code: 'M2', label: '极限与连续' },
  { code: 'M3', label: '导数与微分' },
  { code: 'M4', label: '导数应用' },
  { code: 'M5', label: '不定积分' },
  { code: 'M6', label: '定积分' },
  { code: 'M7', label: '级数' },
  { code: 'M8', label: '微分方程' },
  { code: 'M9', label: '向量与空间几何' },
] as const

const MODULE_LESSON: Record<string, string> = {
  M0: 'math-algebra-bridge',
  M1: 'math-domain-constraints',
  M2: 'math-limit-computation',
  M3: 'math-derivative-rules',
  M4: 'math-lhopital-mean',
  M5: 'math-indefinite-integral',
  M6: 'math-definite-integral',
  M7: 'math-series',
  M8: 'math-ode',
  M9: 'math-vector-geometry',
}

const MODULE_TOPIC: Record<string, string> = {
  M0: 'math-prerequisite',
  M1: 'math-prerequisite',
  M2: 'math-limit',
  M3: 'math-derivative',
  M4: 'math-application',
  M5: 'math-indefinite',
  M6: 'math-definite',
  M7: 'math-series-ode',
  M8: 'math-series-ode',
  M9: 'math-vector',
}

type FormulaDraft = Omit<MathFormula, 'id'>

const drafts: FormulaDraft[] = [
  // M0 基础代数与常用恒等式
  {
    moduleCode: 'M0', title: '乘法公式',
    expression: 'a² − b² = (a − b)(a + b)\n(a ± b)² = a² ± 2ab + b²\na³ ± b³ = (a ± b)(a² ∓ ab + b²)',
    note: '求极限、积分时先因式分解约去零因子，再看能否代入。',
    keywords: '平方差 完全平方 立方和 立方差 因式分解',
  },
  {
    moduleCode: 'M0', title: '一元二次方程求根',
    expression: 'ax² + bx + c = 0 (a ≠ 0)\nx = (−b ± √Δ) / (2a)，Δ = b² − 4ac',
    condition: 'a ≠ 0；Δ > 0 两不等实根，Δ = 0 重根，Δ < 0 无实根。',
    note: '解定义域与不等式时常先求对应方程的根，再判区间符号。',
  },
  {
    moduleCode: 'M0', title: '指数与根式运算',
    expression: 'aᵐ · aⁿ = aᵐ⁺ⁿ，aᵐ / aⁿ = aᵐ⁻ⁿ\n(aᵐ)ⁿ = aᵐⁿ，(ab)ⁿ = aⁿbⁿ\na^(1/n) = ⁿ√a，a^(−n) = 1/aⁿ',
    condition: 'a > 0（涉及偶次根与分数指数时）。',
    note: '幂函数 x^α 的定义域随 α 变化，求导与积分前先确认。',
    keywords: '幂 根式 分数指数',
  },
  {
    moduleCode: 'M0', title: '对数运算与换底',
    expression: 'ln(ab) = ln a + ln b\nln(a/b) = ln a − ln b\nln(aⁿ) = n ln a\nlogₐ b = ln b / ln a',
    condition: 'a > 0, b > 0，底数 a ≠ 1。',
    note: '对数真数必须为正；对数求导、解对数不等式都要先验真数。',
    keywords: 'log ln 换底公式',
  },
  {
    moduleCode: 'M0', title: '分母有理化',
    expression: '1/(√a + √b) = (√a − √b)/(a − b)\n(√a − √b)(√a + √b) = a − b',
    condition: 'a ≥ 0, b ≥ 0 且 a ≠ b。',
    note: '处理 0/0 型极限与通分时常用分子或分母有理化消去根号。',
  },
  {
    moduleCode: 'M0', title: '常用三角恒等式',
    expression: 'sin²x + cos²x = 1，1 + tan²x = sec²x\nsin 2x = 2 sin x cos x\ncos 2x = cos²x − sin²x = 2cos²x − 1 = 1 − 2sin²x',
    note: '1 − cos x = 2sin²(x/2) 是求极限与降幂积分的关键变形。',
    keywords: '二倍角 同角 降幂',
  },
  {
    moduleCode: 'M0', title: '辅助角公式',
    expression: 'a sin x + b cos x = √(a² + b²) · sin(x + φ)\n其中 tan φ = b / a（a > 0）',
    note: '用于三角函数化简、求最值与周期，φ 所在象限由 a、b 符号共同确定。',
  },
  {
    moduleCode: 'M0', title: '常用不等式',
    expression: 'a² + b² ≥ 2ab（a, b ∈ ℝ）\n(a + b)/2 ≥ √(ab)（a, b > 0）\n|x| < a ⇔ −a < x < a（a > 0）',
    note: '基本不等式与绝对值不等式常用于放缩与解定义域。',
  },

  // M1 函数
  {
    moduleCode: 'M1', title: '定义域的四类限制',
    expression: '偶次根式：被开方数 ≥ 0\n分母：≠ 0\n对数：真数 > 0\narcsin x、arccos x：−1 ≤ x ≤ 1',
    note: '多个限制取交集；根式位于分母时被开方数必须 > 0。',
    keywords: '定义域 限制 区间 交集',
    lessonId: 'math-domain-constraints',
  },
  {
    moduleCode: 'M1', title: '奇偶性与对称性',
    expression: '偶函数：f(−x) = f(x)，图像关于 y 轴对称\n奇函数：f(−x) = −f(x)，图像关于原点对称\n若奇函数在 x = 0 有定义，则 f(0) = 0',
    condition: '定义域需关于原点对称。',
    note: '奇偶性是定积分对称区间化简与函数性质判断的高频考点。',
  },
  {
    moduleCode: 'M1', title: '周期性与常见周期',
    expression: '存在 T > 0 使 f(x + T) = f(x)\nsin x、cos x 的最小正周期 2π\ntan x、cot x 的最小正周期 π',
    note: '周期函数在任何长度为一个周期的区间上积分相等。',
  },
  {
    moduleCode: 'M1', title: '反函数与导数关系',
    expression: 'y = f(x) 可逆 ⇒ x = f⁻¹(y)\n(f⁻¹)′(y) = 1 / f′(x)，其中 y = f(x)\n原函数与反函数图像关于 y = x 对称',
    condition: 'f 在对应区间严格单调且 f′(x) ≠ 0。',
  },
  {
    moduleCode: 'M1', title: '复合函数与分段函数',
    expression: 'y = f(g(x))：先算内层 u = g(x)，再代入外层 f(u)\n分段函数在分界点 x₀：\n连续 ⇔ lim⁻ f(x) = lim⁺ f(x) = f(x₀)\n可导 ⇔ f′₋(x₀) = f′₊(x₀)',
    note: '分段函数在分界点必须用定义（左右极限/左右导数）分别验证。',
    lessonId: 'math-function-composite',
  },
  {
    moduleCode: 'M1', title: '基本初等函数值域',
    expression: 'eˣ > 0，值域 (0, +∞)\nln x 定义域 (0, +∞)，值域 ℝ\narctan x 值域 (−π/2, π/2)\narccot x 值域 (0, π)',
    note: '反三角函数的主值区间是解反函数与方程题的易错点。',
  },

  // M2 极限与连续
  {
    moduleCode: 'M2', title: '极限存在与左右极限',
    expression: 'lim(x→a) f(x) = A ⇔ lim(x→a⁻) f(x) = lim(x→a⁺) f(x) = A',
    condition: '双侧极限存在当且仅当左右极限都存在且相等。',
    note: '分段函数、含 |x| 或 arctan(1/x) 的极限务必分左右讨论。',
    lessonId: 'math-limit-existence',
  },
  {
    moduleCode: 'M2', title: '连续与间断点分类',
    expression: 'f 在 a 连续 ⇔ lim(x→a) f(x) = f(a)\n第一类间断点：左右极限均存在\n  可去：左右极限相等但与 f(a) 不等或无定义\n  跳跃：左右极限不相等\n第二类间断点：至少一侧极限不存在（含无穷、振荡）',
    note: '判断是否可去，看补一个函数值能否使极限等于函数值。',
    lessonId: 'math-limit-existence',
  },
  {
    moduleCode: 'M2', title: '极限四则运算',
    expression: 'lim(f ± g) = A ± B\nlim(f · g) = A · B\nlim(f / g) = A / B（B ≠ 0）\nlim [f(x)]^g(x) = A^B（A > 0）',
    condition: '各分量极限须存在，作除数时分母极限不为 0。',
    note: '未确认极限存在时不能拆分；∞−∞、0·∞、1^∞ 等未定式需先变形。',
  },
  {
    moduleCode: 'M2', title: '两个重要极限',
    expression: 'lim(x→0) sin x / x = 1\nlim(x→∞) (1 + 1/x)ˣ = e\n等价形式：lim(x→0) (1 + x)^(1/x) = e',
    note: '1^∞ 型常配成 (1 + □)^(1/□) 再取指数，其中 □ → 0。',
    keywords: '重要极限 e 第一重要极限 第二重要极限',
  },
  {
    moduleCode: 'M2', title: '常用等价无穷小（x → 0）',
    expression: 'sin x ~ x，tan x ~ x，arcsin x ~ x，arctan x ~ x\nln(1 + x) ~ x，eˣ − 1 ~ x\n1 − cos x ~ x² / 2\n(1 + x)^α − 1 ~ αx',
    note: '乘除因子可等价替换；加减项中随意替换容易丢失高阶项导致错误。',
    keywords: '等价无穷小 泰勒 替换',
  },
  {
    moduleCode: 'M2', title: '无穷小的阶',
    expression: '设 lim β/α = c：\nc = 0：β 是比 α 高阶的无穷小（β = o(α)）\nc ≠ 0：同阶；c = 1：等价（β ~ α）\nc = ∞：β 是比 α 低阶的无穷小',
    note: '比较阶数常用等价无穷小或洛必达法则求比值极限。',
  },
  {
    moduleCode: 'M2', title: '夹逼准则与单调有界准则',
    expression: '夹逼：g(x) ≤ f(x) ≤ h(x) 且 lim g = lim h = A ⇒ lim f = A\n单调有界：单调增有上界（或单调减有下界）⇒ 极限存在',
    note: '夹逼适合放缩求和式极限；单调有界常用于递推数列极限。',
  },
  {
    moduleCode: 'M2', title: '闭区间上连续函数性质',
    expression: '有界定理：在 [a, b] 连续 ⇒ 有最大值与最小值\n介值定理：f(a) ≠ f(b) ⇒ 取到两者之间任意值\n零点定理：f(a)·f(b) < 0 ⇒ 存在 ξ ∈ (a, b) 使 f(ξ) = 0',
    note: '证明方程根的存在性，通常构造连续函数并用零点定理。',
  },

  // M3 导数与微分
  {
    moduleCode: 'M3', title: '导数定义与可导条件',
    expression: 'f′(a) = lim(h→0) [f(a + h) − f(a)] / h\n可导 ⇔ 左导数 f′₋(a) = 右导数 f′₊(a)\n可导 ⇒ 连续；连续不一定可导',
    note: '抽象函数或分段点求导必须回到差商定义，不能直接套公式。',
    lessonId: 'math-derivative-meaning',
  },
  {
    moduleCode: 'M3', title: '基本求导公式（一）',
    expression: '(C)′ = 0，(x^α)′ = αx^(α−1)\n(eˣ)′ = eˣ，(aˣ)′ = aˣ ln a\n(ln x)′ = 1/x，(logₐ x)′ = 1/(x ln a)',
    condition: '对数函数 x > 0，a > 0 且 a ≠ 1。',
    keywords: '幂函数 指数函数 对数函数 求导',
  },
  {
    moduleCode: 'M3', title: '基本求导公式（二）',
    expression: '(sin x)′ = cos x，(cos x)′ = −sin x\n(tan x)′ = sec²x = 1/cos²x，(cot x)′ = −csc²x\n(arcsin x)′ = 1/√(1 − x²)，(arccos x)′ = −1/√(1 − x²)\n(arctan x)′ = 1/(1 + x²)，(arccot x)′ = −1/(1 + x²)',
    note: '三角与反三角导数符号是计算题高频失分点，注意反余弦、反余切带负号。',
    keywords: '三角 反三角 求导',
  },
  {
    moduleCode: 'M3', title: '四则运算求导',
    expression: '(u ± v)′ = u′ ± v′\n(uv)′ = u′v + uv′\n(u / v)′ = (u′v − uv′) / v²（v ≠ 0）',
    note: '乘积求导勿漏项，商的分子是「导数乘分母减分子乘导数」。',
  },
  {
    moduleCode: 'M3', title: '复合函数求导（链式法则）',
    expression: 'y = f(u)，u = g(x) ⇒ dy/dx = f′(u) · g′(x)\n多层复合：逐层由外向内相乘',
    note: '先认清外层与内层函数，每层求导后都要乘以内层导数。',
  },
  {
    moduleCode: 'M3', title: '隐函数与参数方程求导',
    expression: '隐函数 F(x, y) = 0：两边对 x 求导，视 y 为 x 的函数\ny′ = −Fₓ / Fᵧ（Fᵧ ≠ 0）\n参数方程 x = φ(t), y = ψ(t)：\ndy/dx = ψ′(t) / φ′(t)\nd²y/dx² = [d/dt (dy/dx)] / φ′(t)',
    note: '隐函数求导后不要忘记 y 本身要乘 y′；二阶参数导数不能再直接对 t 求导了事。',
  },
  {
    moduleCode: 'M3', title: '对数求导法与幂指函数',
    expression: 'y = u(x)^{v(x)}（u > 0）：取 ln\nln y = v(x) ln u(x)\ny′ / y = v′ ln u + v · u′ / u\n⇒ y′ = u^v [v′ ln u + v u′ / u]',
    note: '幂指函数既不是幂函数也不是指数函数，必须取对数或用 e^{v ln u} 求导。',
  },
  {
    moduleCode: 'M3', title: '微分与线性近似',
    expression: 'dy = f′(x) dx\nΔy ≈ dy = f′(x) Δx\nf(x₀ + Δx) ≈ f(x₀) + f′(x₀) Δx',
    note: '近似计算取 |Δx| 较小，误差为比 Δx 高阶的无穷小。',
  },

  // M4 导数应用
  {
    moduleCode: 'M4', title: '洛必达法则',
    expression: '0/0 型或 ∞/∞ 型：lim f(x)/g(x) = lim f′(x)/g′(x)\n（右端极限存在或为 ∞，且 g′(x) ≠ 0）',
    note: '每次使用前先确认仍是 0/0 或 ∞/∞；可结合等价无穷小化简后再用。',
    keywords: '洛必达 未定式 0/0 ∞/∞',
    lessonId: 'math-lhopital-mean',
  },
  {
    moduleCode: 'M4', title: '中值定理',
    expression: '罗尔：f(a) = f(b) ⇒ 存在 ξ ∈ (a, b)，f′(ξ) = 0\n拉格朗日：f(b) − f(a) = f′(ξ)(b − a)\n柯西：[f(b) − f(a)] / [g(b) − g(a)] = f′(ξ) / g′(ξ)',
    condition: '闭区间连续、开区间可导；柯西还要求 g′(x) ≠ 0。',
    note: '拉格朗日中值定理是证明不等式与函数恒等式的主要工具。',
  },
  {
    moduleCode: 'M4', title: '单调性与极值',
    expression: 'f′(x) > 0 ⇒ 严格递增；f′(x) < 0 ⇒ 严格递减\n极值的第一充分条件：左正右负为极大，左负右正为极小\n第二充分条件：f′(x₀) = 0 且 f″(x₀) < 0 极大，> 0 极小',
    note: 'f′(x₀) = 0 只是可疑点（驻点），还需看两侧符号；不可导点也可能是极值点。',
    lessonId: 'math-monotonic-extrema',
  },
  {
    moduleCode: 'M4', title: '闭区间上的最值',
    expression: '最值候选点＝端点 a, b ＋ 驻点 ＋ 不可导点\n比较各点函数值，最大者为最大值，最小者为最小值',
    note: '与极值不同，最值一定在闭区间上取得，必须把端点一起比较。',
  },
  {
    moduleCode: 'M4', title: '凹凸性与拐点',
    expression: 'f″(x) > 0 ⇒ 凹（图形向下凸，切线在曲线下方）\nf″(x) < 0 ⇒ 凸（图形向上凸，切线在曲线上方）\nf″ 在 x₀ 两侧变号 ⇒ (x₀, f(x₀)) 为拐点',
    note: 'f″(x₀) = 0 只是拐点可疑点，需验证两侧二阶导变号。',
  },
  {
    moduleCode: 'M4', title: '渐近线',
    expression: '水平渐近线：y = lim(x→+∞) f(x) 或 lim(x→−∞) f(x)\n垂直渐近线：x = a（若 lim(x→a) f(x) = ∞）\n斜渐近线 y = kx + b：\nk = lim f(x)/x，b = lim [f(x) − kx]',
    note: '先求 k 再求 b；垂直渐近线常出现在分母为零处。',
  },
  {
    moduleCode: 'M4', title: '泰勒公式与常用展开',
    expression: 'f(x) = Σ(k=0..n) f⁽ᵏ⁾(x₀)/k! · (x − x₀)ᵏ + o((x − x₀)ⁿ)\neˣ = 1 + x + x²/2! + x³/3! + …\nsin x = x − x³/3! + x⁵/5! − …\ncos x = 1 − x²/2! + x⁴/4! − …\nln(1 + x) = x − x²/2 + x³/3 − …\n(1 + x)^α = 1 + αx + α(α−1)/2! x² + …',
    note: '求 0/0 极限与等价无穷小阶数时，展开到「最先不抵消」的次数即可。',
    keywords: '泰勒 麦克劳林 展开式',
  },

  // M5 不定积分
  {
    moduleCode: 'M5', title: '原函数与不定积分',
    expression: '∫ f(x) dx = F(x) + C，其中 F′(x) = f(x)\n(∫ f(x) dx)′ = f(x)',
    note: '结果必须带任意常数 C；检验积分是否正确可对结果求导。',
  },
  {
    moduleCode: 'M5', title: '基本积分表（一）',
    expression: '∫ x^α dx = x^(α+1)/(α+1) + C（α ≠ −1）\n∫ 1/x dx = ln|x| + C\n∫ eˣ dx = eˣ + C，∫ aˣ dx = aˣ/ln a + C\n∫ sin x dx = −cos x + C，∫ cos x dx = sin x + C\n∫ sec²x dx = tan x + C，∫ csc²x dx = −cot x + C',
    note: '∫1/x dx 的结果要写绝对值 ln|x|，不能漏掉。',
    keywords: '积分表 基本积分',
  },
  {
    moduleCode: 'M5', title: '基本积分表（二）',
    expression: '∫ 1/(1 + x²) dx = arctan x + C\n∫ 1/√(1 − x²) dx = arcsin x + C\n∫ 1/(a² + x²) dx = (1/a) arctan(x/a) + C\n∫ 1/√(a² − x²) dx = arcsin(x/a) + C\n∫ 1/√(x² ± a²) dx = ln|x + √(x² ± a²)| + C',
    condition: 'a > 0。',
    note: '配对公式：看到 a²+x² 想 arctan，看到 √(a²−x²) 想 arcsin。',
  },
  {
    moduleCode: 'M5', title: '第一换元积分（凑微分）',
    expression: '∫ f(g(x)) g′(x) dx = ∫ f(u) du，u = g(x)\n常用：x dx = d(x²/2)，dx/x = d(ln x)，eˣ dx = d(eˣ)，cos x dx = d(sin x)',
    note: '观察被积函数中是否藏有内层函数的导数，凑成 d(u)。',
  },
  {
    moduleCode: 'M5', title: '第二换元积分',
    expression: '令 x = φ(t)：∫ f(x) dx = ∫ f(φ(t)) φ′(t) dt\n根式常用：√a²−x² 令 x = a sin t；√a²+x² 令 x = a tan t；√x²−a² 令 x = a sec t',
    note: '积分后需把 t 换回 x；作三角代换时注意 t 的取值区间以保证单调可逆。',
  },
  {
    moduleCode: 'M5', title: '分部积分法',
    expression: '∫ u dv = uv − ∫ v du\n选 u 的顺序：「反三角 → 对数 → 幂 → 指数 → 三角」',
    note: '两个不同类函数相乘时优先考虑分部积分；对数函数常取 u = ln x。',
  },
  {
    moduleCode: 'M5', title: '有理函数积分思路',
    expression: '先做多项式除法化为「多项式 + 真分式」\n再按分母因式分解为部分分式：\nA/(x − a)，(Bx + C)/(ax² + bx + c)\n分别积出 ln 与 arctan 形式',
    note: '分式先化简、拆项，再逐项套基本积分表。',
  },

  // M6 定积分
  {
    moduleCode: 'M6', title: '牛顿-莱布尼茨公式',
    expression: '∫ₐᵇ f(x) dx = F(b) − F(a)，其中 F′(x) = f(x)',
    condition: 'f 在 [a, b] 上连续（或可积且 F 为原函数）。',
    note: '计算定积分的核心是找到原函数，再代上下限作差。',
  },
  {
    moduleCode: 'M6', title: '定积分基本性质',
    expression: '∫ₐᵇ k f(x) dx = k ∫ₐᵇ f(x) dx\n∫ₐᵇ [f ± g] dx = ∫ₐᵇ f dx ± ∫ₐᵇ g dx\n∫ₐᵇ f dx = −∫ᵇₐ f dx，∫ₐᵃ f dx = 0\n∫ₐᵇ f dx = ∫ₐᶜ f dx + ∫ᶜᵇ f dx',
    note: '对称区间先判断奇偶性再计算，可大幅简化运算。',
  },
  {
    moduleCode: 'M6', title: '对称区间与周期性质',
    expression: 'f 为奇函数：∫₋ₐᵃ f(x) dx = 0\nf 为偶函数：∫₋ₐᵃ f(x) dx = 2∫₀ᵃ f(x) dx\n周期为 T：∫ₐ^(a+T) f(x) dx = ∫₀ᵀ f(x) dx',
    note: '先检查积分区间是否关于原点对称，再看被积函数奇偶性。',
  },
  {
    moduleCode: 'M6', title: '变限积分求导',
    expression: 'd/dx ∫ₐ^(φ(x)) f(t) dt = f(φ(x)) · φ′(x)\nd/dx ∫₍ψ(x)₎^(φ(x)) f(t) dt = f(φ(x))φ′(x) − f(ψ(x))ψ′(x)\n一般式：d/dx ∫₍ψ(x)₎^(φ(x)) f(x, t) dt 需含参求导（了解）',
    note: '积分变量用 t 与上限 x 区分；别漏乘限的导数。',
  },
  {
    moduleCode: 'M6', title: '定积分换元与分部',
    expression: '令 x = φ(t)：∫ₐᵇ f(x) dx = ∫₍α₎^(β) f(φ(t)) φ′(t) dt\n其中 φ(α) = a, φ(β) = b\n∫ₐᵇ u dv = [uv]ₐᵇ − ∫ₐᵇ v du',
    note: '换元必须同步更换上下限；分部积分的边界项要代入上下限。',
  },
  {
    moduleCode: 'M6', title: '平面图形面积',
    expression: '上下型：A = ∫ₐᵇ [上曲线 f(x) − 下曲线 g(x)] dx\n左右型：A = ∫ᶜᵈ [右曲线 φ(y) − 左曲线 ψ(y)] dy',
    note: '先画草图找交点确定积分限，同一区间内「上减下」或「右减左」不能变号。',
  },
  {
    moduleCode: 'M6', title: '旋转体体积',
    expression: '绕 x 轴：V = π ∫ₐᵇ f²(x) dx\n绕 y 轴（柱壳法，f ≥ 0）：V = 2π ∫ₐᵇ x f(x) dx\n绕 y 轴（圆盘法）：V = π ∫ᶜᵈ [φ(y)]² dy',
    note: '绕哪个轴旋转就选与它垂直的积分变量；先确定半径表达式。',
  },
  {
    moduleCode: 'M6', title: '反常积分与 p 积分收敛性',
    expression: '无穷限：∫ₐ^{+∞} f dx = lim(t→+∞) ∫ₐᵗ f dx\n瑕积分：∫ₐᵇ f dx = lim(t→b⁻) ∫ₐᵗ f dx（b 为瑕点）\n∫₁^{+∞} 1/xᵖ dx：p > 1 收敛，值 1/(p − 1)\n∫₀¹ 1/xᵖ dx：p < 1 收敛，值 1/(1 − p)',
    note: '反常积分收敛须极限存在且有限；发散时不能按牛顿-莱布尼茨直接代入 ∞。',
  },

  // M7 级数
  {
    moduleCode: 'M7', title: '级数收敛的必要条件与常用级数',
    expression: '∑uₙ 收敛 ⇒ lim(n→∞) uₙ = 0（逆否：lim uₙ ≠ 0 必发散）\n几何级数 ∑(n=0..∞) qⁿ：|q| < 1 收敛于 1/(1 − q)，|q| ≥ 1 发散\np 级数 ∑(n=1..∞) 1/nᵖ：p > 1 收敛，p ≤ 1 发散',
    note: 'uₙ → 0 只是必要条件，调和级数 ∑1/n 就是发散反例。',
  },
  {
    moduleCode: 'M7', title: '正项级数判别法',
    expression: '比较：0 ≤ uₙ ≤ vₙ，∑vₙ 收敛 ⇒ ∑uₙ 收敛；∑uₙ 发散 ⇒ ∑vₙ 发散\n比值：ρ = lim uₙ₊₁/uₙ < 1 收敛，> 1 发散，= 1 失效\n根值：ρ = lim ⁿ√uₙ < 1 收敛，> 1 发散，= 1 失效\n积分：f 非负递减，∑f(n) 与 ∫₁^{+∞} f(x)dx 同敛散',
    note: '含阶乘、指数优先比值法；含 n 次幂优先根值法；ρ = 1 时换比较或积分法。',
  },
  {
    moduleCode: 'M7', title: '交错级数与绝对收敛',
    expression: '莱布尼茨判别：uₙ 单调递减且 lim uₙ = 0 ⇒ ∑(−1)ⁿ⁻¹uₙ 收敛\n∑|uₙ| 收敛 ⇒ 绝对收敛\n∑uₙ 收敛但 ∑|uₙ| 发散 ⇒ 条件收敛',
    note: '正项级数看敛散，交错级数先看绝对收敛，再看莱布尼茨条件。',
  },
  {
    moduleCode: 'M7', title: '幂级数收敛半径与区间',
    expression: '∑aₙxⁿ：R = lim |aₙ / aₙ₊₁| 或 R = 1 / lim ⁿ√|aₙ|\n收敛区间 (−R, R)，端点 x = ±R 需单独代入判断\n一般式 ∑aₙ(x − x₀)ⁿ 的收敛区间为 (x₀ − R, x₀ + R)',
    note: '求出开区间后务必单独检验两个端点，端点可能收一个、散一个或都收敛。',
  },
  {
    moduleCode: 'M7', title: '常见函数的幂级数展开',
    expression: 'eˣ = Σ xⁿ/n!（−∞ < x < +∞）\nsin x = Σ (−1)ⁿ x^(2n+1)/(2n+1)!（−∞ < x < +∞）\ncos x = Σ (−1)ⁿ x^(2n)/(2n)!（−∞ < x < +∞）\n1/(1 − x) = Σ xⁿ（−1 < x < 1）\nln(1 + x) = Σ (−1)ⁿ⁻¹ xⁿ/n（−1 < x ≤ 1）',
    note: '由几何级数逐项积分得 ln(1+x) 展开，注意端点 x = 1 收敛、x = −1 发散。',
  },

  // M8 微分方程
  {
    moduleCode: 'M8', title: '可分离变量方程',
    expression: 'y′ = f(x)g(y) ⇒ ∫ dy/g(y) = ∫ f(x) dx（g(y) ≠ 0）\n不要遗漏 g(y) = 0 对应的常值解',
    note: '分离变量后两边同时积分，再把常数整理成通解形式。',
  },
  {
    moduleCode: 'M8', title: '一阶齐次方程',
    expression: 'y′ = φ(y / x)\n令 u = y / x，即 y = ux，则 y′ = u + x u′\n化为 x du/dx = φ(u) − u 后分离变量',
    note: '识别特征是右端可写成 y/x 的函数；代换后别漏掉 u + xu′ 中的 u。',
  },
  {
    moduleCode: 'M8', title: '一阶线性微分方程',
    expression: 'y′ + P(x)y = Q(x)\n通解：y = e^(−∫P dx) [ ∫ Q · e^(∫P dx) dx + C ]',
    note: '先化为标准形式（y′ 系数为 1）；Q(x) = 0 时为齐次，通解 y = C e^(−∫P dx)。',
    keywords: '一阶线性 通解公式 积分因子',
  },
  {
    moduleCode: 'M8', title: '二阶常系数齐次线性方程',
    expression: 'ay″ + by′ + cy = 0，特征方程 ar² + br + c = 0\nΔ > 0 两不等实根 r₁, r₂：y = C₁e^(r₁x) + C₂e^(r₂x)\nΔ = 0 重根 r：y = (C₁ + C₂x)e^(rx)\nΔ < 0 共轭复根 α ± βi：y = e^(αx)(C₁cos βx + C₂sin βx)',
    note: '写特征方程时 a、b、c 与微分方程系数一一对应；重根要乘 x。',
  },
  {
    moduleCode: 'M8', title: '二阶常系数非齐次方程',
    expression: '通解 y = 对应齐次方程通解 Y + 非齐次特解 y*\nf(x) = e^(λx)Pₙ(x)：设 y* = xᵏ e^(λx)Qₙ(x)\nf(x) = e^(αx)(A cos βx + B sin βx)：设 y* = xᵏ e^(αx)(C cos βx + D sin βx)',
    condition: 'k 为 λ（或 α ± βi）作为特征根的重数：不是根 k = 0，单根 k = 1，重根 k = 2。',
    note: '待定系数代入原方程解出系数；有初始条件时最后再定 C₁、C₂。',
  },
  {
    moduleCode: 'M8', title: '可降阶的二阶方程',
    expression: 'y″ = f(x)：连续积分两次\ny″ = f(x, y′)：令 p = y′，化为一阶方程 p′ = f(x, p)\ny″ = f(y, y′)：令 p = y′，用 y″ = p dp/dy 降阶',
    note: '先观察不显含 y 还是不显含 x，再选用对应代换。',
  },

  // M9 向量与空间解析几何
  {
    moduleCode: 'M9', title: '向量模、单位向量与夹角',
    expression: 'a = (x₁, y₁, z₁)，|a| = √(x₁² + y₁² + z₁²)\n单位向量 a⁰ = a / |a|\ncos θ = (a · b) / (|a||b|)（0 ≤ θ ≤ π）',
    note: '零向量没有确定方向，不能求单位向量或夹角。',
  },
  {
    moduleCode: 'M9', title: '数量积（点积）',
    expression: 'a · b = x₁x₂ + y₁y₂ + z₁z₂ = |a||b| cos θ\na ⊥ b ⇔ a · b = 0\n投影：Prj_b a = (a · b) / |b|',
    note: '点积结果是数；垂直判定在求平面法向量、直线方向时反复使用。',
  },
  {
    moduleCode: 'M9', title: '向量积（叉积）',
    expression: 'a × b = (y₁z₂ − z₁y₂, z₁x₂ − x₁z₂, x₁y₂ − y₁x₂)\n|a × b| = |a||b| sin θ\na ∥ b ⇔ a × b = 0\n方向垂直于 a、b 所在平面，按右手定则',
    note: '叉积结果是向量；求平面法向量常取平面内两个不共线向量的叉积。',
  },
  {
    moduleCode: 'M9', title: '混合积与共面条件',
    expression: '[a, b, c] = (a × b) · c\n| (a × b) · c | = 以 a, b, c 为邻边的平行六面体体积\n三向量共面 ⇔ (a × b) · c = 0',
    note: '先算叉积再点乘，结果是数量；三点与第四点共面可转化为混合积为零。',
  },
  {
    moduleCode: 'M9', title: '平面方程',
    expression: '点法式：A(x − x₀) + B(y − y₀) + C(z − z₀) = 0\n一般式：Ax + By + Cz + D = 0，法向量 n = (A, B, C)\n不共线三点：代入一般式解出 A, B, C, D',
    note: '已知平面内一点与一个法向量，直接写点法式；两平面夹角用 cos θ = |n₁·n₂|/(|n₁||n₂|)。',
  },
  {
    moduleCode: 'M9', title: '点到平面距离与两平面夹角',
    expression: '点 (x₀, y₀, z₀) 到 Ax + By + Cz + D = 0 的距离：\nd = |Ax₀ + By₀ + Cz₀ + D| / √(A² + B² + C²)\n两平面夹角（取锐角）：cos θ = |n₁ · n₂| / (|n₁||n₂|)',
    note: '带绝对值保证距离非负；平行时对应法向量成比例。',
  },
  {
    moduleCode: 'M9', title: '空间直线方程',
    expression: '对称式：(x − x₀)/m = (y − y₀)/n = (z − z₀)/p\n参数式：x = x₀ + mt，y = y₀ + nt，z = z₀ + pt\n方向向量 s = (m, n, p)',
    note: '两平面交线的方向向量取两法向量的叉积 s = n₁ × n₂；分母为 0 时改用参数式。',
  },
  {
    moduleCode: 'M9', title: '直线与平面的位置关系',
    expression: '直线 s 与平面 n：s ⊥ n ⇔ 直线 ∥ 平面或在平面内\ns · n = 0 且直线上一点在平面内 ⇒ 直线在平面内\n夹角 φ（直线与法向量夹角 θ）：sin φ = |s · n| / (|s||n|)',
    note: '直线与平面夹角是直线与它在平面内投影的夹角，用 sin 而非 cos。',
  },
  {
    moduleCode: 'M9', title: '球面与常见二次曲面',
    expression: '球面：(x − x₀)² + (y − y₀)² + (z − z₀)² = R²\n椭球面：x²/a² + y²/b² + z²/c² = 1\n圆锥面：z² = k²(x² + y²)\n旋转抛物面：z = (x² + y²) / a²',
    note: '绕 z 轴旋转时把母线方程中的 x 换成 ±√(x²+y²)。',
  },
]

export const MATH_FORMULAS: MathFormula[] = drafts.map((draft, index) => ({
  ...draft,
  id: `formula-${draft.moduleCode.toLowerCase()}-${String(index + 1).padStart(2, '0')}`,
  lessonId: draft.lessonId || MODULE_LESSON[draft.moduleCode],
  topic: draft.topic || MODULE_TOPIC[draft.moduleCode],
  analysis: FORMULA_ANALYSES[draft.title],
}))

export const moduleLabel = (code: string) => MATH_FORMULA_MODULES.find((item) => item.code === code)?.label || code
