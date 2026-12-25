import type { PracticeType, Question } from '../db/types'

const PAPER_URL = '/papers/english/paper/2025.pdf'
const ANSWER_URL = '/papers/english/answer/2025.pdf'

const verified = (
  no: number | string,
  practiceType: PracticeType,
  input: Omit<Question, 'id' | 'subject' | 'source' | 'sourceYear' | 'sourceQuestionNo' | 'sourcePaperUrl' | 'sourceAnswerUrl' | 'practiceType' | 'sourceLabel'>,
): Question => ({
  ...input,
  id: `hist-en-2025-q${String(no).padStart(2, '0')}`,
  subject: 'english',
  source: 'historical',
  sourceLabel: '2025 浙江专升本英语真题',
  sourceYear: 2025,
  sourceQuestionNo: String(no),
  sourcePaperUrl: PAPER_URL,
  sourceAnswerUrl: ANSWER_URL,
  practiceType,
  tag: '2025 真题·原卷核验',
})

const matchingPassage = `Staying connected while traveling is easier than ever. Here’s a guide to the best ways to stay online and in touch no matter where your adventures take you.

21. _____ Your best friend, a local SIM card, is easy, affordable, and widely available in most countries. Local SIMs are great if you’re travelling in a single country or region for an extended period.

22. _____ For those who don’t want to deal with switching SIM cards, international roaming plans can save you the trouble. Many carriers offer plans specifically designed for travelers.

23. _____ Imagine having a personal, pocket-sized Wi-Fi router wherever you go. That’s exactly what a portable Wi-Fi hotspot provides.

24. _____ Not staying in one country? An international SIM card could be your perfect travel companion. Unlike local SIMs, these cards work across multiple countries.

25. _____ Nowadays, free Wi-Fi is everywhere. It’s convenient, but public Wi-Fi can also be a hotspot for hackers. Always use a VPN to protect yourself.`

const matchingOptions = [
  'Try messaging apps.',
  'Buy a local SIM card.',
  'Download maps in advance.',
  'Use public Wi-Fi with caution.',
  'Purchase an international SIM card.',
  'Make use of a portable Wi-Fi hotspot.',
  'Choose an international roaming plan.',
]

const matchingAnswers = ['B', 'G', 'F', 'E', 'D']

const matchingQuestions = matchingAnswers.map((answer, index) => {
  const no = 21 + index
  return verified(no, 'english-reading-match', {
    type: 'single',
    question: `为第 ${no} 空选择最合适的段落主题句。`,
    options: matchingOptions,
    answer,
    passage: matchingPassage,
    groupId: 'hist-en-2025-match-21-25',
    section: '篇章七选五',
    points: 2,
    estimatedMinutes: 1.5,
    difficulty: 'medium',
    analysis: `第 ${no} 空要与其后整段的中心内容对应。答案 ${answer} 来自配套参考答案。`,
  })
})

const bankedPassage = `Whether it’s working hard at your favorite subject or baking a cake for your friends, putting effort into something that makes you happy is an achievement. It’s a good feeling you can get from all 26._____ of your life. You might not always notice your 27._____ successes. Success can be something that no one else sees but you feel, such as making it through a 28._____ day or speaking up in class.

Recognizing small successes 29._____ you feel you can achieve bigger things. Studies show that when you celebrate your 30._____, the reward center of your brain lights up. This makes you feel motivated and helps you to 31._____ challenges in the future.

If you have 32._____ such as learning a musical instrument, make a sticker chart to show how 33._____ you practice. When the chart is full, 34._____ yourself with “victory” treats, such as a bike ride, playing games or a 35._____ bath.`

const bankedOptions = [
  'confident', 'reward', 'makes', 'often', 'goal',
  'achievements', 'habit', 'areas', 'usually', 'relaxing',
  'overcome', 'difficult', 'save', 'small', 'takes',
]

const bankedAnswers = ['H', 'N', 'L', 'C', 'F', 'K', 'E', 'D', 'B', 'J']

