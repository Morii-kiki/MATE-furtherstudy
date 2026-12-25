import type { PracticeType, Question, Subject } from '../db/types'

const create = (
  id: string,
  subject: Subject,
  practiceType: PracticeType,
  input: Omit<Question, 'id' | 'subject' | 'practiceType'>,
): Question => ({ id, subject, practiceType, ...input })

const readingPassages = [
  {
    id: 'sleep',
    passage: `For years, students have been told that sleep matters, but many still treat it as time that can be traded for extra study. Research on memory suggests the opposite. During sleep, the brain does not simply switch off. It reorganizes recently learned information and strengthens useful connections between ideas. In one experiment, learners studied two groups of word pairs. Those who slept before being tested remembered more pairs than those who stayed awake for the same length of time. The benefit was especially clear when the test took place after a delay. Researchers warn that sleep cannot replace careful study. A student who has never understood a concept will not master it merely by going to bed. However, regular sleep can protect the effort already invested in learning. Shortening sleep before an exam may therefore save time on paper while reducing the value of the hours already spent studying.`,
    rows: [
      ['What is the main idea of the passage?', ['Sleep replaces careful study.', 'Sleep helps preserve learned information.', 'Long tests improve memory.', 'Students should study only at night.'], 'B', '文章围绕睡眠如何巩固已经学过的信息展开。'],
      ['What does the brain do during sleep according to the passage?', ['It stops all activity.', 'It forgets recent events.', 'It reorganizes learned information.', 'It creates new textbooks.'], 'C', '第二段直接说明大脑会重组近期学习的信息。'],
      ['Who remembered more word pairs in the experiment?', ['Learners who slept before the test.', 'Learners who skipped the lesson.', 'Learners who took a shorter test.', 'Learners who studied no word pairs.'], 'A', '实验结果表明测试前睡过觉的学习者记得更多。'],
      ['What can be inferred about staying up before an exam?', ['It always improves scores.', 'It may weaken earlier study gains.', 'It is required for difficult subjects.', 'It has no effect on memory.'], 'B', '末段说明少睡看似省时，却可能降低此前学习的价值。'],
      ['Which statement would the author most likely agree with?', ['Sleep and study should work together.', 'Sleep is useful only after exams.', 'Understanding is unnecessary.', 'Memory never changes after learning.'], 'A', '作者明确说睡眠不能替代学习，但能保护学习成果。'],
    ] as Array<[string, string[], string, string]>,
  },
  {
    id: 'repair',
    passage: `A growing number of colleges are opening repair cafés where students bring broken lamps, headphones, clothes, and small appliances. Volunteers with practical skills help visitors identify the problem and, when possible, repair the item. The goal is not merely to save money. Organizers hope the cafés will reduce waste and teach people to see everyday objects as things that can be understood rather than quickly replaced. The events also create unusual learning opportunities. An engineering student may learn sewing from a design major, while a retired electrician may explain how to test a circuit safely. Not every object can be fixed, and safety rules prevent volunteers from working on some batteries or high-voltage devices. Even an unsuccessful repair can be valuable, however, because the owner leaves with a clearer idea of why the item failed and how to choose a longer-lasting replacement.`,
    rows: [
      ['Why are colleges opening repair cafés?', ['Only to sell new appliances.', 'To reduce waste and share repair skills.', 'To replace engineering classes.', 'To collect dangerous batteries.'], 'B', '第一段和第二段说明核心目标是减少浪费并传播维修知识。'],
      ['What can visitors do at a repair café?', ['Ask volunteers to identify faults.', 'Receive a guaranteed new product.', 'Repair every high-voltage device.', 'Avoid learning about the object.'], 'A', '志愿者会协助定位故障，并在可行时维修。'],
      ['What does the example of the engineering student show?', ['Repair skills belong to one major.', 'Different people can learn from one another.', 'Retired workers should teach alone.', 'Sewing is more useful than engineering.'], 'B', '该例说明跨专业、跨年龄的技能交流。'],
      ['Why are some objects not repaired?', ['The cafés have too many customers.', 'All old objects are useless.', 'Safety rules limit certain work.', 'Volunteers dislike batteries.'], 'C', '文中明确提到安全规则限制某些电池和高压设备。'],
      ['How can an unsuccessful repair still help the owner?', ['It guarantees a refund.', 'It explains the failure and guides future choices.', 'It makes the object more expensive.', 'It removes all safety risks.'], 'B', '末句说明即使没修好，也能理解故障并作出更耐用的购买选择。'],
    ] as Array<[string, string[], string, string]>,
  },
]

