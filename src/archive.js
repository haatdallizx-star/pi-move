import { createHash } from 'node:crypto'

export class MoveError extends Error {}
export function check(condition, text) {
  if (!condition) throw new MoveError(text)
}
export const filled = x => typeof x === 'string' && x.trim().length > 0
export const digest = x => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const validRole = x => x === 'user' || x === 'assistant'

function parse(text, label) {
  try { return JSON.parse(text) }
  catch { throw new MoveError(label + ' 不是有效 JSON') }
}

// Use just one event stream. Reading response_item as well would double-count turns.
function fromEvents(raw) {
  const messages = []
  let commentary = 0, sessions = 0, compactions = 0, events = 0
  for (const [n, line] of raw.split(/\r?\n/).entries()) {
    if (!line.trim()) continue
    const item = parse(line, '第 ' + (n + 1) + ' 行')
    const data = item?.payload
    check(item?.type && data, '缺少 rollout 事件字段，请转换为通用 JSON')
    if (item.type === 'session_meta') sessions++
    if (item.type === 'compacted') compactions++
    if (item.type !== 'event_msg') continue
    events++
    check(!['thread_rolled_back','turn_aborted','turn_cancelled'].includes(data.type),
      '源文件有回退或中断，请先从原应用导出确认过的可见消息 JSON')
    if (data.type === 'agent_message' && data.phase === 'commentary') {
      commentary++
      continue
    }
    if (!['user_message','agent_message'].includes(data.type)) continue
    check(!data.phase || data.phase === 'final_answer', '无法确认消息阶段，请改用通用 JSON')
    check(!['images','local_images','attachments','files','localImages'].some(k => data[k]?.length),
      '源文件包含附件，本版只处理纯文本。请另存原件并自行准备文字版')
    messages.push({ role: data.type === 'user_message' ? 'user' : 'assistant', content: data.message })
  }
  check(sessions <= 1, '发现多段会话，请分开导入')
  return { messages, report: { events, commentary, compactions, selected: messages.length } }
}

export function validateMessages(messages) {
  check(Array.isArray(messages) && messages.length, '没有可导入的文本消息')
  for (const [i, m] of messages.entries()) {
    check(validRole(m?.role) && filled(m.content) &&
      Object.keys(m).every(key => ['role','content'].includes(key)),
      '第 ' + (i + 1) + ' 条只接受 role (user/assistant) 和非空文本 content')
  }
}

// A cut is a count, not an array index. Keep at least one complete turn verbatim.
export function cuts(messages, after = 0) {
  const result = []
  for (let i = after + 1; i <= messages.length; i++) {
    if (messages[i-1].role === 'assistant' && (i === messages.length || messages[i].role === 'user'))
      result.push(i)
  }
  return result
}
export function prefixHash(messages, through) {
  return digest(messages.slice(0, through).map(m => [m.role, m.content]))
}
export function readSource(raw, rollout = false) {
  const input = raw.replace(/^\uFEFF/, '')
  const doc = rollout ? fromEvents(input) : parse(input, '导入文件')
  check(doc && Object.keys(doc).every(k => ['messages', 'checkpoint', ...(rollout ? ['report'] : [])].includes(k)),
    '请按示例提供单个会话的 messages 和可选 checkpoint')
  validateMessages(doc.messages)
  let state = { schema: 1, messages: doc.messages, revisions: [], active: 0, last: null }
  if (doc.checkpoint !== undefined) state = applyDraft(state, doc.checkpoint)
  return { state, report: doc.report }
}
export function current(state) {
  return state.revisions[state.active - 1] ?? { through: 0, text: '' }
}
export function contextFor(state, persona = '') {
  const { through, text } = current(state)
  return {
    system: persona,
    checkpoint: text,
    history: state.messages.slice(through)
  }
}
export function validateState(state) {
  check(state?.schema === 1 && Array.isArray(state.revisions), '无法识别数据版本')
  validateMessages(state.messages)
  check(Number.isSafeInteger(state.active) && state.active >= 0 && state.active <= state.revisions.length,
    '接续点版本无效')
  // Validate the selected prefix every time it becomes active.
  if (state.active) verifyDraft(state, current(state))
  return state
}
function verifyDraft(state, draft) {
  const { through, hash, text } = draft ?? {}
  check(cuts(state.messages).slice(0, -1).includes(through), '切点须在完整回合后，且保留至少一个完整回合')
  check(hash === prefixHash(state.messages, through), '原文与接续点不匹配，检查来源和切点')
  check(filled(text), '接续点正文为空')
}
export function newDraft(state, through = current(state).through) {
  const draft = { through, hash: prefixHash(state.messages, through), text: current(state).text }
  verifyDraft(state, { ...draft, text: 'draft' })
  // An edited boundary requires a fresh text, never silently extend the old summary.
  if (through !== current(state).through) draft.text = ''
  return draft
}
export function applyDraft(state, draft) {
  verifyDraft(state, draft)
  const { through, hash, text } = draft
  const revisions = [...state.revisions, { through, hash, text }]
  return { ...state, revisions, active: revisions.length, last: null }
}
export function restore(state, version) {
  return validateState({ ...state, active: version, last: null })
}
export function portable(state) {
  const output = { messages: state.messages }
  if (state.active) output.checkpoint = current(state)
  return output
}
