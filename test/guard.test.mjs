import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkPage, checkSource, pageTexts } from '../lib/checks.mjs'
import { runGuard } from '../index.mjs'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadDshIndex, locateAppAsar } from '../lib/dsh-index.mjs'

const fixture = name => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')
const hasApp = locateAppAsar().path !== undefined
const index = hasApp ? loadDshIndex() : undefined
const needsApp = hasApp ? {} : { skip: '没装 DSH App，跳过要对照 DSH 词典和图标的检查' }
const rules = found => found.map(finding => finding.rule)
const messages = found => found.map(finding => finding.message).join('\n')

test('11-06 小鲸鱼气泡菜单的原样：菜单项没带图标、「引用」不是 DSH 的叫法，都报出来', needsApp, () => {
  const found = checkSource('lib/client.js', fixture('whale-bubble-menu-7062908.js'), { index })
  assert.ok(found.some(f => f.rule === 'menu-icon' && f.message.startsWith('右键菜单没有注册图标')), messages(found))
  assert.equal(found.filter(f => f.rule === 'menu-icon' && f.message.startsWith('右键菜单项')).length, 3, messages(found))
  assert.match(messages(found), /「引用」（quote\.action）：选中文字后的引用 DSH 叫「引用文本」/)
  assert.match(messages(found), /「取消引用」（quote\.cancel，英文 “Remove quote”）：DSH 把 “Remove quote” 叫「移除引用」/)
  assert.match(messages(found), /「贴表情」（react\.action）DSH 的标签里没有这个词/)
})

test('写明了原因的新词不再报', needsApp, () => {
  const found = checkSource('lib/client.js', fixture('whale-bubble-menu-7062908.js'), { index, allow: { terms: { 贴表情: '沿用叫法；DSH 没有表情回应' } } })
  assert.doesNotMatch(messages(found), /「贴表情」/)
})

test('11-05 鼠标停在气泡上才出现的工具条，报成悬停控件', () => {
  const found = checkSource('lib/client.js', fixture('whale-hover-tools-before-7062908.js'))
  assert.deepEqual(rules(found), ['hover'])
  assert.match(found[0].message, /\[data-whale-who\]:hover > \[data-whale-tools\]/)
})

test('只改悬停底色的规则不算悬停控件', () => {
  const css = "const CSS = '.row:hover{background:var(--dsw-alias-interactive-bg-hover)} .row .x:hover{opacity:.8}'"
  assert.deepEqual(checkSource('a.js', css), [])
})

test('11-04 模型页手打的 ›、+、⌄ 报成手打图标', () => {
  const found = checkSource('lib/client.js', fixture('model-settings-glyphs-before-4b703f2.js'))
  assert.ok(found.length >= 5 && found.every(f => f.rule === 'glyph'), messages(found))
  for (const glyph of ['›', '+', '⌄']) assert.ok(found.some(f => f.message.includes(`「${glyph}」`)), glyph)
})

test('省略号、间隔点这类排版符号不算图标', () => {
  assert.deepEqual(checkSource('a.js', "const a = text.slice(0, 20) + '…'; const b = ' · '"), [])
})

test('11-06 workbench 头部的「分屏」按钮：报出往 DSH 头部加按钮、「分屏」和「右边栏」', needsApp, () => {
  const found = checkSource('src/client/split.js', fixture('workbench-split-header-3646a71.js'), { index })
  assert.ok(found.some(f => f.rule === 'slot'), messages(found))
  assert.match(messages(found), /「在右边栏打开」（split\.openInSidebar）：写「右侧栏」/)
  assert.match(messages(found), /「分屏」（split\.button）：DSH 没有「分屏」/)
  assert.match(messages(found), /「分屏」（split\.button，英文 “Split”）：DSH 把 “Split” 叫「分栏」/)
})

test('写明了原因的 DSH 头部按钮不再报', () => {
  const found = checkSource('a.js', fixture('workbench-split-header-3646a71.js'), { allow: { slots: { 'conversation.session.header.utilities': '原因' } } })
  assert.ok(!found.some(f => f.rule === 'slot'), messages(found))
})