const englishReading = readingPassages.flatMap(({ id, passage, rows }, passageIndex) => rows.map(([question, options, answer, analysis], index) => create(
  `sim-en-reading-${id}-${index + 1}`,
  'english',
  'english-reading-choice',
  {
    type: 'single', question, options, answer, analysis, passage,
    source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写', section: '阅读理解',
    groupId: `sim-en-reading-${id}`, difficulty: passageIndex ? 'medium' : 'basic', points: 2, estimatedMinutes: 2,
  },
)))

const matchPassage = `Good notes are not a word-for-word record. They are a tool for rebuilding an idea later.

1. _____ Before class, scan the title and headings so that new details have somewhere to fit.

2. _____ During class, write key claims, examples and relationships instead of every sentence.

3. _____ Leave a narrow space beside the main notes for questions, keywords and links to earlier topics.

4. _____ Within 24 hours, close the book and try to explain the lesson from your notes. Add what you could not recall.

5. _____ At the end of the week, turn the most important points into a short summary or a few self-test questions.`
const matchOptions = ['Prepare a mental framework.', 'Copy every word.', 'Capture structure, not a transcript.', 'Create a cue column.', 'Review actively soon after class.', 'Compress the lesson later.', 'Avoid asking questions.']
const matchAnswers = ['A', 'C', 'D', 'E', 'F']
const englishMatching = matchAnswers.map((answer, index) => create(`sim-en-match-${index + 1}`, 'english', 'english-reading-match', {
  type: 'single', question: `为第 ${index + 1} 空选择最恰当的主题句。`, options: matchOptions, answer,
  passage: matchPassage, analysis: `本段的动作与选项 ${answer} 的主题概括一致。`,
  source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写', section: '篇章七选五', groupId: 'sim-en-match-note',
  difficulty: 'medium', points: 2, estimatedMinutes: 1.5,
}))

const bankedPassage = `A study group works best when every member has a clear role. At the start, the group should 1._____ a realistic goal for the meeting. One person can keep time, while another records the main 2._____. Members should explain ideas in their own words instead of simply 3._____ the textbook. When someone is confused, the group should treat the question as a useful 4._____ to slow down and check its understanding. A short quiz at the end can 5._____ what still needs review. Groups also need to 6._____ off-topic talk, but they should not become so strict that members feel 7._____ to speak. After the meeting, sharing a brief summary helps everyone 8._____ the same plan. Over time, this routine makes meetings more 9._____ and gives each member greater 10._____ for the result.`
const bankedWords = ['set', 'points', 'copying', 'signal', 'reveal', 'limit', 'afraid', 'follow', 'focused', 'responsibility', 'ignore', 'random', 'silently', 'lose', 'ordinary']
const bankedKey = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']
const englishBanked = bankedKey.map((answer, index) => create(`sim-en-banked-${index + 1}`, 'english', 'english-banked-cloze', {
  type: 'single', question: `从词库中选择填入第 ${index + 1} 空的最佳单词。`, options: bankedWords, answer,
  passage: bankedPassage, analysis: `答案为 ${bankedWords[index]}。先判断词性，再检查句意与搭配。`,
  source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写', section: '篇章词汇理解·选词填空', groupId: 'sim-en-banked-group',
  difficulty: 'medium', points: 1, estimatedMinutes: 1,
}))

