import assert from 'node:assert/strict'
import test from 'node:test'
import { braceRanges, stringLiterals } from '../lib/strings.mjs'

test('S-007 JSX closing tags do not hide following strings or braces', () => {
  const source = "const x = { node: <><mark>{label}</mark>{'visible'}</>, text: 'after' }"
  assert.deepEqual(stringLiterals(source).map(item => item.text), ['visible', 'after'])
  assert.deepEqual(braceRanges(source).map(([start, end]) => source.slice(start, end + 1)), [
    "{ node: <><mark>{label}</mark>{'visible'}</>, text: 'after' }", '{label}', "{'visible'}",
  ])
})

test('S-007 comparison operators still permit regular expression literals', () => {
  const source = "const less = a < /'hidden'/.source; const more = a > /'also hidden'/.source; const text = 'visible'"
  assert.deepEqual(stringLiterals(source).map(item => item.text), ['visible'])
})

test('S-007 tag-like text inside a comparison regex is not interface copy', () => {
  for (const source of [
    "const ok = value </tag>'✓'/.test(input)",
    "const panel = <tag>{value </tag>'✓'/.test(input) ? 'visible' : ''}</tag>",
  ]) {
    assert.equal(stringLiterals(source).some(item => item.text === '✓'), false)
  }
})

test('S-007 self-closing JSX after an expression preserves following copy', () => {
  assert.deepEqual(stringLiterals("const view = <><Icon shown={true}/>{'tail'}</>").map(item => item.text), ['tail'])
})
