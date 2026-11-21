import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkJsonDictionary, checkSource } from '../lib/checks.mjs'
import { dictionaries, jsonDictionary, jsonDictionaryLang } from '../lib/strings.mjs'
import { runGuard } from '../index.mjs'
import { DEFAULT_ASAR, normalizeEnglish } from '../lib/dsh-index.mjs'

const cli = fileURLToPath(new URL('../bin/dsh-ui-guard.mjs', import.meta.url))

/** 查一段 JSON 词典的文本。 */
const checkJson = (file, text, options) => checkJsonDictionary(file, jsonDictionary(text), options)
const fixture = name => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')
const needsApp = existsSync(process.env.DSH_APP_ASAR || DEFAULT_ASAR) ? {} : { skip: '没装 DSH App，跳过要对照 DSH 词典和图标的检查' }
const rules = found => found.map(finding => finding.rule)
const messages = found => found.map(finding => finding.message).join('\n')

/** 临时仓库：config 写进 ui-guard.json，files 是 {相对路径: 内容}；测试结束时删掉。 */
function repoWith(t, config, files) {
  const repo = mkdtempSync(join(tmpdir(), 'ui-guard-dict-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  writeFileSync(join(repo, 'ui-guard.json'), JSON.stringify(config))
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, name)), { recursive: true })
    writeFileSync(join(repo, name), content)
  }
  return repo
}

/** 只带几条 DSH 词条的索引，字段和 loadDshIndex 的结果一样；不依赖本机装的 App 版本。 */
function indexOf(terms) {
  const byZh = new Map(), byEn = new Map()
  for (const term of terms) {
    byZh.set(term.zh.trim(), [...(byZh.get(term.zh.trim()) ?? []), term])
    byEn.set(normalizeEnglish(term.en), [...(byEn.get(normalizeEnglish(term.en)) ?? []), term])
  }
  return { terms, icons: new Set(), byZh, byEn }
}

test('11-17 两段以上名字的词典也读：工作台的 8 本（BROWSER_VIEWPORT、LOCAL_REVIEW、NEW_TAB、SESSION_CARDS、SESSION_HEADER、TURN_NAV、WORKSPACE_FOLDERS、WORKSPACE_TRUST）', () => {
  for (const name of ['BROWSER_VIEWPORT', 'LOCAL_REVIEW', 'NEW_TAB', 'SESSION_CARDS', 'SESSION_HEADER', 'TURN_NAV', 'WORKSPACE_FOLDERS', 'WORKSPACE_TRUST']) {
    const found = dictionaries(`const ${name}_ZH = { 'x.title': '标题' }\nexport const ${name}_EN = { 'x.title': 'Title' }`)
    assert.equal(found.zh.get('x.title')?.text, '标题', `${name}_ZH`)
    assert.equal(found.en.get('x.title')?.text, 'Title', `${name}_EN`)
  }
  assert.equal(dictionaries("const A_B_C_ZH = { 'k': '三段' }").zh.get('k')?.text, '三段')
  assert.equal(dictionaries("export const SESSION_CARDS_ZH: Record<string, string> = { 'k': '带类型' }").zh.get('k')?.text, '带类型')
})

test('11-17 workspace-folders-copy.js 的原样：WORKSPACE_FOLDERS_ZH 的词条读得到，写错的叫法照样报', () => {
  const src = fixture('workbench-workspace-folders-copy-28df587.js')
  const found = dictionaries(src)
  assert.equal(found.zh.size, 39)
  assert.equal(found.en.size, 39)
  assert.equal(found.zh.get('folders.confirmRemove')?.text, '移除')
  assert.deepEqual(checkSource('src/client/workspace-folders-copy.js', src), [])
  const wrong = checkSource('src/client/workspace-folders-copy.js', src.replace("'folders.confirmRemove': '移除'", "'folders.confirmRemove': '删掉'"))
  assert.deepEqual(wrong.map(finding => finding.rule), ['term'], messages(wrong))
  assert.equal(wrong[0].line, 45)
  assert.match(wrong[0].message, /「删掉」（folders\.confirmRemove）：写「删除」或「移除」/)
})

