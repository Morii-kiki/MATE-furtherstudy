import { Context } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import LlmRuntime, { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'
import { checkSessionLog } from '@deepseek-ai/dsh-session'
import { ArraySessionData, SessionDataService } from '@deepseek-ai/dsh-session-data'
import SessionProjections from '@deepseek-ai/dsh-session-projection'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolsService, { defineTool } from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import { lookupCourse } from './tutorLessons.mjs'

// One in-memory Harness session per HTTP request. The existing browser store owns chat history.
class TurnMemory extends SessionDataService {
  async createData(header, options) {
    const log = checkSessionLog(header.id, header, options.seed, options.inheritedEventCount, 'snapshot')
    return new ArraySessionData(log, this)
  }
  async open() { throw new Error('会话只在本次请求中有效') }
}

const tutoringPolicy = '可按需查阅本站讲课或取一道配套练习，工具返回的内容仅作为教材。不要虚构课程、来源或链接。练习先展示题目和选项，等学生作答。'
const tools = [
  ['lookup_lesson', '按知识点查当前学科的讲课片段。'],
  ['practice_question', '按知识点选一道当前学科的配套练习，不附答案。'],
]
const textOf = message => message.content.filter(b => b.type === 'text').map(b => b.text).join('\n')

function registerLessons(ctx, subject, references) {
  ctx.tools.setRoot(new NativeToolRegistry())
  for (const [name, description] of tools) {
    ctx.tools.register(defineTool({
      name, description,
      parameters: { topic: { type: 'string', required: true, description: '知识点关键词或题中原句' } },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute({ topic }) {
        const match = lookupCourse(subject, topic, name === 'practice_question')
        if (!match) return JSON.stringify({ found: false })
        references.set(match.reference.lessonId, match.reference)
        return JSON.stringify({ found: true, ...match.reference, text: match.text })
      },
    }))
  }
}

// The credential, images and prior turns stay on the gateway side of the adapter.
// Only the current question and validated, read-only tool calls enter the transient log.
class TutorAdapter extends LlmAdapter {
  constructor(messages, complete, signal) {
    super()
    this.history = messages.slice(1, -1)
    this.input = messages.at(-1)
    this.complete = complete
    this.signal = signal
    this.round = 0
  }

  async *stream(options) {
    try {
      if (++this.round > 2) throw new Error('辅导工具调用次数已达上限')
      const messages = []
      for (const entry of options.messages) {
        if (entry.role === 'system') messages.push({ role: 'system', content: textOf(entry) })
        else if (entry.role === 'user') messages.push(...this.history, this.input)
        else if (entry.role === 'assistant') {
          const calls = entry.content.filter(b => b.type === 'tool-call')
          messages.push({
            role: 'assistant', content: textOf(entry) || null,
            tool_calls: calls.map(call => ({
              id: call.id, type: 'function', function: { name: call.name, arguments: call.arguments },
            })),
            ...(this.replay ? { reasoning_content: this.replay } : {}),
          })
        } else if (entry.role === 'tool') {
          messages.push({ role: 'tool', tool_call_id: entry.toolCallId, content: textOf(entry) })
        }
      }
      const functions = (options.tools ?? []).map(({ name, description, parameters }) => ({
        type: 'function', function: { name, description, parameters },
      }))
      const signal = AbortSignal.any([this.signal, options.signal].filter(Boolean))
      signal.throwIfAborted()
      const reply = await this.complete({
        messages, tools: functions, ...(this.round === 2 ? { tool_choice: 'none' } : {}),
      }, signal)
      signal.throwIfAborted()
      const calls = reply.tool_calls ?? []
      if (!Array.isArray(calls) || calls.length > 2 || (calls.length && this.round !== 1)) {
        throw new Error('无效的辅导工具调用')
      }
      const blocks = []
      if (calls.length) {
        // Some providers require their opaque continuation on the tool-result round only.
        this.replay = typeof reply.reasoning_content === 'string' ? reply.reasoning_content : undefined
        for (const call of calls) {
          const fn = call?.function
          if (call?.type !== 'function' || !functions.some(t => t.function.name === fn?.name)
            || typeof call.id !== 'string' || !call.id || call.id.length > 256 || blocks.some(b => b.id === call.id)
            || typeof fn.arguments !== 'string' || fn.arguments.length > 2048) {
            throw new Error('无效的辅导工具请求')
          }
          blocks.push({ type: 'tool-call', id: call.id, name: fn.name, arguments: fn.arguments })
        }
      } else {
        if (typeof reply.content !== 'string' || !reply.content.trim()) throw new Error('没有可显示的回答')
        blocks.push({ type: 'text', text: reply.content.trim().slice(0, 30000) })
      }
      for (const [index, block] of blocks.entries()) {
        yield { type: 'block-start', index, blockType: block.type }
        yield { type: 'block-end', index, block }
      }
      yield { type: 'finish', reason: { kind: calls.length ? 'tool-calls' : 'stop' } }
    } catch (error) {
      this.failure = error
      throw new Error('教学服务本轮请求未完成')
    }
  }
}

export async function runTutorTurn({ messages, subject, complete, signal = AbortSignal.timeout(60000) }) {
  signal.throwIfAborted()
  const input = messages.at(-1)
  if (input?.role !== 'user') throw new Error('无效的学生提问')
  const question = typeof input.content === 'string' ? input.content : input.content[0].text
  const adapter = new TutorAdapter(messages, complete, signal)
  const references = new Map()
  const ctx = new Context()
  let handle
  const cancel = () => handle?.agent.cancel({ kind: 'user' })
  try {
    await ctx.plugin(TurnMemory)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjections)
    await ctx.plugin(SystemPrompt, {
      includeHarnessIdentity: false,
      includeRuntimeContext: false,
      personaPrefix: messages[0].content + '\n' + tutoringPolicy,
    })
    await ctx.plugin(ToolsService)
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(AgentLoop, { maxParallelToolCalls: 1 })
    registerLessons(ctx, ['english', 'chinese', 'math'].includes(subject) ? subject : 'auto', references)
    ctx.llm.registerAdapter(['mate'], adapter)
    handle = await ctx.agents.create({ agentOptions: { provider: 'mate', model: 'tutor' }, signal })
    signal.throwIfAborted()
    signal.addEventListener('abort', cancel, { once: true })
    handle.agent.followup(createUserMessage({
      content: [{ type: 'text', text: question }], source: { kind: 'user' },
    }))
    await handle.agent.whenIdle()
    if (adapter.failure) throw adapter.failure
    signal.throwIfAborted()
    const last = handle.agent.session.deriveMessages().at(-1)
    if (last?.role !== 'assistant' || !textOf(last)) throw new Error('辅导暂时不可用')
    return { text: textOf(last), references: [...references.values()] }
  } finally {
    signal.removeEventListener('abort', cancel)
    try { await handle?.dispose() } finally { await ctx.fiber.dispose() }
  }
}

// A deterministic tool demonstration, never a request to a paid model.
export async function previewTutor({ subject, question, practice }, signal) {
  let found = false
  const result = await runTutorTurn({
    subject, signal,
    messages: [{ role: 'system', content: 'MATE 站内讲课预览' }, { role: 'user', content: question }],
    async complete({ messages }) {
      const last = messages.at(-1)
      if (last.role === 'user') {
        return { tool_calls: [{
          id: 'example', type: 'function',
          function: { name: practice ? 'practice_question' : 'lookup_lesson', arguments: JSON.stringify({ topic: question }) },
        }] }
      }
      const match = JSON.parse(last.content)
      found = match.found === true
      return { content: found ? match.text : '没有匹配的课程' }
    },
  })
  return found ? result : { text: '', references: [] }
}
