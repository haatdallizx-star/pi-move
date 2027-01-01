import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { check, current, contextFor, newDraft, applyDraft, readSource, portable, restore, MoveError } from './src/archive.js'
import { compact, plan, reply } from './src/continuity.js'
import { session, createFile } from './src/store.js'
import { demo } from './src/demo.js'

const [command, ...args] = process.argv.slice(2)
const env = process.env
const name = env.PI_CHAT || 'main'
const show = object => console.log(JSON.stringify(object, null, 2))
const help = `Pi Move · 本地单会话搬家
  demo                    离线演示，不读密钥或存盘
  import FILE             将 .json 或 .jsonl 导入空会话
  status                  查看版本、消息数与上轮实报
  preview                 在本机显示人格、接续点、最近原文
  plan                    查看分段范围和预计摘要请求数
  draft FILE [N]          导出可编辑的接续点草稿，覆盖前 N 条
  apply FILE              核对原文后启用草稿
  restore VERSION         恢复指定版本，0 表示全部原文
  export FILE             导出完整原文与当前接续点
  login PROVIDER          在本机为指定 Pi 账号渠道授权
  account PROVIDER        检查是否已保存授权，不请求模型
  logout PROVIDER         清除本机模板中这一渠道的登录
  models PROVIDER         查看本机 Pi 模型目录
  compact                 调用模型 · 手动分段摘要
  ask [TEXT]              调用模型 · 发送新消息，省略参数可从标准输入读取
  reply                   调用模型 · 续答导入时末尾未回复的用户消息

Node.js 24+。npm run pi -- <命令> 会读取 .env，同名系统环境变量优先。`
function summaryPlan() {
  return { keepTurns: Number(env.PI_KEEP_TURNS || 8), segmentBytes: Number(env.PI_SEGMENT_BYTES || 48000) }
}
async function persona() {
  return env.PI_PERSONA_FILE ? readFile(env.PI_PERSONA_FILE, 'utf8') : ''
}
function describe(state) {
  const through = current(state).through
  show({ chat: name, messages: state.messages.length, active: state.active, through,
    verbatim: state.messages.length - through,
    versions: state.revisions.map((r, i) => ({ version: i + 1, through: r.through })),
    lastChatInput: state.last?.input ?? null })
}
function pathArg() {
  check(args[0], '请指定文件路径')
  return args[0]
}
async function input() {
  if (args.length) return args.join(' ')
  if (process.stdin.isTTY) console.error('输入问题，然后换行并按 Ctrl+D 结束。')
  const chunks = []
  for await (const c of process.stdin) chunks.push(c)
  const question = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '')
  check(question.trim(), '问题为空')
  return question
}
async function main() {
  if (!command || ['help','-h','--help'].includes(command)) return console.log(help)
  if (command === 'demo') return demo()
  if (['login', 'account', 'logout'].includes(command)) {
    const { accountCommand } = await import('./src/login.js')
    return accountCommand(command, args[0] || env.PI_PROVIDER, env)
  }
  if (command === 'models') {
    const { catalog } = await import('./src/pi.js')
    return console.log(catalog(args[0] || env.PI_PROVIDER || 'openai', env).map(m => m.id).join('\n'))
  }
  const store = session('data', name)
  switch (command) {
    case 'import': {
      const path = pathArg()
      const raw = await readFile(path, 'utf8')
      const result = await store.update(() => readSource(raw, extname(path).toLowerCase() === '.jsonl'), true)
      if (result.report) show({ rollout: result.report })
      return describe(result.state)
    }
    case 'status': return describe(await store.read())
    case 'preview': return show(contextFor(await store.read(), await persona()))
    case 'plan': {
      const segments = plan(await store.read(), summaryPlan())
      return show({ requests: segments.length, ranges: segments.map(([a, b]) => [a + 1, b]) })
    }
    case 'draft': {
      const draft = newDraft(await store.read(), args[1] === undefined ? undefined : Number(args[1]))
      await createFile(pathArg(), draft)
      return console.log('草稿已保存。请编辑 text 并核对覆盖范围，再执行 apply。')
    }
    case 'apply': {
      const draft = JSON.parse(await readFile(pathArg(), 'utf8'))
      return describe((await store.update(s => ({ state: applyDraft(s, draft) }))).state)
    }
    case 'restore': return describe((await store.update(s => ({ state: restore(s, Number(args[0])) }))).state)
    case 'export': {
      await createFile(pathArg(), portable(await store.read()))
      return console.log('完整原文与当前接续点已导出。')
    }
    case 'compact':
    case 'reply':
    case 'ask': {
      const question = command === 'ask' ? await input() : undefined
      check(command === 'ask' || !args.length, '该命令无需额外参数')
      const { configure } = await import('./backend.js')
      const options = configure(env)
      let result
      if (command === 'compact') result = await store.update(s => compact(s, options))
      else {
        options.persona = await persona()
        result = await store.update(s => reply(s, question, options))
      }
      if (result.text) console.log(result.text)
      show({ summaries: result.receipts, chatUsage: result.usage ?? null })
      return describe(result.state)
    }
    default: throw new MoveError('未知命令。运行 node cli.js help 查看用法')
  }
}

main().catch(error => {
  const reason = error instanceof MoveError ? error.message
    : error instanceof SyntaxError ? '数据格式错误，请检查 JSON 文件'
    : ({ ENOENT: '找不到文件，先检查导入路径、会话名和人格文件', EEXIST: '目标文件已存在，请选用新文件名',
        ERR_MODULE_NOT_FOUND: '未安装 Pi SDK，先运行 npm ci --ignore-scripts' })[error.code]
  console.error('Pi Move · ' + (reason || '操作未完成，检查本地文件和渠道配置'))
  process.exitCode = 1
})
