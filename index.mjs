/**
 * dsh-ui-guard：查 DSH 插件界面，图标和用语要跟 DSH 自己的一致。
 * 仓库根目录的 ui-guard.json 写要查哪些文件和允许的例外；规则见 README.md。
 */
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkJsonDictionary, checkPage, checkSource } from './lib/checks.mjs'
import { loadDshIndex, locateAppAsar } from './lib/dsh-index.mjs'
import { dictionaries, jsonDictionary, jsonDictionaryLang } from './lib/strings.mjs'

export { checkJsonDictionary, checkPage, checkSource, KNOWN_WRONG, pageTexts } from './lib/checks.mjs'
export { loadDshIndex, locateAppAsar } from './lib/dsh-index.mjs'

const SOURCE = /\.(?:m?js|jsx|m?ts|tsx)$/
const isSource = name => SOURCE.test(name) || jsonDictionaryLang(name) !== undefined

/** 列出一个文件或目录下的源码文件和 JSON 词典（目录里递归找，跳过 node_modules）。 */
function sourceFiles(path) {
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path).flatMap(name => (name === 'node_modules' ? [] : isSource(name) || statSync(join(path, name)).isDirectory() ? sourceFiles(join(path, name)) : []))
}

/** 读 JSON 词典的词条；写坏了就报错，写明是哪个文件。 */
function parseJsonDictionary(name, text) {
  try {
    return jsonDictionary(text)
  } catch (error) {
    throw new Error(`${name} 不是合法的 JSON：${error.message}`)
  }
}

/** 同目录的 en.json 优先，缺少的词条按地区文件名顺序补齐。 */
function englishBeside(repoDir, file) {
  const dir = dirname(file)
  const names = readdirSync(dir).filter(name => jsonDictionaryLang(name) === 'en').sort()
  const base = names.filter(name => name.toLowerCase() === 'en.json')
  const regions = names.filter(name => name.toLowerCase() !== 'en.json')
  return [...base, ...regions].map(name => {
    const other = join(dir, name)
    return parseJsonDictionary(relative(repoDir, other), readFileSync(other, 'utf8'))
  })
}

/** 列出一个文件或目录下的样稿页面。 */
function pageFiles(path) {
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path).filter(name => name.endsWith('.html')).map(name => join(path, name))
}

/**
 * 读仓库的 ui-guard.json 并核对写法，不需要 App：sources 不为空；pages、localPages 写了就是数组；sources、pages 里的每一项都存在。
 * @param {string} repoDir 仓库根目录。
 * @returns {{configPath: string, config: {sources: string[], pages?: string[], localPages?: string[], allow?: object}}} 配置文件的路径和内容。
 * @throws {Error} 没有 ui-guard.json，或者写法不对。
 */
function readConfig(repoDir) {
  const configPath = join(repoDir, 'ui-guard.json')
  if (!existsSync(configPath)) throw new Error(`${repoDir} 没有 ui-guard.json：写上 sources（界面源码的文件或目录），见 dsh-ui-guard 的 README.md`)
  const config = JSON.parse(readFileSync(configPath, 'utf8'))
  if (!Array.isArray(config.sources) || config.sources.length === 0) throw new Error(`${configPath} 的 sources 为空：写上界面源码的文件或目录`)
  for (const key of ['pages', 'localPages']) {
    if (config[key] !== undefined && !Array.isArray(config[key])) throw new Error(`${configPath} 的 ${key} 要写成数组，例如 ["docs/mocks"]`)
  }
  for (const entry of [...config.sources, ...(config.pages ?? [])]) {
    if (!existsSync(join(repoDir, entry))) throw new Error(`${configPath} 里的 ${entry} 不存在`)
  }
  return { configPath, config }
}

/**
 * 按仓库的 ui-guard.json 查一遍：sources 是插件源码，pages（可选）是样稿页面的文件或目录，localPages（可选）是只在本机检出里有、
 * 不随公开仓库发布的样稿，存在的才查。
 * sources 里的每一项都要读到至少一个中文词条：一项读不到，它就没被用语检查查过，却不会有任何发现（11-06 dsh-plugin-sync 的
 * TypeScript 词典、11-17 工作台的 locale/usage 都是这样悄悄「通过」的）。
 * DSH 的标签里没有的短标签（term-new）是建议，默认不返回；advice 为真时一起返回，带 advice: true。
 * @param {string} repoDir 仓库根目录。
 * @param {{advice?: boolean}} [options] advice：连建议一起返回。
 * @returns {import('./lib/checks.mjs').Finding[]} 发现，按文件和行排好。
 * @throws {Error} 配置有问题（先于找 App 核对），或者找不到 App。sources 里有读不到词条的项时，error.findings 是其余的发现（同样按 advice 过滤）。
 */
export function runGuard(repoDir, { advice = false } = {}) {
  const config = readConfig(repoDir)
  return checkRepo(repoDir, config, loadDshIndex(), advice)
}

