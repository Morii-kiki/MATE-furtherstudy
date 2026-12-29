import assert from 'node:assert/strict'
import test from 'node:test'
import { HISTORICAL_PAPERS } from '../src/data/papers.ts'
import { countEnglishWords, examResponse, mathResponseAnswered, responseAnswered, responseText } from '../src/data/examResponses.ts'
import { attemptQuestionMap, configureQuestionRange, defaultQuestionMap, elapsedExamMinutes, ensureAssetQuestions, mergeSubmittedFeedback, optionsForKind, remainingSeconds, resizeQuestionMap, unansweredQuestions } from '../src/utils/examAttempt.ts'

const paper = id => HISTORICAL_PAPERS.find(value => value.id === id)
test('2025 English covers checked original-PDF boundaries, including separate writing', () => {
  const map = defaultQuestionMap(paper('english-2025'))
  assert.equal(map.length, 71)
  for (const [number, kind] of [[1,'choice'],[20,'choice'],[21,'seven'],[25,'seven'],[26,'word-bank'],[35,'word-bank'],[36,'cloze'],[55,'cloze'],[56,'short'],[60,'short'],[61,'translation'],[70,'translation'],[71,'writing']]) assert.equal(map.find(value => value.number === number).kind, kind)
  assert.equal(map[70].label, '作文')
  assert.ok(map.every(value => value.verified))
  assert.deepEqual(map[20].options, ['A','B','C','D','E','F','G'])
  assert.equal(map[25].options.at(-1), 'O')
})
test('2025 Math defaults have checked 5/15/23/26 boundaries', () => {
  const map = defaultQuestionMap(paper('math-2025'))
  assert.equal(map.length, 26)
  for (const [number, kind] of [[5,'choice'],[6,'fill'],[15,'fill'],[16,'calculation'],[23,'calculation'],[24,'comprehensive'],[26,'comprehensive']]) assert.equal(map[number-1].kind, kind)
})
test('Math 2020–2025 use the checked 26-slot structure; years without data stay unverified', () => {
  for (const year of [2020, 2021, 2022, 2023, 2024]) {
    const map = defaultQuestionMap(paper(`math-${year}`))
    assert.equal(map.length, 26)
    for (const [number, kind] of [[5,'choice'],[6,'fill'],[15,'fill'],[16,'calculation'],[23,'calculation'],[24,'comprehensive'],[26,'comprehensive']]) assert.equal(map[number-1].kind, kind)
    assert.ok(map.every(value => value.verified))
  }
  // 目录外的年份没有原卷核验结构，仍回退到未确认的记录位。
  const legacy = defaultQuestionMap({ ...paper('math-2020'), id: 'math-2019', year: 2019 })
  assert.ok(legacy.every(value => value.kind === 'unverified' && value.verified === false))
})
test('all old English choice/text and Math responses are retained and answerable', () => {
  for (const value of ['A','G','O','A complete answer.', '已作答', {choice:'B'}, {text:'0'}, {steps:['','lim(x→0) sin(x)/x = 1']}, {hasPhoto:true}, {hasDrawing:true}]) assert.equal(responseAnswered(value), true)
  for (const value of ['', '   ', undefined, {}, {steps:['','  ']}]) assert.equal(responseAnswered(value), false)
  assert.equal(examResponse('已作答').legacyNote.includes('旧版'), true)
  assert.equal(mathResponseAnswered(16, {text:'f(x) = x^2'}), true)
  assert.equal(mathResponseAnswered(26, {steps:['证明完毕']}), true)
  assert.equal(responseText({text:'结论',steps:['推导','']}), '结论\n步骤 1: 推导')
})
test('resuming old 60-slot English answers expands without deleting existing records', () => {
  const answers = {'1':'B','60':'ten words','82':'legacy extra'}
  const before = structuredClone(answers)
  const map = attemptQuestionMap(paper('english-2025'), {answers})
  assert.equal(map.length, 72)
  assert.equal(map.at(-1).number, 82)
  assert.equal(map.find(value => value.number === 71).label, '作文')
  assert.deepEqual(answers, before)
})
test('custom map survives restore; historical extra-answer slots remain visible', () => {
  const custom = [{number:1,label:'1(1)',section:'自己确认的题型',kind:'calculation',verified:false}]
  const map = attemptQuestionMap({ ...paper('math-2020'), id: 'math-2012', year: 2012 }, {questionMap:custom,answers:{1:{steps:['1']},37:{text:'extra'}}})
  assert.equal(map.length,2); assert.equal(map[0].label,'1(1)'); assert.equal(map[1].number,37)
  assert.equal(custom.length,1)
})
test('English word counts support apostrophe/hyphen, ignore Chinese and numbers', () => {
  assert.equal(countEnglishWords("I'm writing a well-known example. 中文 123"), 5)
  assert.equal(countEnglishWords('  '),0)
})
test('remaining timer uses saved deadline, never restarts on refresh, fixes elapsed at submission', () => {
  assert.equal(remainingSeconds(10000,10001),0)
  assert.equal(remainingSeconds(10000,8999),2)
  assert.equal(elapsedExamMinutes(1000,601000,301000,901000),5)
  assert.equal(elapsedExamMinutes(1000,601000,undefined,901000),10)
})
test('unanswered summary includes every configured slot and text-only Math process', () => {
  const map=defaultQuestionMap(paper('math-2025'))
  const missing=unansweredQuestions(map, {'1':{choice:'C'},'16':{steps:['integration by parts']}})
  assert.equal(missing.length,24); assert.ok(!missing.some(value=>value.number===16))
  assert.equal(optionsForKind('writing'), undefined)
})
test('post-submission feedback never overwrites final choice/text/steps or adds draft answers', () => {
  const original = {'1':'B','16':{steps:['final process'],text:'final answer'}}
  const next = {'1':'A','16':{steps:['stale process'],text:'stale answer',grade:{ok:true,comment:'suggestion'},hasQuestionImage:true},'27':{text:'stale extra'}}
  const before = structuredClone(original)
  const merged = mergeSubmittedFeedback(original,next)
  assert.equal(merged['1'],'B'); assert.deepEqual(merged['16'].steps,['final process']); assert.equal(merged['16'].text,'final answer')
  assert.equal(merged['16'].grade.comment,'suggestion'); assert.equal(merged['16'].hasQuestionImage,true); assert.equal(merged['27'],undefined)
  assert.deepEqual(original,before)
})
test('custom record resizing removes empty excess only, preserves answered/marked records without false verification', () => {
  const map=defaultQuestionMap(paper('math-2025')), before=structuredClone(map)
  const next=resizeQuestionMap(map,5,{'16':{steps:['typed answer']},'26':{hasPhoto:true}},['24'])
  assert.deepEqual(next.map(question=>question.number),[1,2,3,4,5,16,24,26])
  assert.ok(next.every(question=>question.verified===false))
  assert.deepEqual(map,before)
  const expanded=resizeQuestionMap(next,30)
  assert.equal(expanded.length,30); assert.equal(expanded[29].kind,'unverified')
  assert.throws(()=>resizeQuestionMap(map,0));assert.throws(()=>resizeQuestionMap(map,201))
})
test('checked older English paper still supports explicit custom range setup and writing label', () => {
  const base=resizeQuestionMap(defaultQuestionMap(paper('english-2012')),71)
  const choices=configureQuestionRange(base,1,20,'choice','按原卷确认阅读')
  const writing=configureQuestionRange(choices,71,71,'writing','独立写作')
  assert.ok(writing.slice(0,20).every(question=>question.kind==='choice' && question.verified===false))
  assert.equal(writing[70].label,'作文'); assert.equal(writing[70].kind,'writing')
  assert.equal(base[0].kind,'choice')
  assert.throws(()=>configureQuestionRange(base,72,75,'writing','invalid'))
})
test('single capital letter belongs to text for short/fill/writing, to choice for option types', () => {
  for(const kind of ['short','fill','writing','translation','calculation']) assert.deepEqual(examResponse('A',kind),{text:'A'})
  for(const kind of ['choice','seven','word-bank','cloze']) assert.deepEqual(examResponse('A',kind),{choice:'A'})
  const merged=mergeSubmittedFeedback({'56':'A'},{'56':{text:'stale',grade:{ok:true}}},[{number:56,label:'56',section:'short',kind:'short'}])
  assert.equal(merged['56'].text,'A');assert.equal(merged['56'].choice,undefined)
})
test('attachment-only legacy records remain navigable and protected without answer flags', () => {
  const base=defaultQuestionMap(paper('math-2025'))
  const map=ensureAssetQuestions(base,[80,80,0,-1])
  assert.equal(map.length,27);assert.equal(map.at(-1).number,80)
  assert.equal(ensureAssetQuestions(map,[80]),map,'no-op must keep array identity to avoid autosave loops')
  const reduced=resizeQuestionMap(map,5,{},[],[80])
  assert.equal(reduced.at(-1).number,80)
  assert.equal(unansweredQuestions(map,{},[80]).length,26)
})