test('名字里的 ZH、EN 不在最后一段的不是词典', () => {
  const src = "const ZH_COUNT = { 'a.b': '三' }\nconst WORKSPACE_ZHX = { 'a.c': '四' }\nconst MAX_LEN = { 'a.d': '五' }\nconst WORKSPACE_FOLDERS = { 'a.e': '六' }"
  assert.equal(dictionaries(src).zh.size, 0)
  assert.equal(dictionaries(src).en.size, 0)
})

test('11-17 JSON 词典：叶子字符串按路径当键，带所在行；数组下标算一段，转义解码，不是字符串的叶子不算', () => {
  const text = '{\n  "meta": {\n    "title": "\\u5DE5\\u4F5C\\u53F0",\n    "tags": ["甲", "乙"],\n    "count": 3,\n    "off": null\n  },\n  "ok": true,\n  "flat.key": "平铺的键"\n}\n'
  assert.deepEqual([...jsonDictionary(text)].map(([key, { text, line }]) => [key, text, line]), [
    ['meta.title', '工作台', 3],
    ['meta.tags.0', '甲', 4],
    ['meta.tags.1', '乙', 4],
    ['flat.key', '平铺的键', 9],
  ])
  assert.throws(() => jsonDictionary('{"meta": }'), SyntaxError)
  assert.equal(jsonDictionary('\uFEFF{"a": "甲"}').get('a').text, '甲', '开头的 BOM 不算')
})

test('11-17 locale/session-cards/zh.json 的原样：meta.title 和 meta.description 两条，都带行号', () => {
  const entries = jsonDictionary(fixture('workbench-locale-session-cards-zh-28df587.json'))
  assert.deepEqual([...entries.keys()], ['meta.title', 'meta.description'])
  assert.deepEqual([entries.get('meta.title').text, entries.get('meta.title').line], ['新会话卡片', 3])
  assert.equal(entries.get('meta.description').line, 4)
  const en = fixture('workbench-locale-session-cards-en-28df587.json')
  assert.deepEqual([...jsonDictionary(en).keys()], ['meta.title', 'meta.description'], '英文词典的键和中文的一一对应')
  assert.deepEqual(checkJson('locale/session-cards/en.json', en), [])
})

test('JSON 词典的文件名：zh、en 加可选的两个字母的地区后缀；别的 JSON 不是词典', () => {
  for (const [name, lang] of [['zh.json', 'zh'], ['en.json', 'en'], ['zh-CN.json', 'zh'], ['en_US.json', 'en'], ['ZH.json', 'zh']]) assert.equal(jsonDictionaryLang(name), lang, name)
  for (const name of ['package.json', 'packs.json', 'meta.json', 'zh.js', 'zh-data.json', 'zhong.json', 'en-us-extra.json']) assert.equal(jsonDictionaryLang(name), undefined, name)
})

test('11-17 locale/session-cards/zh.json 的原样：描述里写错的叫法报出来，键是路径，行号对得上', () => {
  const zh = fixture('workbench-locale-session-cards-zh-28df587.json')
  assert.deepEqual(checkJson('locale/session-cards/zh.json', zh), [])
  const wrong = checkJson('locale/session-cards/zh.json', zh.replace('新会话停下时', '新会话卡住时'))
  assert.deepEqual(wrong.map(finding => [finding.rule, finding.file, finding.line]), [['term', 'locale/session-cards/zh.json', 4]])
  assert.match(wrong[0].message, /（meta\.description）：写具体的状态/)
})

test('JSON 词典的中文和同目录 en.json 的英文对照 DSH 的叫法；写进 allow.terms 的不报', () => {
  const dsh = indexOf([{ pkg: 'dsh-client-ui-demo', key: 'status', zh: '状态', en: 'Status' }])
  const en = jsonDictionary('{"meta": {"title": "Status"}}')
  const found = checkJson('locale/zh.json', '{"meta": {"title": "运行状态"}}', { index: dsh, en })
  assert.match(messages(found), /「运行状态」（meta\.title，英文 “Status”）：DSH 把 “Status” 叫「状态」/)
  assert.deepEqual(checkJson('locale/zh.json', '{"meta": {"title": "运行状态"}}', { index: dsh, en, allow: { terms: { 运行状态: '测试用' } } }), [])
  assert.deepEqual(rules(checkJson('locale/zh.json', '{"meta": {"title": "等你看"}}', { index: dsh })), ['term-new'])
})

