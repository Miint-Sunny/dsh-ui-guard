/** 读 Electron 的 asar 包：列文件、读单个文件。不依赖第三方包；asar.unpacked 里的文件和链接不列。 */
import { closeSync, openSync, readSync } from 'node:fs'

/**
 * 打开一个 asar 包。用完调 close。
 * @param {string} path app.asar 的路径。
 * @returns {{files: () => Generator<[string, {size: number, offset: string}]>, read: (entry: {size: number, offset: string}) => Buffer, close: () => void}} 列文件、读文件和关闭。
 */
export function openAsar(path) {
  const fd = openSync(path, 'r')
  const head = Buffer.alloc(16)
  readSync(fd, head, 0, 16, 0)
  const pickleSize = head.readUInt32LE(4)
  const jsonLength = head.readUInt32LE(12)
  const json = Buffer.alloc(jsonLength)
  readSync(fd, json, 0, jsonLength, 16)
  const root = JSON.parse(json.toString('utf8'))
  const base = 8 + pickleSize
  function* walk(node, prefix) {
    for (const [name, child] of Object.entries(node.files ?? {})) {
      const inner = prefix ? `${prefix}/${name}` : name
      if (child.files) yield* walk(child, inner)
      else if (!child.unpacked && child.link === undefined) yield [inner, child]
    }
  }
  return {
    files: () => walk(root, ''),
    read(entry) {
      const buffer = Buffer.alloc(entry.size)
      readSync(fd, buffer, 0, entry.size, base + Number(entry.offset))
      return buffer
    },
    close: () => closeSync(fd),
  }
}
