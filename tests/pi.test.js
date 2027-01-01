import test from 'node:test'
import assert from 'node:assert/strict'
import { channel, explicitCache, usageOf } from '../src/pi.js'

globalThis.fetch = async () => { throw Error('No network in SDK tests') }
const item = { type: 'message', id: 'msg_demo', role: 'assistant', status: 'completed',
  content: [{ type: 'output_text', text: '留白', annotations: [] }] }
const direct = [
  { type: 'response.created', response: { id: 'resp_demo' } },
  { type: 'response.output_item.added', output_index: 0, item: { ...item, content: [] } },
  { type: 'response.output_text.delta', output_index: 0, delta: '留白' },
  { type: 'response.output_item.done', output_index: 0, item },
  { type: 'response.completed', response: { id: 'resp_demo', status: 'completed', output: [item],
    usage: { input_tokens: 110, input_tokens_details: { cached_tokens: 80 }, output_tokens: 3, total_tokens: 113 } } }
]
const router = [
  { id: 'fake', choices: [{ index: 0, delta: { role: 'assistant', content: '留白' }, finish_reason: null }] },
  { id: 'fake', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    usage: { prompt_tokens: 110, prompt_tokens_details: { cached_tokens: 80 }, completion_tokens: 3, total_tokens: 113 } }
]
const response = events => new Response(
  events.map(e => 'data: ' + JSON.stringify(e) + '\n\n').join('') + 'data: [DONE]\n\n',
  { headers: { 'Content-Type': 'text/event-stream' } }
)
const env = { OPENAI_API_KEY: 'example', OPENROUTER_API_KEY: 'example' }
const history = Array.from({ length: 4 }, (_, n) => [
  { role: 'user', content: '问' + n }, { role: 'assistant', content: '答' + n }
]).flat()
const request = { system: '固定', checkpoint: '旧事', history, question: '继续', purpose: 'chat' }

for (const provider of ['openai','openrouter']) {
  const isDirect = provider === 'openai'
  const modelId = isDirect ? 'gpt-4.1-mini' : 'openai/gpt-4.1-mini'
  test(provider + ' · real Pi serialization and SSE parsing, explicit anchors and flex', async () => {
    const calls = []
    const api = channel({ provider, modelId, cache: 'explicit-12h', tier: 'flex' }, env, async (url, init) => {
      const req = new Request(url, init)
      calls.push([req.url, await req.json()])
      return response(isDirect ? direct : router)
    })
    const result = await api.send(request)
    assert.equal(calls.length, 1)
    const [[url, body]] = calls
    assert.equal(url, isDirect ? 'https://api.openai.com/v1/responses' : 'https://openrouter.ai/api/v1/chat/completions')
    assert.equal(body.service_tier, 'flex')
    if (isDirect) assert.equal(body.store, false)
    else assert.deepEqual(body.provider.only, ['openai/flex'])
    assert.deepEqual(body.prompt_cache_options, { mode: 'explicit', ttl: '12h' })
    const wire = body.input ?? body.messages
    const marked = wire.filter(m => m.content[0]?.prompt_cache_breakpoint).map(m => m.content[0].text)
    assert.deepEqual(marked, ['固定', '问1', '问2', '问3'])
    assert.equal(wire[2].content[0].text, '问0')
    assert.equal(result.text, '留白')
    assert.deepEqual(result.usage, { input: 110, read: 80, write: 0, output: 3 })
  })
  test(provider + ' · no manual markers by default and no automatic retry', async () => {
    const calls = []
    const api = channel({ provider, modelId }, env, async (url, init) => {
      calls.push(await new Request(url, init).json())
      return new Response('invalid', { status: 429 })
    })
    await assert.rejects(api.send(request), /未正常完成|Pi 请求失败/)
    assert.equal(calls.length, 1)
    assert.equal(JSON.stringify(calls[0]).includes('prompt_cache_breakpoint'), false)
  })
}
test('unexpected wire transformation leaves payload alone', () => {
  const payload = { messages: [{ role: 'user', content: 'different' }] }
  const rows = [{ kind: 'history', role: 'user', content: 'old' }]
  assert.equal(explicitCache(payload, 'openrouter', rows), payload)
  assert.equal(explicitCache({}, 'openai', rows).input, undefined)
})
test('actual usage includes read and write, never estimate a missing reading', () => {
  assert.equal(usageOf({ input: 1, cacheRead: 34, cacheWrite: 6, output: 7 }).input, 41)
  assert.equal(usageOf({ input: 80 }), null)
  assert.equal(usageOf({ input: 0, cacheRead: 0, cacheWrite: 0 }), null)
})
test('model and credentials must belong to the selected channel', () => {
  assert.throws(() => channel({ provider: 'openai', modelId: 'gpt-4.1-mini' }, {}), /OPENAI_API_KEY/)
  assert.throws(() => channel({ provider: 'openrouter', modelId: 'gpt-4.1-mini' }, env), /模型 ID/)
})

