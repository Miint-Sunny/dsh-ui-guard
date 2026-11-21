/**
 * 从装好的 DSH App 里读出它自己的界面词典和图标表，给检查和 dsh-terms 用。
 * 结果按 app.asar 的路径、大小和修改时间缓存在 ~/.cache/dsh-ui-guard/，App 一更新就重读。
 */
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, win32 } from 'node:path'
import { openAsar } from './asar.mjs'
import { dictionaries } from './strings.mjs'

/** Mac 上读 /Applications 里的 App；Windows 上按 appAsarCandidates 的顺序找；别的位置用环境变量 DSH_APP_ASAR 指定。 */
export const DEFAULT_ASAR = '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar'
const PRODUCT = 'DeepSeek Harness'
/** 读注册表里的安装位置，筛法照 dsh-kit 的 src/platform.mjs（Get-DshInstallations 的注册表那一段）。 */
const REGISTRY_SCRIPT = [
  "$roots = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
  "'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
  "'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*';",
  "Get-ItemProperty -Path $roots -ErrorAction SilentlyContinue |",
  `Where-Object { $_.DisplayName -eq '${PRODUCT}' -and $_.InstallLocation } |`,
  'ForEach-Object { $_.InstallLocation }',
].join(' ')

/**
 * Windows 上从注册表的卸载信息里读 DeepSeek Harness 的安装目录（可能没有）。读不出来就当没有。
 * @param {Record<string, string | undefined>} env 环境变量，用 SystemRoot 找 PowerShell。
 * @returns {string[]} 安装目录，按 dsh-kit 的顺序：HKCU、HKLM、HKLM 的 WOW6432Node。
 */
export function windowsInstallLocations(env = process.env) {
  const system = env.SystemRoot ?? env.SYSTEMROOT ?? 'C:\\Windows'
  const powershell = win32.join(system, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const out = execFileSync(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    '[Console]::OutputEncoding = [Text.UTF8Encoding]::new(); ' + REGISTRY_SCRIPT], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, timeout: 20_000,
  })
  return out.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
}

/**
 * 按顺序列出可能的 app.asar 位置。DSH_APP_ASAR 设了就只用它；Mac（和别的系统）照旧只看 DEFAULT_ASAR；
 * Windows 照 dsh-kit 的 src/platform.mjs 的候选顺序：注册表里的安装位置、%LOCALAPPDATA%\Programs\DeepSeek Harness、
 * %ProgramFiles%\DeepSeek Harness，各自的 resources\app.asar。Windows 路径不分大小写，同一个目录只列一次。
 * @param {{platform?: string, env?: Record<string, string | undefined>, installLocations?: (env: object) => string[]}} [options]
 * @returns {{path: string, from: string}[]} from 写这个位置是从哪来的，报错时用。
 */
export function appAsarCandidates({ platform = process.platform, env = process.env, installLocations = windowsInstallLocations } = {}) {
  if (env.DSH_APP_ASAR) return [{ path: env.DSH_APP_ASAR, from: '环境变量 DSH_APP_ASAR' }]
  if (platform !== 'win32') return [{ path: DEFAULT_ASAR, from: '默认位置' }]
  const dirs = []
  let registered = []
  try {
    registered = installLocations(env)
  } catch {
    // PowerShell 不可用或注册表读不出来：只是少一个候选，接着按环境变量找。
  }
  for (const dir of registered) dirs.push({ dir, from: '注册表里登记的安装位置' })
  if (env.LOCALAPPDATA) dirs.push({ dir: win32.join(env.LOCALAPPDATA, 'Programs', PRODUCT), from: `%LOCALAPPDATA%\\Programs\\${PRODUCT}` })
  if (env.ProgramFiles) dirs.push({ dir: win32.join(env.ProgramFiles, PRODUCT), from: `%ProgramFiles%\\${PRODUCT}` })
  const seen = new Set()
  const candidates = []
  for (const { dir, from } of dirs) {
    const path = win32.join(dir, 'resources', 'app.asar')
    const key = path.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    candidates.push({ path, from })
  }
  return candidates
}

/**
 * 找 app.asar，不报错。
 * @param {Parameters<typeof appAsarCandidates>[0] & {exists?: (path: string) => boolean}} [options]
 * @returns {{path: string | undefined, tried: {path: string, from: string}[]}} path 是第一个存在的候选，都不在时为 undefined。
 */
export function locateAppAsar({ exists = existsSync, ...options } = {}) {
  const tried = appAsarCandidates(options)
  return { path: tried.find(item => exists(item.path))?.path, tried }
}

const HOW_TO_SET = [
  '装在别处的，用环境变量 DSH_APP_ASAR 指定 app.asar 的完整路径，例如：',
  '  macOS：DSH_APP_ASAR="/<路径>/DeepSeek Harness.app/Contents/Resources/app.asar"',
  "  Windows PowerShell：$env:DSH_APP_ASAR = '<路径>\\DeepSeek Harness\\resources\\app.asar'",
  '  Windows 命令提示符：set DSH_APP_ASAR=<路径>\\DeepSeek Harness\\resources\\app.asar',
].join('\n')