test('JSON 词典里手打的符号和表情也报，en.json 也查', () => {
  assert.deepEqual(rules(checkJson('locale/zh.json', '{"meta": {"title": "查看 ›", "description": "完成 🎉"}}')), ['glyph', 'emoji'])
  assert.deepEqual(rules(checkJson('locale/en.json', '{"meta": {"title": "Open ›"}}')), ['glyph'])
  assert.deepEqual(checkJson('locale/en.json', '{"meta": {"title": "没命中"}}'), [], '用语只查中文词典')
})

test('11-17 sources 里的目录递归读到 zh.json 和 en.json（工作台的 locale/usage 一直是空操作）', needsApp, t => {
  const repo = repoWith(t, { sources: ['client.js', 'locale'], allow: { terms: { 用量主页: '工作台的页名' } } }, {
    'client.js': "const zh = { 'k.a': '复制' }\nconst en = { 'k.a': 'Copy' }",
    'locale/usage/zh.json': '{\n  "meta": {\n    "title": "用量主页",\n    "description": "缓存没命中的请求"\n  }\n}\n',
    'locale/usage/en.json': '{\n  "meta": {\n    "title": "Usage overview",\n    "description": "Requests that missed the cache ✓"\n  }\n}\n',
    'locale/usage/data.json': '{"description": "卡住了"}',
    'locale/node_modules/dep/zh.json': '{"description": "卡住了"}',
  })
  const found = runGuard(repo)
  assert.deepEqual(found.map(finding => [finding.file, finding.line, finding.rule]), [['locale/usage/en.json', 4, 'glyph'], ['locale/usage/zh.json', 4, 'term']], messages(found))
  assert.match(found[1].message, /（meta\.description）：写「未命中」/)
})

test('sources 里直接写 zh.json 时，同目录的 en.json 也拿来对照英文', needsApp, t => {
  const repo = repoWith(t, { sources: ['client.js', 'locale/zh.json'] }, {
    'client.js': "const zh = { 'k.a': '复制' }\nconst en = { 'k.a': 'Copy' }",
    'locale/zh.json': '{"meta": {"title": "配置"}}',
    'locale/en.json': '{"meta": {"title": "Settings"}}',
  })
  const found = runGuard(repo)
  assert.equal(found.length, 1, messages(found))
  assert.match(found[0].message, /「配置」（meta\.title，英文 “Settings”）：DSH 把 “Settings” 叫「设置」/)
})

test('JSON 词典写坏了，报错写明是哪个文件', needsApp, t => {
  const repo = repoWith(t, { sources: ['client.js', 'locale'] }, {
    'client.js': "const zh = { 'k.a': '复制' }\nconst en = { 'k.a': 'Copy' }",
    'locale/zh.json': '{"meta": ',
  })
  assert.throws(() => runGuard(repo), /locale\/zh\.json 不是合法的 JSON/)
})

/** 一个有词典的文件（读到 1 条），和几个没有词典的文件。 */
const CLIENT = { 'client.js': "const zh = { 'k.a': '复制' }\nconst en = { 'k.a': 'Copy' }" }
const CODE_ONLY = { 'lib/a.js': "export const run = () => 'ok'", 'lib/b.js': 'export const stop = () => {}' }

/** runGuard 的报错里一行一行列出的项（缩进两格的行）。 */
const listedSources = message => message.split('\n').filter(line => line.startsWith('  ')).map(line => line.trim())

test('11-17 sources 里的某一项一个词条也读不到时报错，写明是哪几项、该怎么改（工作台 54 项里有 50 项是这样）', needsApp, t => {
  const repo = repoWith(t, { sources: ['client.js', 'lib/a.js', 'lib/b.js', 'locale'] }, { ...CLIENT, ...CODE_ONLY, 'locale/zh.json': '{}', 'locale/en.json': '{"meta": {"title": "Usage"}}' })
  assert.throws(() => runGuard(repo), error => {
    assert.match(error.message, /有 3 项没有认出任何中文词典词条/)
    assert.deepEqual(listedSources(error.message), ['lib/a.js', 'lib/b.js', 'locale'])
    assert.match(error.message, /指错了地方，改成有词典的文件或目录/)
    assert.match(error.message, /没有界面文字，从 sources 里删掉/)
    assert.match(error.message, /lib\/strings\.mjs 并加测试/)
    return true
  })
})

