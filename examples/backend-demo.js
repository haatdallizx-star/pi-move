// No key or account needed. Swap out the fixture only after testing your own message mapping.
import assert from 'node:assert/strict'
import { createBackend } from '../backend.js'

const demo = createBackend({}, () => ({
  id: 'offline-demo',
  async send({ question, history, checkpoint }) {
    assert.equal(question, '你还欠我什么？')
    assert.equal(history.length, 2)
    assert.match(checkpoint, /旧邮筒/)
    return { text: '我还欠你一句寄语。', usage: null }
  }
}))
const messages = [
  {role:'user',content:'右下角留给邮票。'},
  {role:'assistant',content:'好，我答应写一句寄语。'},
  {role:'user',content:'你还欠我什么？'}
]
const response = await demo.generate({
  checkpoint:'画面从灯塔改成旧邮筒。',
  messages
})
assert.equal(messages.length,3)
console.log('本地模拟 ·', response.route, response.text)
