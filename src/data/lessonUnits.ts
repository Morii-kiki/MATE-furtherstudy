import type { Course } from '../db/types'
import { CHINESE_LESSON_UNITS } from './chineseLessonUnits.ts'

/**
 * 跟着学讲课的审核内容：四节样板课 + 浙江专升本高等数学完整课程。
 * 题干、场景与英文短文均为项目自编；场景只描述可重复的视觉状态，
 * 播放器不得把这里的文本当成可执行脚本。
 */
import { MATH_FOUNDATION_UNITS } from './lessonUnitsMathFoundation.ts'
import { MATH_ADVANCED_UNITS } from './lessonUnitsMathAdvanced.ts'

export interface LessonQuestion {
  id: string
  prompt: string
  options: string[]
  answer: string
  explanation: string
  misconception: string
}

export type LessonVisualKind = 'domain' | 'derivative' | 'syntax' | 'reading' | 'classical-words' | 'classical-syntax' | 'math-step'

export type LessonChartKind = 'none' | 'steps' | 'function' | 'limit' | 'sign' | 'area' | 'series' | 'ode' | 'vector'

export interface LessonVisualData {
  /** 本步对应的主公式或关系式 */
  formula?: string
  /** 一句话提示，说明本步在看什么 */
  caption?: string
  /** 与 visual.step 对应的分步推演关键行 */
  lines?: string[]
  /** 条件或结构标签，按步骤逐步点亮 */
  terms?: { label: string; tone: 'blue' | 'emerald' | 'amber' | 'violet' }[]
  /** 配套示意图种类，与公式和推导同步 */
  chart?: LessonChartKind
}

export interface LessonScene {
  id: string
  title: string
  narration: string
  visual: {
    kind: LessonVisualKind
    step: number
    data?: LessonVisualData
  }
  checkpoint?: LessonQuestion
}

export interface LessonUnit {
  id: string
  subject: Course
  /** 浙江专升本高数考纲模块编号（M0–M9） */
  moduleCode?: string
  title: string
  subtitle: string
  objective: string
  estimatedMinutes: number
  prerequisites: string[]
  scenes: LessonScene[]
  independent: LessonQuestion[]
  review: LessonQuestion[]
}

