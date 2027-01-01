// Server-side helper. Only emit numeric counters, never prompt text.
export function estimateText(text) {
  if (typeof text !== 'string') throw new TypeError('Expected plain text')
  let ascii=0, cjk=0, other=0
  for (const c of text) {
    const n=c.codePointAt(0)
    if (n<=127) ascii++
    else if (/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/u.test(c)) cjk++
    else other++
  }
  return Math.ceil(ascii/4)+cjk+other*2
}

export function receipt({system='',checkpoint='',messages=[],dynamic='',tools=[],attachments=0}, usage=null, count=estimateText) {
  function number(n) {
    if(n==null) return null
    if(!Number.isSafeInteger(n)||n<0) throw new TypeError('Expected token count')
    return n
  }
  const sections={
    fixed:count(system),summary:count(checkpoint),
    history:messages.reduce((n,m)=>n+count(m.content),0),
    dynamic:count(dynamic),tools:tools.length?count(JSON.stringify(tools)):0,
    attachments:number(attachments)
  }
  for(const n of Object.values(sections)) number(n)
  return {sections, input_tokens:number(usage?.input),cached_input_tokens:number(usage?.read),output_tokens:number(usage?.output)}
}

// Adapter for Pi Move 0.2 generate(). Keep the request and response unchanged.
export async function withPanel(ai,input,defaultSystem='') {
  const observed={...input,system:input.system??defaultSystem}
  const response=await ai.generate(input)
  return {response,report:receipt(observed,response.usage)}
}
