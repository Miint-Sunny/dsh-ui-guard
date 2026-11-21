/**
 * DSH 词典里没有的短标签（term-new）只是建议，不算失败（11-18 放宽）。
 * 仓库检查和样稿检查默认只返回要改的；要看建议传 { advice: true }。命令行把建议单独列出，退出码只看要改的。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runGuard, runPage } from '../index.mjs'
import { locateAppAsar } from '../lib/dsh-index.mjs'

const cli = fileURLToPath(new URL('../bin/dsh-ui-guard.mjs', import.meta.url))
const needsApp = locateAppAsar().path !== undefined ? {} : { skip: '没装 DSH App，跳过要对照 DSH 词典的检查' }

/** 一个只有一条 DSH 没有的短标签的仓库：源码一条，样稿一页。 */
function repoWithNewLabel(t) {
  const repo = mkdtempSync(join(tmpdir(), 'ui-guard-advice-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  writeFileSync(join(repo, 'client.js'), "const zh = { 'a.b': '启明星' }")
  writeFileSync(join(repo, 'mock.html'), '<b>启明星</b>')
  writeFileSync(join(repo, 'ui-guard.json'), JSON.stringify({ sources: ['client.js'], pages: ['mock.html'] }))
  return repo
}

test('仓库检查默认不报 DSH 没有的短标签，带 advice 才列出来并标成建议', needsApp, t => {
  const repo = repoWithNewLabel(t)
  assert.deepEqual(runGuard(repo), [])
  const advice = runGuard(repo, { advice: true })
  assert.deepEqual(advice.map(f => [f.file, f.rule, f.advice]), [['client.js', 'term-new', true], ['mock.html', 'term-new', true]])
  assert.match(advice[0].message, /「启明星」/)
})

test('样稿页面一样：默认不报，带 advice 才列出来', needsApp, t => {
  const repo = repoWithNewLabel(t)
  const page = join(repo, 'mock.html')
  assert.deepEqual(runPage(page), [])
  assert.deepEqual(runPage(page, { advice: true }).map(f => f.rule), ['term-new'])
})

test('和 DSH 叫法不一致的（term）照样算要改', needsApp, t => {
  const repo = mkdtempSync(join(tmpdir(), 'ui-guard-advice-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  writeFileSync(join(repo, 'client.js'), "const zh = { 'a.b': '缓存命中' }")
  writeFileSync(join(repo, 'mock.html'), '<b>花在缓存上，共 3 次</b>')
  writeFileSync(join(repo, 'ui-guard.json'), JSON.stringify({ sources: ['client.js'], pages: ['mock.html'] }))
  assert.deepEqual(runGuard(repo).map(f => f.rule), ['term'])
})

test('命令行：只有建议时列出建议，退出码 0', needsApp, t => {
  const repo = repoWithNewLabel(t)
  const out = execFileSync(process.execPath, [cli, repo], { encoding: 'utf8' })
  assert.match(out, /建议/)
  assert.match(out, /「启明星」/)
  assert.match(out, /✓/)
})

test('命令行先列要改的、再列建议，退出码和要改的条数只看阻断项', needsApp, t => {
  const repo = repoWithNewLabel(t)
  writeFileSync(join(repo, 'mock.html'), '<b>花在缓存上，共 3 次</b>')
  const run = spawnSync(process.execPath, [cli, repo], { encoding: 'utf8' })
  assert.equal(run.status, 1, run.stderr)
  assert.match(run.stdout, /mock\.html:1 \[term\][^\n]*\n建议[^\n]*\n[^\n]*client\.js:1 \[term-new\]/)
  assert.match(run.stdout, /1 处要改/)
})

test('源目录没有词条时仍报错，调用方能选择是否看其余文件的建议', needsApp, t => {
  const repo = repoWithNewLabel(t)
  mkdirSync(join(repo, 'empty'))
  writeFileSync(join(repo, 'ui-guard.json'), JSON.stringify({ sources: ['client.js', 'empty'] }))
  const cases = [
    [undefined, []],
    [{ advice: true }, [['client.js', 'term-new', true]]],
  ]
  for (const [options, expected] of cases) {
    assert.throws(() => runGuard(repo, options), error => {
      assert.match(error.message, /\n  empty\n/)
      assert.deepEqual(error.findings.map(f => [f.file, f.rule, f.advice]), expected)
      return true
    })
  }
  const run = spawnSync(process.execPath, [cli, repo], { encoding: 'utf8' })
  assert.equal(run.status, 1)
  assert.match(run.stdout, /建议[^\n]*\n[^\n]*client\.js:1 \[term-new\]/)
  assert.match(run.stderr, /\n  empty\n/)
})
