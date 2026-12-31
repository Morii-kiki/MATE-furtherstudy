import test from 'node:test'
import assert from 'node:assert/strict'
import { previewTutor, runTutorTurn } from '../server/tutorHarness.mjs'
import { callUserAiGateway } from '../server/aiUserGateway.mjs'

function tool(name, topic, id = 'call_1') {
  return { id, type: 'function', function: { name, arguments: JSON.stringify({ topic }) } }
}
const sample = {
  baseURL: 'https://tutor.example/v1', model: 'mock', apiKey: 'LOCAL_TEST_ONLY',
  subject: 'chinese',
  messages: [
    { role: 'user', text: '这道文言文题怎么做？' },
    { role: 'assistant', text: '你卡在哪一步？' },
    { role: 'user', text: '何陋之有', images: ['data:image/png;base64,YQ=='] },
  ],
}
const config = { systemPrompt: '只做学科辅导。', destinationGuard: async () => {} }
const result = message => Response.json({ choices: [{ message }] })
const messages = [{ role: 'system', content: '数学老师' }, { role: 'user', content: '极限' }]

test('Harness runs a real tool round through the personal gateway and keeps media, history and modes', async () => {
  const calls = []
  const answer = await callUserAiGateway(sample, {
    ...config,
    async fetchImpl(url, opts) {
      assert.equal(url, 'https://tutor.example/v1/chat/completions')
      assert.equal(opts.redirect, 'manual')
      assert.equal(opts.headers.Authorization, 'Bearer ' + sample.apiKey)
      calls.push(JSON.parse(opts.body))
      return calls.length === 1
        ? result({ content: null, tool_calls: [tool('lookup_lesson', '何陋之有')], reasoning_content: 'continuation' })
        : result({ content: '先还原为“有何陋”。' })
    },
  })
  assert.equal(calls.length, 2)
  const [first, second] = calls
  assert.match(first.messages[0].content, /只做学科辅导。.*大学语文/s)
  assert.deepEqual(first.messages.map(x => x.role), ['system', 'user', 'assistant', 'user'])
  assert.equal(first.messages.at(-1).content[1].image_url.url, sample.messages[2].images[0])
  assert.deepEqual(first.tools.map(t => t.function.name).sort(), ['lookup_lesson', 'practice_question'])
  assert.equal(second.messages.at(-2).reasoning_content, 'continuation')
  assert.equal(second.messages.at(-1).tool_call_id, 'call_1')
  assert.match(second.messages.at(-1).content, /宾语前置/)
  assert.equal(second.tool_choice, 'none')
  assert.equal(answer.references[0].lessonId, 'chinese-classical-syntax')
  assert.equal(answer.text, '先还原为“有何陋”。')
  assert.doesNotMatch(JSON.stringify(answer), /continuation|LOCAL_TEST_ONLY|base64/)
})

test('Subject scope, course examples and practice never leak answers or cross sessions', async () => {
  const [language, exercise, noHit, english] = await Promise.all([
    previewTutor({ subject: 'chinese', question: '何陋之有' }),
    previewTutor({ subject: 'math', question: '极限', practice: true }),
    previewTutor({ subject: 'english', question: '何陋之有' }),
    previewTutor({ subject: 'english', question: '句子主干' }),
  ])
  assert.equal(language.references[0].lessonId, 'chinese-classical-syntax')
  assert.match(exercise.references[0].lessonId, /^math-/)
  assert.match(exercise.text, /A\. .*B\. /s)
  assert.doesNotMatch(exercise.text, /answer|explanation|正确答案/)
  assert.deepEqual(noHit, { text: '', references: [] })
  assert.equal(english.references[0].lessonId, 'english-sentence-core')
})

test('Unknown tools and additional tool rounds fail closed', async () => {
  let steps = 0
  await assert.rejects(runTutorTurn({ messages, subject: 'math',
    complete: async () => ({ tool_calls: [tool('other_action', 'x')] }),
  }), /无效/)
  await assert.rejects(runTutorTurn({ messages, subject: 'math',
    complete: async () => { steps++; return { tool_calls: [tool('practice_question', '极限')] } },
  }), /无效/)
  assert.equal(steps, 2)
})

test('No tool support falls back only after an explicit rejection', async () => {
  let calls = 0
  const answer = await callUserAiGateway(sample, {
    ...config, async fetchImpl(_, opts) {
      calls++
      if (JSON.parse(opts.body).tools) return new Response('tools not supported', { status: 400 })
      return result({ content: '普通回答' })
    },
  })
  assert.equal(calls, 2)
  assert.equal(answer.text, '普通回答')
  assert.deepEqual(answer.references, [])
})

test('Stopping a turn aborts the upstream request with no follow-up', async () => {
  const owner = new AbortController()
  let calls = 0
  await assert.rejects(runTutorTurn({
    messages, subject: 'math', signal: owner.signal,
    complete: async (_, signal) => {
      calls++
      owner.abort()
      signal.throwIfAborted()
    },
  }), { name: 'AbortError' })
  assert.equal(calls, 1)
})
