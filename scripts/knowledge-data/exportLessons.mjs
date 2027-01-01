// 导出数学 14 门课、72 条公式、练习条目的结构化清单（只读），供 buildLedgers.py 使用。
// 用法：node --experimental-strip-types scripts/knowledge-data/exportLessons.mjs > tmp/kb-lessons.json
import { LESSON_UNITS, MATH_MODULE_INFO } from '../../src/data/lessonUnits.ts'
import { MATH_FORMULAS } from '../../src/data/mathFormulas.ts'

const math = LESSON_UNITS.filter((unit) => unit.subject === 'math')
const lessons = math.map((unit) => ({
  id: unit.id,
  moduleCode: unit.moduleCode,
  title: unit.title,
  subtitle: unit.subtitle,
  objective: unit.objective,
  estimatedMinutes: unit.estimatedMinutes,
  prerequisites: unit.prerequisites,
  scenes: unit.scenes.map((scene) => ({
    id: scene.id,
    title: scene.title,
    chart: scene.visual.data?.chart ?? null,
    formula: scene.visual.data?.formula ?? null,
  })),
  independentIds: unit.independent.map((question) => question.id),
  reviewIds: unit.review.map((question) => question.id),
  formulas: MATH_FORMULAS.filter((formula) => formula.lessonId === unit.id).map((formula) => ({
    id: formula.id,
    title: formula.title,
    topic: formula.topic,
    expression: formula.expression,
  })),
}))
const others = LESSON_UNITS.filter((unit) => unit.subject !== 'math')
  .map((unit) => ({ id: unit.id, subject: unit.subject, title: unit.title, scenes: unit.scenes.length }))

console.log(JSON.stringify({ moduleInfo: MATH_MODULE_INFO, lessons, other: others }, null, 1))
