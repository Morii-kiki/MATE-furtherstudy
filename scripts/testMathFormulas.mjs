import assert from 'node:assert/strict'
import test from 'node:test'
import { MATH_FORMULAS, MATH_FORMULA_MODULES, moduleLabel } from '../src/data/mathFormulas.ts'
import { FORMULA_ANALYSES } from '../src/data/mathFormulaAnalysis.ts'
import { LESSON_UNITS } from '../src/data/lessonUnits.ts'
import { mathTopics } from '../src/utils/practiceTopics.ts'

test('formula handbook covers every Zhejiang专升本 math syllabus module', () => {
  assert.equal(MATH_FORMULA_MODULES.length, 10)
  assert.equal(new Set(MATH_FORMULAS.map((item) => item.id)).size, MATH_FORMULAS.length)
  assert.ok(MATH_FORMULAS.length >= 60, '公式数量应覆盖完整考纲')
  const lessons = new Set(LESSON_UNITS.map((unit) => unit.id))
  for (const item of MATH_FORMULAS) {
    assert.ok(item.title.trim().length > 1)
    assert.ok(item.expression.trim().length > 3, `公式表达式为空：${item.id}`)
    assert.ok(MATH_FORMULA_MODULES.some((module) => module.code === item.moduleCode), `未知模块：${item.id}`)
    assert.ok(moduleLabel(item.moduleCode) !== item.moduleCode)
    assert.ok(item.lessonId && lessons.has(item.lessonId), `课程链接无效：${item.id}`)
    assert.ok(item.topic && mathTopics[item.topic], `练习专题链接无效：${item.id}`)
  }
  for (const module of MATH_FORMULA_MODULES) {
    assert.ok(MATH_FORMULAS.filter((item) => item.moduleCode === module.code).length >= 5, `${module.code} 公式过少`)
  }
})

test('core exam formulas are present with their key expressions', () => {
  const find = (title) => MATH_FORMULAS.find((item) => item.title === title)
  assert.ok(find('两个重要极限')?.expression.includes('sin x / x'))
  assert.ok(find('两个重要极限')?.expression.includes('e'))
  assert.ok(find('常用等价无穷小（x → 0）')?.expression.includes('1 − cos x ~ x² / 2'))
  assert.ok(find('洛必达法则')?.expression.includes('0/0'))
  assert.ok(find('牛顿-莱布尼茨公式')?.expression.includes('F(b) − F(a)'))
  assert.ok(find('变限积分求导')?.expression.includes('φ′(x)'))
  assert.ok(find('一阶线性微分方程')?.expression.includes('e^(−∫P dx)'))
  assert.ok(find('二阶常系数齐次线性方程')?.expression.includes('C₁cos βx'))
  assert.ok(find('平面方程')?.expression.includes('Ax + By + Cz + D = 0'))
  assert.ok(find('向量积（叉积）')?.expression.includes('x₁y₂ − y₁x₂'))
  assert.ok(find('泰勒公式与常用展开')?.expression.includes('sin x'))
})

test('every formula has a complete worked analysis', () => {
  assert.equal(Object.keys(FORMULA_ANALYSES).length, MATH_FORMULAS.length)
  const fields = ['symbols', 'reasoning', 'steps', 'example']
  for (const item of MATH_FORMULAS) {
    assert.ok(item.analysis, `缺少公式解析：${item.id}`)
    for (const field of fields) {
      assert.ok(typeof item.analysis[field] === 'string' && item.analysis[field].trim().length >= 12,
        `公式解析字段不完整：${item.id}.${field}`)
    }
  }
  const workedExamples = MATH_FORMULAS.filter((item) => /[=⇔→]/.test(item.analysis.example))
  assert.ok(workedExamples.length >= MATH_FORMULAS.length - 2, '例题应包含演算或等价变形过程')
  const extraKeys = Object.keys(FORMULA_ANALYSES).filter((title) => !MATH_FORMULAS.some((item) => item.title === title))
  assert.deepEqual(extraKeys, [], '存在与公式表不对应的解析条目')
  const lhopital = MATH_FORMULAS.find((item) => item.title === '洛必达法则')
  assert.match(lhopital.analysis.reasoning, /柯西中值定理/)
  assert.match(lhopital.analysis.example, /eˣ/)
  const ode = MATH_FORMULAS.find((item) => item.title === '一阶线性微分方程')
  assert.match(ode.analysis.reasoning, /积分因子/)
})
