import { useId } from 'react'
import type { WrongQuestion, WrongReview, WrongReviewRating } from '../db/types'
import examData from '../data/chinese/historicalExamQuestions.json'
import subjectiveData from '../data/chinese/subjectiveQuestions.json'
import { getMasteryScore, isStableQuestion, wrongOriginOf } from '../utils/wrongbook'
import { format, startOfDay, subDays } from 'date-fns'

export const ZH_TYPES = ['阅读分析', '选择题', '填空题', '名句默写', '应用文', '作文'] as const
export const ZH_PENDING = '待 AI 判分' as const
export type ZhType = typeof ZH_TYPES[number] | typeof ZH_PENDING
export const ALL_ZH_MODULES: readonly ZhType[] = [...ZH_TYPES, ZH_PENDING]
/** 主观题模块在 AI 判分前只占位，不计入客观正确率与掌握度平均。 */
export const ZH_SUBJECTIVE_TYPES: readonly ZhType[] = ['应用文', '作文', ZH_PENDING]
export const isZhPendingModule = (type: string) => (ZH_SUBJECTIVE_TYPES as readonly string[]).includes(type)
/** 阅读分析里的客观选择题可判分，主观阅读题与写作题才占位待 AI 判分。 */
export const isZhPendingQuestion = (question: WrongQuestion): boolean => {
  const type = zhQuestionTypeOf(question)
  if (type === ZH_PENDING || type === '应用文' || type === '作文') return true
  if (type !== '阅读分析') return false
  const objective = (question.questionType === 'single' || question.questionType === 'judge')
    && !!question.options?.length && /^[A-Z]$/.test((question.answer || '').trim())
  return !objective
}

/** 语文青蓝系（主色 #245476 一带），浅色底不发黄、不偏绿。 */
export const ZH_TYPE_STYLE: Record<ZhType, { tone: string; soft: string; ink: string; glyph: string }> = {
  阅读分析: { tone: '#245476', soft: '#eaf1f6', ink: '#1c425a', glyph: '阅' },
  选择题: { tone: '#2f6486', soft: '#eaf3f8', ink: '#235070', glyph: '选' },
  填空题: { tone: '#3d7796', soft: '#eef5f9', ink: '#2c5d7a', glyph: '填' },
  名句默写: { tone: '#4c87a4', soft: '#f0f6f9', ink: '#376a86', glyph: '默' },
  应用文: { tone: '#5c93ab', soft: '#f2f7fa', ink: '#42748d', glyph: '用' },
  作文: { tone: '#6f9fb4', soft: '#f4f8fa', ink: '#517c93', glyph: '作' },
  [ZH_PENDING]: { tone: '#8da9b8', soft: '#f4f7f9', ink: '#607d8e', glyph: '待' },
}

const historyIndex = new Map<string, { type: string; subType?: string }>()
for (const paper of (examData as unknown as { papers: { year: number; questions: { number: number; type: string; subType?: string }[] }[] }).papers) {
  for (const q of paper.questions) historyIndex.set(`${paper.year}-${q.number}`, { type: q.type, subType: q.subType })
}
for (const [year, list] of Object.entries(subjectiveData as unknown as Record<string, { number: number; type: string; subType?: string }[]>)) {
  for (const q of list) historyIndex.set(`${year}-${q.number}`, { type: q.type, subType: q.subType })
}

/**
 * 浙江专升本大学语文各年份「名句默写」题号区间，依据 src/data/chinese/historicalExamQuestions.json 逐卷核对。
 * 同卷中的其余填空题为文学常识 / 语言运用，用题号区间区分，避免真题填空全部落进「填空题」。
 */
const ZH_DICTATION_RANGES: Record<number, [number, number][]> = {
  2025: [[21, 25]],
  2024: [[21, 25]],
  2023: [[21, 25]],
  2022: [[21, 26]],
  2021: [[21, 28]],
  2020: [[21, 26], [28, 29]],
  2019: [[21, 25]],
  2018: [[21, 25]],
  2017: [[21, 29]],
  2016: [[21, 30]],
  2015: [[21, 25]],
  2014: [[25, 29]],
  2013: [[21, 29]],
  2012: [[21, 25]],
}
const isZhDictationNo = (year: number, no: number) =>
  (ZH_DICTATION_RANGES[year] || []).some(([start, end]) => no >= start && no <= end)