const clozePassage = `Many people begin a new habit with strong motivation, but motivation naturally changes from day to day. A better approach is to make the habit 1._____ to start. If you want to read more, place a book where you can 2._____ it. Begin with two pages rather than an entire chapter. This small action may feel 3._____, but it lowers the mental cost of starting. It is also helpful to connect the new habit 4._____ something you already do. For example, read after breakfast or review vocabulary before you 5._____ your phone. Keep a simple record, not to judge yourself, 6._____ to notice patterns. Missing one day does not mean the plan has 7._____. The important rule is to avoid missing twice, because two missed days can quickly become a new 8._____. Finally, adjust the environment when willpower is low. A useful habit is easier to maintain 9._____ the right action is visible and the distracting action requires extra effort. In this way, consistency becomes less a test of character and more a result of thoughtful 10._____.`
const clozeData: Array<[string[], string, string]> = [
  [['easy', 'late', 'rare', 'formal'], 'A', 'make something easy to start'],
  [['hide', 'see', 'repair', 'borrow'], 'B', '把书放在看得见的位置'],
  [['unnecessary', 'impossible', 'tiny', 'harmful'], 'C', '两页是很小的行动'],
  [['at', 'for', 'with', 'from'], 'C', 'connect A with B'],
  [['check', 'break', 'invent', 'paint'], 'A', '查看手机'],
  [['and', 'or', 'so', 'but'], 'D', 'not to..., but to...'],
  [['failed', 'grown', 'returned', 'waited'], 'A', '漏一天不代表计划失败'],
  [['answer', 'habit', 'reward', 'subject'], 'B', '连续中断会形成新习惯'],
  [['unless', 'although', 'when', 'before'], 'C', 'when 引导条件/时间'],
  [['design', 'luck', 'noise', 'argument'], 'A', '环境的有意识设计'],
]
const englishCloze = clozeData.map(([options, answer, reason], index) => create(`sim-en-cloze-${index + 1}`, 'english', 'english-cloze', {
  type: 'single', question: `选择填入第 ${index + 1} 空的最佳选项。`, options, answer, passage: clozePassage,
  analysis: `${reason}，故选 ${answer}。`, source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写',
  section: '完形填空', groupId: 'sim-en-cloze-habit', difficulty: 'medium', points: 1, estimatedMinutes: 1,
}))

const shortPassage = `Taking a short walk after learning may help memory. In a small classroom study, one group walked quietly for ten minutes after a lesson, while another group immediately began a new task. The walking group recalled more details the next day. Researchers think the quiet period reduced interference from new information. They emphasize that the walk was gentle and phone-free; the aim was not exercise intensity but a brief mental pause.`
const shortRows: Array<[string, string]> = [
  ['How long did the walking group walk?', 'For ten minutes.'],
  ['When was memory tested?', 'The next day.'],
  ['Which group recalled more details?', 'The walking group.'],
  ['Why might the walk have helped?', 'It reduced interference from new information.'],
  ['What two features of the walk did researchers emphasize?', 'It was gentle and phone-free.'],
]
const englishShort = shortRows.map(([question, answer], index) => create(`sim-en-short-${index + 1}`, 'english', 'english-short-answer', {
  type: 'blank', question: `${question}\n（不超过 10 个单词）`, answer, passage: shortPassage,
  analysis: `参考答案：${answer}`, source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写', section: '篇章问答',
  groupId: 'sim-en-short-walk', difficulty: 'basic', points: 2, estimatedMinutes: 1.5,
}))

const cnEnRows: Array<[string, string]> = [
  ['Regular review _____（使知识更容易被记住）.', 'makes knowledge easier to remember'],
  ['The library _____（为学生提供安静的学习空间）.', 'provides students with a quiet place to study'],
  ['_____（无论任务多么困难）, we should begin with the first step.', 'No matter how difficult the task is'],
  ['The plan was changed _____（为了节省更多时间）.', 'in order to save more time'],
  ['Students learn faster when they _____（主动检查自己的理解）.', 'actively check their own understanding'],
]
const englishCnEn = cnEnRows.map(([question, answer], index) => create(`sim-en-cn-en-${index + 1}`, 'english', 'english-cn-en', {
  type: 'blank', question, answer, analysis: `参考答案：${answer}`, source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写',
  section: '汉译英', difficulty: 'medium', points: 3, estimatedMinutes: 2,
}))

const enCnRows: Array<[string, string]> = [
  ['A useful plan should be specific enough to guide action.', '一个有效的计划应当足够具体，能够指导行动。'],
  ['Small improvements become meaningful when they are repeated.', '微小的改进在不断重复后会变得意义重大。'],
  ['The ability to ask good questions is part of learning.', '提出好问题的能力是学习的一部分。'],
  ['Technology is most helpful when it supports a clear purpose.', '当技术服务于明确目标时，它最有帮助。'],
  ['People often remember an idea better after explaining it to others.', '人们向他人解释一个观点后，往往会记得更牢。'],
]
const englishEnCn = enCnRows.map(([sentence, answer], index) => create(`sim-en-en-cn-${index + 1}`, 'english', 'english-en-cn', {
  type: 'blank', question: `将下列句子译成中文：\n${sentence}`, answer, analysis: `参考译文：${answer}`,
  source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写', section: '英译汉', difficulty: 'medium', points: 3, estimatedMinutes: 2,
}))