import { accountStore } from '../src/login.js'
import { catalog } from '../src/pi.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

for (const alias of ['chatgpt','openai-codex','kimi-login']) {
  test(alias + ' · Pi account credentials, SDK request and SSE via local fetch replacement', async t => {
    const root = await mkdtemp(join(tmpdir(), 'pi-account-test-'))
    t.after(() => rm(root, {recursive:true,force:true}))
    const model = catalog(alias)[0]
    const store = accountStore(root, model.provider)
    const claims = { 'https://api.openai.com/auth': { chatgpt_account_id: 'example' } }
    // Synthetic, unsigned input for the local SDK parser only.
    const access = alias === 'openai-codex' ? 'demo.' + btoa(JSON.stringify(claims)) + '.demo' : 'demo'
    const calls = []
    const client = channel({provider:alias,modelId:model.id},
      {PI_AUTH_DIR:root,OPENAI_API_KEY:'never-use-this-key',KIMI_API_KEY:'never-use-this-key'},
      async (url, init) => {
        const req = new Request(url, init)
        calls.push(req)
        return response(alias === 'kimi-login' ? router : direct)
      })
    await assert.rejects(client.send(request), /login/)
    assert.equal(calls.length,0)
    await store.modify(model.provider, async () => ({
      type:'oauth', access, refresh:'demo', expires:Date.now()+3600_000
    }))
    const result = await client.send(request)
    assert.equal(result.text,'留白')
    assert.equal(calls.length,1)
    assert.equal(calls[0].headers.get('Authorization'),'Bearer ' + access)
    await store.delete(model.provider)
    await assert.rejects(client.send(request), /login/)
    assert.equal(calls.length,1)
  })
}

test('Anthropic API · real SDK sends native roles and parses text', async () => {
  const events = [
    { type:'message_start', message:{id:'demo',type:'message',role:'assistant',content:[],
      usage:{input_tokens:17,output_tokens:0}} },
    { type:'content_block_start',index:0,content_block:{type:'text',text:''} },
    { type:'content_block_delta',index:0,delta:{type:'text_delta',text:'寄出'} },
    { type:'content_block_stop',index:0 },
    { type:'message_delta',delta:{stop_reason:'end_turn'},usage:{output_tokens:2} },
    { type:'message_stop' }
  ]
  let wire
  const client = channel({provider:'anthropic',modelId:catalog('anthropic')[0].id},
    {ANTHROPIC_API_KEY:'example'},async(url,init)=>{
      const req = new Request(url,init)
      wire = { url:req.url, key:req.headers.get('x-api-key'), body:await req.json() }
      return new Response(events.map(e => 'event: '+e.type+'\ndata: '+JSON.stringify(e)+'\n\n').join(''),
        {headers:{'Content-Type':'text/event-stream'}})
    })
  const result = await client.send(request)
  assert.equal(wire.key,'example')
  assert.equal(new URL(wire.url).hostname,'api.anthropic.com')
  assert.equal(wire.body.messages.at(-1).role,'user')
  assert.equal(wire.body.messages.some(m=>m.role==='assistant'),true)
  assert.equal(result.text,'寄出')
})
