import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { session } from '../src/store.js'
import { readSource } from '../src/archive.js'

const cli = fileURLToPath(new URL('../cli.js', import.meta.url))
const sample = fileURLToPath(new URL('../examples/letters.json', import.meta.url))

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'pi-move-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('CLI · rehearsal from import through version restore and second window, no network', async t => {
  const cwd = await scratch(t)
  let name = 'first'
  const run = (args, success = true) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [cli, ...args], {
      cwd, encoding: 'utf8', env: { PI_CHAT: name, PI_KEEP_TURNS: '1' }
    })
    assert.equal(status, success ? 0 : 1, stderr)
    return success ? stdout : stderr
  }
  const manifest = () => JSON.parse(run(['status']))
  assert.match(run(['demo']), /新 2 条/)
  run(['import', sample])
  assert.match(run(['import', sample], false), /已存在/)
  assert.equal(manifest().messages, 6)
  assert.deepEqual(JSON.parse(run(['plan'])).ranges, [[1, 4]])
  run(['draft', 'draft.json', '4'])
  const path = join(cwd, 'draft.json')
  const draft = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(path, JSON.stringify({ ...draft, text: '改画邮筒' }))
  run(['apply', 'draft.json'])
  const preview = JSON.parse(run(['preview']))
  assert.equal(preview.history.length, 2)
  assert.equal(preview.checkpoint, '改画邮筒')
  run(['export', 'out.json'])
  run(['export', 'out.json'], false)
  run(['restore', '0'])
  assert.equal(manifest().verbatim, 6)
  run(['restore', '1'])
  assert.equal(manifest().verbatim, 2)
  name = 'second'
  run(['import', 'out.json'])
  assert.deepEqual(JSON.parse(run(['preview'])), preview)
  run(['restore', '0'])
  name = 'first'
  assert.equal(manifest().verbatim, 2)
})
test('storage · concurrent writer is rejected, failed write never replaces the archive', async t => {
  const store = session(await scratch(t), 'sample')
  const initial = readSource(await readFile(sample, 'utf8'))
  await store.update(() => initial, true)
  await assert.rejects(store.update(async () => {
    await assert.rejects(store.update(() => initial), /正在写入/)
    throw Error('model connection failed')
  }), /connection failed/)
  await assert.rejects(store.update(() => ({ state: { ...initial.state, active: 99 } })), /版本/)
  assert.deepEqual(await store.read(), initial.state)
  await store.update(() => initial)
})
test('storage · sessions stay in their own directory', () => {
  assert.throws(() => session('data', '../example'), /PI_CHAT/)
})
