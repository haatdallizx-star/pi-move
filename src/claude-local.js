import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { check, filled, MoveError } from './archive.js'

// Local, personal Claude Code. No login proxy, no credential import, no shell.
function run(argv, stdin, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('claude', argv, { cwd, env, shell: false, timeout: 180000,
      stdio: ['pipe', 'pipe', 'ignore'] })
    let stdout = ''
    child.on('error', () => reject(new MoveError('未能启动 Claude Code。请检查 PATH 和安装状态')))
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stdin.on('error', () => {}) // a closed pipe is reported by the process exit
    child.stdin.end(stdin)
    child.on('close', code => {
      if (code === 0 || (argv[0] === 'auth' && code === 1)) {
        try { return resolve(JSON.parse(stdout)) } catch {}
      }
      reject(new MoveError('Claude Code 运行失败，请在同一系统账号下检查 claude auth status 和版本'))
    })
  })
}

function usageOf(u) {
  if (!Number.isSafeInteger(u?.input_tokens) || u.input_tokens < 0) return null
  const read = u.cache_read_input_tokens ?? 0
  const write = u.cache_creation_input_tokens ?? 0
  if (![read, write].every(n => Number.isSafeInteger(n) && n >= 0)) return null
  return { input: u.input_tokens + read + write, read, write, output: u.output_tokens ?? null }
}
export function claudeLocal(modelId, env, execute = run) {
  check(filled(modelId) && !modelId.startsWith('-'), 'claude-local 需要填写本机 CC 支持的 PI_MODEL')
  // Deliberately select the local plan, even if a sibling API route has a key.
  const keys = ['PATH','HOME','USER','USERPROFILE','APPDATA','LOCALAPPDATA','SystemRoot',
    'TMPDIR','TEMP','TMP','LANG','LC_ALL','HTTPS_PROXY','HTTP_PROXY','NO_PROXY',
    'https_proxy','http_proxy','no_proxy','NODE_EXTRA_CA_CERTS','CLAUDE_CONFIG_DIR','XDG_CONFIG_HOME']
  const local = Object.fromEntries(keys.filter(k => env[k]).map(k => [k, env[k]]))
  return {
    id: 'claude-local/' + modelId,
    async send({ system, checkpoint, history, question }) {
      const cwd = await mkdtemp(join(tmpdir(), 'pi-move-'))
      try {
        const status = await execute(['auth','status'], '', cwd, local)
        check(status?.loggedIn === true && status.authMethod === 'claude.ai',
          '本机 Claude Code 未确认使用 claude.ai 登录。请在同一账号运行 claude auth status')
        const args = ['-p','--model',modelId,'--output-format','json','--no-session-persistence',
          '--tools','','--strict-mcp-config','--disallowedTools','mcp__*','--disable-slash-commands',
          '--setting-sources','user']
        if (system) {
          const path = join(cwd, 'system.txt')
          await writeFile(path, system, { mode: 0o600, flag: 'wx' })
          args.push('--system-prompt-file', path)
        }
        // The CLI receives a single prompt. Make that distinction visible to callers.
        const stdin = checkpoint || history.length
          ? '此前对话资料（JSON）\n' + JSON.stringify({ checkpoint, history }) + '\n\n本轮用户消息\n' + question
          : question
        const r = await execute(args, stdin, cwd, local)
        check(!r?.is_error && r?.subtype === 'success' && filled(r.result), 'Claude Code 未返回完整回复')
        // CC may aggregate several requests. An aggregate must not trigger compaction.
        return { text: r.result, usage: r.num_turns === 1 ? usageOf(r.usage) : null }
      } finally { await rm(cwd, { recursive: true, force: true }) }
    }
  }
}
