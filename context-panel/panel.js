const segments=[
 ['history','对话原文','#2f3a4f','这次送入的聊天记录，含本轮问题。'],
 ['fixed','固定指令','#8ea4c0','例如系统提示词和固定的人格设定。'],
 ['summary','接续摘要','#d3a65c','用来衔接早期对话的摘要。'],
 ['tools','工具定义','#a294b8','向模型声明的工具名称、用途和参数。'],
 ['dynamic','动态资料','#c98592','本轮加入的记忆、检索结果、时间等。'],
 ['attachments','附件','#9fb09a','由接入方提供的图片、文档等输入估算值。']
]
const format=n=>n==null?'—':n.toLocaleString('en-US')
const percent=(n,d)=>n==null||!d?'—':(100*n/d).toFixed(1)+'%'
const valid=n=>n===null||Number.isSafeInteger(n)&&n>=0

export function normalize(raw){
  const rows=Array.isArray(raw)?raw:[raw]
  if(!rows.length) throw Error('没有请求记录')
  return rows.map((r,i)=>{
    const fail=()=>{throw Error('第 '+(i+1)+' 条记录格式错误，请核对 sections 和用量字段')}
    if(!r?.sections||!segments.some(([k])=>Object.hasOwn(r.sections,k)))fail()
    const sections=segments.map(([k])=>r.sections[k]??null)
    const input=r.input_tokens??null, cached=r.cached_input_tokens??null, output=r.output_tokens??null
    if(![...sections,input,cached,output].every(valid)||input!=null&&cached!=null&&cached>input)fail()
    const sum=sections.reduce((a,b)=>a+(b??0),0)
    if(!valid(sum))fail()
    return {sections,input,cached,output,sum,complete:!sections.includes(null)}
  })
}

