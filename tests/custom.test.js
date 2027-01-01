import test from 'node:test'
import assert from 'node:assert/strict'
import { channel, catalog } from '../src/pi.js'
const request={system:'固定',checkpoint:'旧事',history:[{role:'user',content:'前问'},{role:'assistant',content:'前答'}],question:'继续',purpose:'chat'}
const base={API_BASE_URL:'https://relay.example/v1',API_KEY:'example',PI_MODEL:'my-model'}
const item={type:'message',id:'msg_demo',role:'assistant',status:'completed',content:[{type:'output_text',text:'留白',annotations:[]}]}
const direct=[
 {type:'response.created',response:{id:'resp_demo'}},
 {type:'response.output_item.added',output_index:0,item:{...item,content:[]}},
 {type:'response.output_text.delta',output_index:0,delta:'留白'},
 {type:'response.output_item.done',output_index:0,item},
 {type:'response.completed',response:{id:'resp_demo',status:'completed',output:[item],usage:{input_tokens:110,input_tokens_details:{cached_tokens:80},output_tokens:3,total_tokens:113}}}
]
const chat=[
 {id:'fake',choices:[{index:0,delta:{role:'assistant',content:'留白'},finish_reason:null}]},
 {id:'fake',choices:[{index:0,delta:{},finish_reason:'stop'}],usage:{prompt_tokens:110,prompt_tokens_details:{cached_tokens:80},completion_tokens:3,total_tokens:113}}
]
const anthropic=[
 {type:'message_start',message:{id:'demo',type:'message',role:'assistant',content:[],usage:{input_tokens:17,output_tokens:0}}},
 {type:'content_block_start',index:0,content_block:{type:'text',text:''}},
 {type:'content_block_delta',index:0,delta:{type:'text_delta',text:'留白'}},
 {type:'content_block_stop',index:0},
 {type:'message_delta',delta:{stop_reason:'end_turn'},usage:{output_tokens:2}},
 {type:'message_stop'}
]
const google=[{candidates:[{content:{role:'model',parts:[{text:'留白'}]},finishReason:'STOP',index:0}],usageMetadata:{promptTokenCount:17,candidatesTokenCount:2,totalTokenCount:19}}]
const samples=[
 ['openai-completions','https://relay.example/prefix/v1','/prefix/v1/chat/completions',chat],
 ['openai-responses','https://relay.example/prefix/v1','/prefix/v1/responses',direct],
 ['anthropic-messages','https://relay.example/prefix','/prefix/v1/messages',anthropic],
 ['google-generative-ai','https://relay.example/prefix/v1beta','/prefix/v1beta/models/my-model:streamGenerateContent',google],
]
globalThis.fetch=async()=>{throw Error('unexpected real network')}
for(const [format,url,path,events] of samples){
 test('custom '+format+' · native SDK serialization and response',async()=>{
  const calls=[]
  const api=channel({provider:'custom',modelId:'my-model'},{...base,API_BASE_URL:url,API_FORMAT:format},async(u,init)=>{
   const req=new Request(u,init);calls.push({url:new URL(req.url),headers:req.headers,body:await req.json()})
   const data=events.map(e=>(format==='anthropic-messages'?'event: '+e.type+'\n':'')+'data: '+JSON.stringify(e)+'\n\n').join('')
   return new Response(data+(format==='openai-completions'?'data: [DONE]\n\n':''),{headers:{'Content-Type':'text/event-stream'}})
  })
  const result=await api.send(request)
  assert.equal(calls.length,1)
  assert.equal(calls[0].url.hostname,'relay.example')
  assert.equal(calls[0].url.pathname,path)
  assert.equal(result.text,'留白')
  const b=JSON.stringify(calls[0].body)
  assert.ok(b.includes('固定')&&b.includes('旧事')&&b.includes('前答')&&b.includes('继续'))
  assert.ok(!b.includes('example')&&!b.includes('prompt_cache_breakpoint')&&!b.includes('service_tier'))
  const h=calls[0].headers
  assert.ok(h.get('authorization')==='Bearer example'||h.get('x-api-key')==='example'||h.get('x-goog-api-key')==='example'||calls[0].url.searchParams.get('key')==='example')
 })
}
test('custom config rejects missing or invalid credentials and endpoint',()=>{
 for(const env of [{...base,API_KEY:''},{...base,API_BASE_URL:'http://relay.example/v1'},{...base,API_BASE_URL:'https://relay.example/v1?key=bad'},{...base,API_FORMAT:'unknown'}]){
  assert.throws(()=>channel({provider:'custom',modelId:'my-model'},env))
 }
 assert.throws(()=>channel({provider:'custom',modelId:'my-model',tier:'flex'},base))
 assert.equal(catalog('custom',base)[0].id,'my-model')
})
test('custom endpoint identity changes with endpoint and format',()=>{
 const one=channel({provider:'custom',modelId:'my-model'},base)
 const two=channel({provider:'custom',modelId:'my-model'},{...base,API_BASE_URL:'https://relay2.example/v1'})
 assert.notEqual(one.id,two.id)
 assert.ok(!one.id.includes('example'))
})
test('long history keeps the configured output limit in every custom format',async()=>{
 for(const [format,,,] of samples){
  let body
  const api=channel({provider:'custom',modelId:'my-model'},{...base,API_FORMAT:format},async(u,init)=>{
   body=await new Request(u,init).json()
   return new Response('{"error":{"message":"stop here"}}',{status:400,headers:{'Content-Type':'application/json'}})
  })
  await assert.rejects(api.send({...request,history:[{role:'user',content:'long '.repeat(140000)},request.history[1]]}))
  assert.equal(body.max_tokens??body.max_output_tokens??body.generationConfig?.maxOutputTokens,4096,format)
 }
})
test('a Claude account token is refused as an Anthropic API key',()=>{
 const modelId=catalog('anthropic')[0].id
 assert.throws(()=>channel({provider:'anthropic',modelId},{ANTHROPIC_API_KEY:'sk-ant-oat01-example'}),/API Key/)
 assert.throws(()=>channel({provider:'custom',modelId},{...base,API_KEY:' sk-ant-oat01-example'}),/API Key/)
})