/**
 * 语文题型归类：先用真题年份 + 题号查试卷题型与名句默写区间，再按题目标签/题干判断，
 * 仍无法判断则归「待 AI 判分」，不硬塞进某一类。
 */
export function zhQuestionTypeOf(question: WrongQuestion): ZhType {
  if (question.sourceYear && question.sourceQuestionNo) {
    const no = Number(String(question.sourceQuestionNo).match(/\d+/)?.[0] || 0)
    if (isZhDictationNo(question.sourceYear, no)) return '名句默写'
    const meta = historyIndex.get(`${question.sourceYear}-${no}`)
    if (meta) {
      if (meta.type === 'single' || meta.type === 'judge') return '选择题'
      if (meta.type === 'blank') {
        if (/名句默写|默写/.test(question.tag || '') || /默写|补写|补出|空缺部分/.test(question.question)) return '名句默写'
        return '填空题'
      }
      if (meta.subType === 'essay') return '作文'
      if (meta.subType === 'practical') return '应用文'
      if (meta.subType === 'reading') return '阅读分析'
    }
  }
  // 结构化客观题型优先于标签，避免带「阅读」标签的单选题被误归主观阅读分析。
  if (question.questionType === 'single' || question.questionType === 'judge') return '选择题'
  // 主观类标签优先于 blank 兜底，避免带「阅读 / 应用文 / 作文 / 默写」标签的随机题落进「填空题」。
  const tag = question.tag || ''
  if (/名句默写|默写/.test(tag)) return '名句默写'
  if (/应用文/.test(tag)) return '应用文'
  if (/作文|文学写作/.test(tag)) return '作文'
  if (/阅读|鉴赏|文言文|现代文|材料分析|公文与语言改错/.test(tag)) return '阅读分析'
  // 填空题同样先于题干兜底判断，避免带「文言文/阅读」标签但无明确标签的翻译题被归进阅读分析
  if (question.questionType === 'blank') {
    if (/补写出?|默写|空缺部分/.test(question.question)) return '名句默写'
    return '填空题'
  }
  if (/填空/.test(tag)) return '填空题'
  if (/补写出?|默写|空缺部分/.test(question.question)) return '名句默写'
  if (/写一篇|不少于\s*\d+\s*字|自拟标题/.test(question.question)) return '作文'
  if (/拟写一则|通知|请示|倡议书|策划书/.test(question.question)) return '应用文'
  return ZH_PENDING
}

export const RATING_LABEL: Record<WrongReviewRating, string> = {
  again: '没想起来', hard: '有点模糊', good: '基本掌握', easy: '很熟练',
}

export type ZhCategory = {
  type: ZhType
  questions: WrongQuestion[]
  scorable: WrongQuestion[]
  examCount: number
  randomCount: number
  /** 主观题判分前或空类为 null，不计入掌握度平均。 */
  mastery: number | null
  weakCount: number
  dueCount: number
  overdueCount: number
  wrongTotal: number
  lapseTotal: number
  pending: boolean
}

export function zhCategoriesOf(questions: WrongQuestion[], now: number, day = 24 * 3600 * 1000): ZhCategory[] {
  const map = new Map<ZhType, WrongQuestion[]>()
  for (const q of questions) {
    const type = zhQuestionTypeOf(q)
    const list = map.get(type) || []
    list.push(q)
    map.set(type, list)
  }
  const types: readonly ZhType[] = map.has(ZH_PENDING) ? ALL_ZH_MODULES : ZH_TYPES
  return types.map(type => {
    const list = map.get(type) || []
    const scorable = list.filter(q => !isZhPendingQuestion(q))
    const pending = list.length > 0 && scorable.length === 0
    const mastery = pending || !scorable.length
      ? null
      : Math.round(scorable.reduce((sum, q) => sum + getMasteryScore(q), 0) / scorable.length)
    return {
      type, questions: list, scorable,
      examCount: list.filter(q => wrongOriginOf(q) === 'exam').length,
      randomCount: list.filter(q => wrongOriginOf(q) !== 'exam').length,
      mastery,
      weakCount: scorable.filter(q => getMasteryScore(q) < 55).length,
      dueCount: list.filter(q => q.nextReviewAt <= now).length,
      overdueCount: list.filter(q => q.nextReviewAt < now - day).length,
      wrongTotal: list.reduce((sum, q) => sum + q.wrongCount, 0),
      lapseTotal: list.reduce((sum, q) => sum + (q.lapseCount ?? 0), 0),
      pending,
    }
  })
}

