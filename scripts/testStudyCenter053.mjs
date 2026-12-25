import { test } from 'node:test'
import assert from 'node:assert/strict'
import { units } from '../src/data/studyUnits.ts'
import { TEST_MS, changePaper, gradeStep, keyFor, readLog, readPaper, status, summarize } from '../src/utils/studyCenter.ts'

const now = +new Date(2026, 11, 12, 23, 59, 0)
const tomorrow = now + 60_000
const unit = units.math
const step = unit.steps[0]
const initial = step.initial.correct
const review = step.delayed.correct
const mistake = (initial + 1) % 4
const line = (s, value) => ({ key: keyFor(unit, s), value: JSON.stringify(value) })
const blank = () => ({ start: now, picks: Array(6).fill(-1) })

test('54 original prompts across Chinese, English and mathematics, independent IDs, no invalid choices or phantom progress', () => {
  assert.deepEqual(Object.keys(units).sort(), ['chinese','english','math'])
  const prompts = new Set()
  for (const u of Object.values(units)) {
    const summary = summarize(u, [], now)
    assert.equal(summary.attempted, 0)
    assert.equal(summary.score, null)
    assert.equal(summary.gaps.length, 0)
    assert.equal(summary.next.step.id, u.steps[0].id)
    assert.equal(new Set(u.steps.map(s => s.id)).size, 6)
    for (const s of u.steps) {
      for (const q of [s.initial, s.delayed, s.test]) {
        assert.equal(new Set(q.options).size, 4)
        assert.ok(q.prompt && q.options[q.correct] && q.why)
        prompts.add(q.prompt)
      }
    }
  }
  assert.equal(prompts.size, 54)
})

test('a correction keeps the first miss, never becomes an independent success', () => {
  const log = gradeStep(step, {}, 'initial', mistake, now)
  assert.equal(status(step, log, tomorrow).mode, 'repair')
  const fixed = gradeStep(step, log, 'initial', initial, tomorrow)
  assert.equal(fixed.initial.pick, mistake)
  assert.equal(status(step, fixed, tomorrow).mode, 'read')
  assert.throws(() => gradeStep(step, fixed, 'initial', initial, tomorrow))
  const record = summarize(unit, [line(step.id, fixed)], tomorrow)
  assert.equal(record.gaps.length, 1)
  assert.equal(record.firstRight, 0)
  assert.equal(record.attempted, 1)
  assert.equal(record.verified, 0)
  assert.equal(summarize(units.english, [line(step.id, fixed)], tomorrow).attempted, 0)
})

test('new delayed check appears on next calendar day, not on answer reveal', () => {
  const log = gradeStep(step, {}, 'initial', initial, now)
  assert.throws(() => gradeStep(step, log, 'delayed', review, now))
  assert.equal(status(step, log, tomorrow).mode, 'review')
  const passed = gradeStep(step, log, 'delayed', review, tomorrow)
  assert.equal(summarize(unit, [line(step.id, passed)], tomorrow).verified, 1)
  assert.throws(() => gradeStep(step, passed, 'delayed', review, tomorrow))
  const missed = gradeStep(step, log, 'delayed', (review + 1) % 4, tomorrow)
  const repaired = gradeStep(step, missed, 'delayed', review, tomorrow)
  assert.equal(status(step, repaired, tomorrow).verified, false)
  assert.equal(summarize(unit, [line(step.id, repaired)], tomorrow).gaps.length, 1)
})

test('timed check resumes, hides scores until finish, and rejects late changes', () => {
  const paper = changePaper(blank(), { index: 0, pick: step.test.correct }, now + 1234)
  const draft = readPaper(JSON.stringify(paper), 6)
  assert.deepEqual(draft, paper)
  const record = [line('test', draft)]
  assert.equal(summarize(unit, record, now + 2345).score, null)
  assert.equal(summarize(unit, record, now + TEST_MS).score, 1)
  assert.equal(summarize(unit, record, now + TEST_MS).gaps.length, 5)
  assert.throws(() => changePaper(paper, { index: 1, pick: 1 }, now + TEST_MS))
  const final = changePaper(paper, 'finish', now + 3500)
  assert.throws(() => changePaper(final, { index: 1, pick: 1 }, now + 4000))
  assert.equal(summarize(unit, [line('test', final)], now + 4000).score, 1)
})

test('bad local data cannot silently replace evidence or assign credit', () => {
  assert.throws(() => readLog('{"initial":{"pick":-1,"at":5}}'))
  assert.throws(() => readLog('{"delayed":{"pick":2,"at":5}}'))
  assert.throws(() => readPaper('{"picks":[0]}', 6))
  assert.throws(() => gradeStep(step, {}, 'initial', -1, now))
  assert.throws(() => changePaper(blank(), { index: 6, pick: 1 }, now))
  assert.throws(() => changePaper(blank(), 'finish', now - 1))
})