const css=`
:host{display:block;--ink:#26282d;--soft:#6c6e73;--line:#e6e4df;color:var(--ink);font:14px/1.55 system-ui,"PingFang SC","Microsoft Yahei",sans-serif;font-variant-numeric:tabular-nums;container-type:inline-size}
*{box-sizing:border-box}button,select{font:inherit;color:inherit;cursor:pointer}button{border:0;background:none;padding:0}button:focus-visible,select:focus-visible{outline:2px solid #2f3a4f;outline-offset:2px}
.card{background:#f8f7f5;padding:6px 4px}
header,.meter,.legend,.title,.foot{display:flex;align-items:center;justify-content:space-between;gap:12px}h2,h3{margin:0;font-weight:600}h2{font-size:22px}h3{font-size:16px}.tag{white-space:nowrap;font-size:12px;color:var(--soft)}
select{border:0;background:none;padding:12px 0;font-size:14px;color:var(--soft)}
.stats{display:flex;align-items:baseline;gap:44px;padding:20px 0 20px}.stat{display:grid;gap:2px}.stat strong{font-size:24px;line-height:1.2;font-weight:400}.stat:first-child strong{font-size:clamp(40px,9cqw,56px);line-height:1.05;font-weight:300;letter-spacing:-1.5px}.muted,.foot{color:var(--soft);font-size:13px}.meter{height:3px;background:var(--line);border-radius:3px;overflow:hidden}.meter i{height:100%;background:var(--ink);border-radius:3px}.legend{font-size:13px;color:var(--soft);margin:10px 0 40px}.legend b{color:var(--ink);font-weight:600}
.chart{display:grid;grid-template-columns:42% 1fr;gap:36px;align-items:center;margin:20px 0 14px}.ring{width:min(250px,100%);aspect-ratio:1;border-radius:50%;display:grid;place-items:center;justify-self:center}.middle{border-radius:50%;width:84%;height:84%;background:#f8f7f5;display:flex;flex-direction:column;align-items:center;justify-content:center}.middle b{font-size:clamp(28px,6cqw,36px);line-height:1.25;font-weight:300;letter-spacing:-1px}.row{display:grid;grid-template-columns:9px 1fr 64px 52px;align-items:center;width:100%;min-height:44px;gap:12px;text-align:left;padding:0;font-size:15px;transition:opacity .15s}.row i{height:9px;border-radius:50%}.row b,.row small{text-align:right}.row b{font-weight:500}.row small{font-size:13px;color:var(--soft)}.row:hover{opacity:.65}.row[aria-pressed=true] span{font-weight:600}.note{min-height:44px;padding:12px 0;color:var(--soft);font-size:14px}.note b{color:var(--ink);font-weight:600}.foot{line-height:1.65}.reset{white-space:nowrap;color:var(--soft);min-height:44px}
@container(max-width:550px){h2{font-size:17px;white-space:nowrap}.title{gap:8px}.chart{grid-template-columns:1fr;gap:20px}.ring{width:220px}.stats{gap:24px;justify-content:space-between}.stat strong{font-size:20px}.stat{white-space:nowrap}.legend{flex-wrap:wrap;margin-bottom:28px}}
`
export class PiContextPanel extends (globalThis.HTMLElement??class{}){
  constructor(){super();this.attachShadow({mode:'open'})}
  connectedCallback(){if(!this.rows)this.shadowRoot.textContent='等待用量记录'}
  set data(raw){this.rows=normalize(raw);this.index=this.rows.length-1;this.selected=-1;this.paint()}
  paint(){
    const {sections,input,cached,output,sum,complete}=this.rows[this.index]
    const active=this.selected
    const rate=percent(cached,input)
    let start=0
    const colors=segments.map(([,name,c],i)=>{
      const end=start+(sections[i]??0)/sum*100
      const color=active<0||active===i?c:c+'40'
      const str=color+' '+start+'% '+end+'%'
      start=end
      return str
    })
    const title=active<0?(complete?'估算合计':'已知部分'):segments[active][1]
    const stat=(label,n)=>'<div class="stat"><span class="muted">'+label+'</span><strong>'+format(n)+'</strong></div>'
    const row=(n,i)=>`<button class="row" aria-pressed="${i===active}"><i style="background:${segments[i][2]}"></i><span>${segments[i][1]}</span><b>${format(n)}</b><small>${complete?percent(n,sum):'—'}</small></button>`
    this.shadowRoot.innerHTML=`<style>${css}</style><section class="card">
      <header><div class="title"><h2>这一轮，TA 看见了什么</h2><span class="tag">上游实报</span></div>
      <select aria-label="选择请求">${this.rows.map((_,i)=>'<option '+(i===this.index?'selected':'')+'>请求 '+(i+1)+' / '+this.rows.length+'</option>').join('')}</select></header>
      <div class="stats">${stat('输入 tokens',input)}${stat('其中缓存读取',cached)}${stat('输出 tokens',output)}</div>
      <div class="meter"><i style="width:${rate==='—'?'0%':rate}"></i></div>
      <div class="legend"><span>缓存读取占输入 <b>${rate}</b></span><span>其余输入 ${format(input==null||cached==null?null:input-cached)}</span></div>
      <div class="details"><header><div class="title"><h3>输入构成</h3><span class="tag">分项估算</span></div><button class="reset">查看全部</button></header>
      <div class="chart"><div class="ring" style="background:${sum?'conic-gradient('+colors.join(',')+')':'#e6e4df'}"><div class="middle"><span class="muted">${title}</span><b>${format(active<0?(sections.every(x=>x==null)?null:sum):sections[active])}</b><span class="muted">tokens</span></div></div>
      <div>${sections.map(row).join('')}</div></div>
      <div class="note" aria-live="polite">${active<0?(complete?'点击任一板块，查看它在这次请求里包含什么。':'部分板块缺少数据。圆环只显示已知部分，暂不计算占比。'):'<b>'+segments[active][1]+'</b>　'+segments[active][3]}</div>
      <div class="foot">分项按本地规则估算，合计可能与实报不同。缺失值显示为 —，不计作 0。</div></div></section>`
    const root=this.shadowRoot, pick=root.querySelector('select')
    pick.onchange=()=>{this.index=pick.selectedIndex;this.selected=-1;this.paint();root.querySelector('select').focus()}
    root.querySelectorAll('.row').forEach((b,i)=>b.onclick=()=>{this.selected=active===i?-1:i;this.paint();root.querySelectorAll('.row')[i].focus({preventScroll:true})})
    root.querySelector('.reset').onclick=()=>{this.selected=-1;this.paint();root.querySelector('.reset').focus({preventScroll:true})}
  }
}
if(globalThis.customElements&&!customElements.get('pi-context'))customElements.define('pi-context',PiContextPanel)
