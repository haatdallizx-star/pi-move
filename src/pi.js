import { normalizeContext } from '@earendil-works/pi-ai/utils/transcript'
import { createHash } from 'node:crypto'
import { builtinModels } from '@earendil-works/pi-ai/providers/all'
import { check, filled, MoveError } from './archive.js'

import { accountClient, accountRoutes } from './login.js'
import { claudeLocal } from './claude-local.js'

const sdk = builtinModels()
const routes = {
  anthropic: { api: 'anthropic-messages', key: 'ANTHROPIC_API_KEY' },
  'kimi-coding': { api: 'openai-completions', key: 'KIMI_API_KEY' },
  zai: { api: 'openai-completions', key: 'ZAI_API_KEY' },
  'qwen-token-plan': { api: 'openai-completions', key: 'QWEN_TOKEN_PLAN_API_KEY' },
  ...Object.fromEntries(Object.entries(accountRoutes).map(([alias, target]) => [alias, { target }])),
  openai: { api: 'openai-responses', key: 'OPENAI_API_KEY', field: 'input', part: 'input_text' },
  openrouter: { api: 'openai-completions', key: 'OPENROUTER_API_KEY', field: 'messages', part: 'text' }
}

const customFormats = new Set(['openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai'])
const customStreams = {
  'openai-completions': () => import('@earendil-works/pi-ai/api/openai-completions'),
  'openai-responses': () => import('@earendil-works/pi-ai/api/openai-responses'),
  'anthropic-messages': () => import('@earendil-works/pi-ai/api/anthropic-messages'),
  'google-generative-ai': () => import('@earendil-works/pi-ai/api/google-generative-ai')
}
function customModel(modelId, env) {
  check(filled(modelId) && modelId === modelId.trim(), '请设置 PI_MODEL')
  const api = env.API_FORMAT || 'openai-completions'
  check(customFormats.has(api), 'API_FORMAT 无效：请选择教程中的四种接口之一')
  let url
  try { url = new URL(env.API_BASE_URL) } catch { throw new MoveError('请设置 API_BASE_URL') }
  const loopback = ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
  check((url.protocol === 'https:' || (url.protocol === 'http:' && loopback)) &&
    !url.username && !url.password && !url.search && !url.hash, 'API_BASE_URL 应为 HTTPS 接口根地址（本机可用 HTTP），勿包含密钥或查询参数')
  const baseUrl = url.href.replace(/\/+$/, '')
  const maxTokens = Number(env.API_MAX_TOKENS || 4096)
  check(Number.isSafeInteger(maxTokens) && maxTokens > 0, 'API_MAX_TOKENS 应为正整数')
  // Exact model limits and costs are provider-specific; do not use this descriptive
  // model object to estimate a bill or automatically compress history.
  return { id: modelId, name: modelId, api, provider: 'custom', baseUrl, input: ['text'],
    reasoning: false, contextWindow: 0, maxTokens, // unknown: 0 stops the SDK from shrinking output to fit a guessed window
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    ...(api === 'openai-completions' && url.hostname !== 'api.openai.com' ?
      { compat: { supportsStore: false, supportsDeveloperRole: false, maxTokensField: 'max_tokens' } } : {}) }
}
export function catalog(provider, env = process.env) {
  if (provider === 'custom') return [customModel(env.PI_MODEL, env)]
  if (provider === 'claude-local') return [{ id: 'sonnet' }, { id: 'opus' }, { id: 'haiku' }]
  check(Object.hasOwn(routes, provider), '可选渠道 ' + [...Object.keys(routes), 'claude-local', 'custom'].join('、'))
  const { target, api } = routes[provider]
  return sdk.getModels(target || provider).filter(m => (!api || m.api === api) && !m.id.endsWith(':batch'))
}

const emptyUsage = () => ({
  input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
})
export function usageOf(u) {
  if (!u || ![u.input, u.cacheRead, u.cacheWrite].every(x => Number.isSafeInteger(x) && x >= 0)) return null
  const input = u.input + u.cacheRead + u.cacheWrite
  return input > 0 ? { input, read: u.cacheRead, write: u.cacheWrite, output: u.output } : null
}

function transcript(model, request) {
  const { system, checkpoint, history, question } = request
  const rows = []
  if (system) rows.push({ role: 'system', content: system, kind: 'prefix' })
  if (checkpoint) rows.push({ role: 'user', content: '此前对话的接续点\n' + checkpoint, kind: 'checkpoint' })
  rows.push(...history.map(m => ({ ...m, kind: 'history' })))
  rows.push({ role: 'user', content: question, kind: 'current' })
  const messages = rows.filter(m => m.role !== 'system').map(({ role, content }, timestamp) =>
    role === 'user' ? { role, content, timestamp } : {
      role, content: [{ type: 'text', text: content }], timestamp, api: model.api,
      provider: model.provider, model: model.id, stopReason: 'stop', usage: emptyUsage()
    })
  return { rows, context: { ...(system ? { systemPrompt: system } : {}), messages } }
}