const PILOT_UNITS: LessonUnit[] = [
  {
    id: 'math-domain-constraints',
    subject: 'math',
    moduleCode: 'M1',
    title: '函数定义域：把限制条件叠在一起',
    subtitle: '零基础补桥 · 根式与分母',
    objective: '能分别列出根式、分母的限制，再求交集并写成区间。',
    estimatedMinutes: 15,
    prerequisites: ['会解一元一次不等式', '知道分母不能为 0'],
    scenes: [
      {
        id: 'math-domain-scene-0',
        title: '两个条件，必须同时成立',
        narration: '例题：f(x)=√(x−1)/(x−2)。定义域不是只看根号，也不是只看分母。让输入的 x 同时通过两道检查，最后取可用范围的交集。',
        visual: { kind: 'domain', step: 0 },
      },
      {
        id: 'math-domain-scene-1',
        title: '先画出根式可用的范围',
        narration: '实数范围内，偶次根号里面不能小于 0。因此 x−1≥0，也就是 x≥1。数轴上从 1 开始向右，1 本身可以取。',
        visual: { kind: 'domain', step: 1 },
        checkpoint: {
          id: 'math-domain-check-root',
          prompt: '只考虑 √(x−1)，x=1 能取吗？',
          options: ['能，根号内等于 0 合法', '不能，根号内必须大于 0', '无法确定'],
          answer: '能，根号内等于 0 合法',
          explanation: '√0=0 是实数；根式只要求 x−1≥0。',
          misconception: '把“根号内非负”误记成“根号内必须为正”。',
        },
      },
      {
        id: 'math-domain-scene-2',
        title: '再挖去分母为零的点',
        narration: '分母 x−2 不能等于 0，所以 x≠2。它虽然在 x≥1 的范围内，却仍要从数轴上挖去。先预测，再显示这个空心点。',
        visual: { kind: 'domain', step: 2 },
        checkpoint: {
          id: 'math-domain-check-denominator',
          prompt: '在 f(x)=√(x−1)/(x−2) 中，x=2 能取吗？',
          options: ['能，因为根号内为正', '不能，因为分母为 0', '能，因为 2≥1'],
          answer: '不能，因为分母为 0',
          explanation: 'x=2 虽满足根式条件，但 x−2=0；定义域要求所有条件同时成立。',
          misconception: '只检查一个条件，没有求所有限制的交集。',
        },
      },
      {
        id: 'math-domain-scene-3',
        title: '把交集写成区间',
        narration: '完整例题：x−1≥0 得 x≥1；x−2≠0 得 x≠2。两者交集是 [1,2)∪(2,+∞)。检验边界：1 可取，2 不可取，3 可取。遇到“根号出现在分母”时要更严格：根号内必须大于 0。',
        visual: { kind: 'domain', step: 3 },
      },
    ],
    independent: [
      {
        id: 'math-domain-independent-1',
        prompt: 'g(x)=√(x+2)/(x−1) 的定义域是？',
        options: ['[−2,1)∪(1,+∞)', '(−2,1)∪(1,+∞)', '[−2,+∞)', '(−∞,1)∪(1,+∞)'],
        answer: '[−2,1)∪(1,+∞)',
        explanation: 'x+2≥0 给出 x≥−2；x−1≠0 排除 x=1。',
        misconception: '漏掉根式边界，或忘记排除分母为零的点。',
      },
      {
        id: 'math-domain-independent-2',
        prompt: 'h(x)=1/√(x−3) 的定义域是？',
        options: ['(3,+∞)', '[3,+∞)', '(−∞,3)', '(−∞,+∞)'],
        answer: '(3,+∞)',
        explanation: '根式在分母，既要 x−3≥0，又要 √(x−3)≠0，合并为 x−3>0。',
        misconception: '把“分母里的根号”仍按普通根号的非负条件处理。',
      },
      {
        id: 'math-domain-independent-3',
        prompt: 'p(x)=√(4−x)/(x+1) 的定义域是？',
        options: ['(−∞,−1)∪(−1,4]', '(−∞,−1)∪(−1,4)', '[−1,4]', '(−∞,4]'],
        answer: '(−∞,−1)∪(−1,4]',
        explanation: '4−x≥0 得 x≤4；x+1≠0 得 x≠−1。4 可取，−1 不可取。',
        misconception: '解 4−x≥0 时忘记不等号方向，或把 −1 包含进去。',
      },
      {
        id: 'math-domain-independent-4',
        prompt: 'q(x)=√(x+1)/(x+1) 的定义域是？',
        options: ['(−1,+∞)', '[−1,+∞)', '(−∞,−1)', '(−∞,+∞)'],
        answer: '(−1,+∞)',
        explanation: '根号要求 x+1≥0；分母要求 x+1≠0。合并后 x>−1。',
        misconception: '只看根号条件，把使分母为零的边界 −1 留了下来。',
      },
      {
        id: 'math-domain-independent-5',
        prompt: 'w(x)=√(3−x)/(x−1) 的定义域是？',
        options: ['(−∞,1)∪(1,3]', '(−∞,1)∪(1,3)', '(1,3]', '(−∞,3]'],
        answer: '(−∞,1)∪(1,3]',
        explanation: '3−x≥0 得 x≤3；x−1≠0 排除 x=1。',
        misconception: '把分母为零的 1 留下，或误把 3 当作不能取的点。',
      },
      {
        id: 'math-domain-independent-6',
        prompt: 'z(x)=1/√(2x+6) 的定义域是？',
        options: ['(−3,+∞)', '[−3,+∞)', '(−∞,−3)', '(−∞,+∞)'],
        answer: '(−3,+∞)',
        explanation: '分母里的根式必须非零，2x+6>0，所以 x>−3。',
        misconception: '误用普通根式的非负条件，把 −3 包含进来。',
      },
    ],
    review: [
      {
        id: 'math-domain-review-1',
        prompt: 'r(x)=√(x−5)/(x+1) 的定义域是？',
        options: ['[5,+∞)', '(5,+∞)', '(−1,+∞)', '(−∞,−1)∪(−1,+∞)'],
        answer: '[5,+∞)',
        explanation: 'x≥5 已经自动避开分母为零的 x=−1，边界 5 可取。',
        misconception: '机械排除一个本就不在候选范围内的点，或误去掉边界。',
      },
      {
        id: 'math-domain-review-2',
        prompt: 's(x)=√(2−x)/(x−2) 的定义域是？',
        options: ['(−∞,2)', '(−∞,2]', '(2,+∞)', '(−∞,+∞)'],
        answer: '(−∞,2)',
        explanation: '2−x≥0 给出 x≤2，但分母在 x=2 为 0，所以最终是 x<2。',
        misconception: '只保留根式的闭区间边界，漏掉分母限制。',
      },
      {
        id: 'math-domain-review-3',
        prompt: 't(x)=1/√(x+4) 的定义域是？',
        options: ['(−4,+∞)', '[−4,+∞)', '(−∞,−4)', '(−∞,+∞)'],
        answer: '(−4,+∞)',
        explanation: '√(x+4) 位于分母，所以 x+4 必须严格大于 0。',
        misconception: '没有区分普通根式与分母中的根式。',
      },
      {
        id: 'math-domain-review-4',
        prompt: 'u(x)=√(6−x)/(x+2) 的定义域是？',
        options: ['(−∞,−2)∪(−2,6]', '(−∞,−2)∪(−2,6)', '[−2,6]', '(−∞,6]'],
        answer: '(−∞,−2)∪(−2,6]',
        explanation: '6−x≥0 得 x≤6，同时 x≠−2；6 可取，−2 不可取。',
        misconception: '漏排分母为零的点，或误以为根号内不能等于 0。',
      },
      {
        id: 'math-domain-review-5',
        prompt: 'v(x)=1/√(5−x) 的定义域是？',
        options: ['(−∞,5)', '(−∞,5]', '(5,+∞)', '[5,+∞)'],
        answer: '(−∞,5)',
        explanation: '根号位于分母，5−x>0，所以 x<5。',
        misconception: '把分母里的根式边界 x=5 错误包含进定义域。',
      },
      {
        id: 'math-domain-review-6',
        prompt: 'a(x)=√(x−2)/(x−5) 的定义域是？',
        options: ['[2,5)∪(5,+∞)', '(2,5)∪(5,+∞)', '[2,+∞)', '(−∞,5)∪(5,+∞)'],
        answer: '[2,5)∪(5,+∞)',
        explanation: 'x−2≥0 得 x≥2；x−5≠0 排除 x=5。',
        misconception: '没有同时保留根式边界 2 并排除分母零点 5。',
      },
      {
        id: 'math-domain-review-7',
        prompt: 'b(x)=√(9−x)/(x+3) 的定义域是？',
        options: ['(−∞,−3)∪(−3,9]', '(−∞,−3)∪(−3,9)', '[−3,9]', '(−∞,9]'],
        answer: '(−∞,−3)∪(−3,9]',
        explanation: '9−x≥0 得 x≤9；x+3≠0 得 x≠−3。',
        misconception: '解不等式方向或排除点时出错。',
      },
      {
        id: 'math-domain-review-8',
        prompt: 'c(x)=1/√(2−x) 的定义域是？',
        options: ['(−∞,2)', '(−∞,2]', '(2,+∞)', '[2,+∞)'],
        answer: '(−∞,2)',
        explanation: '分母里的根式必须大于 0；2−x>0，所以 x<2。',
        misconception: '把 x=2 作为普通根式边界收入定义域。',
      },
      {
        id: 'math-domain-review-9',
        prompt: 'd(x)=√(2x−1)/(x−4) 的定义域是？',
        options: ['[1/2,4)∪(4,+∞)', '(1/2,4)∪(4,+∞)', '[1/2,+∞)', '(−∞,4)∪(4,+∞)'],
        answer: '[1/2,4)∪(4,+∞)',
        explanation: '2x−1≥0 得 x≥1/2；x−4≠0 排除 x=4。',
        misconception: '分数边界 1/2 未包含，或忘记分母零点 4。',
      },
      {
        id: 'math-domain-review-10',
        prompt: 'e(x)=√(x+7)/(x+7) 的定义域是？',
        options: ['(−7,+∞)', '[−7,+∞)', '(−∞,−7)', '(−∞,+∞)'],
        answer: '(−7,+∞)',
        explanation: 'x+7≥0 允许根号为零，但 x+7 同时在分母，必须 x+7≠0；故 x>−7。',
        misconception: '只看根式，把导致分母为零的端点保留下来。',
      },
      {
        id: 'math-domain-review-11',
        prompt: 'k(x)=1/√(3x−6) 的定义域是？',
        options: ['(2,+∞)', '[2,+∞)', '(−∞,2)', '(−∞,+∞)'],
        answer: '(2,+∞)',
        explanation: '分母不为零要求 3x−6>0，解得 x>2。',
        misconception: '把“根式在分母”的严格大于误写成大于等于。',
      },
      {
        id: 'math-domain-review-12',
        prompt: 'n(x)=√(5−2x)/(x−1) 的定义域是？',
        options: ['(−∞,1)∪(1,5/2]', '(−∞,1)∪(1,5/2)', '[1,5/2]', '(−∞,5/2]'],
        answer: '(−∞,1)∪(1,5/2]',
        explanation: '5−2x≥0 得 x≤5/2；分母 x−1≠0 排除 x=1。',
        misconception: '负系数不等式解反方向，或遗漏分母排除点。',
      },
    ],
  },
  {
    id: 'math-derivative-meaning',
    subject: 'math',
    moduleCode: 'M3',
    title: '导数的意义：割线怎样变成切线',
    subtitle: '微分学入门 · 瞬时变化率',
    objective: '能把平均变化率与某一点的导数区分开，并用差商求简单函数的切线斜率。',
    estimatedMinutes: 18,
    prerequisites: ['认识函数图像与斜率', '理解 h 趋近于 0 的极限含义'],
    scenes: [
      {
        id: 'math-derivative-scene-0',
        title: '先看两点之间的平均变化',
        narration: '在 y=x² 上取 x=1 和 x=1+h 两点，h≠0。连接两点的割线斜率是 [(1+h)²−1]/h。图上的第二点可以向第一点移动，但两点尚未重合。',
        visual: { kind: 'derivative', step: 0 },
      },
      {
        id: 'math-derivative-scene-1',
        title: '约去 h 之前，先记住 h≠0',
        narration: '展开得到 (2h+h²)/h；因为此时 h≠0，差商可化为 2+h。若 h=1，割线斜率是 3；若 h=0.1，则是 2.1。',
        visual: { kind: 'derivative', step: 1 },
        checkpoint: {
          id: 'math-derivative-check-secant',
          prompt: 'y=x² 在 x=1 与 x=2 之间的割线斜率是多少？',
          options: ['3', '2', '1', '0'],
          answer: '3',
          explanation: '这里 h=1，平均变化率是 [(2²−1²)/(2−1)]=3。',
          misconception: '把 x=1 处的切线斜率 2 当成两点间的割线斜率。',
        },
      },
      {
        id: 'math-derivative-scene-2',
        title: '让第二点趋近，而不是令 h 直接等于 0',
        narration: '当 h 趋近 0，第二点沿抛物线靠近 (1,1)，割线趋向切线，斜率 2+h 趋向 2。原差商在 h=0 时是 0/0、没有定义；导数取的是极限。',
        visual: { kind: 'derivative', step: 2 },
        checkpoint: {
          id: 'math-derivative-check-limit',
          prompt: '为什么求导时不能直接把 h=0 代入原差商？',
          options: ['原差商的分母会变成 0', '因为 0 不能作为极限', '因为曲线上没有 x=1 这个点'],
          answer: '原差商的分母会变成 0',
          explanation: '导数是 h→0 时差商的极限；在原差商中 h 本身仍不能取 0。',
          misconception: '把“趋近于 0”误解成“在差商中直接取 0”。',
        },
      },
      {
        id: 'math-derivative-scene-3',
        title: '把方法迁移到新位置',
        narration: '分步例题：y=x² 在 x=2 处，差商为 [(2+h)²−2²]/h=(4h+h²)/h=4+h（h≠0）。令 h→0，切线斜率为 4。函数值 y(2)=4 碰巧也等于 4，但函数值和导数是不同量，换一个位置就能区分。',
        visual: { kind: 'derivative', step: 3 },
      },
    ],
    independent: [
      {
        id: 'math-derivative-independent-1',
        prompt: 'y=x² 在 x=3 处的切线斜率是？',
        options: ['6', '9', '3', '0'],
        answer: '6',
        explanation: '[(3+h)²−9]/h=6+h，令 h→0 得 6；函数值 9 不是切线斜率。',
        misconception: '把函数值 x² 与导数（切线斜率）混淆。',
      },
      {
        id: 'math-derivative-independent-2',
        prompt: 'y=3x+1 在任意一点的切线斜率是？',
        options: ['3', '1', '3x+1', '0'],
        answer: '3',
        explanation: '任意两点的差商 [(3(x+h)+1)−(3x+1)]/h=3，因此切线斜率也为 3。',
        misconception: '把截距 1 或函数值误当作斜率。',
      },
      {
        id: 'math-derivative-independent-3',
        prompt: 'y=x² 在 x=−1 处的切线斜率是？',
        options: ['−2', '2', '1', '−1'],
        answer: '−2',
        explanation: '[(−1+h)²−1]/h=−2+h，令 h→0 得 −2；切线向右下倾斜。',
        misconception: '认为平方函数的斜率总是非负，忽略位置在 y 轴左侧。',
      },
      {
        id: 'math-derivative-independent-4',
        prompt: 'y=−x² 在 x=2 处的切线斜率是？',
        options: ['−4', '4', '−2', '0'],
        answer: '−4',
        explanation: '[−(2+h)²+4]/h=−4−h，令 h→0 得 −4。',
        misconception: '求出 x² 的斜率后忘记函数前面的负号。',
      },
      {
        id: 'math-derivative-independent-5',
        prompt: 'y=2x+3 在任意一点的切线斜率是？',
        options: ['2', '3', '2x+3', '0'],
        answer: '2',
        explanation: '差商 [2(x+h)+3−(2x+3)]/h=2，所以斜率与取点无关。',
        misconception: '把截距 3 或函数值当成斜率。',
      },
      {
        id: 'math-derivative-independent-6',
        prompt: 'y=x² 在 x=0 处的切线斜率是？',
        options: ['0', '1', '2', '不存在'],
        answer: '0',
        explanation: '差商 [(0+h)²−0]/h=h，令 h→0 得 0；水平切线的斜率为 0。',
        misconception: '认为导数为 0 意味着导数不存在。',
      },
    ],
    review: [
      {
        id: 'math-derivative-review-1',
        prompt: 'y=x² 在 x=4 处的切线斜率是？',
        options: ['8', '16', '4', '0'],
        answer: '8',
        explanation: '[(4+h)²−16]/h=8+h，极限为 8。',
        misconception: '把函数值 16 当成变化率。',
      },
      {
        id: 'math-derivative-review-2',
        prompt: 'y=2x² 在 x=1 处的切线斜率是？',
        options: ['4', '2', '1', '0'],
        answer: '4',
        explanation: '[2(1+h)²−2]/h=4+2h，极限为 4。',
        misconception: '漏掉函数前面的系数 2。',
      },
      {
        id: 'math-derivative-review-3',
        prompt: 'y=5−x 在 x=2 处的切线斜率是？',
        options: ['−1', '1', '3', '5'],
        answer: '−1',
        explanation: '差商 [(5−(2+h))−(5−2)]/h=−h/h=−1。',
        misconception: '忽略负号，或把该点的函数值 3 当成斜率。',
      },
      {
        id: 'math-derivative-review-4',
        prompt: 'y=x² 在 x=−2 处的切线斜率是？',
        options: ['−4', '4', '−2', '2'],
        answer: '−4',
        explanation: '[(-2+h)²−4]/h=−4+h，令 h→0 得 −4。',
        misconception: '把该点函数值 4 当成斜率，或丢掉负号。',
      },
      {
        id: 'math-derivative-review-5',
        prompt: 'y=4x−3 在 x=7 处的切线斜率是？',
        options: ['4', '7', '25', '−3'],
        answer: '4',
        explanation: '差商 [4(x+h)−3−(4x−3)]/h=4，与取点无关。',
        misconception: '把 x 坐标、函数值或截距误当作直线斜率。',
      },
      {
        id: 'math-derivative-review-6',
        prompt: 'y=x² 在 x=−3 处的切线斜率是？',
        options: ['−6', '6', '9', '−3'],
        answer: '−6',
        explanation: '[(−3+h)²−9]/h=−6+h，h→0 时斜率为 −6。',
        misconception: '把函数值 9 或斜率绝对值 6 当成答案。',
      },
      {
        id: 'math-derivative-review-7',
        prompt: 'y=−2x² 在 x=1 处的切线斜率是？',
        options: ['−4', '4', '−2', '2'],
        answer: '−4',
        explanation: '[−2(1+h)²+2]/h=−4−2h，极限为 −4。',
        misconception: '忽略负系数，或把该点函数值 −2 当成斜率。',
      },
      {
        id: 'math-derivative-review-8',
        prompt: 'y=3x² 在 x=2 处的切线斜率是？',
        options: ['12', '6', '4', '3'],
        answer: '12',
        explanation: '[3(2+h)²−12]/h=12+3h，极限为 12。',
        misconception: '漏掉前面的系数 3，或把 x=2 直接当斜率。',
      },
      {
        id: 'math-derivative-review-9',
        prompt: 'y=7x+2 的切线斜率是多少？',
        options: ['7', '2', '9', '随 x 改变'],
        answer: '7',
        explanation: '任意两点的差商为 [7(x+h)+2−(7x+2)]/h=7。',
        misconception: '把截距 2 或截距与斜率之和当成斜率。',
      },
      {
        id: 'math-derivative-review-10',
        prompt: 'y=−4x+8 在 x=3 处的切线斜率是？',
        options: ['−4', '4', '−12', '8'],
        answer: '−4',
        explanation: '直线的差商恒为 −4，与选取的 x 值无关。',
        misconception: '把负斜率看成正数，或把 x 值代入斜率系数。',
      },
      {
        id: 'math-derivative-review-11',
        prompt: 'y=x² 在 x=2 与 x=3 之间的割线斜率是？',
        options: ['5', '4', '6', '9'],
        answer: '5',
        explanation: '两点间平均变化率为 (3²−2²)/(3−2)=5；它不是 x=2 处的切线斜率 4。',
        misconception: '把割线斜率和某一点的切线斜率混同。',
      },
      {
        id: 'math-derivative-review-12',
        prompt: '求 y=x² 在 x=1 处的导数，哪种步骤正确？',
        options: ['先令 h≠0 化简差商，再求 h→0 的极限', '直接在原差商中令 h=0', '直接把函数值 1 当成斜率'],
        answer: '先令 h≠0 化简差商，再求 h→0 的极限',
        explanation: '原差商在 h=0 时无定义。先在 h≠0 时化简成 2+h，再让 h 趋近 0。',
        misconception: '把极限过程误认为在原分式中直接代入 0。',
      },
    ],
  },
  {
    id: 'english-sentence-core',
    subject: 'english',
    title: '英语句子主干：先找谁做了什么',
    subtitle: '英语补桥 · 阅读前的句法工具',
    objective: '能暂时移开修饰部分，找出主句主语、谓语与核心意思。',
    estimatedMinutes: 14,
    prerequisites: ['认识常见名词和动词', '知道主语通常说明“谁或什么”'],
    scenes: [
      {
        id: 'english-syntax-scene-0',
        title: '先读全句，不急着逐词翻译',
        narration: '自编例句：The students who joined the club yesterday prepared a short presentation. 句中 joined 和 prepared 都是动词，但只有一个是主句谓语。先辨认句子里谈论的主要对象。',
        visual: { kind: 'syntax', step: 0 },
      },
      {
        id: 'english-syntax-scene-1',
        title: '把修饰部分暂时折叠',
        narration: 'who joined the club yesterday 以 who 开头，补充说明前面的 The students。它是修饰学生的从句；先折叠它，再观察剩下的主句。',
        visual: { kind: 'syntax', step: 1 },
        checkpoint: {
          id: 'english-syntax-check-modifier',
          prompt: '例句中 who joined the club yesterday 补充说明谁？',
          options: ['The students', 'a short presentation', 'yesterday'],
          answer: 'The students',
          explanation: '关系代词 who 紧跟 The students，这段从句描述的是加入社团的学生。',
          misconception: '没有识别修饰语所依附的名词，误把它当主句。',
        },
      },
      {
        id: 'english-syntax-scene-2',
        title: '看见主句骨架',
        narration: '折叠修饰语后得到：The students prepared a short presentation. 主语是 The students，谓语是 prepared，宾语是 a short presentation。主句意思是“学生们准备了一份简短的展示”。',
        visual: { kind: 'syntax', step: 2 },
        checkpoint: {
          id: 'english-syntax-check-verb',
          prompt: 'The students who joined the club yesterday prepared a short presentation. 哪个是主句谓语？',
          options: ['prepared', 'joined', 'yesterday'],
          answer: 'prepared',
          explanation: 'joined 属于 who 引导的修饰从句；prepared 才说明主语 The students 在主句中做了什么。',
          misconception: '看到第一个动词就判定为主句谓语。',
        },
      },
      {
        id: 'english-syntax-scene-3',
        title: '分步例题：换一句再找',
        narration: '自编新例句：The book that Mia borrowed yesterday explains the topic clearly. 先折叠 that Mia borrowed yesterday，剩下 The book explains the topic clearly。主语 The book，主句谓语 explains；borrowed 是从句里的动作。阅读长句时，先抓主干，再把细节放回来。',
        visual: { kind: 'syntax', step: 3 },
      },
    ],
    independent: [
      {
        id: 'english-syntax-independent-1',
        prompt: 'The teacher who lives nearby teaches English. 主句谓语是哪个词？',
        options: ['teaches', 'lives', 'nearby'],
        answer: 'teaches',
        explanation: 'who lives nearby 修饰 The teacher；主句是 The teacher teaches English。',
        misconception: '把从句中的 lives 当成主句谓语。',
      },
      {
        id: 'english-syntax-independent-2',
        prompt: 'The plan that our team made last night worked well. 主句谓语是哪个词？',
        options: ['worked', 'made', 'night'],
        answer: 'worked',
        explanation: 'that our team made last night 修饰 The plan；主句是 The plan worked well。',
        misconception: '被靠前的从句动词 made 吸引，没有先折叠修饰语。',
      },
      {
        id: 'english-syntax-independent-3',
        prompt: 'A message from the school arrived this morning. 主句主语是？',
        options: ['A message', 'the school', 'this morning'],
        answer: 'A message',
        explanation: 'from the school 说明消息的来源；到达的是 A message。',
        misconception: '把介词短语里距离动词更近的名词误当主语。',
      },
      {
        id: 'english-syntax-independent-4',
        prompt: 'The musician who visited our class played a song. 主句谓语是？',
        options: ['played', 'visited', 'song'],
        answer: 'played',
        explanation: 'who visited our class 修饰 The musician；主句是 The musician played a song。',
        misconception: '把修饰从句里的 visited 当作主句谓语。',
      },
      {
        id: 'english-syntax-independent-5',
        prompt: 'The report on the desk needs a signature. 主句主语是？',
        options: ['The report', 'the desk', 'a signature'],
        answer: 'The report',
        explanation: 'on the desk 只是说明报告的位置；需要签名的是 The report。',
        misconception: '把介词短语中的 the desk 当作主句主语。',
      },
      {
        id: 'english-syntax-independent-6',
        prompt: 'The buses that stop here leave at noon. 主句谓语是？',
        options: ['leave', 'stop', 'noon'],
        answer: 'leave',
        explanation: 'that stop here 修饰 The buses；主句是 The buses leave at noon。',
        misconception: '看到第一个动词 stop 就提前作答，没有分清修饰从句。',
      },
    ],
    review: [
      {
        id: 'english-syntax-review-1',
        prompt: 'The photos that Leo took yesterday look clear. 主句谓语是？',
        options: ['look', 'took', 'clear'],
        answer: 'look',
        explanation: 'that Leo took yesterday 修饰 The photos；主句是 The photos look clear。',
        misconception: '把从句里的 took 当作主句动作。',
      },
      {
        id: 'english-syntax-review-2',
        prompt: 'The girl with the blue backpack opened the door. 主句主语是？',
        options: ['The girl', 'the blue backpack', 'the door'],
        answer: 'The girl',
        explanation: 'with the blue backpack 只是描述女孩，真正“开门”的是 The girl。',
        misconception: '把修饰短语中的名词误当句子的行动者。',
      },
      {
        id: 'english-syntax-review-3',
        prompt: 'The idea that we discussed in class helped us. 主句谓语是？',
        options: ['helped', 'discussed', 'class'],
        answer: 'helped',
        explanation: 'that we discussed in class 修饰 The idea；主句是 The idea helped us。',
        misconception: '未分清主句动词和定语从句动词。',
      },
      {
        id: 'english-syntax-review-4',
        prompt: 'The child who found the key smiled. 主句谓语是？',
        options: ['smiled', 'found', 'key'],
        answer: 'smiled',
        explanation: 'who found the key 修饰 The child；主句是 The child smiled。',
        misconception: '把 who 从句中的 found 当作主句谓语。',
      },
      {
        id: 'english-syntax-review-5',
        prompt: 'A letter from my friend arrived today. 主句主语是？',
        options: ['A letter', 'my friend', 'today'],
        answer: 'A letter',
        explanation: 'from my friend 描述信的来源；到达的是 A letter。',
        misconception: '把介词 from 后面的名词误认成主句主语。',
      },
      {
        id: 'english-syntax-review-6',
        prompt: 'The athlete who won the race thanked her coach. 主句谓语是？',
        options: ['thanked', 'won', 'race'],
        answer: 'thanked',
        explanation: 'who won the race 修饰 The athlete；主句是 The athlete thanked her coach。',
        misconception: '把关系从句中的 won 当作主句谓语。',
      },
      {
        id: 'english-syntax-review-7',
        prompt: 'The letter that Emma wrote yesterday reached us today. 主句谓语是？',
        options: ['reached', 'wrote', 'yesterday'],
        answer: 'reached',
        explanation: 'that Emma wrote yesterday 描述 The letter；主句是 The letter reached us today。',
        misconception: '没有折叠修饰从句，误选其中的 wrote。',
      },
      {
        id: 'english-syntax-review-8',
        prompt: 'The keys under the chair belong to Sam. 主句主语是？',
        options: ['The keys', 'the chair', 'Sam'],
        answer: 'The keys',
        explanation: 'under the chair 只说明钥匙的位置；主句谈论的对象是 The keys。',
        misconception: '把位置短语里的 the chair 当成主句主语。',
      },
      {
        id: 'english-syntax-review-9',
        prompt: 'My brother, who works at the hospital, called me last night. 主句谓语是？',
        options: ['called', 'works', 'hospital'],
        answer: 'called',
        explanation: '两逗号之间的 who works at the hospital 补充说明 My brother；主句动作是 called。',
        misconception: '被插入的从句动词 works 干扰，没抓到主句动作。',
      },
      {
        id: 'english-syntax-review-10',
        prompt: 'The children in the front row answered the question. 主句主语是？',
        options: ['The children', 'the front row', 'the question'],
        answer: 'The children',
        explanation: 'in the front row 描述孩子们所在的位置；回答问题的是 The children。',
        misconception: '将介词短语中的名词当作行动者。',
      },
      {
        id: 'english-syntax-review-11',
        prompt: 'The cake that we made this morning tastes sweet. 主句谓语是？',
        options: ['tastes', 'made', 'morning'],
        answer: 'tastes',
        explanation: 'that we made this morning 修饰 The cake；主句是 The cake tastes sweet。',
        misconception: '把修饰从句中的 made 当成主句谓语。',
      },
      {
        id: 'english-syntax-review-12',
        prompt: 'The train from Hangzhou arrived late. 主句主语是？',
        options: ['The train', 'Hangzhou', 'late'],
        answer: 'The train',
        explanation: 'from Hangzhou 说明列车从哪里来；“到达晚了”的是 The train。',
        misconception: '把来源短语中的地名误当作主句主语。',
      },
    ],
  },
  {
    id: 'english-reading-evidence',
    subject: 'english',
    title: '阅读证据定位：先找原文再选答案',
    subtitle: '阅读理解入门 · 事实与简单推断',
    objective: '能按题干限定在短文中定位证据，并区分原文事实与自己的猜测。',
    estimatedMinutes: 16,
    prerequisites: ['能读懂简单时间和地点表达', '能识别句子主干'],
    scenes: [
      {
        id: 'english-reading-scene-0',
        title: '读一段短文，先抓具体信息',
        narration: '自编短文：On Tuesday, the school library opened a quiet room for students who need to study before class. The room opens at 7:30 a.m., thirty minutes earlier than the main library. Students must book a seat online by 8 p.m. the previous day. The library will review how often the room is used after four weeks. 先留意时间、地点、预订方式与复查时间；不必立刻猜出所有答案。',
        visual: { kind: 'reading', step: 0 },
      },
      {
        id: 'english-reading-scene-1',
        title: '题干关键词指向证据句',
        narration: '问题：When does the quiet room open? 关键词 quiet room 和 open 指向第二句：The room opens at 7:30 a.m. 选择答案前先把这句作为证据，而不是从常识推测图书馆开门时间。',
        visual: { kind: 'reading', step: 1 },
        checkpoint: {
          id: 'english-reading-check-evidence',
          prompt: '哪一句直接回答“安静自习室何时开放”？',
          options: ['The room opens at 7:30 a.m.', 'Students must book a seat online by 8 p.m. the previous day.', 'The library will review how often the room is used after four weeks.'],
          answer: 'The room opens at 7:30 a.m.',
          explanation: '题干问开放时间，对应 room opens；8 p.m. 是前一天预订的截止时间。',
          misconception: '只看到时间数字就选，没有核对该时间描述的事件。',
        },
      },
      {
        id: 'english-reading-scene-2',
        title: '简单推断也要留下证据链',
        narration: '第二句还说安静自习室比主图书馆早开放三十分钟。已知 7:30 a.m. 加三十分钟，所以主图书馆是 8:00 a.m. 开放。推断只能跨一小步，并写出原文依据。',
        visual: { kind: 'reading', step: 2 },
        checkpoint: {
          id: 'english-reading-check-inference',
          prompt: '根据短文，主图书馆几点开放？',
          options: ['8:00 a.m.', '7:30 a.m.', '8:00 p.m.'],
          answer: '8:00 a.m.',
          explanation: '安静自习室 7:30 a.m. 开放，比主图书馆早三十分钟，所以主图书馆是 8:00 a.m.。',
          misconception: '把自习室开放时间或座位预订截止时间错套到主图书馆。',
        },
      },
      {
        id: 'english-reading-scene-3',
        title: '分步例题：区分“前一天”与“当天”',
        narration: '例题：When must a student book a seat? 定位 book a seat；原文是 by 8 p.m. the previous day。先读 by（不晚于），再读 previous day（前一天），完整答案是“前一天晚上 8 点前”。如果只看 8 p.m.，会漏掉重要限定。',
        visual: { kind: 'reading', step: 3 },
      },
    ],
    independent: [
      {
        id: 'english-reading-independent-1',
        prompt: '短文：Mina arrived at the bus stop at 8:05 a.m. The bus left ten minutes later. 问：When did the bus leave?',
        options: ['8:15 a.m.', '8:05 a.m.', '7:55 a.m.'],
        answer: '8:15 a.m.',
        explanation: '证据是 arrived at 8:05 与 left ten minutes later；8:05 加十分钟是 8:15。',
        misconception: '把到站时间当成发车时间，忽略 later。',
      },
      {
        id: 'english-reading-independent-2',
        prompt: '短文：The community garden is open on Friday and Saturday. It is closed on Sunday for cleaning. 问：On which day is the garden closed?',
        options: ['Sunday', 'Friday', 'Saturday'],
        answer: 'Sunday',
        explanation: '第二句直接给出 It is closed on Sunday for cleaning。',
        misconception: '只扫到第一句的两个日期，没有定位 closed。',
      },
      {
        id: 'english-reading-independent-3',
        prompt: '短文：The science club moved its meeting from Room 204 to the library hall because Room 204 was too small. 问：Why did the club move the meeting?',
        options: ['Room 204 was too small.', 'The library hall was closed.', 'The meeting time changed.'],
        answer: 'Room 204 was too small.',
        explanation: 'because 后面直接说明迁移原因；地点变化不是时间变化。',
        misconception: '只注意新地点，没有读原因连接词 because。',
      },
      {
        id: 'english-reading-independent-4',
        prompt: '短文：The park gates opened at 9:00 a.m. Visitors met their guide at 9:45 a.m. The walking tour began at 10:00 a.m. 问：When did the walking tour begin?',
        options: ['10:00 a.m.', '9:00 a.m.', '9:45 a.m.'],
        answer: '10:00 a.m.',
        explanation: '题干问 tour began；第三句明确说 began at 10:00 a.m.。',
        misconception: '看到第一个或第二个时间就作答，没有核对活动与动作。',
      },
      {
        id: 'english-reading-independent-5',
        prompt: '短文：The cafe serves breakfast until 11:00 a.m. Lunch starts at noon. 问：When does lunch start?',
        options: ['At noon.', 'At 11:00 a.m.', 'At 10:00 a.m.'],
        answer: 'At noon.',
        explanation: '第二句直接写 Lunch starts at noon；11:00 a.m. 是早餐结束时间。',
        misconception: '把相邻的早餐时间错配给午餐。',
      },
      {
        id: 'english-reading-independent-6',
        prompt: '短文：Liam planned to cycle to school, but he took the bus when heavy rain began. 问：Why did Liam take the bus?',
        options: ['Because heavy rain began.', 'Because his bicycle was broken.', 'Because school was closed.'],
        answer: 'Because heavy rain began.',
        explanation: 'but 后面说明计划变化，when heavy rain began 给出改乘公交的原因。',
        misconception: '依赖常识猜测自行车故障，而不是使用原文给出的原因。',
      },
    ],
    review: [
      {
        id: 'english-reading-review-1',
        prompt: '短文：The art show begins at 4:00 p.m. The ticket desk opens thirty minutes before the show. 问：When does the ticket desk open?',
        options: ['3:30 p.m.', '4:00 p.m.', '4:30 p.m.'],
        answer: '3:30 p.m.',
        explanation: '演出 4:00 p.m. 开始，票台在此之前三十分钟开放，即 3:30 p.m.。',
        misconception: '把演出时间当作票台开放时间，或把 before 看成 after。',
      },
      {
        id: 'english-reading-review-2',
        prompt: '短文：Nora borrowed a book on Monday. She must return it by Friday, but she plans to bring it back on Thursday. 问：When does Nora plan to return the book?',
        options: ['Thursday', 'Friday', 'Monday'],
        answer: 'Thursday',
        explanation: 'by Friday 是最后期限；plans to bring it back on Thursday 才是她的计划。',
        misconception: '混淆截止日期与计划中的实际归还日期。',
      },
      {
        id: 'english-reading-review-3',
        prompt: '短文：Because of heavy rain, the coach canceled outdoor practice. Indoor training continued in the gym. 问：Where did training continue?',
        options: ['In the gym.', 'On the outdoor field.', 'At the library.'],
        answer: 'In the gym.',
        explanation: '第二句 Indoor training continued in the gym 直接说明地点。',
        misconception: '只抓到 canceled outdoor practice，误以为所有训练都取消。',
      },
      {
        id: 'english-reading-review-4',
        prompt: '短文：The museum closes at 5:00 p.m. on weekdays and at 6:00 p.m. on Saturdays. Today is Saturday. 问：When does the museum close today?',
        options: ['6:00 p.m.', '5:00 p.m.', '5:00 a.m.'],
        answer: '6:00 p.m.',
        explanation: 'Today is Saturday 对应 on Saturdays，闭馆时间为 6:00 p.m.。',
        misconception: '没有把题干中的 today 与短文的星期限定对应起来。',
      },
      {
        id: 'english-reading-review-5',
        prompt: '短文：Tina sent the form by email on Wednesday. The office confirmed it on Thursday. 问：When did the office confirm the form?',
        options: ['Thursday', 'Wednesday', 'Friday'],
        answer: 'Thursday',
        explanation: 'sent on Wednesday 描述提交；confirmed it on Thursday 才是办公室确认。',
        misconception: '只扫到第一个日期，没有核对问题所问的动作 confirm。',
      },
      {
        id: 'english-reading-review-6',
        prompt: '短文：The small shop accepts cards but does not accept cash. 问：How can a customer pay at the shop?',
        options: ['By card.', 'With cash.', 'With a paper coupon.'],
        answer: 'By card.',
        explanation: 'accepts cards 是直接证据；does not accept cash 排除了现金。',
        misconception: '看见支付方式却忽略否定词 does not。',
      },
      {
        id: 'english-reading-review-7',
        prompt: '短文：The club meeting was first planned for Tuesday. An email moved it to Thursday; the room stayed the same. 问：On which day will the meeting take place?',
        options: ['Thursday', 'Tuesday', 'Wednesday'],
        answer: 'Thursday',
        explanation: 'moved it to Thursday 说明新日期；Tuesday 只是原计划。',
        misconception: '抓到第一个日期就作答，没注意计划已变更。',
      },
      {
        id: 'english-reading-review-8',
        prompt: '短文：Nadia put her blue notebook in her locker. She left her red notebook at home. 问：Where is the blue notebook?',
        options: ['In her locker.', 'At home.', 'On the bus.'],
        answer: 'In her locker.',
        explanation: 'blue notebook 与 in her locker 同在第一句；at home 对应红色笔记本。',
        misconception: '没有核对颜色限定，把另一件物品的位置错套过来。',
      },
      {
        id: 'english-reading-review-9',
        prompt: '短文：Concert tickets cost $12 online or $15 at the door. Zoe bought her ticket at the door. 问：How much did Zoe pay?',
        options: ['$15', '$12', '$27'],
        answer: '$15',
        explanation: 'Zoe 选择 at the door，对应票价 $15。',
        misconception: '忽略购票方式，误选更先出现的线上价格。',
      },
      {
        id: 'english-reading-review-10',
        prompt: '短文：A box marked “fragile” held six cups. The books were packed in a different box. 问：What was in the fragile box?',
        options: ['Six cups.', 'Books.', 'Only a label.'],
        answer: 'Six cups.',
        explanation: 'held six cups 直接说明易碎箱里的东西；书在另一只箱子里。',
        misconception: '把相邻一句提到的书错误对应到易碎箱。',
      },
      {
        id: 'english-reading-review-11',
        prompt: '短文：The shuttle left at 7:40 a.m. and the trip took twenty minutes. 问：When did the shuttle arrive?',
        options: ['8:00 a.m.', '7:40 a.m.', '8:20 a.m.'],
        answer: '8:00 a.m.',
        explanation: '出发时间 7:40 a.m. 加二十分钟，抵达时间为 8:00 a.m.。',
        misconception: '把出发时间当抵达时间，或把分钟加错。',
      },
      {
        id: 'english-reading-review-12',
        prompt: '短文：The class planted seeds in two boxes. Box A stood near the window; Box B stayed in a dark cupboard. After one week, only the seeds in Box A sprouted. 问：Which seeds sprouted?',
        options: ['The seeds in Box A.', 'The seeds in Box B.', 'Seeds in both boxes.'],
        answer: 'The seeds in Box A.',
        explanation: '最后一句的 only the seeds in Box A sprouted 是直接证据。',
        misconception: '根据常识推测，而没有核对原文的 only 限定。',
      },
    ],
  },
  ...CHINESE_LESSON_UNITS,
]

