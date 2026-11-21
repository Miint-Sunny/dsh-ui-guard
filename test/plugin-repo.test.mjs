/**
 * 插件仓库怎么接守卫（chore#224）：index.mjs 导出 locateAppAsar 和 runGuardTest。README「接进一个仓库」里照抄的测试文件
 * 先找 DSH_UI_GUARD_PATH，再找开发依赖 dsh-ui-guard，都没有就跳过；找到了守卫，runGuardTest 在没有 App 时跳过并写明原因，
 * 查出要改的就失败。App 用 DSH_APP_ASAR 模拟：指向不存在的文件是没装 App，指向测试自己写的小 app.asar 是装了 App。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as guard from '../index.mjs'
import { locateAppAsar } from '../lib/dsh-index.mjs'
import { writeTinyAsar } from './support/tiny-asar.mjs'

const guardRoot = fileURLToPath(new URL('..', import.meta.url))
/** 和小 app.asar 里的词条一致；「启明星」是 DSH 没有的短标签，只算建议。 */
const CLEAN = "const zh = { 'menu.copy': '复制', 'star.name': '启明星' }\nconst en = { 'menu.copy': 'Copy', 'star.name': 'Morning star' }\n"
/** 第 1 行的「没找到」是已登记的错误写法。 */
const WRONG = "const zh = { 'menu.copy': '复制', 'search.empty': '没找到' }\nconst en = { 'menu.copy': 'Copy', 'search.empty': 'Not found' }\n"