const bankedQuestions = bankedAnswers.map((answer, index) => {
  const no = 26 + index
  return verified(no, 'english-banked-cloze', {
    type: 'single',
    question: `从词库中选择填入第 ${no} 空的最佳单词。每个单词限用一次。`,
    options: bankedOptions,
    answer,
    passage: bankedPassage,
    groupId: 'hist-en-2025-banked-26-35',
    section: '篇章词汇理解·选词填空',
    points: 1,
    estimatedMinutes: 1,
    difficulty: index < 4 ? 'basic' : 'medium',
    analysis: `答案 ${answer}（${bankedOptions[answer.charCodeAt(0) - 65]}）。先判断空格所需词性，再结合固定搭配和上下文语义。`,
  })
})

const clozePassage = `Fog is cloud that forms near the Earth’s surface. Given that you cannot even grab it, the 36._____ of collecting fog might seem far-fetched. 37._____, it’s already happening in parts of the world. Researchers have 38._____ that collecting fog on a large scale could be a(n) 39._____ way of supplying water to places 40._____ really need it.

To find out more 41._____ the possibility of fog collecting, researchers 42._____ out a study in Alto Hospicio, a city in Chile. There’s very 43._____ rainfall there, and not many people have easy 44._____ to water. Most residents depend 45._____ trucks to deliver it. However, fog forms 46._____ in the mountains around Alto Hospicio — and the researchers thought they could use 47._____.

For the study, they 48._____ the amount of fog they collected. They then combined the data with other 49._____, including weather forecasts, to work 50._____ how much fog Alto Hospicio would need to 51._____ its water demands.

The researchers say that, 52._____ fog collecting to work well, there needs to 53._____ a way of storing and distributing large amounts of water. They hope their work will inspire 54._____ people to explore fog collecting 55._____ a way of supplying water.`

const clozeRows: Array<[string[], string, string]> = [
  [['idea', 'theory', 'meaning', 'definition'], 'A', 'the idea of 表示“……的想法”'],
  [['Besides', 'However', 'Therefore', 'Moreover'], 'B', '前后构成转折关系'],
  [['replied', 'promised', 'suggested', 'complained'], 'C', '研究人员提出一种可能方案'],
  [['old', 'poor', 'harmful', 'effective'], 'D', '有效的供水方式'],
  [['how', 'that', 'what', 'where'], 'B', '定语从句缺主语'],
  [['along', 'about', 'above', 'across'], 'B', 'find out more about 是固定搭配'],
  [['took', 'drew', 'carried', 'pointed'], 'C', 'carry out a study 是固定搭配'],
  [['much', 'many', 'small', 'little'], 'D', 'little 修饰不可数名词 rainfall'],
  [['way', 'exit', 'visit', 'access'], 'D', 'have access to 是固定搭配'],
  [['to', 'in', 'on', 'of'], 'C', 'depend on 是固定搭配'],
  [['hardly', 'regularly', 'absolutely', 'occasionally'], 'B', '经常形成的雾才具有收集价值'],
  [['it', 'them', 'itself', 'themselves'], 'A', 'it 指代不可数名词 fog'],
  [['proved', 'reviewed', 'measured', 'indicated'], 'C', '研究中测量收集量'],
  [['interest', 'incidents', 'instructions', 'information'], 'D', '天气预报属于 information'],
  [['up', 'off', 'out', 'down'], 'C', 'work out 表示计算出'],
  [['make', 'meet', 'reach', 'handle'], 'B', 'meet demands 表示满足需求'],
  [['for', 'from', 'after', 'among'], 'A', 'for + 名词 + to do 表示目的/条件'],
  [['be', 'get', 'see', 'have'], 'A', 'there needs to be 是存在句'],
  [['else', 'other', 'others', 'another'], 'B', 'other 修饰复数名词 people'],
  [['as', 'by', 'like', 'against'], 'A', 'explore A as B 表示把 A 作为 B'],
]

const clozeQuestions = clozeRows.map(([options, answer, reason], index) => {
  const no = 36 + index
  return verified(no, 'english-cloze', {
    type: 'single',
    question: `选择填入第 ${no} 空的最佳选项。`,
    options,
    answer,
    passage: clozePassage,
    groupId: 'hist-en-2025-cloze-36-55',
    section: '完形填空',
    points: 1,
    estimatedMinutes: 1,
    difficulty: 'medium',
    analysis: `${reason}，故选 ${answer}。`,
  })
})

