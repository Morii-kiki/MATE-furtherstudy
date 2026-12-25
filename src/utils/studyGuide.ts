import type { LessonProgress, Subject } from '../db/types'

export const guideLessons = [
  { id: 'math-domain-constraints', node: 'math-prerequisite', subject: 'math', title: '函数定义域', goal: '从根式和分母出发，找出 x 能取哪些值。', minutes: 15 },
  { id: 'english-sentence-core', node: 'english-grammar', subject: 'english', title: '英语句子主干', goal: '先找谁做了什么，再看修饰成分。', minutes: 14 },
  { id: 'math-derivative-meaning', node: 'math-derivative', subject: 'math', title: '导数的意义', goal: '移动一个点，观察割线怎样变成切线。', minutes: 18 },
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
