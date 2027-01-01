import { builtinModels } from '@earendil-works/pi-ai/providers/all'
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { createInterface } from 'node:readline/promises'
import { check, MoveError } from './archive.js'

export const accountRoutes = Object.freeze({
  'openai-codex': 'openai-codex', chatgpt: 'openai', 'github-copilot': 'github-copilot',
  'kimi-login': 'kimi-coding'
})

// The SDK can rotate a refresh token during a request. Hold one lock per provider
// for the entire read/refresh/replace operation, including across CLI processes.
export function accountStore(directory, provider) {
  check(Object.values(accountRoutes).includes(provider), '未知账号类型')
  const root = resolve(directory || 'data/accounts')
  const file = join(root, provider + '.json')
  const lock = file + '.lock'
  function same(id) { check(provider === id, '账号渠道不匹配') }
  async function read(id) {
    same(id)
    let data
    try { data = await readFile(file, 'utf8') }
    catch (e) { if (e.code === 'ENOENT') return undefined; throw e }
    const cred = JSON.parse(data)
    check(cred?.type === 'oauth', '请用账号渠道重新登录')
    return cred
  }
  async function locked(fn, signal) {
    await mkdir(root, { recursive: true, mode: 0o700 })
    const start = Date.now()
    for (;;) {
      signal?.throwIfAborted()
      try { await mkdir(lock, { mode: 0o700 }); break }
      catch (e) {
        if (e.code !== 'EEXIST') throw e
        check(Date.now() - start < 30000, '账号正在刷新或上次登录异常退出，请检查账号目录锁')
        await delay(75, undefined, { signal })
      }
    }
    try { return await fn() }
    finally { await rm(lock, { recursive: true, force: true }) }
  }
  return {
    read,
    async list() { return (await read(provider)) ? [{ providerId: provider, type: 'oauth' }] : [] },
    async modify(id, fn, opts) {
      same(id)
      return locked(async () => {
        const old = await read(id)
        const next = await fn(old)
        if (next === undefined) return old
        check(next.type === 'oauth', '账号渠道只保存本次授权')
        const temp = file + '.' + randomUUID() + '.tmp'
        try {
          await writeFile(temp, JSON.stringify(next), { flag: 'wx', mode: 0o600 })
          await chmod(temp, 0o600)
          await rename(temp, file)
        } finally { await rm(temp, { force: true }) }
        return next
      }, opts?.signal)
    },
    async delete(id, opts) {
      same(id)
      return locked(() => rm(file, { force: true }), opts?.signal)
    }
  }
}

export function accountClient(provider, directory) {
  // No ambient API key fallback, including after a failed refresh or logout.
  return builtinModels({
    credentials: accountStore(directory, provider),
    authContext: { env: async () => undefined, fileExists: async () => false }
  })
}

export async function accountCommand(action, alias, env) {
  check(Object.hasOwn(accountRoutes, alias), '请选择 ' + Object.keys(accountRoutes).join('、'))
  const provider = accountRoutes[alias]
  const dir = resolve(env.PI_AUTH_DIR || 'data/accounts')
  const sdk = accountClient(provider, dir)
  if (action === 'logout') {
    await sdk.logout(provider)
    console.log('已清除这个渠道保存在模板里的授权。')
    return
  }
  if (action === 'account') {
    const ready = (await sdk.checkAuth(provider))?.type === 'oauth'
    console.log(alias, ready ? '已保存账号授权，尚未验证在线额度' : '未登录')
    return
  }
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const path = join(dir, 'installation-id')
  await writeFile(path, randomUUID(), { flag: 'wx', mode: 0o600 }).catch(e => {
    if (e.code !== 'EEXIST') throw e
  })
  const device = await readFile(path, 'utf8')
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const cancel = new AbortController()
  rl.on('SIGINT', () => cancel.abort())
  try {
    await sdk.login(provider, 'oauth', {
      signal: cancel.signal,
      async prompt(p) {
        if (p.type === 'select') {
          p.options.forEach((o, i) => console.log(i + 1, o.label))
          const selected = await rl.question(p.message + ' ', { signal: p.signal ?? cancel.signal })
          const option = p.options[Number(selected) - 1]
          check(option, '选项无效')
          return option.id
        }
        return (await rl.question(p.message + ' ', { signal: p.signal ?? cancel.signal })).trim()
      },
      notify(e) {
        if (e.type === 'auth_url') console.log(e.url, e.instructions ?? '')
        else if (e.type === 'device_code') console.log(e.verificationUri, e.userCode)
        else if (e.message) console.log(e.message)
      }
    }, { getDeviceId: () => device, agentName: 'pi-move' })
    console.log('登录完成 · ' + alias)
  } catch { throw new MoveError('账号授权未完成。请核对终端登录提示及网络') }
  finally { rl.close() }
}