const englishWriting = [
  ['The Value of Learning from Mistakes', '讨论错误为什么有学习价值，并说明你会如何利用错误改进学习。'],
  ['Should College Students Use AI for Study?', '概述支持与反对意见，并给出你的立场和两点理由。'],
].map(([title, outline], index) => create(`sim-en-writing-${index + 1}`, 'english', 'english-writing', {
  type: 'blank', question: `${title}\n\n请在 30 分钟内写一篇约 120 词的作文。${outline}`,
  answer: '观点明确；结构完整；理由充分；约 120 词；语言准确且连贯。',
  analysis: '写前用 3 分钟确定立场和两条理由；正文每段只承担一个功能；最后预留 3 分钟检查语法和拼写。',
  source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写', section: '写作', difficulty: 'hard', points: 30, estimatedMinutes: 30,
}))

const mathChoiceRows: Array<[string, string[], string, string]> = [
  ['函数 f(x)=ln(2−x) 的定义域是（ ）。', ['(−∞,2)', '(−∞,2]', '(2,+∞)', '[2,+∞)'], 'A', '对数真数要求 2−x>0。'],
  ['lim(x→0) (e^(3x)−1)/x =（ ）。', ['0', '1', '3', 'e³'], 'C', 'eᵘ−1∼u。'],
  ['若 f′(x)>0 在区间 I 上恒成立，则 f 在 I 上（ ）。', ['严格递增', '严格递减', '恒为正', '恒为零'], 'A', '导数为正推出函数严格递增。'],
  ['∫₀¹ 2x dx =（ ）。', ['1/2', '1', '2', '4'], 'B', '原函数为 x²。'],
  ['微分方程 y′=2x 的通解是（ ）。', ['y=2x+C', 'y=x²+C', 'y=x²', 'y=2+C'], 'B', '对 2x 积分。'],
  ['级数 ∑ₙ₌₁^∞ 1/n²（ ）。', ['发散', '条件收敛', '绝对收敛', '无法判断'], 'C', 'p=2>1 的 p 级数收敛且为正项级数。'],
  ['向量 a=(1,0,1)，b=(0,1,0)，则 a·b=（ ）。', ['0', '1', '2', '−1'], 'A', '对应分量乘积之和为 0。'],
  ['函数 y=x³ 的拐点是（ ）。', ['(0,0)', '(1,1)', '不存在', '(−1,−1)'], 'A', 'y″=6x 在 x=0 两侧变号。'],
  ['若 F′(x)=f(x)，则 ∫ₐᵇf(x)dx=（ ）。', ['F(a)+F(b)', 'F(b)−F(a)', 'f(b)−f(a)', '0'], 'B', '牛顿—莱布尼茨公式。'],
  ['平面 x+2y−2z=3 的一个法向量是（ ）。', ['(1,2,−2)', '(1,1,1)', '(3,0,0)', '(−1,2,2)'], 'A', '平面一般式的三个系数构成法向量。'],
]
const mathChoices = mathChoiceRows.map(([question, options, answer, analysis], index) => create(`sim-math-choice-${index + 1}`, 'math', 'math-choice', {
  type: 'single', question, options, answer, analysis, source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写',
  section: '选择题', difficulty: index < 5 ? 'basic' : 'medium', points: 4, estimatedMinutes: 2.5,
}))

