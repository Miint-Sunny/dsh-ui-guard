import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 测试自己建的临时目录要在测试结束时删掉：每个测试文件放进子进程跑一遍，TMPDIR 指向一个空目录，跑完那里得是空的。 */
for (const name of ['guard.test.mjs', 'dictionaries.test.mjs', 'strings-sweep.test.mjs', 'index-cache.test.mjs']) {
  test(`11-18 ${name} 跑完不在临时目录里留东西`, t => {
    const tmp = mkdtempSync(join(tmpdir(), 'ui-guard-leakcheck-'))
    t.after(() => rmSync(tmp, { recursive: true, force: true }))
    const env = { ...process.env, TMPDIR: tmp }
    delete env.NODE_TEST_CONTEXT
    const run = spawnSync(process.execPath, ['--test', fileURLToPath(new URL(name, import.meta.url))], { encoding: 'utf8', env })
    assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`)
    // node-compile-cache 是 Node 自己的编译缓存目录，不是测试建的。
    assert.deepEqual(readdirSync(tmp).filter(entry => entry !== 'node-compile-cache'), [])
  })
}
