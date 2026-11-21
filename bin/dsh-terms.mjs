#!/usr/bin/env node
/**
 * 查 DSH 自己怎么说、有哪些图标。
 *   node bin/dsh-terms.mjs 引用        中文或英文含这个词的 DSH 叫法
 *   node bin/dsh-terms.mjs --icons     DSH 组件库的全部图标
 */
import { loadDshIndex } from '../lib/dsh-index.mjs'

const index = loadDshIndex()
const query = process.argv[2]
if (query === undefined) {
  console.log('用法：dsh-terms <词>　或　dsh-terms --icons')
  process.exitCode = 1
} else if (query === '--icons') {
  console.log([...index.icons].join('\n'))
} else {
  const needle = query.toLowerCase()
  const hits = index.terms.filter(term => term.zh.includes(query) || term.en?.toLowerCase().includes(needle))
  hits.sort((a, b) => a.zh.length - b.zh.length || a.zh.localeCompare(b.zh))
  for (const term of hits.slice(0, 60)) console.log(`${term.zh}　|　${term.en ?? ''}　|　${term.pkg} ${term.key}`)
  console.log(hits.length === 0 ? `DSH 里没有含「${query}」的叫法` : `共 ${hits.length} 条${hits.length > 60 ? '，只列前 60 条' : ''}`)
}