const MATH_ORDER = [
  'math-algebra-bridge',
  'math-domain-constraints',
  'math-function-composite',
  'math-limit-existence',
  'math-limit-computation',
  'math-derivative-meaning',
  'math-derivative-rules',
  'math-lhopital-mean',
  'math-monotonic-extrema',
  'math-indefinite-integral',
  'math-definite-integral',
  'math-series',
  'math-ode',
  'math-vector-geometry',
] as const

const ALL_UNITS: LessonUnit[] = [...PILOT_UNITS, ...MATH_FOUNDATION_UNITS, ...MATH_ADVANCED_UNITS]

/** 高数按浙江专升本考纲主链排序，英语样板课排在后面。 */
export const LESSON_UNITS: LessonUnit[] = [
  ...MATH_ORDER.map((id) => {
    const unit = ALL_UNITS.find((entry) => entry.id === id)
    if (!unit) throw new Error(`课程目录缺少 ${id}`)
    return unit
  }),
  ...PILOT_UNITS.filter((unit) => unit.subject === 'english' || unit.subject === 'chinese'),
]

export const MATH_MODULE_INFO: Record<string, { title: string; weight: string }> = {
  M0: { title: '零基础补桥', weight: '先修基础' },
  M1: { title: '函数', weight: '考纲基础' },
  M2: { title: '极限与连续', weight: '约 20%' },
  M3: { title: '导数与微分', weight: '微分学约 30%' },
  M4: { title: '导数应用', weight: '高频综合' },
  M5: { title: '不定积分', weight: '积分学约 30%' },
  M6: { title: '定积分与应用', weight: '高频计算' },
  M7: { title: '级数', weight: '约 15%' },
  M8: { title: '常微分方程', weight: '约 15%' },
  M9: { title: '向量与空间解析几何', weight: '约 5%' },
}

