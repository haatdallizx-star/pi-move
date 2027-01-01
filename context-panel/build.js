import {readFileSync,writeFileSync} from 'node:fs'
import {normalize} from './panel.js'
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const demo=JSON.parse(read('sample.json'))
normalize(demo)
writeFileSync(new URL('context-panel.html',import.meta.url),`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pi Move · 上下文面板</title>
<style>
body{margin:0;background:#f8f7f5;color:#26282d;font:14px system-ui,"PingFang SC",sans-serif}
main{max-width:720px;margin:5vh auto;padding:0 20px}
nav{display:flex;align-items:center;gap:16px;margin:0 4px 22px;color:#6c6e73}
strong{font-weight:500;margin-right:auto}span,footer{font-size:13px;color:#6c6e73}
button{border:0;background:none;padding:0;min-height:44px;font:inherit;color:#26282d;cursor:pointer}
footer{padding:16px 4px}p{color:#963725}p:empty{display:none}
</style>
<main><nav><strong>π　Pi Move</strong><span id="status">演示数据</span>
<button id="reset" hidden>恢复示例</button><button id="open">导入 JSON</button>
<input type="file" accept=".json" hidden></nav>
<p role="alert"></p><pi-context></pi-context>
<footer>文件仅在当前页面解析 · 支持单条请求或请求数组</footer></main>
<script>
${read('panel.js').replace(/^export /gm,'')}
const demo=${JSON.stringify(demo).replaceAll('<','\\u003c')}
const q=s=>document.querySelector(s)
function show(data){
 q('pi-context').data=data
 q('#status').textContent=data===demo?'演示数据':'本地数据'
 q('#reset').hidden=data===demo
 q('p').textContent=''
}
show(demo)
q('#open').onclick=()=>q('input').click()
q('#reset').onclick=()=>show(demo)
q('input').onchange=async e=>{
 const file=e.target.files[0]
 if(!file)return
 e.target.value=''
 try{show(JSON.parse(await file.text()))}
 catch(err){q('p').textContent=err instanceof SyntaxError?'无法解析 JSON，请检查文件格式。':err.message}
}
</script></html>`)
