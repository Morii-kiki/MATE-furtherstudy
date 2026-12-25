import type { PracticeType, Subject, TaskType } from '../db/types'

export const MATH_TRACK_CATEGORIES = ['理工', '理工类', '经管', '经管类', '农学', '农学类', '医学', '医学类'] as const

export const PATH_STAGES = [
  { id: 'orientation', short: 'S0', label: '定位', description: '确认类别、目标与起点' },
  { id: 'foundation', short: 'S1', label: '基础', description: '补齐先修并建立基本能力' },
  { id: 'topics', short: 'S2', label: '专题', description: '按题型形成稳定解题能力' },
  { id: 'papers', short: 'S3', label: '真题', description: '限时整合与时间分配' },
  { id: 'sprint', short: 'S4', label: '冲刺', description: '收缩范围并回收高价值弱点' },
] as const

export interface LearningPathNode {
  id: string
  title: string
  description: string
  weight: string
  taskType: TaskType
  practiceTypes?: PracticeType[]
  route: string
}

export const LEARNING_PATH_NODES: Record<Subject, LearningPathNode[]> = {
  math: [
    { id: 'math-prerequisite', title: '前置函数', description: '代数运算、函数、方程与不等式补桥', weight: '先修基础', taskType: 'math', practiceTypes: ['math-choice', 'math-fill'], route: '/practice?subject=math&topic=math-prerequisite&count=5' },
    { id: 'math-limit', title: '极限与连续', description: '极限、无穷小、等价替换、连续与间断', weight: '约 20%', taskType: 'math', practiceTypes: ['math-choice', 'math-fill'], route: '/practice?subject=math&topic=math-limit&count=5' },
    { id: 'math-derivative', title: '导数基础', description: '导数、微分、高阶导数与复合求导', weight: '微分学约 30%', taskType: 'math', practiceTypes: ['math-calculation'], route: '/practice?subject=math&topic=math-derivative&count=5' },
    { id: 'math-application', title: '导数应用', description: '中值定理、单调性、极值、凹凸与渐近线', weight: '高频综合', taskType: 'math', practiceTypes: ['math-calculation', 'math-comprehensive'], route: '/practice?subject=math&topic=math-application&count=5' },
    { id: 'math-indefinite', title: '不定积分', description: '换元、分部积分与常见积分方法', weight: '积分学约 30%', taskType: 'math', practiceTypes: ['math-calculation'], route: '/practice?subject=math&topic=math-indefinite&count=5' },
    { id: 'math-definite', title: '定积分与应用', description: '定积分、变限积分、反常积分与几何应用', weight: '高频计算', taskType: 'math', practiceTypes: ['math-calculation', 'math-comprehensive'], route: '/practice?subject=math&topic=math-definite&count=5' },
    { id: 'math-series-ode', title: '级数与微分方程', description: '数项级数、幂级数与常微分方程', weight: '约 15%', taskType: 'math', practiceTypes: ['math-calculation', 'math-comprehensive'], route: '/practice?subject=math&topic=math-series-ode&count=5' },
    { id: 'math-vector', title: '向量与空间几何', description: '向量运算、平面、直线与空间位置关系', weight: '约 5%', taskType: 'math', practiceTypes: ['math-choice', 'math-fill'], route: '/practice?subject=math&topic=math-vector&count=5' },
    { id: 'math-paper', title: '综合题与套卷', description: '跨章节综合、限时作答与复盘', weight: '30 分综合题', taskType: 'exam', route: '/exam?subject=math' },
  ],
  english: [
    { id: 'english-vocab', title: '词汇与词形', description: '核心词汇、发音释义、语境例句与主动回忆', weight: '全卷基础', taskType: 'vocab', route: '/vocabulary' },
    { id: 'english-grammar', title: '语法与长难句', description: '核心句法、从句、非谓语与长句拆分', weight: '全卷基础', taskType: 'grammar', practiceTypes: ['english-cloze', 'english-cn-en'], route: '/practice?subject=english&types=english-cloze,english-cn-en' },
    { id: 'english-reading', title: '篇章阅读', description: '主旨、细节、推断、态度与限时定位', weight: '阅读四选一 40 分', taskType: 'reading', practiceTypes: ['english-reading-choice'], route: '/practice?subject=english&types=english-reading-choice' },
    { id: 'english-match', title: '七选五', description: '段落衔接、指代、逻辑关系与语境匹配', weight: '阅读 10 分', taskType: 'reading', practiceTypes: ['english-reading-match'], route: '/practice?subject=english&types=english-reading-match' },
    { id: 'english-banked', title: '阅读选词填空', description: '判断词性、搭配与上下文语义，在词库中选词补全篇章', weight: '阅读 10 分', taskType: 'reading', practiceTypes: ['english-banked-cloze'], route: '/practice?subject=english&types=english-banked-cloze' },
    { id: 'english-cloze', title: '完形填空', description: '词义辨析、语法语篇和上下文选择', weight: '综合运用 20 分', taskType: 'grammar', practiceTypes: ['english-cloze'], route: '/practice?subject=english&types=english-cloze' },
    { id: 'english-short-answer', title: '篇章问答', description: '从篇章定位证据，按信息点用简短英语回答', weight: '综合运用 10 分', taskType: 'reading', practiceTypes: ['english-short-answer'], route: '/practice?subject=english&types=english-short-answer' },
    { id: 'english-translation', title: '汉英与英汉翻译', description: '句型重组、长句拆分和表达准确性', weight: '30 分', taskType: 'other', practiceTypes: ['english-cn-en', 'english-en-cn'], route: '/practice?subject=english&types=english-cn-en,english-en-cn' },
    { id: 'english-writing', title: '应用写作', description: '审题、结构、论证和约 120 词独立输出', weight: '30 分', taskType: 'other', practiceTypes: ['english-writing'], route: '/practice?subject=english&types=english-writing' },
    { id: 'english-paper', title: '综合套卷', description: '完整计时、题型节奏和考后复盘', weight: '150 分整卷', taskType: 'exam', route: '/exam' },
  ],
}

export const nodeIndexFromProgress = (subject: Subject, progress: number) => {
  const nodes = LEARNING_PATH_NODES[subject]
  if (!nodes.length) return 0
  return Math.min(nodes.length - 1, Math.max(0, Math.floor(Math.max(0, Math.min(99, progress)) / (100 / nodes.length))))
}

export const isMathTrackCategory = (category: string) => MATH_TRACK_CATEGORIES.some((item) => item === category)

export const stageIndexFromPlan = ({ daysLeft, orientationReady }: { daysLeft: number | null; orientationReady: boolean }) => {
  if (!orientationReady || daysLeft === null) return 0
  if (daysLeft > 180) return 1
  if (daysLeft > 90) return 2
  if (daysLeft > 30) return 3
  return 4
}
