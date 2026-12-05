/**
 * 界面源码的检查：图标只用 DSH 组件库的，右键菜单项带图标，不做悬停才出现的控件，
 * 不往 DSH 头部加按钮，界面文字用 DSH 已有的叫法。每条发现都写明该改成什么。
 * checkSource 查插件源码，checkJsonDictionary 查 JSON 词典，checkPage 查供审阅的样稿页面。
 */
import { basename } from 'node:path'
import { normalizeEnglish } from './dsh-index.mjs'
import { braceRanges, dictionaries, jsonDictionaryLang, jsonTranslations, lineOf, lineStarts, stringLiterals } from './strings.mjs'

/** @typedef {{rule: string, file: string, line: number, message: string, advice?: true}} Finding 检查结果。建议带 advice: true。 */

/** 只当图标用的手打符号（一到三个）。省略号和间隔点是排版，不算。 */
const GLYPH = /^[›‹«»←→↑↓↗↘↙↖⇧⇩✓✔✕✖×＋+−⋯▸▾▶◀▲▼⌄⌃☆★♡♥⚙⟳↻↺⤢⤡✎✏]{1,3}$/u
/** 文字开头或结尾用空格隔开的单个符号，例如「12 次工具调用 ›」「+ 新建」，也是手打的图标。 */
const GLYPH_EDGE = /(?:^|\s)[›‹«»←→↑↓↗↘✓✔✕✖×＋+⋯▸▾▶◀⌄⌃]\s*$|^\s*[›‹«»←→↑↓↗↘✓✔✕✖×＋+⋯▸▾▶◀⌄⌃]\s/u
/** 字面量前面是比较或字符串方法：`key !== '+'`、`keys.join('+')`。这样的符号是代码的操作数，不显示在界面上。 */
const CODE_OPERAND = /(?:[!=]==?\s*|\.(?:join|split|replace|replaceAll|includes|startsWith|endsWith|indexOf)\(\s*)$/
const EMOJI = /\p{Extended_Pictographic}/u
/** 表情本身是内容（比如表情回应的选项）时，在这一行或上面三行内写这个注释。 */
const EMOJI_CONTENT = /ui-guard:\s*emoji-content/
const ICON_NAME = /\bIcon[A-Z][A-Za-z0-9]*(?:Outline|Filled)Regular\b/g
/** DSH 组件库确实没有这个图标时（查过 dsh-terms --icons），在这一行或上面三行内写这个注释，线条照 DSH 的图标。 */
const ICON_MISSING = /dsh-ui-guard: DSH 没有\S*图标/
const SVG = /<svg[\s>]|\b(?:h|createElement|jsx|jsxs)\(\s*['"]svg['"]/g
/** DSH 自己已经放了按钮的位置；插件再加一个，就会和 DSH 的按钮挤在一起、甚至重复（11-06 头部出现了两个「分屏」）。 */
const DSH_CHROME_SLOTS = ['conversation.session.header.utilities']
const SENTENCE = /[。，；：？！、,.;:?!「」『』（）()…\n]/u
const HAN = /\p{Script=Han}/u
/** 短标签：按钮、菜单项、标签页标题这类，六个字以内、不成句、没有占位符。 */
const isLabel = text => text.length <= 6 && HAN.test(text) && !SENTENCE.test(text) && !text.includes('{')
/** 右侧栏新标签页的入口只写这些词时，看不出点了会怎样（11-06 批注：「会话」意义不明，起码知道是个 side chat）。 */
const GENERIC_ENTRY_TITLES = new Set(['会话', '对话', '工具', '文件', '页面', '插件', '任务', '设置', '模型', '数据', '记录'])

/**
 * 已登记的禁用写法。pattern 匹配中文词条；keys 有值时只查键名匹配的词条。
 * 每确定一个要拦住的新词，就在这里加一行，写上 DSH 的叫法和出处。
 */
export const KNOWN_WRONG = [
  { pattern: /右边栏/, use: '写「右侧栏」（DSH：「展开／收起右侧栏」，dsh-client-ui-sidebar-right）' },
  { pattern: /分屏/, use: 'DSH 没有「分屏」：右侧栏里并排叫「分栏」，把会话放进右侧栏写「在右侧栏打开」' },
  { pattern: /^引用$/, keys: /action|menu|button|add/i, use: '选中文字后的引用 DSH 叫「引用文本」（dsh-message-quotes quote.add）' },
  { pattern: /删掉/, use: '写「删除」或「移除」' },
  { pattern: /撤掉/, use: '写「移除」或「撤销」' },
  { pattern: /拿到|拿不到/, use: '写「获取」「无法获取」' },
  { pattern: /没找到/, use: '写「未找到」' },
  { pattern: /修好/, use: '写「修复」' },
  { pattern: /左侧栏/, use: '左边的栏 DSH 叫「侧边栏」（dsh-client-ui-sidebar）' },
  { pattern: /开始页/, use: '右侧栏的起始标签 DSH 叫「新标签页」' },
  { pattern: /服务商/, use: 'DSH 写「提供商」（设置页，dsh-client-ui-settings-models）或「提供方」（详情）' },
  { pattern: /没命中/, use: '写「未命中」（DSH：「缓存未命中」，dsh-experimental-client-ui-stats state.cacheMiss）' },
  { pattern: /今天的用量/, use: '写「今日用量」（被替换的 dsh-usage 也这么叫）' },
  { pattern: /多花/, use: '写「额外费用」' },
  { pattern: /活到|寿命/, use: '写「有效期」（DSH：dsh-experimental-liveshare dialog.expiry）' },
  { pattern: /占地方|最占/, use: '写「占用最多」' },
  { pattern: /查不了/, use: '写「无法查询」' },
  { pattern: /卡住/, use: '写具体的状态，比如「等待重试模型请求」「超时」' },
  { pattern: /花在/, use: '写「用在」' },
  { pattern: /醒来/, use: '写「唤醒」（小鲸鱼界面：心跳唤醒）' },
  { pattern: /不在了/, use: '写「不存在」（DSH：「所选工作区已不存在，请重新选择。」，dsh-deepseek-chat-import）' },
  { pattern: /接着聊/, use: '写「继续」（chore#106 标准）' },
  { pattern: /搬/, use: '写「迁移」或「移动」（chore#106 标准）' },
  { pattern: /已用完/, use: '写「已用尽」（DSH：「当前请求的额度已用尽」，dsh-client-ui-chat message.failure.quota）' },
  { pattern: /相差较大/, use: '写和什么比、怎么比，例如「偏离近 14 天基线」（用量主页：偏离基线）' },
]

/** 一段 CSS 里悬停时让别的元素出现或消失的规则，返回这些规则的选择器。 */
function hoverReveals(css) {
  const found = []
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/\b(?:opacity|visibility)\s*:|\bdisplay\s*:\s*(?!none)/.test(rule[2])) continue
    for (const selector of rule[1].split(',')) {
      const text = selector.trim()
      if (/:hover[^\s>+~,]*\s*(?:[>+~]|\s)\s*[^\s>+~]/.test(text)) found.push(text)
    }
  }
  return found
}

/** 右键菜单的项：同一个对象里有 label 和 run，不在 notify(…) 里（那是提示条上的按钮）。 */
function menuActions(src) {
  const found = []
  for (const [open, close] of braceRanges(src)) {
    const text = src.slice(open, close + 1)
    const inner = text.slice(1, -1)
    if (!/\blabel\s*:/.test(inner) || !/\brun\s*[:(]/.test(inner)) continue
    // 只看这一层：去掉里面嵌套的对象再判断，免得外层的大对象也算进来。
    const flat = inner.replace(/\{[^{}]*\}/g, '{}')
    if (!/\blabel\s*:/.test(flat) || !/\brun\s*[:(]/.test(flat)) continue
    if (/notify\s*\((?:[^()]|\([^()]*\))*$/.test(src.slice(Math.max(0, open - 160), open))) continue
    found.push({ start: open, text: flat, label: /\blabel\s*:\s*([^,\n}]+)/.exec(flat)?.[1].trim() ?? '' })
  }
  return found
}

/** DSH 的短标签（八个字以内、不成句），按 index 缓存。 */
const shortLabels = new WeakMap()
/** 这个词是不是 DSH 某个短标签的一部分（「停用」在「已停用」里，「名称」在「会话名称」里）。 */
function dshUses(index, label) {
  if (!shortLabels.has(index)) shortLabels.set(index, [...index.byZh.keys()].filter(text => text.length <= 8 && !SENTENCE.test(text)))
  return shortLabels.get(index).some(text => text.includes(label))
}

/**
 * DSH 的标签里没有的短标签（term-new）。这一条是建议，带 advice: true；仓库检查和样稿检查默认不返回它（11-18 放宽）。
 * @param {string} file 文件名。
 * @param {number} line 行号。
 * @param {string} label 标签。
 * @param {string} [key] 词典里的键。
 * @returns {{rule: 'term-new', advice: true, file: string, line: number, message: string}} 发现。
 */
function newTermAdvice(file, line, label, key) {
  const where = key === undefined ? '' : `（${key}）`
  return { rule: 'term-new', advice: true, file, line, message: `「${label}」${where}DSH 的标签里没有这个词：DSH 有同一个意思的叫法时照它写（dsh-terms 查），没有就不用改` }
}

/** 右侧栏开始页的入口：`guide: [ {…}, {…} ]` 里的每一项。 */
function guideEntries(src) {
  const starts = new Map(braceRanges(src).map(([open, close]) => [open, close]))
  const found = []
  for (const match of src.matchAll(/\bguide\s*:\s*\[/g)) {
    let pos = match.index + match[0].length
    for (;;) {
      while (/[\s,]/.test(src[pos] ?? '')) pos++
      if (src[pos] !== '{' || !starts.has(pos)) break
      const close = starts.get(pos)
      found.push({ start: pos, text: src.slice(pos, close + 1) })
      pos = close + 1
    }
  }
  return found
}

/** 这一行或上面三行有没有写明表情是内容。 */
function emojiIsContent(lines, line) {
  for (let i = Math.max(0, line - 4); i < line; i++) if (EMOJI_CONTENT.test(lines[i] ?? '')) return true
  return false
}

/** 这一行或上面三行有没有写明 DSH 没有这个图标。 */
function iconIsMissing(lines, line) {
  for (let i = Math.max(0, line - 4); i < line; i++) if (ICON_MISSING.test(lines[i] ?? '')) return true
  return false
}

/** 一段界面文字里手打的符号当图标时，要写进发现的说明；不是就返回 undefined。 */
function glyphMessage(raw) {
  const text = raw.trim()
  if (GLYPH.test(text)) return `手打的「${text}」当图标：改用 DSH 组件库的 Icon…OutlineRegular（dsh-terms --icons 列出全部）`
  if (GLYPH_EDGE.test(raw)) return `文字旁边手打的符号当图标（${text.slice(0, 24)}）：符号换成 DSH 组件库的 Icon…OutlineRegular，和文字并排放`
}

/**
 * 查一本中文词典：已登记的禁用写法、英文和 DSH 一样而中文不同、DSH 没有的短标签。JS 词典和 JSON 词典共用。
 * @param {string} file 写进发现里的文件名（相对仓库）。
 * @param {{zh: Map<string, {text: string, line: number}>, en: Map<string, {text: string, line: number}>}} dict 中文词条和英文词条，同一个键是同一句话。
 * @param {{index?: ReturnType<typeof import('./dsh-index.mjs').loadDshIndex>, allow?: {terms?: Record<string, string>}}} options DSH 的词典（没有时跳过要对照 DSH 的几项），以及仓库允许的例外。
 * @returns {Finding[]} 发现，包括要改的项和建议。
 */
function checkDictionary(file, dict, { index, allow = {} }) {
  const found = []
  for (const [key, { text, line }] of dict.zh) {
    const zh = text.trim()
    for (const wrong of KNOWN_WRONG) {
      if (wrong.pattern.test(zh) && (wrong.keys === undefined || wrong.keys.test(key))) found.push({ rule: 'term', file, line, message: `「${zh}」（${key}）：${wrong.use}` })
    }
    // 只有一句的悬停提示（键名以 Tip 结尾）是短语：结尾不加句号（12-05 工作台今日用量卡片）。两句以上的照常用句号分句。
    if (/Tip$/.test(key) && /[。.]$/.test(zh) && !/[。.]/.test(zh.slice(0, -1))) found.push({ rule: 'term', file, line, message: `「${zh}」（${key}）：只有一句的悬停提示是短语，结尾不加句号` })
    // 用语规矩管的是中文；语言标签、标点这类不含汉字的值不查（media look 的 locale.tag、句号条目）。
    if (!index || !HAN.test(zh)) continue
    const en = dict.en.get(key)?.text
    const englishKey = en === undefined ? '' : normalizeEnglish(en)
    // 英文至少要有两个字母才对照：单个字母是缩写（浏览器视口的「高」写 H，DSH 的 h 是小时）。
    const same = /[a-z].*[a-z]/.test(englishKey) ? index.byEn.get(englishKey) : undefined
    // 末尾的句号、省略号、冒号是排版，和 normalizeEnglish 对英文去掉的一样：「自定义…」和 DSH 的「自定义」是同一个叫法。
    const bare = zh.replace(/[。.…：:]+$/u, '')
    // DSH 的中文包含我们的词（多了「确认」「已」「运行」这类修饰）时是同一个叫法：确认框的按钮 disable.confirm 英文写 Disable，中文是「确认停用」。
    if (same !== undefined && !same.some(term => term.zh.trim().includes(bare)) && allow.terms?.[zh] === undefined) {
      const names = [...new Set(same.map(term => term.zh))].join('」「')
      found.push({ rule: 'term', file, line, message: `「${zh}」（${key}，英文 “${en}”）：DSH 把 “${same[0].en}” 叫「${names}」（${same[0].pkg} ${same[0].key}）` })
    } else if (isLabel(zh) && !index.byZh.has(zh) && !dshUses(index, zh) && allow.terms?.[zh] === undefined) {
      found.push(newTermAdvice(file, line, zh, key))
    }
  }
  return found
}

/**
 * 查一个源码文件。
 * @param {string} file 写进发现里的文件名（相对仓库）。
 * @param {string} src 文件内容。
 * @param {{index?: ReturnType<typeof import('./dsh-index.mjs').loadDshIndex>, allow?: {terms?: Record<string, string>, slots?: Record<string, string>, hover?: Record<string, string>, charts?: Record<string, string>}}} options DSH 的词典和图标（没有时跳过要对照 DSH 的几项），以及仓库允许的例外（值是原因）。
 * @returns {Finding[]} 发现，包括要改的项和建议。
 */
export function checkSource(file, src, { index, allow = {} } = {}) {
  const found = []
  const starts = lineStarts(src)
  const lines = src.split('\n')
  const add = (rule, pos, message) => found.push({ rule, file, line: lineOf(starts, pos), message })

  if (allow.charts?.[file] === undefined) for (const match of src.matchAll(SVG)) if (!iconIsMissing(lines, lineOf(starts, match.index))) add('svg', match.index, '手画的 SVG 图标：改用 DSH 组件库的 Icon…OutlineRegular（dsh-terms --icons 列出全部）；画的是数据图，把文件写进 ui-guard.json 的 allow.charts 并写原因')
  for (const literal of stringLiterals(src)) {
    const text = literal.text.trim()
    if (GLYPH.test(text) && CODE_OPERAND.test(src.slice(Math.max(0, literal.start - 16), literal.start))) continue
    const glyph = glyphMessage(literal.text)
    if (glyph !== undefined) add('glyph', literal.start, glyph)
    if (EMOJI.test(literal.text) && !emojiIsContent(lines, literal.line)) add('emoji', literal.start, `界面文字里有表情符号（${literal.text.slice(0, 24)}）：图标用 DSH 组件库的；表情本身是内容时，在这一行或上面三行写注释 ui-guard: emoji-content`)
    if (literal.text.includes(':hover')) for (const selector of hoverReveals(literal.text)) if (allow.hover?.[selector] === undefined) add('hover', literal.start, `悬停才出现或消失的控件（${selector}）：不做悬停工具，操作放进右键菜单 ctx.contextMenus；照 DSH 自己的同类控件做的，写进 ui-guard.json 的 allow.hover 并写出处`)
    if (DSH_CHROME_SLOTS.includes(text) && allow.slots?.[text] === undefined) add('slot', literal.start, `往 DSH 的「${text}」加按钮：这里已经有 DSH 自己的按钮。入口放进 DSH 已有的菜单（ctx.contextMenus）或右侧栏开始页（sidebarRightTabs 的 guide）；确实要加，写进 ui-guard.json 的 allow.slots 并写原因`)
  }
  if (index) for (const match of src.matchAll(ICON_NAME)) if (!index.icons.has(match[0])) add('icon', match.index, `DSH 组件库没有 ${match[0]}：用 dsh-terms --icons 查可用的图标`)
  if (/contextMenus\.register\s*\(/.test(src)) {
    if (!/['"]contextMenu\.icon['"]/.test(src)) add('menu-icon', src.search(/contextMenus\.register\s*\(/), '右键菜单没有注册图标：DSH 的菜单每一项都带图标。项里写 icon: { key }，再用 ctx.slots.inject(\'contextMenu.icon\', …) 给每个 key 注册 DSH 组件库的图标（写法照 dsh-client-ui-file-actions）')
    for (const action of menuActions(src)) if (!/\bicon\s*:/.test(action.text)) add('menu-icon', action.start, `右键菜单项（label: ${action.label}）没有 icon：写 icon: { key }，并给这个 key 注册 DSH 组件库的图标`)
  }

  const dict = dictionaries(src)
  for (const entry of guideEntries(src)) {
    if (!/\bicon\s*:/.test(entry.text)) add('guide-icon', entry.start, '右侧栏新标签页的入口没有图标，会显示成灰色立方体占位：guide 项里写 icon: (props) => h(ui.Icon…OutlineRegular, props)，和 DSH 的「工作区文件」「浏览器」一样')
    const key = /\btitle\s*:\s*(?:\(\s*\)\s*=>\s*)?\w+\(\s*['"]([^'"]+)['"]/.exec(entry.text)?.[1]
    const title = key !== undefined ? dict.zh.get(key)?.text : /\btitle\s*:\s*(?:\(\s*\)\s*=>\s*)?['"]([^'"]+)['"]/.exec(entry.text)?.[1]
    if (title !== undefined && GENERIC_ENTRY_TITLES.has(title.trim())) add('guide-title', entry.start, `右侧栏新标签页的入口只写「${title.trim()}」，看不出点了会怎样：写清是什么，比如「侧边对话」「工作区文件」`)
  }

  found.push(...checkDictionary(file, dict, { index, allow }))
  return found
}

/**
 * 查一个 JSON 词典（zh.json、en.json 这类）：叶子字符串按路径当键，中文词典走和 JS 词典同一套用语检查，两种语言都查手打符号和表情。
 * @param {string} file 写进发现里的文件名（相对仓库），文件名决定是中文还是英文词典。
 * @param {Map<string, {text: string, line: number}>} entries jsonDictionary 读出的词条。
 * @param {{index?: ReturnType<typeof import('./dsh-index.mjs').loadDshIndex>, allow?: {terms?: Record<string, string>}, en?: Map<string, {text: string, line: number}> | Map<string, {text: string, line: number}>[]}} options 同 checkSource；en 是同目录的英文词典，或按优先级排列的几本词典。
 * @returns {Finding[]} 发现，包括要改的项和建议。
 */
export function checkJsonDictionary(file, entries, { index, allow = {}, en = new Map() } = {}) {
  const found = []
  for (const { text, line } of entries.values()) {
    const glyph = glyphMessage(text)
    if (glyph !== undefined) found.push({ rule: 'glyph', file, line, message: glyph })
    if (EMOJI.test(text)) found.push({ rule: 'emoji', file, line, message: `界面文字里有表情符号（${text.slice(0, 24)}）：图标用 DSH 组件库的` })
  }
  if (jsonDictionaryLang(basename(file)) === 'zh') {
    const translations = jsonTranslations(entries, Array.isArray(en) ? en : [en])
    found.push(...checkDictionary(file, { zh: entries, en: translations }, { index, allow }))
  }
  return found
}

/** 整页不查：已被新样稿取代的旧样稿，写明取代它的文件。 */
const PAGE_SKIP = /<!--\s*ui-guard:skip-page\b/
/** 中文和英文、数字、货币符号紧挨着（dsh-workbench DESIGN.md：中间留一个空格）。 */
const HAN_LATIN = /\p{Script=Han}[A-Za-z0-9¥$]|[A-Za-z0-9%]\p{Script=Han}/u
/** 换成等长的空白，发现里的行号不变。 */
const blank = text => text.replace(/[^\n]/g, ' ')

/** 去掉界面上看不见和不归用语规矩管的部分：审阅说明、注释、head、样式、脚本、图标定义、标了 data-content 的真实数据。 */
function visibleMarkup(html) {
  return html
    .replace(/<!--\s*ui-guard:skip-start\s*-->[\s\S]*?<!--\s*ui-guard:skip-end\s*-->/g, blank)
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/<(head|style|script|defs)\b[\s\S]*?<\/\1>/gi, blank)
    .replace(/<(\w+)\b[^<>]*\bdata-content\b[^<>]*>[^<]*<\/\1>/g, blank)
}

/**
 * 样稿页面里的界面文字。审阅说明放在 ui-guard:skip-start 和 ui-guard:skip-end 两个注释之间，会话标题、工作区名这类真实数据写在带 data-content 属性的元素里。
 * @param {string} html 页面。
 * @returns {{text: string, pos: number}[]} 每段文字和它在页面里的位置。
 */
export function pageTexts(html) {
  const found = []
  for (const match of visibleMarkup(html).matchAll(/>([^<>]+)</g)) {
    const text = match[1].replace(/&nbsp;/g, ' ').trim()
    if (text !== '') found.push({ text, pos: match.index + 1 })
  }
  return found
}

/**
 * 查一个样稿页面：用语、手打符号、表情、中文和英文数字之间的空格、小于 12px 的字、悬停才出现的内容。
 * 页面要写成静态 HTML，运行时才拼出来的文字查不到。
 * @param {string} file 写进发现里的文件名（相对仓库）。
 * @param {string} html 页面内容。
 * @param {{index?: ReturnType<typeof import('./dsh-index.mjs').loadDshIndex>, allow?: {terms?: Record<string, string>, hover?: Record<string, string>}}} options DSH 的词典（没有时跳过 term-new）和仓库允许的例外。
 * @returns {Finding[]} 发现，包括要改的项和建议。
 */
export function checkPage(file, html, { index, allow = {} } = {}) {
  if (PAGE_SKIP.test(html)) return []
  const found = []
  const starts = lineStarts(html)
  const add = (rule, pos, message) => found.push({ rule, file, line: lineOf(starts, pos), message })
  for (const { text, pos } of pageTexts(html)) {
    const brief = text.slice(0, 30)
    if (GLYPH.test(text) || GLYPH_EDGE.test(text)) add('glyph', pos, `手打的符号当图标（${brief}）：换成 DSH 组件库的图标（dsh-terms --icons）`)
    if (EMOJI.test(text)) add('emoji', pos, `界面文字里有表情符号（${brief}）：图标用 DSH 组件库的`)
    if (HAN_LATIN.test(text)) add('spacing', pos, `「${brief}」：中文和英文、数字之间留一个空格`)
    for (const wrong of KNOWN_WRONG) if (wrong.keys === undefined && wrong.pattern.test(text)) add('term', pos, `「${brief}」：${wrong.use}`)
    if (!index) continue
    for (const part of text.split(/\s*[·｜|/]\s*/)) {
      if (isLabel(part) && !/\d/.test(part) && !index.byZh.has(part) && !dshUses(index, part) && allow.terms?.[part] === undefined) found.push(newTermAdvice(file, lineOf(starts, pos), part))
    }
  }
  // 脚本里拼出来的文字查不全，至少已登记的禁用写法要拦住（11-06 用量首屏样稿的文字都写在脚本里）。
  for (const script of html.matchAll(/<script\b(?![^>]*application\/json)[^>]*>([\s\S]*?)<\/script>/gi)) {
    const base = script.index + script[0].indexOf(script[1])
    for (const literal of stringLiterals(script[1])) for (const wrong of KNOWN_WRONG) if (wrong.keys === undefined && wrong.pattern.test(literal.text)) add('term', base + literal.start, `脚本里的「${literal.text.trim().slice(0, 30)}」：${wrong.use}`)
  }
  for (const match of html.matchAll(/font-size\s*[:=]\s*["']?(\d+(?:\.\d+)?)/g)) if (Number(match[1]) < 12) add('font-size', match.index, `字号 ${match[1]}：不用小于 12px 的字（dsh-workbench DESIGN.md）`)
  for (const style of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) for (const selector of hoverReveals(style[1])) if (allow.hover?.[selector] === undefined) add('hover', style.index, `悬停才出现或消失的内容（${selector}）：不做悬停工具，点击才显示`)
  for (const match of visibleMarkup(html).matchAll(/\stitle="|<title\b/g)) add('hover', match.index, '浏览器的悬停提示（title）：不做悬停才出现的内容，点击才显示')
  return found
}
