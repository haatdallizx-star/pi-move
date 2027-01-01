import { readFile } from 'node:fs/promises'
import { readSource, contextFor, restore, check, digest, MoveError } from './archive.js'
import { compact, reply } from './continuity.js'

export async function demo() {
  const raw = await readFile(new URL('../examples/letters.json', import.meta.url), 'utf8')
  const { state } = readSource(raw)
  console.log('离线演示 · 虚构明信片对话 · 固定模拟回答 · 不写文件')
  const config = { keepTurns: 1, segmentBytes: 48000, autoAt: 0 }
  const original = digest(state)
  console.log('1 / 导入 ' + state.messages.length + ' 条原文，首次提议画灯塔。')
  try {
    await compact(state, { ...config, summary: { send: async () => ({ text: '好的' }) } })
    throw Error('预期拒绝异常摘要')
  } catch (e) {
    if (!(e instanceof MoveError) || !e.message.includes('过短')) throw e
    check(original === digest(state), '失败后原文发生变化')
    console.log('2 / 故意返回“好的”。摘要过短，原会话保持不变。')
  }
  const summary = { send: async () => ({
    text: '用户给三年后的自己寄明信片。灯塔已拆，改画尚在的旧邮筒。助手答应写一句简短的背面寄语。'
  }) }
  const staged = await compact(state, { ...config, summary })
  const view = contextFor(staged.state)
  console.log('3 / 生成接续点，保留最近 ' + view.history.length + ' 条原文。')
  console.log('    ' + view.checkpoint)
  console.log('    ' + view.history[0].content)
  const chat = { id: 'offline', async send({ checkpoint, history }) {
    check(checkpoint.includes('旧邮筒') && history[0].content.includes('右下角'), '上下文组装有误')
    return { text: '右下角留给邮票。背面我想写“愿你路过那只旧邮筒时，还记得给今天回信。”' }
  } }
  const question = '你欠我的那句话想好了吗？'
  const answer = await reply(staged.state, question, { ...config, chat })
  console.log('4 / ' + question + '\n    ' + answer.text)
  const reverted = restore(answer.state, 0)
  check(contextFor(reverted).history.length === 8, '回退丢失消息')
  console.log('5 / 回退到无摘要版本，原 6 条和新 2 条都在。')
}