/** 语文可评分题（排除主观题与待 AI 判分），用于客观正确率与掌握度平均。 */
export const zhScorableQuestions = (questions: WrongQuestion[]) =>
  questions.filter(q => !isZhPendingQuestion(q))

export const zhAverageMastery = (questions: WrongQuestion[]): number | null => {
  const scorable = zhScorableQuestions(questions)
  return scorable.length ? Math.round(scorable.reduce((sum, q) => sum + getMasteryScore(q), 0) / scorable.length) : null
}

/** 语文近 7 天趋势（语文统计层）：「核对正确」除选择题选项核对外，也计入自评「基本掌握 / 很熟练」，
 *  避免语文填空 / 主观题（evidence='self'）恒为 0。不改共用 evidence 类型与复习判分逻辑。 */
export function zhDaySeries(reviews: WrongReview[], now: number): { label: string; total: number; recovered: number }[] {
  const DAY = 24 * 3600 * 1000
  const today = startOfDay(new Date(now))
  return Array.from({ length: 7 }, (_, index) => {
    const start = startOfDay(subDays(today, 6 - index)).getTime()
    const end = start + DAY
    const dayReviews = reviews.filter(r => r.reviewedAt >= start && r.reviewedAt < end)
    const recovered = dayReviews.filter(r =>
      (r.evidence === 'choice' && r.responseMatched)
      || (r.evidence === 'self' && (r.rating === 'good' || r.rating === 'easy')),
    ).length
    return { label: format(new Date(start), 'MM/dd'), total: dayReviews.length, recovered }
  })
}