/**
 * runGuard 的检查部分：配置已经由 readConfig 核对过，DSH 的索引由调用方读好。
 * @param {string} repoDir 仓库根目录。
 * @param {ReturnType<typeof readConfig>} configured readConfig 的结果。
 * @param {ReturnType<typeof loadDshIndex>} index DSH 的词典和图标。
 * @param {boolean} advice 连建议一起返回。
 * @returns {import('./lib/checks.mjs').Finding[]} 发现，按文件和行排好。
 */
function checkRepo(repoDir, { configPath, config }, index, advice) {
  const found = []
  const unread = []
  for (const source of config.sources) {
    const path = join(repoDir, source)
    let entries = 0
    for (const file of sourceFiles(path)) {
      const name = relative(repoDir, file)
      const src = readFileSync(file, 'utf8')
      const lang = jsonDictionaryLang(basename(file))
      if (lang === undefined) {
        entries += dictionaries(src).zh.size
        found.push(...checkSource(name, src, { index, allow: config.allow }))
        continue
      }
      const dictionary = parseJsonDictionary(name, src)
      if (lang === 'zh') entries += dictionary.size
      found.push(...checkJsonDictionary(name, dictionary, { index, allow: config.allow, en: lang === 'zh' ? englishBeside(repoDir, file) : undefined }))
    }
    if (entries === 0) unread.push(source)
  }
  const localPages = (config.localPages ?? []).filter(page => existsSync(join(repoDir, page)))
  for (const page of [...(config.pages ?? []), ...localPages]) {
    for (const file of pageFiles(join(repoDir, page))) found.push(...checkPage(relative(repoDir, file), readFileSync(file, 'utf8'), { index, allow: config.allow }))
  }
  const kept = advice ? found : found.filter(finding => !finding.advice)
  kept.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
  if (unread.length > 0) {
    const message = `${configPath}：sources 里有 ${unread.length} 项没有认出任何中文词典词条，等于没查过：\n${unread.map(source => `  ${source}`).join('\n')}\n每一项都要读到至少一个词条（const zh = {…}、export const A_B_ZH = {…}、zh: {…}，或目录里的 zh.json）。这一项指错了地方，改成有词典的文件或目录；里面没有界面文字，从 sources 里删掉；写法没被认出来，就改 dsh-ui-guard 的 lib/strings.mjs 并加测试`
    throw Object.assign(new Error(message), { findings: kept })
  }
  return kept
}

/**
 * 查一个样稿页面，例外取页面所在仓库的 ui-guard.json。建议（term-new）的处理和 runGuard 一样。
 * @param {string} file 页面路径。
 * @param {{advice?: boolean}} [options] advice：连建议一起返回。
 * @returns {import('./lib/checks.mjs').Finding[]} 发现，按行排好。
 */
export function runPage(file, { advice = false } = {}) {
  let dir = dirname(resolve(file))
  while (!existsSync(join(dir, 'ui-guard.json')) && dirname(dir) !== dir) dir = dirname(dir)
  const configPath = join(dir, 'ui-guard.json')
  const allow = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')).allow : undefined
  const found = checkPage(relative(dir, resolve(file)), readFileSync(file, 'utf8'), { index: loadDshIndex(), allow })
  return (advice ? found : found.filter(finding => !finding.advice)).sort((a, b) => a.line - b.line)
}

/**
 * 一条发现的单行写法。
 * @param {{rule: string, file: string, line: number, message: string}} finding 发现。
 * @returns {string} 「文件:行 [规则] 说明」。
 */
export const formatFinding = finding => `${finding.file}:${finding.line} [${finding.rule}] ${finding.message}`

/**
 * 在插件仓库的 node:test 测试里查这个仓库，测试文件照 README.md「接进一个仓库」抄。
 * 先核对 ui-guard.json，写错了照 runGuard 报错，没装 App 也报；再找 DSH App，找不到就调 t.skip 跳过，原因写明没装 App，
 * 或者 DSH_APP_ASAR 指的文件不存在；找到了就照 runGuard 查一遍，有要改的发现时抛出 AssertionError，逐条列出。建议（term-new）不算要改。
 * @param {import('node:test').TestContext} t 当前测试。
 * @param {string | URL} repo 仓库根目录：路径，或 file: URL（测试文件里写 new URL('..', import.meta.url)）。
 */
export function runGuardTest(t, repo) {
  const repoDir = repo instanceof URL ? fileURLToPath(repo) : repo
  const config = readConfig(repoDir)
  const { path, tried } = locateAppAsar()
  if (path === undefined) {
    t.skip(process.env.DSH_APP_ASAR
      ? `DSH_APP_ASAR 指定的 app.asar 不存在（${process.env.DSH_APP_ASAR}），跳过 dsh-ui-guard 的检查`
      : `没装 DSH App，跳过 dsh-ui-guard 的检查；App 装在别处时用 DSH_APP_ASAR 指定 app.asar 的路径（找过：${tried.map(item => item.path).join('、') || '没有可找的位置'}）`)
    return
  }
  const lines = checkRepo(repoDir, config, loadDshIndex(path), false).map(formatFinding)
  if (lines.length > 0) assert.fail(`dsh-ui-guard：${lines.length} 处要改\n${lines.join('\n')}`)
}
