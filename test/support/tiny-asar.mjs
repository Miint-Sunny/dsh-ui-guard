/** 测试用的小 app.asar：只有一个 DSH 官方包的打包文件，loadDshIndex 能从里面读出词条，不需要装 App。 */
import { writeFileSync } from 'node:fs'

/**
 * 写一个 app.asar，唯一的文件是 dsh/node_modules/@deepseek-ai/demo/lib/index.js。
 * @param {string} path 写到哪里。
 * @param {string} [bundle] 打包文件的内容，默认是一条词条：中文「复制」，英文 Copy。
 */
export function writeTinyAsar(path, bundle = "const zh = { title: '复制' }; const en = { title: 'Copy' }") {
  const data = Buffer.from(bundle)
  let tree = { size: data.length, offset: '0' }
  for (const name of ['index.js', 'lib', 'demo', '@deepseek-ai', 'node_modules', 'dsh']) tree = { files: { [name]: tree } }
  const json = Buffer.from(JSON.stringify(tree))
  const header = Buffer.alloc(16 + Math.ceil((json.length + 1) / 4) * 4)
  header.writeUInt32LE(4, 0)
  header.writeUInt32LE(header.length - 8, 4)
  header.writeUInt32LE(header.length - 12, 8)
  header.writeUInt32LE(json.length, 12)
  json.copy(header, 16)
  writeFileSync(path, Buffer.concat([header, data]))
}