/** 双折线 SVG 图（复习量 + 核对正确），带面积渐变，无任何柱状条。 */
export function ZhDualLineChart({ series, height = 130 }: {
  series: { label: string; total: number; recovered: number }[]
  height?: number
}) {
  const width = 640
  const pad = { top: 14, right: 16, bottom: 26, left: 28 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const max = Math.max(1, ...series.map(d => Math.max(d.total, d.recovered)))
  const x = (i: number) => pad.left + (series.length <= 1 ? innerW / 2 : (i * innerW) / (series.length - 1))
  const y = (v: number) => pad.top + innerH - (v / max) * innerH
  const line = (key: 'total' | 'recovered') => series.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(' ')
  const area = (key: 'total' | 'recovered') => `${line(key)} L${x(series.length - 1).toFixed(1)},${(pad.top + innerH).toFixed(1)} L${x(0).toFixed(1)},${(pad.top + innerH).toFixed(1)} Z`
  const rawUid = useId()
  const uid = `zh-line-${rawUid.replace(/:/g, '')}`
  const grid = [0, 0.5, 1].filter(ratio => max >= 3 || ratio !== 0.5).map(ratio => {
    const gy = pad.top + innerH * (1 - ratio)
    return <g key={ratio}>
      <line x1={pad.left} x2={width - pad.right} y1={gy} y2={gy} stroke="#e3edf2" strokeWidth="1" />
      <text x={pad.left - 6} y={gy + 3} textAnchor="end" fontSize="9" fill="#8fa7b4">{Math.round(max * ratio)}</text>
    </g>
  })
  return <div className="w-full">
    <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] text-[#5d7c8e]">
      <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 rounded-full bg-[#245476]" />复习量</span>
      <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 rounded-full bg-[#6ba9c4]" />核对/自评正确</span>
    </div>
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="近 7 天复习量与核对正确双折线趋势" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id={`${uid}-total`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#245476" stopOpacity="0.22" /><stop offset="100%" stopColor="#245476" stopOpacity="0" /></linearGradient>
        <linearGradient id={`${uid}-correct`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6ba9c4" stopOpacity="0.26" /><stop offset="100%" stopColor="#6ba9c4" stopOpacity="0" /></linearGradient>
      </defs>
      {grid}
      <path d={area('total')} fill={`url(#${uid}-total)`} />
      <path d={area('recovered')} fill={`url(#${uid}-correct)`} />
      <path d={line('total')} fill="none" stroke="#245476" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
      <path d={line('recovered')} fill="none" stroke="#6ba9c4" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      {series.map((d, i) => <g key={d.label}>
        <circle cx={x(i)} cy={y(d.total)} r="3.2" fill="#245476" stroke="#fff" strokeWidth="1.4"><title>{`${d.label} 复习 ${d.total} 次`}</title></circle>
        <circle cx={x(i)} cy={y(d.recovered)} r="3" fill="#6ba9c4" stroke="#fff" strokeWidth="1.4"><title>{`${d.label} 核对/自评正确 ${d.recovered} 次`}</title></circle>
        <text x={x(i)} y={height - 6} textAnchor="middle" fontSize="10" fill="#7b95a4">{d.label}</text>
      </g>)}
    </svg>
  </div>
}

/** 最近复习记录时间线（默认 3 条）。 */
export function ZhReviewHistory({ reviews, questionId, limit = 3 }: {
  reviews: { id?: number; wrongQuestionId: number; reviewedAt: number; rating: WrongReviewRating; masteryBefore: number; masteryAfter: number }[]
  questionId?: number
  limit?: number
}) {
  const mine = questionId === undefined ? [] : reviews.filter(item => item.wrongQuestionId === questionId).slice(0, limit)
  if (!mine.length) return <p className="text-xs text-slate-400">暂无复习记录</p>
  return <ol className="relative ml-1.5 space-y-2 border-l border-[#d6e5ec] pl-4">
    {mine.map((item, index) => <li key={item.id ?? index} className="relative flex flex-wrap items-center justify-between gap-2 text-xs">
      <i className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full border border-white bg-[#245476]" />
      <span className="text-slate-400">{format(new Date(item.reviewedAt), 'MM/dd HH:mm')}</span>
      <span className="font-medium text-slate-700">{RATING_LABEL[item.rating]}</span>
      <span className="tabular-nums font-semibold text-[#245476]">{item.masteryBefore}% → {item.masteryAfter}%</span>
    </li>)}
  </ol>
}

/** 同一道错题多次做错时的逐次记录：错题只保留一条，这里区分每次错答与时间。 */
export function ZhWrongHistory({ question }: { question: WrongQuestion }) {
  const raw = question.wrongHistory ?? []
  const items: { answer?: string; wrongAt?: number; legacyCount?: number }[] = raw.length
    ? raw
    : question.lastWrongAnswer || question.wrongCount > 0
      ? [{ answer: question.lastWrongAnswer || '', legacyCount: question.wrongCount || 1 }]
      : []
  if (!items.length) return <p className="text-xs text-slate-400">暂无做错记录</p>
  // 老记录只有累计次数时先占“较早”，后续新记录接着它的次数往下编号
  let passed = 0
  const numbered = items.map((item) => {
    if (item.legacyCount) {
      passed += item.legacyCount
      return { ...item, label: `较早 · 做错 ${item.legacyCount} 次` }
    }
    passed += 1
    return { ...item, label: `第 ${passed} 次做错` }
  })
  return <ol className="relative ml-1.5 max-h-44 space-y-2.5 overflow-y-auto border-l border-[#d6e5ec] pl-4 pr-1">
    {numbered.map((item, index) => <li key={`${item.wrongAt ?? 'legacy'}-${index}`} className="relative">
      <i className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full border border-white bg-[#b44e63]" />
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <span className="text-xs font-semibold text-[#245476]">{item.label}</span>
        <span className="text-[11px] tabular-nums text-slate-400">{item.wrongAt ? format(new Date(item.wrongAt), 'MM/dd HH:mm') : '时间未记录'}</span>
      </div>
      <p className="mt-0.5 break-words text-xs leading-5 text-[#884156]"><span className="text-[#a84f66]">错答：</span>{item.answer?.trim() || '未记录作答'}</p>
    </li>)}
  </ol>
}

export { isStableQuestion }
