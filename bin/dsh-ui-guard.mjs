#!/usr/bin/env node
/**
 * 查一个仓库：node bin/dsh-ui-guard.mjs [仓库目录]。
 * 查一个样稿页面：node bin/dsh-ui-guard.mjs --page <页面文件>。
 * 要改的逐条列出，退出码 1。建议（DSH 的标签里没有的短标签）另列在后面，不影响退出码。
 * sources 里有读不到词条的项时，先列出其余的发现，再写哪几项要改。
 */
import { resolve } from 'node:path'
import { formatFinding, runGuard, runPage } from '../index.mjs'

const page = process.argv[2] === '--page'
const target = resolve(process.argv[page ? 3 : 2] ?? '.')
let found, unread
try {
  found = page ? runPage(target, { advice: true }) : runGuard(target, { advice: true })
} catch (error) {
  if (error.findings === undefined) throw error
  found = error.findings
  unread = error
}
const blocking = found.filter(finding => !finding.advice)
const advice = found.filter(finding => finding.advice)
for (const finding of blocking) console.log(formatFinding(finding))
if (advice.length > 0) {
  console.log(`建议（不算要改，${advice.length} 条）：`)
  for (const finding of advice) console.log(`  ${formatFinding(finding)}`)
}
if (unread !== undefined) console.error(`✗ ${unread.message}`)
else console.log(blocking.length === 0 ? `✓ ${target}：图标和用语跟 DSH 一致` : `✗ ${target}：${blocking.length} 处要改`)
process.exitCode = blocking.length === 0 && unread === undefined ? 0 : 1