const shortAnswerPassage = `Research reveals that showing you’re happy can enhance both physical and mental health.

Smiling is a stress reliever. A University of Kansas study found that participants who were asked to smile during stressful tasks had lower heart rates during stress recovery.

Other research has shown that blood pressure doesn’t rise when people are exposed to humor. Smiling also boosts immunity because a smile releases certain hormones in the brain. A 2022 study found people’s happiness rating was higher when they smiled.

If you practice enough, smiling will become second nature. Give yourself cues to remind you to smile, or think of something pleasurable, such as a favorite person, place or memory.`

const shortAnswerRows: Array<[string, string]> = [
  ['What were the participants required to do in the University of Kansas study?', 'Smile during stressful tasks.'],
  ['One research has suggested that blood pressure doesn’t rise when people _____.', 'are exposed to humor'],
  ['Why can a smile improve immune function?', 'Because it releases certain hormones.'],
  ['What was the finding of the 2022 study?', "People's happiness rating was higher when smiling."],
  ['How can you make smiling your second nature?', 'Give cues or think of pleasurable things.'],
]

const shortAnswerQuestions = shortAnswerRows.map(([question, answer], index) => {
  const no = 56 + index
  return verified(no, 'english-short-answer', {
    type: 'blank',
    question: `${question}\n（不超过 10 个单词）`,
    answer,
    passage: shortAnswerPassage,
    groupId: 'hist-en-2025-short-56-60',
    section: '篇章问答',
    points: 2,
    estimatedMinutes: 2,
    difficulty: 'medium',
    analysis: `参考答案：${answer} 评分时重点核对信息点与词数，不要求机械逐字一致。`,
  })
})

const cnEnRows: Array<[string, string]> = [
  ['Art is great because it _____（让你认识自己）.', 'makes you know yourself'],
  ['A wetland is an area where the land _____（大多数时候被水覆盖）.', 'is covered by water most of the time'],
  ['_____（帮助他人）benefits the one who helps.', 'Helping others'],
  ['There can be lots of new things that _____（发生在你的生活中）.', 'happen in your life'],
  ['Dogs are _____（不仅可爱）but also very smart.', 'not only cute'],
]

const cnEnQuestions = cnEnRows.map(([question, answer], index) => {
  const no = 61 + index
  return verified(no, 'english-cn-en', {
    type: 'blank',
    question,
    answer,
    section: '汉译英',
    points: 3,
    estimatedMinutes: 2,
    difficulty: 'medium',
    analysis: `参考答案：${answer}。自评时同时核对语义、语法形式和拼写。`,
  })
})

const enCnRows: Array<[string, string]> = [
  ['They could not make public speeches.', '她们不能发表公开演讲。'],
  ['Most women were full-time mothers and wives.', '大多数女性是全职妈妈和全职太太。'],
  ['They worked to improve the lives of the poor.', '她们努力改善穷人的生活。'],
  ['They pursued professions in fields that interested them.', '她们在自己感兴趣的领域追求职业发展。'],
  ['Women are the leaders of major companies and organizations.', '女性是大公司和重要组织的领导者。'],
]

const enCnQuestions = enCnRows.map(([question, answer], index) => {
  const no = 66 + index
  return verified(no, 'english-en-cn', {
    type: 'blank',
    question: `将下列句子译成中文：\n${question}`,
    answer,
    section: '英译汉',
    points: 3,
    estimatedMinutes: 2,
    difficulty: 'medium',
    analysis: `参考译文：${answer} 自评时优先检查关键信息是否完整、中文是否通顺。`,
  })
})

const writingQuestion = verified('writing', 'english-writing', {
  type: 'blank',
  question: `My View on the Fairness of Timed Tests\n\n请在 30 分钟内写一篇约 120 词的作文：\n1. 有人认为限时考试公平，所有学生面对同等挑战与压力；\n2. 有人认为限时考试不够公平，部分学生无法发挥正常水平；\n3. 阐述你的观点与理由。`,
  answer: '观点明确；结构完整；理由充分；约 120 词；语言准确且连贯。',
  section: '写作',
  points: 30,
  estimatedMinutes: 30,
  difficulty: 'hard',
  analysis: '建议采用“引入争议—概述双方—明确立场—给出两点理由—总结”的五段结构。先保证论点和衔接，再检查时态、主谓一致与拼写。',
})

export const english2025ExtendedQuestions: Question[] = [
  ...matchingQuestions,
  ...bankedQuestions,
  ...clozeQuestions,
  ...shortAnswerQuestions,
  ...cnEnQuestions,
  ...enCnQuestions,
  writingQuestion,
]
