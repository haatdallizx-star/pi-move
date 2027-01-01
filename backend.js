import { readFile } from 'node:fs/promises'
import { check, filled, validateMessages, validateState } from './src/archive.js'
import { compact, reply } from './src/continuity.js'
import { channel } from './src/pi.js'

export { readSource, contextFor, applyDraft, newDraft, restore, portable, MoveError } from './src/archive.js'
export { plan, checkpointPrompt } from './src/continuity.js'
export { catalog } from './src/pi.js'

// Configuration is supplied once by the host application, never by an end-user message.
export function configure(env, create = channel) {
  const provider = env.PI_PROVIDER || 'openai'
  const summaryProvider = env.PI_SUMMARY_PROVIDER || provider
  const autoAt = Number(env.PI_AUTO_AT || 0)
  check(Number.isSafeInteger(autoAt) && autoAt >= 0, 'PI_AUTO_AT 应为非负整数')
  const route = (id, modelId, summary) => {
    const common = id === provider || ['openai','openrouter'].includes(id)
    const tier = (summary && env.PI_SUMMARY_TIER) || (common && env.PI_TIER) || 'default'
    const cache = (summary && env.PI_SUMMARY_CACHE) || (common && env.PI_CACHE) || 'provider'
    return create({ provider: id, modelId, tier, cache }, env)
  }
  let chat, summary
  return {
    autoAt, keepTurns: Number(env.PI_KEEP_TURNS || 8), segmentBytes: Number(env.PI_SEGMENT_BYTES || 48000),
    get chat() { return chat ??= route(provider, env.PI_MODEL, false) },
    get summary() {
      check(summaryProvider === provider || filled(env.PI_SUMMARY_MODEL), '切换摘要渠道时请设置 PI_SUMMARY_MODEL')
      return summary ??= route(summaryProvider, env.PI_SUMMARY_MODEL || env.PI_MODEL, true)
    }
  }
}

const fields = (input, allowed) => check(input && typeof input === 'object' && !Array.isArray(input) &&
  Object.keys(input).every(k => allowed.includes(k)), '请求字段无效。渠道、密钥和模型请在后端配置')

// The host manages its own history. The final user message occurs exactly once.
export async function generate(input, chat, persona = '') {
  fields(input, ['messages','system','checkpoint'])
  const { messages, system = persona, checkpoint = '' } = input
  validateMessages(messages)
  check(typeof system === 'string' && typeof checkpoint === 'string', 'system 和 checkpoint 应为文字')
  check(messages.at(-1).role === 'user', '最后一条应为本轮用户文字')
  const result = await chat.send({
    system, checkpoint, history: messages.slice(0,-1), question: messages.at(-1).content, purpose: 'chat'
  })
  check(filled(result?.text), '模型未返回文字')
  return { text: result.text, usage: result.usage ?? null, route: chat.id }
}

export function createBackend(env = process.env, create = channel) {
  env = { ...env }
  const config = configure(env, create)
  async function persona(system) {
    const value = system ?? (env.PI_PERSONA_FILE ? await readFile(env.PI_PERSONA_FILE, 'utf8') : '')
    check(typeof value === 'string', 'system 应为文字')
    return value
  }
  return {
    // No transcript files, no compaction. Use when the existing app owns history.
    async generate(input) {
      return generate(input, config.chat, await persona(input?.system))
    },
    // Store the returned state as one versioned object per conversation.
    async advance(input) {
      fields(input, ['state','question','system'])
      const state = input.state === undefined
        ? { schema: 1, messages: [], active: 0, revisions: [], last: null }
        : validateState(input.state)
      if (!state.messages.length) check(filled(input.question), '首次对话需要 question')
      const options = Object.create(config)
      options.persona = await persona(input.system)
      const result = await reply(state, input.question, options)
      return { ...result, route: options.chat.id }
    },
    async compact(state) { return compact(validateState(state), config) }
  }
}
