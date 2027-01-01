import test from 'node:test'
import assert from 'node:assert/strict'
import {normalize} from './panel.js'
import {estimateText,receipt,withPanel} from './receipt.js'
test('只输出计数',()=>{
 const r=receipt({system:'private',messages:[{content:'hello'}]},null,s=>s.length)
 assert.equal(r.sections.history,5)
 assert.equal(r.sections.fixed,7)
 assert.equal(JSON.stringify(r).includes('private'),false)
 assert.equal(estimateText('abc中'),2)
})
test('缺失和零分开',()=>{
 const [r]=normalize({sections:{summary:0},text:'hidden'})
 assert.equal(r.sections[2],0)
 assert.equal(r.sections[0],null)
 assert.equal(r.complete,false)
 assert.equal(r.input,null)
 assert.ok(!('text' in r))
})
test('异常计数',()=>{
 for(const v of [-1,1.2,'0'])assert.throws(()=>normalize({sections:{tools:v}}))
 assert.throws(()=>normalize({sections:{tools:1},input_tokens:4,cached_input_tokens:5}))
})
test('只调用一次且不重复累加缓存',async()=>{
 const input={messages:[{content:'demo'}]}, response={usage:{input:10,read:7,output:2}}
 let calls=0
 const out=await withPanel({generate(x){calls++;assert.equal(x,input);return response}},input,'中文')
 assert.equal(out.response,response)
 assert.equal(out.report.sections.fixed,2)
 assert.equal(out.report.input_tokens,10)
 assert.equal(calls,1)
})