export function getLessonUnit(id: string): LessonUnit | undefined {
  return LESSON_UNITS.find((unit) => unit.id === id)
}

/** 纯校验函数：后台导入或内容审校时也可复用。 */
export function validateLessonUnits(units: readonly LessonUnit[]): string[] {
  const errors: string[] = []
  const lessonIds = new Set<string>()
  const questionIds = new Set<string>()

  for (const lesson of units) {
    if (!lesson.id || lessonIds.has(lesson.id)) errors.push(`课程 ID 缺失或重复：${lesson.id}`)
    lessonIds.add(lesson.id)
    if (!lesson.title || !lesson.objective || !lesson.subtitle) errors.push(`课程元数据不完整：${lesson.id}`)
    if (!Number.isInteger(lesson.estimatedMinutes) || lesson.estimatedMinutes <= 0) errors.push(`课时不合法：${lesson.id}`)
    if (lesson.scenes.length !== 4) errors.push(`样板课应有四个场景：${lesson.id}`)
    if (lesson.independent.length < 6 || lesson.review.length < 12) errors.push(`独立题至少六道，复测题至少十二道：${lesson.id}`)

    const sceneIds = new Set<string>()
    const sceneKinds = new Set<string>()
    lesson.scenes.forEach((scene, index) => {
      if (!scene.id || sceneIds.has(scene.id)) errors.push(`场景 ID 缺失或重复：${lesson.id}/${scene.id}`)
      sceneIds.add(scene.id)
      if (!scene.title || !scene.narration) errors.push(`场景讲解不完整：${scene.id}`)
      if (scene.visual.step !== index || !Number.isInteger(scene.visual.step)) errors.push(`视觉步骤须从 0 顺序排列：${scene.id}`)
      if (scene.visual.kind === 'math-step' && (!scene.visual.data?.lines?.length || !scene.visual.data?.formula)) errors.push(`分步讲解缺少公式或推演行：${scene.id}`)
      sceneKinds.add(scene.visual.kind)
    })
    if (sceneKinds.size !== 1) errors.push(`同一课程的视觉种类不一致：${lesson.id}`)
    if (lesson.scenes.filter((scene) => scene.checkpoint).length < 2) errors.push(`至少需要两个课中检查点：${lesson.id}`)

    const seenPrompts = new Set<string>()
    const allQuestions = [
      ...lesson.scenes.flatMap((scene) => scene.checkpoint ? [scene.checkpoint] : []),
      ...lesson.independent,
      ...lesson.review,
    ]
    for (const question of allQuestions) {
      if (!question.id || questionIds.has(question.id)) errors.push(`题目 ID 缺失或重复：${question.id}`)
      questionIds.add(question.id)
      if (!question.prompt || !question.explanation || !question.misconception) errors.push(`题目文案不完整：${question.id}`)
      if (seenPrompts.has(question.prompt)) errors.push(`课程内重复题干：${question.id}`)
      seenPrompts.add(question.prompt)
      if (question.options.length < 3 || new Set(question.options).size !== question.options.length) errors.push(`选项不足或重复：${question.id}`)
      if (!question.options.includes(question.answer)) errors.push(`答案不在选项中：${question.id}`)
    }
  }
  return errors
}