/** 一个临时目录，测试结束时删掉。 */
function tempDir(t, prefix) {
  const dir = fs.mkdtempSync(join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

/** 一个插件仓库：根目录的 ui-guard.json 和一本词典 client.js。 */
function pluginRepo(t, { client = CLEAN, config = { sources: ['client.js'] } } = {}) {
  const repo = tempDir(t, 'ui-guard-plugin-')
  fs.writeFileSync(join(repo, 'client.js'), client)
  fs.writeFileSync(join(repo, 'ui-guard.json'), JSON.stringify(config))
  return repo
}

/** 一个装了 App 的样子：小 app.asar 的路径。 */
function tinyApp(t) {
  const asar = join(tempDir(t, 'ui-guard-app-'), 'app.asar')
  writeTinyAsar(asar)
  return asar
}

/** 一个不存在的 app.asar 路径。 */
const missingApp = t => join(tempDir(t, 'ui-guard-noapp-'), 'app.asar')

/** 这个测试里把 DSH_APP_ASAR 设成 asar（undefined 是去掉），家目录换成临时目录，索引缓存不写进真的 ~/.cache。 */
function useApp(t, asar) {
  const saved = process.env.DSH_APP_ASAR
  if (asar === undefined) delete process.env.DSH_APP_ASAR
  else process.env.DSH_APP_ASAR = asar
  const home = tempDir(t, 'ui-guard-home-')
  const mock = t.mock.method(os, 'homedir', () => home)
  syncBuiltinESMExports()
  t.after(() => {
    if (saved === undefined) delete process.env.DSH_APP_ASAR
    else process.env.DSH_APP_ASAR = saved
    mock.mock.restore()
    syncBuiltinESMExports()
  })
}

/** 代替 node:test 的测试上下文，记下 skip 的原因。 */
function fakeContext() {
  const skipped = []
  return { skipped, skip: reason => { skipped.push(reason) } }
}

test('index.mjs 导出 locateAppAsar：和 lib/dsh-index.mjs 的是同一个函数，找不到时 path 为 undefined', t => {
  assert.equal(guard.locateAppAsar, locateAppAsar)
  const missing = missingApp(t)
  assert.deepEqual(guard.locateAppAsar({ env: { DSH_APP_ASAR: missing } }), { path: undefined, tried: [{ path: missing, from: '环境变量 DSH_APP_ASAR' }] })
  const asar = tinyApp(t)
  assert.equal(guard.locateAppAsar({ env: { DSH_APP_ASAR: asar } }).path, asar)
})

test('runGuardTest：DSH_APP_ASAR 指向不存在的文件时跳过，原因写明这个路径；仓库里有要改的也不查', t => {
  const missing = missingApp(t)
  useApp(t, missing)
  const context = fakeContext()
  guard.runGuardTest(context, pluginRepo(t, { client: WRONG }))
  assert.equal(context.skipped.length, 1)
  assert.match(context.skipped[0], /DSH_APP_ASAR 指定的 app\.asar 不存在/)
  assert.ok(context.skipped[0].includes(missing), context.skipped[0])
})

test('runGuardTest：默认位置找不到 App 时跳过，写明没装 DSH App、找过的位置，以及可以用 DSH_APP_ASAR 指定', t => {
  useApp(t, undefined)
  const repo = pluginRepo(t)
  const exists = fs.existsSync
  const mock = t.mock.method(fs, 'existsSync', path => !String(path).endsWith('app.asar') && exists(path))
  syncBuiltinESMExports()
  const context = fakeContext()
  let tried
  try {
    tried = locateAppAsar().tried
    guard.runGuardTest(context, repo)
  } finally {
    mock.mock.restore()
    syncBuiltinESMExports()
  }
  assert.equal(context.skipped.length, 1)
  assert.match(context.skipped[0], /没装 DSH App/)
  assert.match(context.skipped[0], /DSH_APP_ASAR/)
  for (const item of tried) assert.ok(context.skipped[0].includes(item.path), `原因里要有 ${item.path}`)
})

test('runGuardTest：找到 App、没有要改的时通过，不跳过；建议不算要改；仓库写成路径或 file: URL 都行', t => {
  useApp(t, tinyApp(t))
  const repo = pluginRepo(t)
  for (const target of [repo, pathToFileURL(`${repo}/`)]) {
    const context = fakeContext()
    guard.runGuardTest(context, target)
    assert.deepEqual(context.skipped, [])
  }
})

test('runGuardTest：查出要改的时失败，逐条写出文件、行、规则和该怎么改', t => {
  useApp(t, tinyApp(t))
  const context = fakeContext()
  assert.throws(() => guard.runGuardTest(context, pluginRepo(t, { client: WRONG })), error => {
    assert.ok(error instanceof assert.AssertionError, String(error))
    assert.match(error.message, /dsh-ui-guard：1 处要改/)
    assert.match(error.message, /client\.js:1 \[term\] 「没找到」（search\.empty）：写「未找到」/)
    assert.doesNotMatch(error.message, /term-new/)
    return true
  })
  assert.deepEqual(context.skipped, [])
})

test('runGuardTest：ui-guard.json 写错时没装 App 也报错，不跳过', t => {
  useApp(t, missingApp(t))
  const context = fakeContext()
  assert.throws(() => guard.runGuardTest(context, tempDir(t, 'ui-guard-plugin-')), /没有 ui-guard\.json/)
  assert.throws(() => guard.runGuardTest(context, pluginRepo(t, { config: { sources: ['missing.js'] } })), /missing\.js 不存在/)
  assert.throws(() => guard.runGuardTest(context, pluginRepo(t, { config: { sources: ['client.js'], localPages: 'docs/mocks' } })), /localPages 要写成数组/)
  assert.deepEqual(context.skipped, [])
})

test('localPages：存在的才查，查法和 pages 一样；不存在不报错；pages 里的不存在照样报错', t => {
  useApp(t, tinyApp(t))
  const repo = pluginRepo(t, { config: { sources: ['client.js'], localPages: ['docs/mocks'] } })
  assert.deepEqual(guard.runGuard(repo), [])
  guard.runGuardTest(fakeContext(), repo)
  fs.mkdirSync(join(repo, 'docs', 'mocks'), { recursive: true })
  fs.writeFileSync(join(repo, 'docs', 'mocks', 'a.html'), '<p style="font-size:10px">复制</p>')
  assert.deepEqual(guard.runGuard(repo).map(finding => [finding.file, finding.rule]), [[join('docs', 'mocks', 'a.html'), 'font-size']])
  assert.throws(() => guard.runGuardTest(fakeContext(), repo), /docs[\\/]mocks[\\/]a\.html:1 \[font-size\]/)
  fs.writeFileSync(join(repo, 'ui-guard.json'), JSON.stringify({ sources: ['client.js'], pages: ['docs/drafts'] }))
  assert.throws(() => guard.runGuard(repo), /docs\/drafts 不存在/)
})

/** README 里给插件仓库照抄的测试文件：调 runGuardTest 的那一段 js，只能有一段。 */
function snippet(readme) {
  const text = fs.readFileSync(join(guardRoot, readme), 'utf8')
  const blocks = [...text.matchAll(/```js\n([\s\S]*?)```/g)].map(match => match[1]).filter(code => code.includes('runGuardTest'))
  assert.equal(blocks.length, 1, `${readme} 里要有且只有一段调 runGuardTest 的测试文件`)
  return blocks[0]
}

/** 一个照 README 接好的插件仓库：test/ui-guard.test.mjs 是照抄的那段。 */
function snippetRepo(t, readme, client = CLEAN) {
  const repo = pluginRepo(t, { client })
  fs.mkdirSync(join(repo, 'test'))
  fs.writeFileSync(join(repo, 'test', 'ui-guard.test.mjs'), snippet(readme))
  return repo
}

/** 在插件仓库里跑照抄的测试文件，vars 是要设的环境变量，其余的 DSH_UI_GUARD_PATH、DSH_APP_ASAR 去掉；家目录换成临时目录。 */
function runSnippet(t, repo, vars = {}) {
  const home = tempDir(t, 'ui-guard-home-')
  const env = { ...process.env, HOME: home, USERPROFILE: home }
  // 外层 node --test 给子进程设的；留着的话，里面的测试结果会写成序列化格式。
  delete env.NODE_TEST_CONTEXT
  delete env.DSH_UI_GUARD_PATH
  delete env.DSH_APP_ASAR
  const run = spawnSync(process.execPath, ['--test-reporter=tap', join('test', 'ui-guard.test.mjs')], { cwd: repo, env: { ...env, ...vars }, encoding: 'utf8', timeout: 30_000 })
  return { status: run.status, out: `${run.stdout}\n${run.stderr}` }
}

for (const readme of ['README.md', 'README.en.md']) {
  test(`${readme} 照抄的测试文件：找不到守卫时跳过，提示先 npm ci`, t => {
    const run = runSnippet(t, snippetRepo(t, readme))
    assert.equal(run.status, 0, run.out)
    assert.match(run.out, /^ok 1 - .* # SKIP .*npm ci/m)
  })

  test(`${readme} 照抄的测试文件：DSH_UI_GUARD_PATH 指的文件不存在时失败，不跳过`, t => {
    const run = runSnippet(t, snippetRepo(t, readme), { DSH_UI_GUARD_PATH: join(tempDir(t, 'ui-guard-none-'), 'index.mjs') })
    assert.equal(run.status, 1, run.out)
    assert.match(run.out, /^not ok 1 - /m)
  })

  test(`${readme} 照抄的测试文件：用 DSH_UI_GUARD_PATH 或开发依赖找到守卫、没有 App 时跳过，写明原因`, t => {
    const missing = missingApp(t)
    const repo = snippetRepo(t, readme, WRONG)
    const byPath = runSnippet(t, repo, { DSH_UI_GUARD_PATH: join(guardRoot, 'index.mjs'), DSH_APP_ASAR: missing })
    assert.equal(byPath.status, 0, byPath.out)
    assert.match(byPath.out, /^ok 1 - .* # SKIP DSH_APP_ASAR 指定的 app\.asar 不存在/m)
    // 开发依赖用链接代替：指向这份守卫。跑完先删掉链接，再删临时目录。
    const link = join(repo, 'node_modules', 'dsh-ui-guard')
    fs.mkdirSync(join(repo, 'node_modules'))
    fs.symlinkSync(guardRoot, link, 'junction')
    let byDependency
    try {
      byDependency = runSnippet(t, repo, { DSH_APP_ASAR: missing })
    } finally {
      fs.unlinkSync(link)
    }
    assert.equal(byDependency.status, 0, byDependency.out)
    assert.match(byDependency.out, /^ok 1 - .* # SKIP DSH_APP_ASAR 指定的 app\.asar 不存在/m)
  })

  test(`${readme} 照抄的测试文件：守卫和 App 都在时照常检查，查出要改的就失败`, t => {
    const asar = tinyApp(t)
    const vars = { DSH_UI_GUARD_PATH: join(guardRoot, 'index.mjs'), DSH_APP_ASAR: asar }
    const clean = runSnippet(t, snippetRepo(t, readme), vars)
    assert.equal(clean.status, 0, clean.out)
    assert.match(clean.out, /^ok 1 - /m)
    assert.doesNotMatch(clean.out, /# SKIP/)
    const wrong = runSnippet(t, snippetRepo(t, readme, WRONG), vars)
    assert.equal(wrong.status, 1, wrong.out)
    assert.match(wrong.out, /client\.js:1 \[term\] 「没找到」/)
  })
}