test('目录里哪怕只有一个文件有词典，这一项就读到了；两段名字的 JS 词典和 JSON 词典都算', needsApp, t => {
  const repo = repoWith(t, { sources: ['lib', 'copy', 'locale'] }, {
    ...CODE_ONLY,
    'lib/copy.js': "export const SESSION_CARDS_ZH = { 'k.a': '复制' }\nexport const SESSION_CARDS_EN = { 'k.a': 'Copy' }",
    'copy/folders.js': "export const WORKSPACE_FOLDERS_ZH = { 'k.a': '复制' }",
    'locale/usage/zh.json': '{"meta": {"title": "复制"}}',
  })
  assert.deepEqual(runGuard(repo), [])
})

test('报错时带着已经查出的问题（error.findings），命令行先列出来再写配置哪里要改', needsApp, t => {
  const repo = repoWith(t, { sources: ['client.js', 'lib/a.js'] }, { 'client.js': "const zh = { 'k.a': '这里会多花一点钱' }", ...CODE_ONLY })
  assert.throws(() => runGuard(repo), error => {
    assert.deepEqual(error.findings.map(finding => [finding.file, finding.rule]), [['client.js', 'term']])
    return true
  })
  const run = spawnSync(process.execPath, [cli, repo], { encoding: 'utf8' })
  assert.equal(run.status, 1)
  assert.match(run.stdout, /^client\.js:1 \[term\] 「这里会多花一点钱」/m)
  assert.match(run.stderr, /^✗ .*ui-guard\.json：sources 里有 1 项没有认出任何中文词典词条/m)
  assert.deepEqual(listedSources(run.stderr), ['lib/a.js'])
})

