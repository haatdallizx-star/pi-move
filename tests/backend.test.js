import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createBackend, configure, readSource } from '../backend.js'
import { claudeLocal } from '../src/claude-local.js'
import { accountStore } from '../src/login.js'

const request = { system: '系统', checkpoint:'旧事', messages: [
  {role:'user',content:'红色'}, {role:'assistant',content:'好'}, {role:'user',content:'改成蓝色'}
] }
const fake = (config, fn) => createBackend(config, spec => ({
  id:spec.provider, send:async input=>fn(input,spec)
}))
test('generate lets a host keep its own messages and does not mutate or duplicate the last user turn', async () => {
  const app = fake({PI_PROVIDER:'example'}, item=>{
    assert.deepEqual(item.history,request.messages.slice(0,2))
    assert.equal(item.question,'改成蓝色')
    assert.equal(item.checkpoint,'旧事')
    assert.equal(item.system,'系统')
    return {text:'好'}
  })
  assert.deepEqual(await app.generate(request),{route:'example',text:'好',usage:null})
  assert.equal(request.messages.length,3)
  await assert.rejects(app.generate({...request,provider:'wrong'}),/字段/)
  await assert.rejects(app.generate({messages:request.messages.slice(0,2)}),/最后/)
  await assert.rejects(app.generate({messages:[]}),/消息/)
})
test('advance from empty, reuse the returned state, carry a corrected choice forward',async ()=>{
  let count = 0
  const app = fake({}, item => {
    assert.equal(item.history.length,count * 2)
    count++
    return {text:'好'}
  })
  const first = await app.advance({question:'红色'})
  const second = await app.advance({state:first.state,question:'蓝色'})
  assert.equal(second.state.messages.length,4)
  assert.equal(first.state.messages.length,2)
  await assert.rejects(app.advance({}),/首次/)
})
test('summary provider and chat provider use independent billing/caching settings',async ()=>{
  const configs=[]
  const app = fake({PI_PROVIDER:'openrouter',PI_TIER:'flex',PI_CACHE:'explicit-12h',
    PI_SUMMARY_PROVIDER:'openai-codex',PI_SUMMARY_MODEL:'demo',PI_KEEP_TURNS:'1'},(item,spec)=>{
    configs.push([spec.provider,spec.cache,spec.tier])
    return {text:item.purpose==='summary'?'灯塔已拆。':'好'}
  })
  const {state} = readSource(await readFile(new URL('../examples/letters.json',import.meta.url),'utf8'))
  const result=await app.compact(state)
  await app.advance({state:result.state,question:'还有呢'})
  assert.deepEqual(configs,[['openai-codex','provider','default'],['openrouter','explicit-12h','flex']])
  assert.throws(()=>configure({PI_PROVIDER:'openrouter', PI_SUMMARY_PROVIDER:'anthropic'}).summary,/模型|PI_SUMMARY_MODEL/)
})
test('Claude Code · stdin, isolated temp file, no exported API keys or shell commands', async ()=>{
  let folder
  const text = '$(echo demo)\n-quoted'
  const env = {PATH:'/bin',ANTHROPIC_API_KEY:'not-for-cli',OPENAI_API_KEY:'not-for-cli'}
  const client = claudeLocal('sonnet',env,async(args,stdin,cwd,childEnv)=>{
    assert.deepEqual(childEnv,{PATH:'/bin'})
    if(args[0]==='auth') return {loggedIn:true,authMethod:'claude.ai'}
    assert.ok(args.includes('-p') && !args.includes('--bare'))
    assert.equal(args.includes(text),false)
    assert.ok(stdin.endsWith(text))
    assert.match(stdin,/旧事/)
    assert.equal(await readFile(args[args.indexOf('--system-prompt-file')+1],'utf8'),'系统')
    folder=cwd
    return {subtype:'success',result:'完成',num_turns:1,usage:{input_tokens:17,cache_read_input_tokens:5,cache_creation_input_tokens:3,output_tokens:2}}
  })
  const result=await client.send({system:'系统',checkpoint:'旧事',history:request.messages,question:text})
  assert.equal(result.usage.input,25)
  await assert.rejects(stat(folder),{code:'ENOENT'})
})
test('Claude Code · a key-backed login cannot replace a requested personal plan',async ()=>{
  let calls=0
  const local=claudeLocal('sonnet',{},async()=>{calls++;return {loggedIn:true,authMethod:'api_key'}})
  await assert.rejects(local.send({}),/claude.ai/)
  assert.equal(calls,1)
})
test('OAuth store · serialized updates, error preserves prior version, isolated per provider',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'pi-login-test-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const a=accountStore(dir,'openai'), b=accountStore(dir,'openai')
  const other=accountStore(dir,'openai-codex')
  const update=async old=>({type:'oauth',version:(old?.version||0)+1})
  await Promise.all([a.modify('openai',update),b.modify('openai',update)])
  assert.equal((await a.read('openai')).version,2)
  assert.deepEqual(await other.list(),[])
  await assert.rejects(a.modify('openai',async()=>{throw Error('cancelled')}),/cancelled/)
  assert.equal((await a.read('openai')).version,2)
  if(process.platform!=='win32') assert.equal((await stat(join(dir,'openai.json'))).mode&0o777,0o600)
})
test('bridge · local JSON roundtrip, structured errors without copying input',()=>{
  function call(value,...flags){
    return spawnSync(process.execPath,[fileURLToPath(new URL('../bridge.js',import.meta.url)),'--demo',...flags],
      {input:JSON.stringify(value),encoding:'utf8'})
  }
  const out = call(request)
  assert.equal(out.status,0)
  assert.equal(JSON.parse(out.stdout).route,'offline-demo')
  const state = JSON.parse(call({question:'第一句'},'--advance').stdout).state
  assert.equal(state.messages.length,2)
  const bad = call({messages:[],apiKey:'example-secret'})
  assert.equal(bad.status,1)
  assert.doesNotMatch(bad.stderr,/example-secret/)
  assert.equal(bad.stdout,'')
})