const mathFillRows: Array<[string, string, string]> = [
  ['lim(x→0) sin(5x)/x=____。', '5', 'sin(5x)/(5x)→1。'],
  ['函数 y=x²eˣ 的导数为____。', 'eˣ(x²+2x)', '使用乘积法则。'],
  ['∫(3x²−2)dx=____。', 'x³−2x+C', '逐项积分。'],
  ['若 y″+4y=0，则特征根为____。', '±2i', '特征方程 r²+4=0。'],
  ['曲线 y=ln x 在 x=1 处的切线方程为____。', 'y=x−1', '点为(1,0)，斜率为 1。'],
  ['∫₀¹ x³dx=____。', '1/4', '原函数 x⁴/4。'],
  ['函数 f(x)=x⁴−4x² 的驻点为____。', 'x=−√2,0,√2', "f′(x)=4x(x²−2)。"],
  ['级数 ∑ₙ₌₀^∞(1/3)ⁿ 的和为____。', '3/2', '等比级数 1/(1−1/3)。'],
  ['点(1,2,3)到平面 z=0 的距离为____。', '3', '到坐标平面的距离等于对应坐标绝对值。'],
  ['微分方程 y′+y=0 且 y(0)=2 的解为____。', 'y=2e^(−x)', '分离变量并代入初值。'],
  ['函数 y=1/x 的垂直渐近线为____。', 'x=0', 'x→0 时函数无界。'],
  ['∫₀^π sin x dx=____。', '2', '原函数为 −cosx。'],
]
const mathFills = mathFillRows.map(([question, answer, analysis], index) => create(`sim-math-fill-${index + 1}`, 'math', 'math-fill', {
  type: 'blank', question, answer, analysis: `参考答案：${answer}。${analysis}`, source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写',
  section: '填空题', difficulty: index < 6 ? 'basic' : 'medium', points: 4, estimatedMinutes: 3,
}))

const mathCalcRows: Array<[string, string, string]> = [
  ['求极限 lim(x→0) [ln(1+2x)]/x。', '2', '利用 ln(1+u)∼u，或使用洛必达法则。'],
  ['求函数 y=x²ln x（x>0）的导数。', "y′=2xln x+x", '使用乘积法则。'],
  ['计算不定积分 ∫x·e^(x²)dx。', '(1/2)e^(x²)+C', '令 u=x²。'],
  ['求微分方程 y′−2y=0 的通解。', 'y=Ce^(2x)', '分离变量或用一阶线性方程公式。'],
  ['求曲线 y=x³−3x 的单调区间和极值。', '递增：(−∞,−1)、(1,+∞)；递减：(−1,1)；极大值2，极小值−2', "y′=3(x²−1)，列导数符号表。"],
  ['计算定积分 ∫₀¹ x/(1+x²)dx。', '(1/2)ln2', '令 u=1+x²。'],
  ['求过点(1,0,2)且法向量为(2,−1,3)的平面方程。', '2x−y+3z−8=0', '代入点法式。'],
  ['将函数 1/(1+x) 展开为 x 的幂级数并写出收敛区间。', '∑ₙ₌₀^∞(−1)ⁿxⁿ，|x|<1', '在几何级数中以 −x 代替 x。'],
]
const mathCalculations = mathCalcRows.map(([question, answer, analysis], index) => create(`sim-math-calc-${index + 1}`, 'math', 'math-calculation', {
  type: 'blank', question, answer, analysis: `参考结果：${answer}。${analysis}`, source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写',
  section: '计算题', difficulty: index < 4 ? 'basic' : 'medium', points: index < 4 ? 7 : 8, estimatedMinutes: 7,
}))

const mathComprehensiveRows: Array<[string, string, string]> = [
  ['设 f(x)=x³−3x²+2。\n(1) 求单调区间与极值；\n(2) 求凹凸区间与拐点。', '递增：(−∞,0)、(2,+∞)；递减：(0,2)；极大值2，极小值−2；凸：(−∞,1)，凹：(1,+∞)；拐点(1,0)', '分别使用一阶、二阶导数建立符号表。'],
  ['由 y=x² 与 y=2x 围成区域 D。\n(1) 求面积；\n(2) 求 D 绕 x 轴旋转一周所得体积。', '面积=4/3；体积=64π/15', '交点为 0、2；面积用上下函数之差，体积用垫片法。'],
  ['设级数 ∑aₙxⁿ 的和函数为 1/(1−x)²。\n(1) 求 aₙ；\n(2) 求 ∑ₙ₌₁^∞ n/2ⁿ。', 'aₙ=n+1；级数和=2', '对几何级数求导得到 1/(1−x)²，再令 x=1/2。'],
  ['证明：当 x>0 时，ln(1+x)<x，并据此判断方程 ln(1+x)=x 的正根个数。', '不等式成立；无正根', '令 g(x)=x−ln(1+x)，有 g(0)=0 且 g′(x)=x/(1+x)>0。'],
]
const mathComprehensive = mathComprehensiveRows.map(([question, answer, analysis], index) => create(`sim-math-comprehensive-${index + 1}`, 'math', 'math-comprehensive', {
  type: 'blank', question, answer, analysis: `参考结果：${answer}。${analysis}`, source: 'simulation', sourceLabel: '原创模拟·按浙江题型编写',
  section: '综合题', difficulty: 'hard', points: 10, estimatedMinutes: 12,
}))

