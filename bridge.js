// A single JSON request over local standard input. No HTTP listener or public login.
import { createBackend, MoveError } from './backend.js'
import { check } from './src/archive.js'

const fixture = () => ({
  id: 'offline-demo',
  async send({ history, question }) {
    return { text: '离线演练 · 收到 ' + history.length + ' 条历史和本轮 ' + [...question].length + ' 个字符。', usage: null }
  }
})
try {
  const args = process.argv.slice(2)
  const offline = args.includes('--demo')
  check(args.every(a => ['--demo','--advance'].includes(a)), '可选参数为 --demo 和 --advance')
  const chunks = []
  for await (const c of process.stdin) chunks.push(c)
  const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const backend = offline ? createBackend({}, fixture) : createBackend()
  const result = args.includes('--advance') ? await backend.advance(input) : await backend.generate(input)
  process.stdout.write(JSON.stringify(result) + '\n')
} catch (err) {
  process.stderr.write(JSON.stringify({ error: err instanceof MoveError ? err.message : '检查 JSON、依赖与服务端配置' }) + '\n')
  process.exitCode = 1
}