// Only add breakpoints when every role and byte of text matches the intended transcript.
// Keep old historical text in block form when a marker ages out.
export function explicitCache(payload, provider, rows) {
  const { field, part } = routes[provider]
  const wire = payload[field]
  if (!Array.isArray(wire) || wire.length !== rows.length) return payload
  const history = []
  for (const [i, expected] of rows.entries()) {
    const message = wire[i]
    const role = message?.role === 'developer' ? 'system' : message?.role
    const data = message?.content
    const single = Array.isArray(data) && data.length === 1 && data[0]
    const content = typeof data === 'string' ? data : single?.text
    if (role !== expected.role || content !== expected.content ||
        message.cache_control || message.prompt_cache_breakpoint ||
        single?.cache_control || single?.prompt_cache_breakpoint) return payload
    if (role !== 'assistant' && single && single.type !== part) return payload
    if (role === 'user' && expected.kind === 'history') history.push(i)
  }
  const policy = { mode: 'explicit', ttl: '12h' }
  const points = new Set(history.slice(-3))
  if (rows[0]?.kind === 'prefix') points.add(0)
  if (!points.size) return payload
  const rewritten = wire.map((m, i) => {
    if (!points.has(i) && !(m.role === 'user' && rows[i].kind === 'history')) return m
    const piece = typeof m.content === 'string' ? { type: part, text: m.content } : m.content[0]
    return { ...m, content: [points.has(i) ? { ...piece, prompt_cache_breakpoint: policy } : piece] }
  })
  return { ...payload, [field]: rewritten, prompt_cache_options: policy }
}

export function channel({ provider, modelId, cache = 'provider', tier = 'default' }, env, transport) {
  const extras = ['openai','openrouter'].includes(provider)
  check(extras || (cache === 'provider' && tier === 'default'), '该渠道不使用 12h 或 Flex 专用参数，请选择 provider 和 default')
  if (provider === 'custom') {
    check(filled(env.API_KEY), '缺少 API_KEY')
    // Never accept account OAuth tokens as a custom Anthropic API key.
    check(!env.API_KEY.trim().startsWith('sk-ant-oat'), '请填写开发者 API Key，而不是 Claude 账号授权')
    const model = customModel(modelId, env)
    const fingerprint = createHash('sha256').update(JSON.stringify([model.api, model.baseUrl, model.id, model.maxTokens])).digest('hex').slice(0,24)
    return {
      id: ['custom', model.api, model.id, fingerprint].join('/'),
      async send(request) {
        const { context } = transcript(model, request)
        const options = {
          apiKey: env.API_KEY, maxRetries: 0, transport: 'sse', disableContinuation: true,
          signal: AbortSignal.timeout(180_000),
          ...(transport ? { fetch: transport } : {}),
          ...(request.purpose === 'summary' ? { maxTokens: Math.min(model.maxTokens, 4000) } : {}),
          ...(model.api === 'openai-responses' ? { onPayload: payload => ({ ...payload, store: false }) } : {})
        }
        let message
        try {
          const { streamSimple } = await customStreams[model.api]()
          message = await streamSimple(model, normalizeContext(context), options).result()
        } catch { throw new MoveError('Pi 请求失败。请检查接口根地址、格式、密钥和模型 ID') }
        check(message.stopReason === 'stop', 'Pi 未正常完成（' + message.stopReason + '），本轮未写入')
        const text = message.content.filter(c => c.type === 'text').map(c => c.text).join('')
        check(filled(text), 'Pi 返回空正文')
        return { text, usage: usageOf(message.usage) }
      }
    }
  }
  if (provider === 'claude-local') return claudeLocal(modelId, env)
  const model = catalog(provider).find(m => m.id === modelId)
  check(model, '请从 models 命令列出的本地目录中选择模型 ID')
  const { key, target } = routes[provider]
  if (key) check(filled(env[key]), '缺少 ' + key)
  // The SDK treats sk-ant-oat as a Claude Code login and sends that client's identity.
  if (provider === 'anthropic') check(!env[key].trim().startsWith('sk-ant-oat'), '请填写开发者 API Key，而不是 Claude 账号授权')
  const runtime = target ? accountClient(target, env.PI_AUTH_DIR) : sdk
  check(['provider', 'explicit-12h'].includes(cache), 'PI_CACHE 无效')
  check(['default', 'flex'].includes(tier), 'PI_TIER 无效')
  check(tier !== 'flex' || provider === 'openai' || modelId.startsWith('openai/'),
    '模板的 OpenRouter Flex 预设仅适配 openai/ 模型')
  return {
    id: [provider, modelId, cache, tier].join('/'),
    async send(request) {
      if (target) {
        check((await runtime.checkAuth(target))?.type === 'oauth', '请先运行 npm run pi -- login ' + provider)
        const available = await runtime.getAvailable(target)
        check(available.some(m => m.id === modelId), '账号目录不含该模型')
      }
      const { rows, context } = transcript(model, request)
      const options = {
        ...(key ? { apiKey: env[key] } : {}), maxRetries: 0, transport: 'sse', disableContinuation: true,
        signal: AbortSignal.timeout(180_000),
        ...(transport ? { fetch: transport } : {}),
        ...(request.purpose === 'summary' ? { maxTokens: Math.min(model.maxTokens, 4000) } : {}),
        onPayload(payload) {
          let body = cache === 'explicit-12h' ? explicitCache(payload, provider, rows) : payload
          if (provider === 'openai') body = { ...body, store: false }
          if (tier === 'flex') {
            body = { ...body, service_tier: 'flex' }
            if (provider === 'openrouter') body.provider = { ...body.provider, only: ['openai/flex'], allow_fallbacks: false }
          }
          return body
        }
      }
      let message
      try { message = await runtime.completeSimple(model, context, options) }
      catch { throw new MoveError('Pi 请求失败。请检查网络、模型、额度和渠道参数') }
      check(message.stopReason === 'stop', 'Pi 未正常完成（' + message.stopReason + '），本轮未写入')
      const text = message.content.filter(c => c.type === 'text').map(c => c.text).join('')
      check(filled(text), 'Pi 返回空正文')
      return { text, usage: usageOf(message.usage) }
    }
  }
}
