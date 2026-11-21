import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
import { loadDshIndex } from '../lib/dsh-index.mjs'
import { writeTinyAsar } from './support/tiny-asar.mjs'

// 一个有中英文词条的微型 asar，让缓存测试在独立目录里读写真实索引。
function cacheFixture(t) {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'ui-guard-cache-'))
  const home = t.mock.method(os, 'homedir', () => root)
  syncBuiltinESMExports()
  t.after(() => {
    home.mock.restore()
    syncBuiltinESMExports()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const asar = join(root, 'app.asar')
  writeTinyAsar(asar)
  assert.equal(loadDshIndex(asar).byEn.get('copy')[0].zh, '复制')
  const dir = join(root, '.cache', 'dsh-ui-guard')
  const [name] = fs.readdirSync(dir)
  return { root, asar, dir, file: join(dir, name) }
}

test('中断留下的半个缓存可以从 asar 重建，后续读取仍得到相同词条', t => {
  const { asar, file } = cacheFixture(t)
  fs.writeFileSync(file, '{"app":')
  assert.equal(loadDshIndex(asar).byEn.get('copy')[0].zh, '复制')
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).terms[0].en, 'Copy')
})

test('冷缓存写到一半，另一名读者看不到半个 JSON，失败后可以重试', t => {
  const { root, asar, dir, file } = cacheFixture(t)
  fs.renameSync(file, join(root, 'previous.json'))
  const write = fs.writeFileSync
  let exposed
  const interrupted = t.mock.method(fs, 'writeFileSync', path => {
    write(path, '{"app":')
    exposed = fs.existsSync(file)
    throw new Error('模拟存储中断')
  })
  syncBuiltinESMExports()
  try {
    assert.throws(() => loadDshIndex(asar), /模拟存储中断/)
  } finally {
    interrupted.mock.restore()
    syncBuiltinESMExports()
  }
  assert.equal(exposed, false, '正在写的缓存提前出现在正式文件名下')
  assert.deepEqual(fs.readdirSync(dir), [])
  assert.equal(loadDshIndex(asar).byEn.get('copy')[0].zh, '复制')
})
