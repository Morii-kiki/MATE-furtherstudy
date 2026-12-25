import assert from 'node:assert/strict'
import test from 'node:test'
import { boundedTaskDates, createRecurringInstance, MAX_PREVIEW_DAYS, MAX_RECURRING_RULES, parseRecurringRules, planRecurringInstances, recurringLabel, ruleOccursOn, shiftTaskDate, taskOccurrenceKey, taskWeekday, validTaskDate, validateRecurringInput } from '../src/utils/taskRecurrence.ts'

const today = '2026-10-09' // Friday; a fixed calendar test, not the test host's day.
const rule = (overrides = {}) => ({ id: 'daily-1', title: '背 20 个单词', subject: 'english', type: 'vocab', duration: 30, frequency: 'daily', weekdays: [1, 2, 3, 4, 5], startDate: today, state: 'active', excludedDates: [], createdAt: 1, updatedAt: 1, ...overrides })

test('strict calendar validation rejects rollover, malformed, unsupported dates', () => {
  for (const value of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-00-01', '2026-10-0', '2026-1-09', '2200-01-01', '1899-12-31', null]) assert.equal(validTaskDate(value), false, String(value))
  for (const value of [today, '2024-02-29', '2000-02-29', '1900-01-01']) assert.equal(validTaskDate(value), true, value)
})

test('calendar arithmetic crosses months, leap day and years without timezone shifts', () => {
  assert.equal(shiftTaskDate('2024-02-28', 1), '2024-02-29')
  assert.equal(shiftTaskDate('2024-02-29', 1), '2024-03-01')
  assert.equal(shiftTaskDate('2026-12-31', 1), '2027-01-01')
  assert.equal(shiftTaskDate('2026-10-01', -1), '2026-09-30')
  assert.equal(taskWeekday(today), 5)
  assert.equal(taskWeekday('2026-10-11'), 0)
  assert.equal(taskWeekday('invalid'), -1)
})

test('date shifts and planning validate boundaries', () => {
  assert.throws(() => shiftTaskDate('invalid', 1))
  assert.throws(() => shiftTaskDate(today, 0.5))
  assert.deepEqual(boundedTaskDates([today], 'invalid'), [])
})

test('daily recurrence includes all days with inclusive start/end dates', () => {
  const r = rule({ endDate: '2026-10-11' })
  assert.equal(ruleOccursOn(r, '2026-10-08'), false)
  for (const date of [today, '2026-10-10', '2026-10-11']) assert.equal(ruleOccursOn(r, date), true)
  assert.equal(ruleOccursOn(r, '2026-10-12'), false)
})

test('workdays exclude weekends', () => {
  const r = rule({ frequency: 'weekdays' })
  assert.equal(ruleOccursOn(r, today), true)
  assert.equal(ruleOccursOn(r, '2026-10-10'), false)
  assert.equal(ruleOccursOn(r, '2026-10-11'), false)
  assert.equal(ruleOccursOn(r, '2026-10-12'), true)
})

test('custom recurrence accepts only explicitly chosen weekdays including Sunday', () => {
  const r = rule({ frequency: 'custom', weekdays: [0, 2] })
  assert.equal(ruleOccursOn(r, today), false)
  assert.equal(ruleOccursOn(r, '2026-10-11'), true)
  assert.equal(ruleOccursOn(r, '2026-10-13'), true)
})

test('paused, ended and removed occurrences cannot generate', () => {
  assert.equal(ruleOccursOn(rule({ state: 'paused' }), today), false)
  assert.equal(ruleOccursOn(rule({ state: 'ended' }), today), false)
  assert.equal(ruleOccursOn(rule({ excludedDates: [today] }), today), false)
  assert.equal(ruleOccursOn(rule({ excludedDates: [today] }), '2026-10-10'), true)
})

test('the Chinese course supports recurring tasks', () => {
  assert.equal(validateRecurringInput(rule({subject:'chinese',type:'reading'})),null)
})

test('invalid task input yields useful messages', () => {
  assert.equal(validateRecurringInput(rule()), null)
  for (const input of [rule({ title: '' }), rule({ title: 'a'.repeat(161) }), rule({ duration: 0 }), rule({ duration: 481 }), rule({ duration: 5.5 }), rule({ subject: 'unknown' }), rule({ type: 'invalid' }), rule({ frequency: 'weekly' }), rule({ startDate: '2026-02-29' }), rule({ endDate: '2026-10-08' }), rule({ frequency: 'custom', weekdays: [] }), rule({ frequency: 'custom', weekdays: [7] })]) assert.ok(validateRecurringInput(input))
})

test('account snapshot parser is safe for missing, corrupt, duplicate and foreign rows', () => {
  for (const raw of [undefined, '', 'invalid', '{}', 'null']) assert.deepEqual(parseRecurringRules(raw), [])
  const rows = [rule(), null, { other: true }, rule(), rule({ id: 'two', subject: 'math', type: 'math' })]
  assert.deepEqual(parseRecurringRules(JSON.stringify(rows)).map(row => row.id), ['daily-1', 'two'])
  assert.deepEqual(parseRecurringRules(JSON.stringify([rule({ excludedDates: ['bad'] })])), [])
})

test('parser limits rules without mutating source objects', () => {
  const rows = Array.from({ length: MAX_RECURRING_RULES + 10 }, (_, i) => rule({ id: String(i) }))
  const before = structuredClone(rows)
  assert.equal(parseRecurringRules(JSON.stringify(rows)).length, MAX_RECURRING_RULES)
  assert.deepEqual(rows, before)
})

test('bounded preview never creates missed historical days or arbitrary far-future rows', () => {
  const last = shiftTaskDate(today, MAX_PREVIEW_DAYS)
  assert.deepEqual(boundedTaskDates(['2025-01-01', '2026-10-08', today, today, 'bad', last, shiftTaskDate(last, 1)], today), [today, last])
  assert.equal(boundedTaskDates(Array.from({ length: 120 }, (_, i) => shiftTaskDate(today, i)), today).length, MAX_PREVIEW_DAYS)
})

test('instance has explicit repeat identity and no completion or rewards', () => {
  const instance = createRecurringInstance(rule(), today, 123)
  assert.deepEqual(instance, { date: today, title: '背 20 个单词', subject: 'english', type: 'vocab', duration: 30, status: 'todo', recurrenceId: 'daily-1', occurrenceDate: today, createdAt: 123 })
  assert.equal(taskOccurrenceKey('daily-1', today), `daily-1:${today}`)
})

test('refresh and repeated generation are idempotent, same titles from different rules stay distinct', () => {
  const rules = [rule(), rule({ id: 'different-rule' })]
  const first = planRecurringInstances(rules, [today, today], [], today, 10)
  assert.equal(first.length, 2)
  assert.deepEqual(planRecurringInstances(rules, [today], first, today, 11), [])
  assert.equal(new Set(first.map(item => taskOccurrenceKey(item.recurrenceId, item.date))).size, 2)
})

test('existing done/skipped and old metadata todo rows block regeneration', () => {
  for (const status of ['todo', 'done', 'skipped']) {
    const existing = { ...createRecurringInstance(rule(), today, 1), status, occurrenceDate: undefined }
    assert.deepEqual(planRecurringInstances([rule()], [today], [existing], today, 2), [])
  }
})

test('single skip or removal leaves following days available', () => {
  const tomorrow = shiftTaskDate(today, 1)
  const skipped = { ...createRecurringInstance(rule(), today, 1), status: 'skipped' }
  assert.deepEqual(planRecurringInstances([rule()], [today, tomorrow], [skipped], today, 2).map(item => item.date), [tomorrow])
  assert.deepEqual(planRecurringInstances([rule({ excludedDates: [today] })], [today, tomorrow], [], today, 2).map(item => item.date), [tomorrow])
})

test('a long paused rule resumes today only, not weeks of unperformed work', () => {
  const oldRule = rule({ startDate: '2025-01-01' })
  assert.deepEqual(planRecurringInstances([oldRule], ['2025-01-01', '2026-09-01', today], [], today, 5).map(item => item.date), [today])
})

test('future preview generation does not alter existing completed history', () => {
  const original = { ...createRecurringInstance(rule(), today, 1), status: 'done', completedAt: 2 }
  const before = structuredClone(original)
  const changed = rule({ title: 'New name', duration: 45 })
  const planned = planRecurringInstances([changed], [today, '2026-10-10'], [original], today, 3)
  assert.deepEqual(original, before)
  assert.equal(planned.length, 1)
  assert.equal(planned[0].title, 'New name')
  assert.equal(planned[0].date, '2026-10-10')
})

test('edited rules do not add a new task today even if the new pattern would match', () => {
  const edited = rule({ title: 'Future title', effectiveFromDate: '2026-10-10' })
  assert.deepEqual(planRecurringInstances([edited], [today, '2026-10-10'], [], today, 3).map(item => item.date), ['2026-10-10'])
})

test('rule labels distinguish all patterns and normalize duplicates', () => {
  assert.equal(recurringLabel(rule()), '每天')
  assert.equal(recurringLabel(rule({ frequency: 'weekdays' })), '工作日（周一至周五）')
  assert.equal(recurringLabel(rule({ frequency: 'custom', weekdays: [0, 5, 1, 5] })), '周一、周五、周日')
})
