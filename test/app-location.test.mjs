// 找 DSH App 的 app.asar（chore#78）：DSH_APP_ASAR 最优先；Mac 上照旧只看 /Applications；
// Windows 上照 dsh-kit 的 src/platform.mjs 的候选顺序找 resources\app.asar：注册表里的安装位置、
// %LOCALAPPDATA%\Programs\DeepSeek Harness、%ProgramFiles%\DeepSeek Harness。
// 不需要真 Windows：平台、环境变量、注册表读取和「文件在不在」都由测试传进去。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join, win32 } from 'node:path'
import { DEFAULT_ASAR, appAsarCandidates, findAppAsar, loadDshIndex, locateAppAsar } from '../lib/dsh-index.mjs'

const LOCAL = String.raw`C:\Users\someone\AppData\Local`
const PROGRAMS = String.raw`C:\Program Files`
const REGISTERED = String.raw`D:\Apps\DeepSeek Harness`
const asarIn = dir => win32.join(dir, 'resources', 'app.asar')
const noRegistry = () => []
const existing = (...paths) => path => paths.includes(path)

test('Windows：按注册表里的安装位置、%LOCALAPPDATA%、%ProgramFiles% 的顺序列候选，都指向 resources\\app.asar', () => {
  const candidates = appAsarCandidates({ platform: 'win32', env: { LOCALAPPDATA: LOCAL, ProgramFiles: PROGRAMS }, installLocations: () => [REGISTERED] })
  assert.deepEqual(candidates.map(item => item.path), [
    asarIn(REGISTERED),
    String.raw`C:\Users\someone\AppData\Local\Programs\DeepSeek Harness\resources\app.asar`,
    String.raw`C:\Program Files\DeepSeek Harness\resources\app.asar`,
  ])
  assert.ok(candidates.every(item => typeof item.from === 'string' && item.from.length > 0), '每个候选都写明从哪来')
})

test('Windows：取第一个存在的；注册表那个不在就往下找', () => {
  const env = { LOCALAPPDATA: LOCAL, ProgramFiles: PROGRAMS }
  const local = asarIn(win32.join(LOCAL, 'Programs', 'DeepSeek Harness'))
  const programs = asarIn(win32.join(PROGRAMS, 'DeepSeek Harness'))
  assert.equal(findAppAsar({ platform: 'win32', env, installLocations: () => [REGISTERED], exists: existing(local, programs) }), local)
  assert.equal(findAppAsar({ platform: 'win32', env, installLocations: () => [REGISTERED], exists: existing(asarIn(REGISTERED), local) }), asarIn(REGISTERED))
  assert.equal(findAppAsar({ platform: 'win32', env, installLocations: noRegistry, exists: existing(programs) }), programs)
})

test('Windows：注册表读不出来（出错）时不中断，接着按环境变量找；同一个位置不重复列', () => {
  const env = { LOCALAPPDATA: LOCAL, ProgramFiles: PROGRAMS }
  const local = asarIn(win32.join(LOCAL, 'Programs', 'DeepSeek Harness'))
  const broken = () => { throw new Error('PowerShell 不可用') }
  assert.equal(findAppAsar({ platform: 'win32', env, installLocations: broken, exists: existing(local) }), local)
  const same = appAsarCandidates({ platform: 'win32', env, installLocations: () => [win32.join(LOCAL, 'programs', 'deepseek harness')] })
  assert.equal(same.length, 2, '注册表给的和 %LOCALAPPDATA% 那个是同一个目录（Windows 路径不分大小写），只列一次')
})

test('Windows：环境变量缺了的那一项不列', () => {
  const candidates = appAsarCandidates({ platform: 'win32', env: { ProgramFiles: PROGRAMS }, installLocations: noRegistry })
  assert.deepEqual(candidates.map(item => item.path), [asarIn(win32.join(PROGRAMS, 'DeepSeek Harness'))])
})

test('Windows：都找不到时，报错列出找过的每个位置，并写明怎么用 DSH_APP_ASAR 指定', () => {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'ui-guard-app-'))
  try {
    const env = { LOCALAPPDATA: join(root, 'Local'), ProgramFiles: join(root, 'Program Files') }
    let message = ''
    try {
      findAppAsar({ platform: 'win32', env, installLocations: () => [join(root, 'Registered')] })
    } catch (error) {
      message = error.message
    }
    for (const item of appAsarCandidates({ platform: 'win32', env, installLocations: () => [join(root, 'Registered')] })) {
      assert.ok(message.includes(item.path), `报错里要有 ${item.path}`)
      assert.ok(message.includes(item.from), `报错里要写明 ${item.from}`)
    }
    assert.match(message, /找不到 DSH App 的 app\.asar/)
    assert.match(message, /DSH_APP_ASAR/)
    assert.match(message, /\$env:DSH_APP_ASAR = /, '写出 PowerShell 的设法')
    assert.match(message, /set DSH_APP_ASAR=/, '写出命令提示符的设法')
    assert.equal(locateAppAsar({ platform: 'win32', env, installLocations: noRegistry }).path, undefined)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('DSH_APP_ASAR 最优先：Windows 和 Mac 上都只用它，不去读注册表', () => {
  const custom = String.raw`E:\portable\resources\app.asar`
  const registry = () => { throw new Error('有 DSH_APP_ASAR 时不该读注册表') }
  for (const platform of ['win32', 'darwin']) {
    const env = { DSH_APP_ASAR: custom, LOCALAPPDATA: LOCAL, ProgramFiles: PROGRAMS }
    assert.deepEqual(appAsarCandidates({ platform, env, installLocations: registry }).map(item => item.path), [custom])
    assert.equal(findAppAsar({ platform, env, installLocations: registry, exists: existing(custom) }), custom)
  }
})

test('DSH_APP_ASAR 指的文件不在：直接报错，不悄悄换成默认位置', () => {
  const env = { DSH_APP_ASAR: '/nowhere/app.asar' }
  assert.throws(() => findAppAsar({ platform: 'darwin', env, exists: existing(DEFAULT_ASAR) }), error => {
    assert.match(error.message, /DSH_APP_ASAR/)
    assert.ok(error.message.includes('/nowhere/app.asar'))
    return true
  })
})

test('Mac：行为不变，只看 /Applications 里的 App，不读注册表', () => {
  const registry = () => { throw new Error('Mac 上不该读注册表') }
  assert.deepEqual(appAsarCandidates({ platform: 'darwin', env: { LOCALAPPDATA: LOCAL }, installLocations: registry }).map(item => item.path), [DEFAULT_ASAR])
  assert.equal(DEFAULT_ASAR, '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar')
  assert.equal(findAppAsar({ platform: 'darwin', env: {}, exists: existing(DEFAULT_ASAR) }), DEFAULT_ASAR)
  assert.throws(() => findAppAsar({ platform: 'darwin', env: {}, exists: () => false }), /找不到 DSH App 的 app\.asar[\s\S]*\/Applications\/DeepSeek Harness\.app[\s\S]*DSH_APP_ASAR/)
})

test('loadDshIndex 指定的 app.asar 不在：报错写明路径和 DSH_APP_ASAR', () => {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'ui-guard-app-'))
  try {
    assert.throws(() => loadDshIndex(join(root, 'app.asar')), error => {
      assert.ok(error.message.includes(join(root, 'app.asar')))
      assert.match(error.message, /DSH_APP_ASAR/)
      return true
    })
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
