import {readFileSync,writeFileSync} from 'node:fs'
import {normalize} from './panel.js'
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const demo=JSON.parse(read('sample.json'))
normalize(demo)
writeFileSync(new URL('context-panel.html',import.meta.url),`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pi Move · 上下文面板</title>
<style>
body{margin:0;background:#f3f6f3;color:#205148;font:14px system-ui,sans-serif}
main{max-width:730px;margin:5vh auto;padding:0 12px}
nav{display:flex;align-items:center;gap:12px;margin:0 4px 18px}
strong{font-size:17px;margin-right:auto}span,footer{font-size:12px;color:#577069}
button{border:1px solid #cbdcd4;border-radius:9px;padding:8px 12px;background:white;color:inherit;cursor:pointer}
footer{text-align:center;padding:16px}p{color:#963725}p:empty{display:none}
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