test('每一项都读到词条时，命令行照旧：没有问题退出码 0', needsApp, t => {
  const repo = repoWith(t, { sources: ['client.js'] }, CLIENT)
  const run = spawnSync(process.execPath, [cli, repo], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  assert.match(run.stdout, /✓ .*图标和用语跟 DSH 一致/)
})

test('11-17 末尾的省略号、句号是排版，不算和 DSH 的叫法不一样（浏览器视口的「自定义…」，DSH 的「自定义」）', () => {
  const dsh = indexOf([{ pkg: 'dsh-client-ui-agent-preset', key: 'customGroup', zh: '自定义', en: 'Custom' }])
  const copy = (zh, en) => `export const BROWSER_VIEWPORT_ZH = { 'browserViewport.custom': '${zh}' }\nexport const BROWSER_VIEWPORT_EN = { 'browserViewport.custom': '${en}' }`
  assert.deepEqual(checkSource('src/client/browser-viewport.js', copy('自定义…', 'Custom…'), { index: dsh }), [])
  assert.deepEqual(checkSource('src/client/browser-viewport.js', copy('自定义。', 'Custom.'), { index: dsh }), [])
  assert.match(messages(checkSource('src/client/browser-viewport.js', copy('定制…', 'Custom…'), { index: dsh })), /「定制…」（browserViewport\.custom，英文 “Custom…”）：DSH 把 “Custom” 叫「自定义」/)
  const json = (zh, en) => checkJson('locale/zh.json', `{"viewport": {"custom": "${zh}"}}`, { index: dsh, en: jsonDictionary(`{"viewport": {"custom": "${en}"}}`) })
  assert.deepEqual(json('自定义…', 'Custom…'), [])
  assert.deepEqual(rules(json('定制…', 'Custom…')), ['term'])
})

test('11-17 单个字母的英文是缩写，不拿来对照 DSH 的叫法（浏览器视口的「高」写 H，DSH 的 h 是小时）', () => {
  const dsh = indexOf([
    { pkg: 'dsh-client-ui-chat', key: 'duration.hourUnit', zh: '小时', en: 'h ' },
    { pkg: 'dsh-client-ui-chat', key: 'duration.hours', zh: '小时', en: 'hr' },
    { pkg: 'dsh-client-ui-demo', key: 'level.high', zh: '高', en: 'High' },
  ])
  const copy = (zh, en) => `export const BROWSER_VIEWPORT_ZH = { 'browserViewport.height': '${zh}' }\nexport const BROWSER_VIEWPORT_EN = { 'browserViewport.height': '${en}' }`
  assert.deepEqual(checkSource('src/client/browser-viewport.js', copy('高', 'H'), { index: dsh }), [])
  assert.match(messages(checkSource('src/client/browser-viewport.js', copy('钟点', 'Hr'), { index: dsh })), /「钟点」（browserViewport\.height，英文 “Hr”）：DSH 把 “hr” 叫「小时」/)
})

test('11-18 同一本词典里键名相同的条目都读到，第二条起键名后面加 #2：lib/preset-copy.js 的 names.coding 和 coding 的说明', () => {
  const src = fixture('workbench-preset-copy-103da40.js')
  const found = dictionaries(src)
  assert.equal(found.zh.size, 13)
  assert.equal(found.en.size, 13)
  assert.deepEqual([found.zh.get('coding').text, found.zh.get('coding').line], ['代码模式', 4])
  assert.deepEqual([found.zh.get('coding#2').text, found.zh.get('coding#2').line], ['标准模式的工具，常用工具直接可用，其他工具按需加载。', 5])
  assert.deepEqual([found.zh.get('full#2').text, found.zh.get('full#2').line], ['标准模式的工具，所有工具定义从一开始加载。', 6])
  assert.equal(found.en.get('coding#2').text, 'Standard mode tools; common tools are ready immediately and others load on demand.')
  assert.deepEqual(checkSource('lib/preset-copy.js', src), [])
  const wrong = checkSource('lib/preset-copy.js', src.replace('其他工具按需加载', '其他工具卡住'))
  assert.deepEqual(wrong.map(finding => [finding.rule, finding.line]), [['term', 5]], '说明里写错的叫法原来查不到')
  assert.match(wrong[0].message, /（coding#2）：写具体的状态/)
})

test('11-18 scripts/packs.json 的 shared.titles：两行各有一个 zh 对象，title、description 同名，两行的都读到', () => {
  const found = dictionaries(fixture('workbench-packs-titles-103da40.json'))
  assert.deepEqual([...found.zh].map(([key, { line }]) => [key, line]), [['title', 4], ['description', 5], ['title#2', 14], ['description#2', 15]])
  assert.equal(found.zh.get('title#2').text, '工具按需出现')
  assert.equal(found.en.get('title#2').text, 'On-demand tools')
})

test('嵌套的同名键也检查对应英文并保留可读编号', () => {
  const dsh = indexOf([{ pkg: 'dsh-client-ui-conversation', key: 'open', zh: '打开', en: 'Open' }])
  const src = "const X_ZH = { names: { open: '打开' }, open: '开启' }\nconst X_EN = { names: { open: 'Open' }, open: 'Open' }"
  const found = checkSource('a.js', src, { index: dsh })
  assert.equal(found.length, 1, messages(found))
  assert.match(found[0].message, /「开启」（open#2，英文 “Open”）：DSH 把 “Open” 叫「打开」/)
})

test('注释、字符串和正则里的词典示例不计入来源覆盖', () => {
  const examples = [
    "// const SAMPLE_ZH = { a: '删除' }",
    "/* const OTHER_ZH = { b: '取消' } */",
    'const hint = "const HINT_ZH = { c: \'移除\' }"',
    "const template = `const HELP_ZH = { d: '返回' }`",
    "const pattern = /const REGEX_ZH = { e: '确定' }/",
  ].join('\n')
  assert.equal(dictionaries(examples).zh.size, 0)
})

test('成员旁边的注释保留真实词条及其所在行', () => {
  const src = [
    'const copy = { "zh": {',
    '  // 按钮',
    '  "remove" /* action */ : /* label */',
    "    '删掉',",
    "  nested: { /* 状态 */ status: '卡住' }",
    '} }',
  ].join('\n')
  assert.deepEqual(checkSource('copy.js', src).map(item => [item.rule, item.line]), [['term', 4], ['term', 5]])
})

test('多本词典的父键及声明顺序变化、一边缺词时，翻译仍对应其各自位置', () => {
  const index = indexOf([
    { pkg: 'demo', key: 'open', zh: '打开', en: 'Open' },
    { pkg: 'demo', key: 'close', zh: '关闭', en: 'Close' },
    { pkg: 'demo', key: 'settings', zh: '设置', en: 'Settings' },
    { pkg: 'demo', key: 'status', zh: '状态', en: 'Status' },
  ])
  const src = [
    "const FILE_ACTION_ZH = { menu: { title: '打开' }, footer: { title: '关闭' }, extra: { title: '设置' } }",
    "const VIEW_STATE_ZH = { title: '状态' }",
    "const VIEW_STATE_EN = { title: 'Status' }",
    "const FILE_ACTION_EN = { footer: { title: 'Close' }, menu: { title: 'Open' } }",
    "const panels = { a: { zh: { title: '设置' } }, b: { en: { title: 'Status' }, zh: { title: '状态' } } }",
  ].join('\n')
  assert.deepEqual(checkSource('copy.js', src, { index }), [])
  const wrong = checkSource('copy.js', src.replace("footer: { title: '关闭'", "footer: { title: '打开'"), { index })
  assert.deepEqual(wrong.map(item => [item.rule, item.line]), [['term', 1]])
  assert.match(wrong[0].message, /英文 “Close”/)
})

test('JSON 的扁平点号键和嵌套字段分别检查，英文只与相同路径段配对', () => {
  const zh = '{\n  "meta.title":"删掉",\n  "meta":{"title":"关闭"}\n}'
  assert.deepEqual(checkJson('zh.json', zh).map(item => [item.rule, item.line]), [['term', 2]])
  const index = indexOf([
    { pkg: 'demo', key: 'open', zh: '打开', en: 'Open' },
    { pkg: 'demo', key: 'close', zh: '关闭', en: 'Close' },
  ])
  const labels = zh.replace('删掉', '打开')
  const en = jsonDictionary('{"meta":{"title":"Close"},"meta.title":"Open"}')
  assert.deepEqual(checkJson('zh.json', labels, { index, en }), [])
  const missing = jsonDictionary('{"meta.title":"Close"}')
  const wrong = checkJson('zh.json', labels, { index, en: missing })
  assert.deepEqual(wrong.map(item => [item.rule, item.line]), [['term', 2]])
})

test('基础英文优先，各地区按稳定顺序补基础词典缺少的键', needsApp, t => {
  const repo = repoWith(t, { sources: ['locale/zh.json'] }, {
    'locale/en-US.json': '{"base":"Open","fallback":"Open"}',
    'locale/en-GB.json': '{"base":"Close","fallback":"Settings"}',
    'locale/en.json': '{"base":"Settings"}',
    'locale/zh.json': '{\n"base":"配置",\n"fallback":"配置"\n}',
  })
  const found = runGuard(repo)
  assert.deepEqual(found.map(item => [item.rule, item.line]), [['term', 2], ['term', 3]])
  for (const item of found) assert.match(item.message, /英文 “Settings”/)
})

test('模板表达式由正则开头时，后续压缩在同一行的界面词典继续读取', () => {
  const src = "const pattern = new RegExp(`^${/x?/.source}$`);const en={open:`Open`};const zh={open:`打开`};"
  const { zh, en } = dictionaries(src)
  assert.equal(zh.get('open')?.text, '打开')
  assert.equal(en.get('open')?.text, 'Open')
})

test('语言表中简写的 en 与同一对象中内联的中文配对', () => {
  const src = [
    "const en = { back: 'Back' }, examples = { en: { back: 'Previous' } };",
    "const table = new Map(Object.entries({ en, zh: { back: '返回' } }));",
  ].join('\n')
  const result = dictionaries(src)
  assert.equal(result.zh.get('back')?.text, '返回')
  assert.equal(result.en.get('back')?.text, 'Back')
  const unrelated = dictionaries(src.replace('{ en, zh:', '{ values: collect(1, en, 2), zh:'))
  assert.equal(unrelated.en.has('back'), false, '函数参数中的 en 不属于语言表的简写成员')
})

test('L03 带空格和中文的路径下命令行入口依然能直接启动', needsApp, t => {
  const root = mkdtempSync(join(tmpdir(), 'ui-guard-空格 中文-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const name of ['package.json', 'index.mjs', 'bin', 'lib', 'test']) {
    cpSync(fileURLToPath(new URL(`../${name}`, import.meta.url)), join(root, name), { recursive: true })
  }
  const nodeModules = fileURLToPath(new URL('../node_modules', import.meta.url))
  if (existsSync(nodeModules)) symlinkSync(nodeModules, join(root, 'node_modules'))
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  const run = spawnSync(process.execPath, ['--test', '--test-name-pattern', '报错时带着已经查出的问题', join(root, 'test', 'dictionaries.test.mjs')], { encoding: 'utf8', env })
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`)
})