const thirdPartyRows: Array<[PracticeType, string, string, string]> = [
  ['math-fill', '求函数 y=lg(x+2)+1/√(x²−1) 的定义域。', '(1,+∞)', '同时满足 x+2>0 与 x²−1>0，取交集。'],
  ['math-choice', '下列函数在区间 [−1,1] 上满足罗尔定理条件的是（ ）。\nA. 1/√(1−x²)  B. |x|  C. ∛(x²)  D. x²+1', 'D', 'D 在闭区间连续、开区间可导且端点值相等。'],
  ['math-calculation', '求函数 f(x)=x·ln x（x>0）的凹凸区间与拐点。', '凹区间：(0,+∞)；无拐点', "f″(x)=1/x>0，定义域内恒正。"],
  ['math-calculation', '求 y=eˣ+e^(−x) 的单调区间与极值。', '递减：(−∞,0)；递增：(0,+∞)；x=0 处极小值2', "y′=eˣ−e^(−x)，在 0 两侧变号。"],
  ['math-comprehensive', '证明：若 f 在 [0,a] 连续、在 (0,a) 可导且 f(a)=0，则存在 ξ∈(0,a)，使 f(ξ)+ξf′(ξ)=0。', '令 F(x)=x f(x)，应用罗尔定理。', 'F(0)=F(a)=0，故存在 ξ 使 F′(ξ)=f(ξ)+ξf′(ξ)=0。'],
  ['math-fill', '函数 y=1+e^(1/x) 的垂直渐近线为____。', 'x=0', '考察 x→0⁺ 时函数趋于 +∞。'],
  ['math-calculation', '求函数 y=x·e^(−x/2) 的极值。', 'x=2 处取得极大值 2/e', "y′=e^(−x/2)(1−x/2)，据符号变化判断。"],
  ['math-choice', '函数 y=1+x³ 的拐点为（ ）。\nA.(0,0)  B.(1,0)  C.(0,1)  D.(1,1)', 'C', "y″=6x 在 0 两侧变号，函数值为1。"],
]
const thirdPartyMath = thirdPartyRows.map(([practiceType, question, answer, analysis], index) => {
  const single = practiceType === 'math-choice'
  const optionMatch = single ? question.match(/([\s\S]*?)\nA\.([^B]+)B\.([^C]+)C\.([^D]+)D\.([\s\S]+)/) : null
  return create(`open-math-revised-${index + 1}`, 'math', practiceType, {
    type: single ? 'single' : 'blank',
    question: optionMatch ? optionMatch[1].trim() : question,
    options: optionMatch ? optionMatch.slice(2, 6).map((item) => item.trim()) : undefined,
    answer, analysis, source: 'third-party', sourceLabel: '公开练习整理·已重编校正', section: practiceType === 'math-fill' ? '填空题' : practiceType === 'math-choice' ? '选择题' : practiceType === 'math-calculation' ? '计算题' : '综合题',
    difficulty: practiceType === 'math-comprehensive' ? 'hard' : 'medium', points: practiceType === 'math-comprehensive' ? 10 : 4, estimatedMinutes: practiceType === 'math-comprehensive' ? 10 : 5,
  })
})

export const simulationQuestions: Question[] = [
  ...englishReading,
  ...englishMatching,
  ...englishBanked,
  ...englishCloze,
  ...englishShort,
  ...englishCnEn,
  ...englishEnCn,
  ...englishWriting,
  ...mathChoices,
  ...mathFills,
  ...mathCalculations,
  ...mathComprehensive,
]

export const thirdPartyQuestions: Question[] = thirdPartyMath