test('照 DSH 写法的菜单：注册了图标、项带 icon、用 DSH 的叫法，没有发现', needsApp, () => {
  const src = `
const zh = { 'menu.copy': '复制', 'quote.action': '引用文本', 'quote.cancel': '移除引用' }
const en = { 'menu.copy': 'Copy', 'quote.action': 'Quote text', 'quote.cancel': 'Remove quote' }
ctx.slots.inject('contextMenu.icon', function* () { yield ctx.slots.register({ name: 'contextMenu.icon', key: 'x.copy' }, ui.IconCopyOutlineRegular) })
ctx.contextMenus.register({ id: 'x', target: 't', order: 1, resolve: () => [{ id: 'copy', label: t('menu.copy'), icon: { key: 'x.copy' }, run: () => { copy() } }] })
ctx.contextMenus.notify(t('menu.copy'), false, { label: t('menu.copy'), run: () => retry(), failureLabel: t('menu.copy') })
`
  assert.deepEqual(checkSource('a.js', src, { index }), [])
})

test('DSH 组件库没有的图标名报出来，有的不报', needsApp, () => {
  const found = checkSource('a.js', 'h(ui.IconQuoteOutlineRegular); h(ui.IconCopyOutlineRegular)', { index })
  assert.deepEqual(found.map(f => f.message.split('：')[0]), ['DSH 组件库没有 IconQuoteOutlineRegular'])
})

test('手画的 SVG 报出来', () => {
  assert.deepEqual(rules(checkSource('a.js', "h('svg', { viewBox: '0 0 16 16' }, h('path', { d: 'M0 0' }))")), ['svg'])
  const chart = "h('svg', { viewBox: '0 0 16 16' })"
  const allow = { charts: { 'a.js': '数据图' } }
  assert.deepEqual(rules(checkSource('a.js', chart, { allow })), [], '登记过的数据图文件不报')
  assert.deepEqual(rules(checkSource('b.js', chart, { allow })), ['svg'], '别的文件照报')
})

test('界面文字里的表情报出来；写明是内容的不报', () => {
  assert.deepEqual(rules(checkSource('a.js', "const title = '完成 🎉'")), ['emoji'])
  assert.deepEqual(checkSource('a.js', "// ui-guard: emoji-content 表情回应的选项\nconst REACTIONS = ['👍', '😂']"), [])
})

test('打包后写成 \\u 转义的中文照样认得（dsh-plugin-sync 的 lib/client.js）', needsApp, () => {
  const src = "const zh = { 'tab.export': '\\u5BFC\\u51FA', 'form.save': '\\u4FDD\\u5B58' }\nconst en = { 'tab.export': 'Export', 'form.save': 'Save' }"
  assert.deepEqual(checkSource('lib/client.js', src, { index }), [])
  assert.match(messages(checkSource('lib/client.js', "const zh = { 'a.b': '\\u53F3\\u8FB9\\u680F' }", { index })), /「右边栏」/)
})

test('DSH 短标签里用过的词不报（「停用」在「已停用」里），没用过的照报', needsApp, () => {
  assert.deepEqual(checkSource('a.js', "const zh = { 'k.a': '停用', 'k.b': '名称' }", { index }), [])
  assert.deepEqual(rules(checkSource('a.js', "const zh = { 'k.c': '等你看', 'k.d': '不理的人' }", { index })), ['term-new', 'term-new'])
})

/** 只带几条 DSH 词条的索引，字段和 loadDshIndex 的结果一样；不依赖本机装的 App 版本。 */
function indexOf(terms) {
  const byZh = new Map(), byEn = new Map()
  for (const term of terms) {
    byZh.set(term.zh, [...(byZh.get(term.zh) ?? []), term])
    byEn.set(term.en.toLowerCase(), [...(byEn.get(term.en.toLowerCase()) ?? []), term])
  }
  return { terms, icons: new Set(), byZh, byEn }
}

test('英文相同时，DSH 的中文只是在我们的词上多了修饰，算同一个叫法（确认框按钮「确认停用」，英文同为 Disable）', () => {
  const dsh = indexOf([
    { pkg: 'dsh-client-ui-agent-team', key: 'disable.confirm', zh: '确认停用', en: 'Disable' },
    { pkg: 'dsh-client-ui-settings-plugin-inventory', key: 'disabledTag', zh: '已停用', en: 'Disabled' },
    { pkg: 'dsh-client-ui-demo', key: 'status', zh: '状态', en: 'Status' },
  ])
  const copy = (zh, en) => `const zh = { 'rules.x': '${zh}' }\nconst en = { 'rules.x': '${en}' }`
  assert.deepEqual(checkSource('a.js', copy('停用', 'Disable'), { index: dsh }), [])
  assert.match(messages(checkSource('a.js', copy('禁用', 'Disable'), { index: dsh })), /「禁用」（rules\.x，英文 “Disable”）：DSH 把 “Disable” 叫「确认停用」/)
  assert.match(messages(checkSource('a.js', copy('运行状态', 'Status'), { index: dsh })), /「运行状态」（rules\.x，英文 “Status”）：DSH 把 “Status” 叫「状态」/)
})

