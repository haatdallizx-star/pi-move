const segments=[
 ['history','对话原文','#18756a','这次送入的聊天记录，含本轮问题。'],
 ['fixed','固定指令','#96bc88','例如系统提示词和固定的人格设定。'],
 ['summary','接续摘要','#efa559','用来衔接早期对话的摘要。'],
 ['tools','工具定义','#8884bf','向模型声明的工具名称、用途和参数。'],
 ['dynamic','动态资料','#cf7380','本轮加入的记忆、检索结果、时间等。'],
 ['attachments','附件','#7ba8cf','由接入方提供的图片、文档等输入估算值。']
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
:host{display:block;--ink:#18332f;--soft:#577069;--line:#e0e8e3;color:var(--ink);font:14px/1.55 system-ui,"PingFang SC","Microsoft Yahei",sans-serif;font-variant-numeric:tabular-nums;container-type:inline-size}
*{box-sizing:border-box}button,select{font:inherit;color:inherit;cursor:pointer}button{border:0;background:none;padding:0}button:focus-visible,select:focus-visible{outline:2px solid #167968;outline-offset:2px}
.card{background:#fff;border-radius:22px;border:1px solid var(--line);padding:26px 30px;box-shadow:0 12px 44px #18332f08}
header,.meter,.legend,.title,.foot{display:flex;align-items:center;justify-content:space-between;gap:12px}h2,h3{margin:0;font-weight:650}h2{font-size:20px;letter-spacing:-.4px}h3{font-size:15px}.tag{font-size:11px;font-weight:550;color:#51736a;background:#eff5f1;border-radius:6px;padding:3px 7px}
select{border:1px solid var(--line);border-radius:9px;background:white;padding:7px 10px;font-size:13px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:15px;padding:22px 0 15px}.stat{display:grid;gap:5px}.stat+.stat{border-left:1px solid var(--line);padding-left:22px}.stat strong{font-size:clamp(20px,4cqw,31px);line-height:1.2;letter-spacing:-.7px;font-weight:620}.muted,.foot{color:var(--soft);font-size:12px}.meter{height:7px;background:#e6eeeb;border-radius:10px;overflow:hidden}.meter i{height:100%;background:#18756a;border-radius:10px}.legend{font-size:12px;color:var(--soft);margin:9px 0 21px}.legend b{color:#147668}
.details{border-top:1px solid var(--line);padding-top:20px}.chart{display:grid;grid-template-columns:41% 1fr;gap:18px;align-items:center;margin:16px 0}.ring{width:min(205px,92%);aspect-ratio:1;border-radius:50%;display:grid;place-items:center;justify-self:center}.middle{border-radius:50%;width:73%;height:73%;background:white;display:flex;flex-direction:column;align-items:center;justify-content:center}.middle b{font-size:clamp(20px,4cqw,27px);letter-spacing:-.8px}.row{display:grid;grid-template-columns:10px 1fr 64px 55px;align-items:center;width:100%;gap:9px;text-align:left;border-radius:9px;padding:9px 10px;font-size:13px}.row i{height:10px;border-radius:3px}.row b,.row small{text-align:right}.row b{font-weight:620}.row small{font-size:12px;color:var(--soft)}.row:hover,.row[aria-pressed=true]{background:#eff5f1}.note{background:#f5f8f6;border-radius:10px;padding:12px 15px;color:#47645d;font-size:13px}.note b{color:var(--ink)}.foot{margin-top:14px;line-height:1.65}.reset{white-space:nowrap;color:#156b5d}
@container(max-width:550px){.card{padding:18px 16px}.chart{grid-template-columns:1fr;gap:12px}.ring{width:165px}.stat+.stat{padding-left:10px}.stats{gap:6px}.title{gap:6px}h2{font-size:17px}.legend{gap:4px;flex-wrap:wrap}select{padding:6px}.row{padding:8px}.foot{align-items:start}.stat strong{font-size:clamp(16px,5.1cqw,23px)}.stat{overflow-wrap:anywhere}}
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
      <header><div class="title"><h2>上下文用量</h2><span class="tag">上游实报</span></div>
      <select aria-label="选择请求">${this.rows.map((_,i)=>'<option '+(i===this.index?'selected':'')+'>请求 '+(i+1)+' / '+this.rows.length+'</option>').join('')}</select></header>
      <div class="stats">${stat('输入 tokens',input)}${stat('其中缓存读取',cached)}${stat('输出 tokens',output)}</div>
      <div class="meter"><i style="width:${rate==='—'?'0%':rate}"></i></div>
      <div class="legend"><span>缓存读取占输入 <b>${rate}</b></span><span>其余输入 ${format(input==null||cached==null?null:input-cached)}</span></div>
      <div class="details"><header><div class="title"><h3>输入构成</h3><span class="tag">分项估算</span></div><button class="reset">查看全部</button></header>
      <div class="chart"><div class="ring" style="background:${sum?'conic-gradient('+colors.join(',')+')':'#e7eeea'}"><div class="middle"><span class="muted">${title}</span><b>${format(active<0?(sections.every(x=>x==null)?null:sum):sections[active])}</b><span class="muted">tokens</span></div></div>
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
