import assert from 'node:assert/strict'
import test from 'node:test'
import { LESSON_UNITS, getLessonUnit, validateLessonUnits } from '../src/data/lessonUnits.ts'

test('English, Chinese and Zhejiang math lessons have complete and unique structured content', () => {
  assert.deepEqual(LESSON_UNITS.map((unit) => unit.id), [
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
    'english-sentence-core',
    'english-reading-evidence',
    'chinese-classical-words',
    'chinese-classical-syntax',
  ])
  assert.deepEqual(validateLessonUnits(LESSON_UNITS), [])
  const mathUnits = LESSON_UNITS.filter((unit) => unit.subject === 'math')
  assert.equal(mathUnits.length, 14, '高数应覆盖 M0–M9 全部考纲模块')
  assert.deepEqual(new Set(mathUnits.map((unit) => unit.moduleCode)).size, 10)
  for (const unit of LESSON_UNITS) {
    assert.equal(unit.scenes.length, 4)
    assert.ok(unit.independent.length >= 6, `${unit.id} needs two independent rounds of three unseen items`)
    assert.ok(unit.review.length >= 12, `${unit.id} needs at least twelve unseen review items`)
    assert.deepEqual(unit.scenes.map((scene) => scene.visual.step), [0, 1, 2, 3])
    assert.ok(unit.scenes.every((scene) => typeof scene.narration === 'string' && scene.narration.length > 30))
    if (unit.scenes[0].visual.kind === 'math-step') {
      assert.ok(unit.scenes.every((scene) => scene.visual.data?.lines?.length === 4 && scene.visual.data?.formula))
      assert.ok(unit.scenes.filter((scene) => scene.checkpoint).length >= 2)
    }
  }
})

test('lesson lookup returns the intended unit without a fallback', () => {
  assert.equal(getLessonUnit('english-reading-evidence')?.subject, 'english')
  assert.equal(getLessonUnit('math-domain-constraints')?.subject, 'math')
  assert.equal(getLessonUnit('missing-unit'), undefined)
})

test('independent and spaced-review prompts are unseen within each lesson', () => {
  for (const unit of LESSON_UNITS) {
    const checkpointPrompts = unit.scenes.flatMap((scene) => scene.checkpoint ? [scene.checkpoint.prompt] : [])
    const allPrompts = [...checkpointPrompts, ...unit.independent.map((item) => item.prompt), ...unit.review.map((item) => item.prompt)]
    assert.equal(new Set(allPrompts).size, allPrompts.length, unit.id)
    const firstRoundIds = new Set(unit.independent.slice(0, 3).map((item) => item.id))
    assert.ok(unit.independent.slice(3, 6).every((item) => !firstRoundIds.has(item.id)), unit.id)
    const reviewIds = unit.review.map((item) => item.id)
    assert.equal(new Set(reviewIds).size, reviewIds.length, unit.id)
  }
})

test('math answer keys respect boundary and derivative sign traps', () => {
  const byId = new Map(LESSON_UNITS.flatMap((unit) => [
    ...unit.independent,
    ...unit.review,
    ...unit.scenes.flatMap((scene) => scene.checkpoint ? [scene.checkpoint] : []),
  ]).map((question) => [question.id, question]))

  assert.equal(byId.get('math-domain-independent-2')?.answer, '(3,+∞)')
  assert.equal(byId.get('math-domain-review-2')?.answer, '(−∞,2)')
  assert.equal(byId.get('math-domain-review-5')?.answer, '(−∞,5)')
  assert.equal(byId.get('math-domain-independent-4')?.answer, '(−1,+∞)')
  assert.equal(byId.get('math-domain-independent-6')?.answer, '(−3,+∞)')
  assert.equal(byId.get('math-derivative-independent-3')?.answer, '−2')
  assert.equal(byId.get('math-derivative-independent-4')?.answer, '−4')
  assert.equal(byId.get('math-derivative-independent-6')?.answer, '0')
  assert.equal(byId.get('math-derivative-review-4')?.answer, '−4')

  const additionalMathKeys = {
    'math-domain-review-6': '[2,5)∪(5,+∞)',
    'math-domain-review-7': '(−∞,−3)∪(−3,9]',
    'math-domain-review-8': '(−∞,2)',
    'math-domain-review-9': '[1/2,4)∪(4,+∞)',
    'math-domain-review-10': '(−7,+∞)',
    'math-domain-review-11': '(2,+∞)',
    'math-domain-review-12': '(−∞,1)∪(1,5/2]',
    'math-derivative-review-6': '−6',
    'math-derivative-review-7': '−4',
    'math-derivative-review-8': '12',
    'math-derivative-review-9': '7',
    'math-derivative-review-10': '−4',
    'math-derivative-review-11': '5',
    'math-derivative-review-12': '先令 h≠0 化简差商，再求 h→0 的极限',
  }
  for (const [id, expected] of Object.entries(additionalMathKeys)) {
    assert.equal(byId.get(id)?.answer, expected, id)
  }
})

test('new English review questions have verified syntax and passage evidence keys', () => {
  const byId = new Map(LESSON_UNITS.flatMap((unit) => unit.review).map((question) => [question.id, question]))
  const additionalEnglishKeys = {
    'english-syntax-review-6': 'thanked',
    'english-syntax-review-7': 'reached',
    'english-syntax-review-8': 'The keys',
    'english-syntax-review-9': 'called',
    'english-syntax-review-10': 'The children',
    'english-syntax-review-11': 'tastes',
    'english-syntax-review-12': 'The train',
    'english-reading-review-6': 'By card.',
    'english-reading-review-7': 'Thursday',
    'english-reading-review-8': 'In her locker.',
    'english-reading-review-9': '$15',
    'english-reading-review-10': 'Six cups.',
    'english-reading-review-11': '8:00 a.m.',
    'english-reading-review-12': 'The seeds in Box A.',
  }
  for (const [id, expected] of Object.entries(additionalEnglishKeys)) {
    assert.equal(byId.get(id)?.answer, expected, id)
  }
})

test('validator reports invalid answer, duplicate question and sequence errors without mutating input', () => {
  const broken = structuredClone(LESSON_UNITS.slice(0, 1))
  broken[0].scenes[0].visual.step = 8
  broken[0].independent[0].answer = 'not an option'
  broken[0].review[0].id = broken[0].independent[0].id
  const before = structuredClone(broken)
  const errors = validateLessonUnits(broken)
  assert.ok(errors.some((error) => error.includes('视觉步骤')))
  assert.ok(errors.some((error) => error.includes('答案不在选项中')))
  assert.ok(errors.some((error) => error.includes('题目 ID')))
  assert.deepEqual(broken, before)
})
