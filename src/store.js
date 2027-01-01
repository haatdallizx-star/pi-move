import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { check, validateState, MoveError } from './archive.js'

const encode = object => JSON.stringify(object, null, 2) + '\n'
export async function createFile(path, data) {
  await writeFile(path, encode(data), { flag: 'wx', mode: 0o600 })
}

export function session(root, name) {
  check(/^[a-zA-Z0-9_-]{1,64}$/.test(name), 'PI_CHAT 请使用字母、数字、下划线或短横线')
  const dir = join(root, name)
  const path = join(dir, 'state.json')
  const lock = join(dir, 'busy.lock')
  async function read() {
    const raw = await readFile(path, 'utf8')
    return validateState(JSON.parse(raw))
  }
  async function update(fn, initial = false) {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    let file
    try { file = await open(lock, 'wx', 0o600) }
    catch (e) {
      if (e.code === 'EEXIST') throw new MoveError('会话正在写入。异常退出请参看 docs/reference.md 的锁恢复步骤')
      throw e
    }
    const temp = join(dir, randomUUID() + '.tmp')
    try {
      await file.writeFile(String(process.pid))
      const before = await read().catch(e => {
        if (initial && e.code === 'ENOENT') return null
        throw e
      })
      check(!initial || !before, '该会话已存在。请更换 PI_CHAT 以保留原件')
      const result = await fn(before)
      validateState(result.state)
      const handle = await open(temp, 'wx', 0o600)
      try {
        await handle.writeFile(encode(result.state))
        await handle.sync()
      } finally { await handle.close() }
      await rename(temp, path)
      return result
    } finally {
      await file.close()
      await rm(lock, { force: true })
      await rm(temp, { force: true })
    }
  }
  return { read, update, dir }
}
