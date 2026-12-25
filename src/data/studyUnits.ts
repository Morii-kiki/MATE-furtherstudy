import type { Course } from '../db/types'

export interface Check {
  prompt: string
  options: [string, string, string, string]
  correct: number
  why: string
}
export interface StudyStep {
  id: string
  title: string
  kind: string
  goal: string
  tip?: string
  example?: string
  initial: Check
  delayed: Check
  test: Check
}
export interface Unit {
  subject: Course
  title: string
  topic: string
  before: string
  after: string
  steps: StudyStep[]
}

function q(prompt: string, options: Check['options'], correct: number, why: string): Check {
  return { prompt, options, correct, why }
}

// Original exercises. Bump the unit version if prompts, option order or proof rules change.
export const units: Record<Course, Unit> = {
  chinese: {
    subject: 'chinese', title: '文言文阅读', topic: 'chinese-reading',
    before: '', after: '',
    steps: [
      {
        id:'word',title:'文言实词辨析',kind:'入门',goal:'把实词放回句中，比较前后的意思。',
        tip:'先找出谓语，再看这个词和哪个词相对。', example:'温故而知新。「故」与「新」相对。',
        initial:q('「温故而知新」中，「故」指什么？',['缘故','学过的知识','故乡','故意'],1,'温是温习，故是温习的对象，与新相对。'),
        delayed:q('「故人西辞黄鹤楼」中，「故人」指谁？',['故乡的人','已经去世的人','老朋友','陌生人'],2,'故在这里是旧的意思，故人指老朋友。'),
        test:q('「故天将降大任于是人也」中，「故」是什么意思？',['所以','旧的','故意','事故'],0,'故在句首承接上文，引出推论。')
      },
      {
        id:'reference',title:'代词的指向',kind:'理解',goal:'先向前找对象，再用原词替换代词。',tip:'「之」用在动词之后时，常指代前文出现的对象。',example:'学而时习之。所习的就是所学的内容。',
        initial:q('「学而时习之」中，「之」指什么？',['时间','老师','学过的内容','学习的人'],2,'习是温习，温习的对象是学过的内容。'),
        delayed:q('「择其善者而从之」中，「之」指什么？',['别人的优点','自己的缺点','时间','道路'],0,'从之是学习、采纳前文说的善者。'),
        test:q('「公与之乘，战于长勺」中，已知与鲁庄公同车的是曹刿，「之」指谁？',['齐军','鲁庄公','车夫','曹刿'],3,'与之后接同乘的人。')
      },
      {
        id:'link',title:'虚词连接关系',kind:'理解',goal:'观察前后意思是顺承还是转折。',tip:'把「而」换成「却」或「然后」，看哪一种更通顺。',example:'人不知而不愠。别人不了解自己，自己却不生气。',
        initial:q('「人不知而不愠」中的「而」表示什么？',['并列','修饰','因果','转折'],3,'前后语义相反，译作却。'),
        delayed:q('「学而不思则罔」中的「而」怎样翻译更合适？',['所以','却','于是','如果'],1,'仅仅学习却不思考，强调两者的反差。'),
        test:q('「青，取之于蓝，而青于蓝」中的「而」表示什么？',['转折','条件','原因','目的'],0,'靛青取自蓝草，却比蓝草颜色更深。')
      },
      {
        id:'syntax',title:'识别特殊句式',kind:'新知',goal:'把提前的宾语还原到动词之后。',tip:'表示疑问的代词作宾语时，在文言文里常提前。',example:'「何陋之有」即「有何陋」。',
        initial:q('「何陋之有」属于哪种句式？',['被动句','宾语前置','省略句','主谓倒装'],1,'何陋是有的宾语，之标示宾语前置。'),
        delayed:q('「吾谁与归」还原后最接近哪种语序？',['谁吾与归','归吾与谁','吾与谁归','与吾谁归'],2,'谁是介词与的宾语，位于与的前面。'),
        test:q('「何以战」中的「何以」怎样理解？',['怎么会','从哪里','何时','凭什么'],3,'何是以的宾语，以何即凭什么。')
      },
      {
        id:'render',title:'古今异义',kind:'翻译',goal:'读上下文，避免套用现代词义。',tip:'不能只按现代双音节词的意思去读。',example:'「率妻子邑人来此绝境」中妻子指妻子和儿女。',
        initial:q('「率妻子邑人来此绝境」中的「绝境」指什么？',['与外界隔绝的地方','无路可走','荒凉的边境','绝美的风景'],0,'桃花源中人来到与外界隔绝的地方，避开战乱。'),
        delayed:q('「阡陌交通，鸡犬相闻」中的「交通」指什么？',['往来贸易','车辆行驶','传递消息','交错相通'],3,'阡陌指田间小路，小路彼此交错相通。'),
        test:q('「乃不知有汉，无论魏晋」中的「无论」指什么？',['没有议论','更不必说','不管','无从辨别'],1,'连有汉朝都不知道，更不必说魏晋了。')
      },
      {
        id:'meaning',title:'归纳文意',kind:'综合',goal:'找出关键动作及结果，用自己的话概括。',tip:'优先选择同时符合前因和后果的选项。',example:'「不积跬步，无以至千里」用走路说明积累的重要性。',
        initial:q('「不积跬步，无以至千里」强调什么？',['方向','速度','日常积累','选择道路'],2,'每一小步都构成走向千里的积累。'),
        delayed:q('「三人行，必有我师焉」体现什么态度？',['虚心学习','只靠自学','挑选朋友','追求名次'],0,'同行的人当中有值得学习的地方。'),
        test:q('「知之为知之，不知为不知」强调什么？',['争取第一','记住全部','快速判断','诚实面对所知与未知'],3,'知道就承认知道，不知道就承认不知道。')
      }
    ]
  },
  math: {
    subject: 'math', title: '极限与连续', topic: 'math-limit',
    before: 'math-domain-constraints', after: 'math-derivative-meaning',
    steps: [
      {
        id: 'method', title: '陌生题型识别', kind: '诊断', goal: '先判断题型，选出最简便的第一步。',
        initial: q('当 x → 2 时，求 (x² − 4) / (x − 2) 的极限。直接代入得到 0 / 0，下一步选什么？',
          ['直接判为 0', '分子因式分解，再约分', '把分母替换为 1', '判定极限不存在'], 1,
          'x² − 4 = (x − 2)(x + 2)。求极限时 x 接近 2 但不等于 2，约去公因式后得到 x + 2，极限为 4。'),
        delayed: q('求 x → 0 时 (√(1 + x) − 1) / x 的极限，哪一步能直接消去分子中的根式差？',
          ['令 x = 0', '分母乘 x', '分子分母同乘 √(1 + x) + 1', '分子分母各减 1'], 2,
          '用平方差公式有理化，分子变成 x。约分后得到 1 / (√(1 + x) + 1)，极限为 1/2。'),
        test: q('当 x → 3 时，(x² − 9) / (x − 3) 的极限是多少？', ['0', '3', '6', '不存在'], 2,
          '分子是 (x − 3)(x + 3)，约分后令 x → 3，得到 6。'),
      },
      {
        id: 'equivalent', title: '等价无穷小', kind: '闭卷', goal: '不看公式，算出一个三角函数极限。',
        initial: q('当 x → 0 时，sin(3x) / (2x) 的极限是多少？', ['0', '2/3', '1', '3/2'], 3,
          '弧度制下，u → 0 时 sin u 与 u 等价。用 3x 替换分子，约去 x 后得到 3/2。'),
        delayed: q('当 x → 0 时，tan(2x) / sin(5x) 的极限是多少？', ['2/5', '5/2', '1', '0'], 0,
          'tan(2x) 与 2x 等价，sin(5x) 与 5x 等价，两者的比趋于 2/5。'),
        test: q('当 x → 0 时，(1 − cos 2x) / x² 的极限是多少？', ['1/2', '1', '2', '4'], 2,
          '用 1 − cos 2x = 2sin²x，再利用 sin x / x → 1。'),
      },
      {
        id: 'sides', title: '左极限与右极限', kind: '新知', goal: '从两侧分别靠近，判断极限是否存在。',
        tip: '左极限只看比目标值小的 x，右极限只看比它大的 x。两侧趋向同一个数，双侧极限才等于这个数。',
        example: '当 x 从左、右靠近 0 时，|x| / x 分别等于 −1、1。两侧不同，所以极限不存在。',
        initial: q('x < 1 时 f(x) = x + 1，x ≥ 1 时 f(x) = 3。x → 1 时，左极限和右极限分别是多少？',
          ['2 和 3', '3 和 2', '2 和 2', '3 和 3'], 0,
          '左边用 x + 1，趋于 2；右边始终为 3。即使 f(1) 有定义，双侧极限仍不存在。'),
        delayed: q('x < 2 时 f(x) = 2x，x ≥ 2 时 f(x) = x + k。若 x → 2 时极限存在，k 等于多少？',
          ['0', '1', '4', '2'], 3, '左极限 4，右极限 2 + k。令 4 = 2 + k，解得 k = 2。'),
        test: q('x < 0 时 f(x) = x − 1，x ≥ 0 时 f(x) = x²。x → 0 时的双侧极限是？',
          ['不存在', '0', '−1', '1'], 0, '左极限 −1、右极限 0，两侧不同。'),
      },
      {
        id: 'continuous', title: '函数的连续性', kind: '新知', goal: '比较函数值与极限，补上曲线的缺口。',
        tip: '在某点连续，需要这一点有函数值、极限存在，而且二者相等。先看附近的趋势，再看这个点。',
        example: '若 x ≠ 1 时 f(x) = x²，而 f(1) = 5，附近的极限是 1。把 f(1) 改成 1，就连续了。',
        initial: q('x ≠ 2 时 f(x) = 3x − 1。要在 x = 2 处连续，f(2) 应设为多少？',
          ['2', '3', '5', '6'], 2, '极限为 3 × 2 − 1 = 5。把点值设为同一个数即可。'),
        delayed: q('已知 x → 0 时 f(x) → 4，但 f(0) = 1。以下哪项正确？',
          ['函数连续', '改成 f(0) = 4 就连续', '极限等于 1', '函数在 0 处无定义'], 1, '极限看附近，点值看本身。二者不等，只需将点值补成 4。'),
        test: q('x ≠ 0 时 f(x) = sin(4x) / x，若 f 在 0 处连续，f(0) 等于？',
          ['0', '4', '1', '1/4'], 1, 'sin(4x) / x 的极限为 4，连续要求 f(0) 也等于 4。'),
      },
      {
        id: 'break', title: '间断点及其分类', kind: '新知', goal: '分清可去、跳跃和无穷间断点。',
        tip: '两侧极限有限且相同，但点值缺失或不匹配，是可去间断；有限却不同，是跳跃间断；至少一侧趋于无穷，是无穷间断。',
        example: 'f(x) = 1 / x 在 0 的左边趋向负无穷，右边趋向正无穷，0 是无穷间断点。',
        initial: q('某函数在 x = 1 处的左极限为 2，右极限为 5。这是哪一类间断点？',
          ['可去间断点', '跳跃间断点', '无穷间断点', '振荡间断点'], 1, '两个单侧极限都有限但不相等。无论怎样改这一个点的值，都接不起来。'),
        delayed: q('f(x) = (x² − 1) / (x − 1) 的定义域中不含 1。x = 1 属于哪种情形？',
          ['连续点', '无穷间断点', '跳跃间断点', '可去间断点'], 3, '约分后附近的函数值趋于 2，补上 f(1) = 2 即可连续。'),
        test: q('f(x) = 1 / (x − 2)² 在 x = 2 处的间断点类型是？',
          ['可去', '跳跃', '振荡', '无穷'], 3, '从两侧靠近 2 时分母均趋于正的 0，函数值趋于正无穷。'),
      },
      {
        id: 'mixed', title: '新知识混合训练', kind: '综合', goal: '把等价替换、点值与间断类型连起来。',
        initial: q('x ≠ 0 时 f(x) = sin(2x) / x，f(0) = 1。关于 x = 0，哪项正确？',
          ['连续', '跳跃间断', '无穷间断', '可去间断，改成 f(0) = 2 即可'], 3, '两侧极限都是 2，但点值为 1。极限与点值不相等，所以是可去间断。'),
        delayed: q('x < 0 时 f(x) = sin(3x) / x，x ≥ 0 时 f(x) = x + b。若 f 在 0 处连续，b 为？',
          ['0', '1', '3', '−3'], 2, '左极限是 3，右极限和点值都是 b。三者相等，故 b = 3。'),
        test: q('x < 1 时 f(x) = x² + k，x ≥ 1 时 f(x) = 4x。若 f 在 1 处连续，k 为？',
          ['3', '4', '1', '0'], 0, '左极限 1 + k，右极限和点值都是 4，故 k = 3。'),
      },
    ],
  },
  english: {
    subject: 'english', title: '句子与阅读', topic: 'english-reading',
    before: 'english-sentence-core', after: 'english-reading-evidence',
    steps: [
      {
        id: 'main', title: '识别句子主干', kind: '诊断', goal: '暂时拿掉修饰语，找到谁在做什么。',
        initial: q('The students who joined the club built a small robot. 主句的谓语动词是？',
          ['joined', 'club', 'built', 'robot'], 2, 'who joined the club 修饰 students。主干是 The students built a small robot.'),
        delayed: q('The books that I borrowed yesterday are useful. 主句的主语中心词是？',
          ['books', 'I', 'yesterday', 'useful'], 0, '去掉 that 引出的定语从句，剩下 The books are useful.'),
        test: q('The guide who met us at the gate speaks French. 主句的谓语动词是？',
          ['met', 'speaks', 'guide', 'gate'], 1, 'who met us at the gate 修饰 guide，主句是 The guide speaks French.'),
      },
      {
        id: 'word', title: '语境词义回忆', kind: '闭卷', goal: '用前后文排除常见词的错误含义。',
        initial: q('The library will extend its opening hours during exams. 这里的 extend 指什么？',
          ['延长', '取消', '记录', '缩短'], 0, '宾语是 opening hours（开放时间），extend 在这里表示延长时间。'),
        delayed: q('The new bus service will reduce travel time. 此处 reduce 的含义是？',
          ['安排', '节省费用', '测量', '缩短'], 3, 'reduce 表示减少，和 travel time 搭配就是缩短通勤时间。'),
        test: q('She runs a small café near the station. 此处 runs 的含义是？',
          ['跑步', '流动', '参加', '经营'], 3, 'run 的宾语是 a small café，表示经营一家小咖啡馆。'),
      },
      {
        id: 'reference', title: '代词指代', kind: '新知', goal: '把代词换回原词，检查句意是否成立。',
        tip: '先找前面人称和单复数匹配的对象，再用动作和语义确认。离代词近的名词不一定是答案。',
        example: 'Mia bought a map and unfolded it. 能被展开的是地图，所以 it 指 a map。',
        initial: q('Lily placed the keys in a box and locked it. 这里的 it 指什么？',
          ['Lily', 'the keys', 'a lock', 'a box'], 3, 'it 是单数，排除 keys。能被锁上的单数物体是 a box。'),
        delayed: q('Ben put the apples on a plate and washed them one by one. them 指什么？',
          ['Ben', 'the apples', 'a plate', 'water'], 1, 'them 是复数，且后面有 one by one，指多个苹果。'),
        test: q('The chairs were too heavy for Sue to move, so she left them there. them 指什么？',
          ['the chairs', 'Sue', 'the rooms', 'the doors'], 0, '句中唯一能指代的复数对象是 chairs。'),
      },
      {
        id: 'logic', title: '转折与因果', kind: '新知', goal: '判断句间关系，补上衔接词。',
        tip: '先分别读两个分句，再问：后句是前句的结果、补充，还是与预期相反？',
        example: 'The road was closed, so we turned back. 道路关闭导致我们折返，so 引出结果。',
        initial: q('It was raining heavily, ___ the match continued as planned.',
          ['so', 'but', 'because', 'or'], 1, '下大雨通常会影响比赛，实际却照常进行，前后构成转折。'),
        delayed: q('The train was delayed, ___ we arrived an hour late.',
          ['but', 'although', 'so', 'unless'], 2, '晚到是列车延误的结果，选 so。'),
        test: q('___ the room was small, it was very comfortable.',
          ['Because', 'Unless', 'Although', 'Until'], 2, '房间虽小却舒服，although 引导让步状语从句。'),
      },
      {
        id: 'evidence', title: '阅读证据定位', kind: '新知', goal: '抓住题干中的时间、对象和限定词。',
        tip: '圈出题干的对象和条件，回原文找同义改写。原文中出现的数字也可能属于其他对象。',
        example: 'Adults pay $8. Students pay half price. 问学生票价，找到 half price，用 8 除以 2 得到 4 美元。',
        initial: q('The lab opens at 8 on weekdays and at 10 on Saturdays. It is closed on Sundays. When does it open on Saturday?',
          ['At 8.', 'At 9.', 'At 10.', 'It is closed.'], 2, '题干限定 Saturday，原文 at 10 on Saturdays 正好对应。'),
        delayed: q('New members get two free lessons. Returning members get one. How many free lessons can a returning member take?',
          ['One.', 'Two.', 'Three.', 'None.'], 0, '题目问老会员，证据是 Returning members get one.'),
        test: q('A ticket costs $12 online and $15 at the gate. How much can a visitor save by booking online?',
          ['$12', '$15', '$27', '$3'], 3, '问题问节省多少钱，现场价格减去线上价格是 15 − 12 = 3。'),
      },
      {
        id: 'mixed', title: '短文混合训练', kind: '综合', goal: '结合转折与证据，选择准确的中文概括。',
        initial: q('Nina usually drives to work. This week, however, she is cycling because her car is being repaired. 哪项符合原文？',
          ['她本周因修车改骑自行车。', '她每天都骑车上班。', '她本周刚买了一辆车。', '她因为下雨改为开车。'], 0, 'however 提示变化，because 后解释原因。注意 this week 只限定本周。'),
        delayed: q('Leo planned to study at home, but his neighbors were noisy. He went to the library instead. 哪项符合原文？',
          ['他一直计划去图书馆。', '他没有学习计划。', '他回家是因为图书馆太吵。', '他因邻居吵闹改去了图书馆。'], 3, 'but 提示计划改变，instead 表示最后选择了图书馆。'),
        test: q('The park normally closes at six. During the festival it stays open until eight, except on Monday, when it closes at six. 节日期间哪项正确？',
          ['周一八点闭园。', '周一六点闭园。', '每天都六点闭园。', '周一全天闭园。'], 1, 'except on Monday 引出例外，周一仍在六点闭园。'),
      },
    ],
  },
}