/**
 * 找 app.asar，找不到就报错，写明找过哪几个位置和怎么用 DSH_APP_ASAR 指定。
 * @param {Parameters<typeof locateAppAsar>[0]} [options]
 * @returns {string} app.asar 的路径。
 */
export function findAppAsar(options = {}) {
  const { path, tried } = locateAppAsar(options)
  if (path !== undefined) return path
  if (tried.length === 1 && tried[0].from === '环境变量 DSH_APP_ASAR') {
    throw new Error(`环境变量 DSH_APP_ASAR 指定的 app.asar 不存在（${tried[0].path}）：改成 App 里 app.asar 的完整路径，或者去掉这个变量，按默认位置找。`)
  }
  const list = tried.length > 0 ? tried.map(item => `  - ${item.path}（${item.from}）`).join('\n') : '  （没有可找的位置：环境变量里没有 LOCALAPPDATA 和 ProgramFiles）'
  throw new Error(`找不到 DSH App 的 app.asar。找过这些位置：\n${list}\n先从官方渠道装好 App；${HOW_TO_SET}`)
}
/** 缓存格式；读法变了就加一，旧缓存作废。 */
const FORMAT = 4
const ICON = /\bIcon[A-Z][A-Za-z0-9]*(?:Outline|Filled)Regular\b/g
/** 官方包的打包文件：@deepseek-ai/<包>/lib 或 dist 下的 .js，不含包自己带的 node_modules。 */
const BUNDLE = /^dsh\/node_modules\/@deepseek-ai\/([^/]+)\/(?:lib|dist)\/(?:[^/]+\/)*[^/]+\.js$/
/** 超过这个大小的是 PDF、表格预览和开发者工具的打包，里面没有界面词典。 */
const MAX_BUNDLE_BYTES = 4_000_000

/**
 * 英文叫法的比较形式：去掉首尾空白、末尾的句点、省略号和冒号，转小写。
 * @param {string} text 英文文字。
 * @returns {string} 比较用的形式。
 */
export const normalizeEnglish = text => text.trim().replace(/[.…:：]+$/u, '').toLowerCase()

/**
 * 读 DSH 的词典和图标。
 * @param {string} [asarPath] app.asar 的路径。
 * @returns {{app: string, terms: {pkg: string, key: string, zh: string, en: string | null}[], icons: Set<string>, byZh: Map<string, object[]>, byEn: Map<string, object[]>}} 全部中文词条（带英文和出处）、图标名，以及按中文、按英文的查找表。
 */
export function loadDshIndex(asarPath = findAppAsar()) {
  if (!existsSync(asarPath)) throw new Error(`找不到 DSH App 的 app.asar（${asarPath}）：先装好 App，或者用环境变量 DSH_APP_ASAR 指定路径`)
  const stat = statSync(asarPath)
  const id = createHash('sha1').update(`${FORMAT}:${asarPath}:${stat.size}:${stat.mtimeMs}`).digest('hex').slice(0, 16)
  const cacheDir = join(homedir(), '.cache', 'dsh-ui-guard')
  const cacheFile = join(cacheDir, `${id}.json`)
  try {
    const cached = JSON.parse(readFileSync(cacheFile, 'utf8'))
    if (cached?.app === asarPath && Array.isArray(cached.terms) && Array.isArray(cached.icons)) return withLookups(cached)
  } catch (error) {
    // 旧进程中断可能留下半个 JSON；缺失或损坏时从同一份 asar 重建。
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError) && !(error instanceof TypeError)) throw error
  }
  const asar = openAsar(asarPath)
  const terms = []
  const icons = new Set()
  try {
    for (const [inner, entry] of asar.files()) {
      const bundle = BUNDLE.exec(inner)
      if (bundle === null || entry.size > MAX_BUNDLE_BYTES) continue
      const src = asar.read(entry).toString('utf8')
      for (const name of src.match(ICON) ?? []) icons.add(name)
      const found = dictionaries(src)
      for (const [key, zh] of found.zh) terms.push({ pkg: bundle[1], key, zh: zh.text, en: found.en.get(key)?.text ?? null })
    }
  } finally {
    asar.close()
  }
  const data = { app: asarPath, terms, icons: [...icons].sort() }
  mkdirSync(cacheDir, { recursive: true })
  const temporary = `${cacheFile}.${randomUUID()}.tmp`
  try {
    writeFileSync(temporary, JSON.stringify(data), { flag: 'wx' })
    renameSync(temporary, cacheFile)
  } catch (error) {
    if (error.code !== 'EEXIST') rmSync(temporary, { force: true })
    throw error
  }
  return withLookups(data)
}

/** 给读出来的数据加上按中文、按英文的查找表。 */
function withLookups(data) {
  const byZh = new Map(), byEn = new Map()
  const push = (map, key, term) => { if (!map.has(key)) map.set(key, []); map.get(key).push(term) }
  for (const term of data.terms) {
    push(byZh, term.zh.trim(), term)
    if (term.en) push(byEn, normalizeEnglish(term.en), term)
  }
  return { ...data, icons: new Set(data.icons), byZh, byEn }
}
