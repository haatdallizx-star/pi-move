import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  readSource, newDraft, applyDraft, current, contextFor, portable, restore, prefixHash
} from '../src/archive.js'
import { plan, compact, reply, shouldCompact } from '../src/continuity.js'

const read = name => readFile(new URL('../examples/' + name, import.meta.url), 'utf8')
const original = (await read('letters.json'))
const { state } = readSource(original)
const text = '灯塔已拆，改画旧邮筒。助手还欠一句寄语。'
const summary = { send: async () => ({ text }) }
const chat = { id: 'first', send: async () => ({ text: '回信', usage: { input: 128000 } }) }
const config = { chat, summary, keepTurns: 1, segmentBytes: 48000, autoAt: 128000 }
const questions = arr => JSON.stringify({ messages: arr })
const draft = { ...newDraft(state, 4), text }

test('rollout uses visible events once, excluding commentary and mirrors', async () => {
  const { state, report } = readSource(await read('rollout.jsonl'), true)
  assert.equal(state.messages.length, 4)
  assert.equal(report.commentary, 1)
  assert.match(state.messages.at(-1).content, /21/)
})
test('malformed, mixed-session, rollback, attachment input cannot silently pass', async () => {
  const raw = await read('rollout.jsonl')
  assert.throws(() => readSource(raw + raw, true), /多段/)
  assert.throws(() => readSource(raw + '{"type":"event_msg","payload":{"type":"thread_rolled_back"}}', true), /回退/)
  assert.throws(() => readSource(raw.replace('"user_message"', '"user_message","images":["fake"]'), true), /附件/)
  assert.throws(() => readSource(raw + 'invalid', true), /行/)
  for (const bad of [{ role: 'system', content: 'x' }, { role: 'user', content: '' },
    { role: 'user', content: 'x', files: [] }]) assert.throws(() => readSource(questions([bad])))
})
test('draft has exact source binding, coherent boundary, preserves original messages', () => {
  for (const count of [1, 3, 6, -1, 0]) assert.throws(() => newDraft(state, count))
  const first = applyDraft(state, draft)
  assert.equal(current(first).through, 4)
  assert.deepEqual(contextFor(first).history, state.messages.slice(4))
  assert.deepEqual(restore(first, 0).messages, state.messages)
  assert.equal(current(restore(first, 1)).text, text)
  const other = structuredClone(state)
  other.messages[0].content = '不同的窗口'
  assert.throws(() => applyDraft(other, draft), /不匹配/)
  assert.throws(() => restore(first, 42), /版本/)
  assert.throws(() => applyDraft(state, { ...draft, text: '  ' }), /为空/)
})
test('portable JSON roundtrips the entire archive with active checkpoint', () => {
  const first = applyDraft(state, draft)
  const second = applyDraft(first, { ...newDraft(first), text: '更正后的寄语' })
  const { state: imported } = readSource(JSON.stringify(portable(second)))
  assert.deepEqual(imported.messages, state.messages)
  assert.deepEqual(contextFor(imported), contextFor(second))
  assert.equal(imported.active, 1)
  assert.equal(current(restore(second, 1)).text, text)
})
test('plan is bounded by actual UTF-8 bytes, never splits a turn or the pending question', () => {
  const group = [state.messages[0], ...state.messages.slice(0, 2)]
  const messages = [...group, ...group, ...group, group[0]]
  const { state: s } = readSource(questions(messages))
  const size = Buffer.byteLength(JSON.stringify(group))
  assert.deepEqual(plan(s, { ...config, segmentBytes: size }), [[0, 3], [3, 6]])
  assert.deepEqual(plan(s, { ...config, segmentBytes: 2 * size - 1 }), [[0, 6]])
  assert.throws(() => plan(s, { ...config, segmentBytes: size - 1 }), /单个回合/)
  assert.throws(() => plan(s, { ...config, keepTurns: 0 }), /正整数/)
})
test('all segments must succeed, second receives the first, failure preserves state', async () => {
  const limit = Math.max(...[0, 2].map(i => Buffer.byteLength(JSON.stringify(state.messages.slice(i, i + 2)))))
  const seen = []
  const snapshot = structuredClone(state)
  const opts = { ...config, segmentBytes: limit, summary: { send: async r => {
    seen.push(JSON.parse(r.question))
    return { text: seen.length === 1 ? '约定写寄语，提议灯塔。' : '' }
  } } }
  await assert.rejects(compact(state, opts), /未得到/)
  assert.equal(seen.length, 2)
  assert.deepEqual(seen[1].messages, state.messages.slice(2, 4))
  assert.equal(seen[1].previous, '约定写寄语，提议灯塔。')
  assert.deepEqual(state, snapshot)
  const ok = await compact(state, { ...opts, summary })
  assert.equal(ok.receipts.length, 2)
  assert.equal(ok.state.active, 1)
  assert.equal(current(ok.state).hash, prefixHash(state.messages, 4))
})
test('reject pathologically short and non-shrinking summaries', async () => {
  const large = structuredClone(state)
  large.messages[0].content = 'a'.repeat(20000)
  for (const output of ['a'.repeat(178), 'a'.repeat(30000)]) {
    await assert.rejects(compact(large, { ...config, summary: { send: async () => ({ text: output }) } }),
      /摘要过短|没有缩短/)
  }
})
test('no auto compression on import, missing usage, changed model, edited persona or restored state', async () => {
  const opts = { ...config, persona: 'demo' }
  assert.equal(shouldCompact(state, opts), false)
  const previous = (await reply(state, '继续', opts)).state
  assert.equal(shouldCompact(previous, opts), true)
  assert.equal(shouldCompact(previous, { ...opts, autoAt: 128001 }), false)
  assert.equal(shouldCompact(previous, { ...opts, autoAt: 0 }), false)
  assert.equal(shouldCompact(previous, { ...opts, persona: 'changed' }), false)
  assert.equal(shouldCompact(previous, { ...opts, chat: { id: 'another' } }), false)
  assert.equal(shouldCompact(restore(previous, 0), opts), false)
  const changed = structuredClone(previous)
  changed.messages[0].content = 'edited'
  assert.equal(shouldCompact(changed, opts), false)
  const noUsage = await reply(previous, '继续', { ...opts, autoAt: 0,
    chat: { ...chat, send: async () => ({ text: '下一条' }) } })
  assert.equal(noUsage.state.last, null)
  const auto = await reply(previous, '继续', opts)
  assert.equal(current(auto.state).through, 6)
  assert.equal(auto.state.messages.length, 10)
  assert.equal(auto.receipts.length, 1)
})
test('when compaction fails auto reply never dispatches the main model', async () => {
  const previous = (await reply(state, '继续', config)).state
  let calls = 0
  await assert.rejects(reply(previous, '还记得吗', { ...config,
    chat: { ...chat, send: async () => { calls++ } }, summary: { send: async () => ({ text: '' }) }
  }), /未得到/)
  assert.equal(calls, 0)
  assert.equal(previous.active, 0)
})
test('reply to a pending imported question does not duplicate it', async () => {
  const pending = readSource(questions(state.messages.slice(0, 5))).state
  const out = await reply(pending, undefined, { ...config, chat: { id: 'pending', send: async r => {
    assert.equal(r.history.length, 4)
    assert.equal(r.question, state.messages[4].content)
    return { text: '好' }
  } } })
  assert.equal(out.state.messages.length, 6)
  await assert.rejects(reply(state, undefined, config), /本轮问题/)
})
