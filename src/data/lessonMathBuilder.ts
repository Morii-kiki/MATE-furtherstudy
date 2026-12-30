import type { LessonChartKind, LessonQuestion, LessonUnit, LessonVisualData } from './lessonUnits.ts'

export type QuestionDraft = Omit<LessonQuestion, 'id'>

export const q = (
  prompt: string,
  options: string[],
  answer: string,
  explanation: string,
  misconception: string,
): QuestionDraft => ({ prompt, options, answer, explanation, misconception })

export interface MathSceneDraft {
  title: string
  narration: string
  lines: string[]
  checkpoint?: QuestionDraft
}

export interface MathLessonDraft {
  id: string
  title: string
  subtitle: string
  objective: string
  estimatedMinutes: number
  prerequisites: string[]
  formula: string
  caption: string
  chart: LessonChartKind
  terms: NonNullable<LessonVisualData['terms']>
  scenes: MathSceneDraft[]
  independent: QuestionDraft[]
  review: QuestionDraft[]
}

/** 用统一结构生产一节高数课：四段场景 + 课中检查 + 两轮独立题 + 十二道延时复测题。 */
export function buildMathLesson(draft: MathLessonDraft): LessonUnit {
  const scenes = draft.scenes.map((scene, index): LessonUnit['scenes'][number] => ({
    id: `${draft.id}-scene-${index}`,
    title: scene.title,
    narration: scene.narration,
    visual: {
      kind: 'math-step',
      step: index,
      data: {
        formula: draft.formula,
        caption: draft.caption,
        chart: draft.chart,
        terms: draft.terms,
        lines: scene.lines,
      },
    },
    ...(scene.checkpoint
      ? { checkpoint: { ...scene.checkpoint, id: `${draft.id}-check-${index}` } }
      : {}),
  }))
  return {
    id: draft.id,
    subject: 'math',
    moduleCode: draft.subtitle.match(/^M\d/)?.[0],
    title: draft.title,
    subtitle: draft.subtitle,
    objective: draft.objective,
    estimatedMinutes: draft.estimatedMinutes,
    prerequisites: draft.prerequisites,
    scenes,
    independent: draft.independent.map((item, index) => ({ ...item, id: `${draft.id}-independent-${index + 1}` })),
    review: draft.review.map((item, index) => ({ ...item, id: `${draft.id}-review-${index + 1}` })),
  }
}