test('带类型标注的词典（export const zh: Record<string, string> = {…}）照样读', needsApp, () => {
  assert.deepEqual(rules(checkSource('a.ts', "export const zh: Record<string, string> = { 'k.c': '等你看' }", { index })), ['term-new'])
})

test('sources 里一本中文词典都认不出来时直接报错，不当成通过', needsApp, t => {
  const repo = mkdtempSync(join(tmpdir(), 'ui-guard-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  writeFileSync(join(repo, 'ui-guard.json'), JSON.stringify({ sources: ['client.ts'] }))
  writeFileSync(join(repo, 'client.ts'), "export const strings: Record<string, string> = makeStrings()\n")
  assert.throws(() => runGuard(repo), /没有认出任何中文词典/)
  writeFileSync(join(repo, 'client.ts'), "export const zh: Record<string, string> = { 'k.a': '复制' }\nexport const en: Record<string, string> = { 'k.a': 'Copy' }\n")
  assert.deepEqual(runGuard(repo), [])
})

test('不含汉字的值和只有标点的英文不拿来对照（media look 的 locale.tag、句号条目）', needsApp, () => {
  const src = "const zh = { 'locale.tag': 'zh-CN', 'list.end': '。' }\nconst en = { 'locale.tag': 'en-US', 'list.end': '.' }"
  assert.deepEqual(checkSource('a.js', src, { index }), [])
})

test('11-06 小鲸鱼开始页的入口没写图标，报出来；写了图标的不报', () => {
  const found = checkSource('lib/client.js', fixture('whale-guide-no-icon-a04d588.js'))
  assert.deepEqual(rules(found), ['guide-icon'])
  const fixed = "ctx.sidebarRightTabs.register({ id: 'a', guide: [{ id: 'open', order: 70, title: () => t('x'), icon: props => h(ui.IconUserOutlineRegular, props) }, { id: 'b', title: () => t('y') }] })"
  assert.deepEqual(rules(checkSource('a.js', fixed)), ['guide-icon'])
})

test('11-06 小鲸鱼「12 次工具调用 ›」末尾手打的箭头报出来；句子中间的箭头不报', () => {
  assert.deepEqual(rules(checkSource('lib/client.js', fixture('whale-chevron-091c8ba.js'))), ['glyph'])
  assert.deepEqual(rules(checkSource('a.js', "const a = '+ 新建'")), ['glyph'])
  assert.deepEqual(checkSource('a.js', "const a = '旧版 → 新版'; const b = '共 3 条'"), [])
})

test('DSH 没有的图标写明后可以自己画，隔得远的 SVG 照样拦', () => {
  const marked = "// dsh-ui-guard: DSH 没有键盘图标\nconst icon = h('svg', { viewBox: '0 0 16 16' })"
  assert.deepEqual(rules(checkSource('a.js', marked)), [])
  assert.deepEqual(rules(checkSource('a.js', `${marked}\n\n\n\n\nconst other = h('svg', {})`)), ['svg'])
  assert.deepEqual(rules(checkSource('a.js', "const icon = h('svg', {})")), ['svg'])
})

test('比较和字符串方法里的符号是代码的操作数，不算图标', () => {
  assert.deepEqual(rules(checkSource('a.js', "const a = keys.join('+'); const b = key !== '+'; const c = text.replaceAll('+', '')")), [])
  assert.deepEqual(rules(checkSource('a.js', "const a = '+'")), ['glyph'])
  assert.deepEqual(rules(checkSource('a.js', "h('span', null, '+')")), ['glyph'])
  assert.deepEqual(rules(checkSource('a.js', "const a = { label: '›' }")), ['glyph'])
})

test('11-06 workbench 新标签页的入口只写「会话」，报出来；写清楚的不报', () => {
  const found = checkSource('src/client/split.js', fixture('workbench-split-guide-generic-5e4ead3.js'))
  assert.deepEqual(rules(found), ['guide-title'])
  assert.match(found[0].message, /只写「会话」/)
  const fixed = fixture('workbench-split-guide-generic-5e4ead3.js').replace("'split.guide.title': '会话'", "'split.guide.title': '侧边对话'")
  assert.deepEqual(checkSource('src/client/split.js', fixed), [])
  assert.deepEqual(rules(checkSource('a.js', "ctx.sidebarRightTabs.register({ guide: [{ id: 'a', title: () => '工具', icon: i }] })")), ['guide-title'])
})

test('11-06 我自己写错过的词：左侧栏、开始页、服务商', () => {
  const found = checkSource('a.js', "const zh = { 'a.x': '左侧栏入口', 'a.y': '开始页入口', 'a.z': '查询服务商余额' }")
  assert.equal(found.filter(f => f.rule === 'term').length, 3, messages(found))
})

test('11-06 用量首屏样稿的原样：样稿里的「没命中」「多花」「活到」「寿命」「花在」「醒来」都报出来', () => {
  const found = checkPage('docs/mocks/a.html', fixture('workbench-usage-first-890eb4e.html'))
  const text = messages(found)
  for (const word of ['写「未命中」', '写「额外费用」', '写「有效期」', '写「用在」', '写「唤醒」']) assert.match(text, new RegExp(word), text)
  assert.ok(found.every(f => f.rule === 'term'), text)
})

test('样稿改成 DSH 的叫法后不再报', () => {
  const fixed = fixture('workbench-usage-first-890eb4e.html')
    .replace('缓存大约活到这里', '缓存有效期约 50 分钟')
    .replace('64% 的费用花在没命中缓存上', '缓存未命中的额外费用占 64%')
    .replace('多花 ¥7.01', '额外费用 ¥7.01')
    .replace('比缓存寿命（约 50 分钟）长，所以她醒来几乎都没命中', '比缓存有效期（约 50 分钟）长，所以心跳唤醒几乎都未命中')
  assert.deepEqual(checkPage('docs/mocks/a.html', fixed), [])
})

test('写在脚本里的错词也报，JSON 数据块不查', () => {
  assert.deepEqual(rules(checkPage('a.html', '<script>const a = `花在 ${x} 上`</script><b>缓存</b>')), ['term'])
  assert.deepEqual(checkPage('a.html', '<script type="application/json">{"title":"花在缓存上"}</script><b>缓存</b>'), [])
})

test('审阅说明、样式、脚本和标了 data-content 的真实数据不算界面文字', () => {
  const html = '<head><title>没命中</title></head><!-- ui-guard:skip-start --><p>没命中</p><!-- ui-guard:skip-end --><style>.a::before{content:"没命中"}</style><script>const a = "没命中"</script><span data-content>没命中的会话</span><b>缓存命中</b>'
  assert.deepEqual(pageTexts(html).map(piece => piece.text), ['缓存命中'])
})

test('样稿的版式规矩：中文和数字之间留空格，不用小于 12px 的字，不靠悬停显示内容', () => {
  assert.deepEqual(rules(checkPage('a.html', '<b>共3条</b>')), ['spacing'])
  assert.deepEqual(rules(checkPage('a.html', '<b>费用¥3</b>')), ['spacing'])
  assert.deepEqual(checkPage('a.html', '<b>共 3 条</b><b>费用 ¥3</b>'), [])
  assert.deepEqual(rules(checkPage('a.html', '<style>.a{font-size:11px}</style><b>缓存</b>')), ['font-size'])
  assert.deepEqual(rules(checkPage('a.html', '<svg><text font-size="10">缓存</text></svg>')), ['font-size'])
  assert.deepEqual(rules(checkPage('a.html', '<b title="详细说明">缓存</b>')), ['hover'])
  assert.deepEqual(rules(checkPage('a.html', '<svg><rect><title>详细说明</title></rect></svg>')), ['hover'])
  assert.deepEqual(rules(checkPage('a.html', '<style>.r:hover .tip{opacity:1}</style><b>缓存</b>')), ['hover'])
})

test('样稿里手打的符号和表情报出来，已被取代的旧样稿整页不查', () => {
  assert.deepEqual(rules(checkPage('a.html', '<b>12 次工具调用 ›</b>')), ['glyph'])
  assert.deepEqual(rules(checkPage('a.html', '<b>⚠️</b>')).includes('emoji'), true)
  assert.deepEqual(checkPage('a.html', '<!-- ui-guard:skip-page 已被 b.html 取代 --><b>没命中 ›</b>'), [])
})

test('样稿里 DSH 没有的短标签报 term-new，写进 allow.terms 后不报，带分隔点的逐段查', needsApp, () => {
  const html = '<b>缓存命中 · 启明星</b>'
  const found = checkPage('a.html', html, { index })
  assert.deepEqual(rules(found), ['term-new'])
  assert.match(found[0].message, /「启明星」/)
  assert.deepEqual(checkPage('a.html', html, { index, allow: { terms: { 启明星: '测试用' } } }), [])
})

test('ui-guard.json 的 pages 让仓库检查连样稿一起查', needsApp, t => {
  const repo = mkdtempSync(join(tmpdir(), 'ui-guard-pages-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  writeFileSync(join(repo, 'client.js'), "const zh = { 'a.b': '缓存命中' }")
  writeFileSync(join(repo, 'mock.html'), '<b>花在缓存上，共 3 次</b>')
  writeFileSync(join(repo, 'ui-guard.json'), JSON.stringify({ sources: ['client.js'], pages: ['mock.html'] }))
  assert.deepEqual(runGuard(repo).filter(f => f.file === 'mock.html').map(f => f.rule), ['term'])
})

test('11-19 workbench feat#187 样稿写「这个文件夹不在了」，报出来；改成「不存在」不再报这一条', () => {
  const page = fixture('workbench-feat187-mock-970a609.html')
  assert.match(messages(checkPage('docs/mocks/a.html', page)), /不在了.*写「不存在」/)
  const fixed = page.replaceAll('不在了', '不存在')
  assert.doesNotMatch(messages(checkPage('docs/mocks/a.html', fixed)), /写「不存在」/)
})

test('11-19 workbench feat#187 样稿写「在旧会话里接着聊时」，报出来；改成「继续」不再报这一条', () => {
  const page = fixture('workbench-feat187-mock-970a609.html')
  assert.match(messages(checkPage('docs/mocks/a.html', page)), /接着聊.*写「继续」/)
  const fixed = page.replaceAll('接着聊', '继续')
  assert.doesNotMatch(messages(checkPage('docs/mocks/a.html', fixed)), /写「继续」/)
})

test('「搬」：界面文字里报出来，样稿注释里的不报', () => {
  assert.match(messages(checkPage('docs/mocks/a.html', '<p>会话一起搬到新文件夹</p>')), /写「迁移」或「移动」/)
  const noted = '<!-- ui-guard:skip-start --><p>会话一起搬</p><!-- ui-guard:skip-end --><p>会话一起迁移到新文件夹</p>'
  assert.doesNotMatch(messages(checkPage('docs/mocks/a.html', noted)), /写「迁移」或「移动」/)
})

test('11-06 workbench 用量卡片叫「今天的用量」，报出来；改成「今日用量」不再报这一条', () => {
  const source = fixture('workbench-usage-card-today-6173632.js')
  assert.match(messages(checkSource('src/client/usage-copy.js', source)), /今日用量/)
  const fixed = source.replace('今天的用量', '今日用量')
  assert.doesNotMatch(messages(checkSource('src/client/usage-copy.js', fixed)), /写「今日用量」/)
})

test('12-05 workbench 今日用量卡片的提示写「已用完」「相差较大」、句号结尾，报出来；改成 DSH 的「已用尽」、写明比较对象、去掉句号不再报', () => {
  const source = fixture('workbench-usage-card-tips-6504903.js')
  const found = messages(checkSource('src/client/usage-copy.js', source))
  assert.match(found, /已用完.*写「已用尽」/)
  assert.match(found, /相差较大.*偏离近 14 天基线/)
  assert.match(found, /priceMissingTip.*只有一句的悬停提示是短语，结尾不加句号/)
  const fixed = source.replace('与近 {days} 天的基线相差较大', '偏离近 {days} 天基线')
    .replace('{window} {percent}，已用完，{time} 重置', '{window} 已用尽 · {time} 重置')
    .replace('无价格信息，未计入估算费用。', '无价格信息，未计入估算费用')
  const after = messages(checkSource('src/client/usage-copy.js', fixed))
  assert.doesNotMatch(after, /写「已用尽」|偏离近 14 天基线|结尾不加句号/)
})

test('两句以上的悬停提示照常用句号分句，不报', () => {
  const source = "export const MOVE_ZH = {\n  'move.quitTip': '迁移需要退出 DSH：DSH 关闭后开始迁移，完成后自动重新打开。迁移前自动备份，完成后可撤销。',\n}\n"
  assert.doesNotMatch(messages(checkSource('src/client/workspace-move-copy.js', source)), /结尾不加句号/)
})
