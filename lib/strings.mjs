/**
 * 从 JavaScript 源码里找字符串：字面量、模板字符串的文字部分（`${…}` 里的代码接着找），
 * 花括号对，以及中英文词典对象。跳过注释和正则字面量。
 * 字面量的扫描改写自 media-look 的 test/support/string-literals.js，加了位置和模板表达式里的字符串。
 */

const REGEX_ALLOWED_AFTER = /[(,=:[!&|?{};+\-*%<>~^]$|^(return|typeof|case|in|of|new|delete|void|throw|else|do)$/

/**
 * 每一行开头在源码里的位置。
 * @param {string} src 源码。
 * @returns {number[]} 第 n 行（从 0 数）开头的下标。
 */
export function lineStarts(src) {
  const starts = [0]
  for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) starts.push(i + 1)
  return starts
}

/**
 * 源码里某个位置在第几行。
 * @param {number[]} starts lineStarts 的结果。
 * @param {number} pos 下标。
 * @returns {number} 行号，从 1 数。
 */
export function lineOf(starts, pos) {
  let lo = 0, hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid] <= pos) lo = mid
    else hi = mid - 1
  }
  return lo + 1
}

/** 字符串里的一个转义（`src[i]` 是反斜杠）：返回它代表的文字和后面的位置。 */
function readEscape(src, i) {
  const c = src[i + 1]
  if (c === 'u' && src[i + 2] === '{') {
    const end = src.indexOf('}', i + 3)
    return [String.fromCodePoint(parseInt(src.slice(i + 3, end), 16) || 0), end + 1]
  }
  if (c === 'u') return [String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16) || 0), i + 6]
  if (c === 'x') return [String.fromCharCode(parseInt(src.slice(i + 2, i + 4), 16) || 0), i + 4]
  if (c === '\n') return ['', i + 2]
  return [{ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' }[c] ?? c ?? '', i + 2]
}

/**
 * 扫一段代码：遇到字符串记进 out，遇到对象的花括号调 onBrace。
 * @param {string} src 源码。
 * @param {number} i 从哪里开始。
 * @param {boolean} untilClose 为真时扫到配平的 `}` 停下（模板字符串的 `${…}`）。
 * @param {{text: string, start: number, end: number, quote: string}[]} out 找到的字符串。
 * @param {{onBrace?: Function, onComment?: Function, onWord?: Function}} [tokens] 可选的代码花括号、注释和标识符回调。
 * @returns {number} 停下的位置（untilClose 时是 `}` 后面一位）。
 */
function scanCode(src, i, untilClose, out, tokens = {}) {
  let last = ''
  let depth = 0, grouping = 0
  const tags = []
  while (i < src.length) {
    const c = src[i], n = src[i + 1]
    const tag = tags.at(-1)
    if (c === '<') {
      const closing = /^<\/(?:([A-Za-z_$][\w$.:-]*)\s*)?>/.exec(src.slice(i))
      // A closing tag belongs to markup only outside its nested JS expressions.
      if (closing && tag && !tag.opening && tag.depth === depth && tag.name === (closing[1] ?? '')) {
        tags.pop(); i += closing[0].length; last = 'jsx'; continue
      }
      const opening = /^<(?:([A-Za-z_$][\w$.:-]*)(?=[\s/>])|(?=>))/.exec(src.slice(i))
      if (opening && (last === '' || REGEX_ALLOWED_AFTER.test(last) || tag && !tag.opening && tag.depth === depth)) {
        tags.push({ name: opening[1] ?? '', depth, opening: true })
      }
    }
    if (tag?.opening && tag.depth === depth) {
      if (c === '/' && n === '>') { tags.pop(); i += 2; last = 'jsx'; continue }
      if (c === '>') { tag.opening = false; i++; last = 'jsx'; continue }
    }
    if (c === '/' && (n === '/' || n === '*')) {
      const start = i
      if (n === '/') {
        const newline = src.indexOf('\n', i + 2)
        i = newline < 0 ? src.length : newline
      } else {
        const end = src.indexOf('*/', i + 2)
        i = end < 0 ? src.length : end + 2
      }
      tokens.onComment?.(start, i)
      continue
    }
    if (c === '\'' || c === '"') {
      const start = i
      let text = ''
      i++
      while (i < src.length && src[i] !== c && src[i] !== '\n') {
        if (src[i] === '\\') { const [part, next] = readEscape(src, i); text += part; i = next; continue }
        text += src[i++]
      }
      i++
      out.push({ text, start, end: i, quote: c })
      last = 'string'
      continue
    }
    if (c === '`') { i = scanTemplate(src, i, out, tokens); last = 'string'; continue }
    if (c === '/' && (last === '' || REGEX_ALLOWED_AFTER.test(last))) {
      let inClass = false
      i++
      while (i < src.length && src[i] !== '\n') {
        if (src[i] === '\\') { i += 2; continue }
        if (src[i] === '[') inClass = true
        else if (src[i] === ']') inClass = false
        else if (src[i] === '/' && !inClass) break
        i++
      }
      i++
      while (/[a-z]/i.test(src[i] ?? '')) i++
      last = 'regex'
      continue
    }
    if (c === '(' || c === '[') grouping++
    else if (c === ')' || c === ']') grouping--
    if (c === '{') { depth++; tokens.onBrace?.('{', i, grouping) }
    else if (c === '}') {
      if (untilClose && depth === 0) return i + 1
      depth--
      tokens.onBrace?.('}', i, grouping)
    }
    if (/\s/.test(c)) { i++; continue }
    if (/[\w$]/.test(c)) {
      const start = i
      let word = ''
      while (i < src.length && /[\w$]/.test(src[i])) word += src[i++]
      tokens.onWord?.(word, start, grouping)
      last = word
      continue
    }
    last = c
    i++
  }
  return i
}

/** 扫一个模板字符串，返回它后面一位；`${…}` 里的代码交给 scanCode。 */
function scanTemplate(src, i, out, tokens) {
  const start = i
  let text = ''
  i++
  while (i < src.length && src[i] !== '`') {
    if (src[i] === '\\') { const [part, next] = readEscape(src, i); text += part; i = next; continue }
    if (src[i] === '$' && src[i + 1] === '{') { text += '${…}'; i = scanCode(src, i + 2, true, out, tokens); continue }
    text += src[i++]
  }
  out.push({ text, start, end: i + 1, quote: '`' })
  return i + 1
}

/**
 * 源码里的字符串字面量和模板字符串的文字部分。
 * @param {string} src JavaScript 源码。
 * @returns {{text: string, start: number, end: number, quote: string, line: number}[]} 文字（转义已解码，模板里的 `${…}` 换成「${…}」）、起止位置、引号和起始行号。
 */
export function stringLiterals(src) {
  const out = []
  scanCode(src, 0, false, out)
  const starts = lineStarts(src)
  return out.sort((a, b) => a.start - b.start).map(item => ({ ...item, line: lineOf(starts, item.start) }))
}

/**
 * 源码里每一对对象花括号（不含模板的 `${…}`）。
 * @param {string} src JavaScript 源码。
 * @returns {[number, number][]} `{` 和配对的 `}` 的位置。
 */
export function braceRanges(src) {
  const stack = [], ranges = []
  scanCode(src, 0, false, [], {
    onBrace(kind, pos) {
      if (kind === '{') stack.push(pos)
      else if (stack.length > 0) ranges.push([stack.pop(), pos])
    },
  })
  return ranges.sort((a, b) => a[0] - b[0])
}

/** `const zh = {`、`const SPLIT_ZH = {`、`const WORKSPACE_FOLDERS_ZH = {`、`zh: {` 这类词典的开头。 */
const DICT_START = /(?:\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;{]+)?=\s*|(?<=[{,\s])['"]?(zh|en)(?:[-_][A-Za-z]+)?['"]?\s*:\s*)\{/g
/** 变量名：最后一段是语言（`zh`、`SPLIT_ZH`、`WORKSPACE_FOLDERS_ZH`），前面可以有任意多段。 */
const DICT_NAME = /^(?:[A-Za-z0-9]+_)*(zh|ZH|en|EN)$/
/** 词典里已经有这个键名时换一个没用过的：第二个叫 `键名#2`，第三个 `键名#3`。 */
function freeKey(map, name) {
  let key = name
  for (let n = 2; map.has(key); n++) key = `${name}#${n}`
  return key
}

function beforeSpace(code, end) {
  while (end > 0 && /\s/.test(code[end - 1])) end--
  return end
}

/** 跳过注释后，从值向前找实际的对象成员键。带引号的键取扫描器已经解码的文字。 */
function propertyBefore(code, pos, quotedEnds) {
  const colon = beforeSpace(code, pos) - 1
  if (code[colon] !== ':') return
  const end = beforeSpace(code, colon)
  const literal = quotedEnds.get(end)
  let start = literal?.start ?? end
  if (!literal) {
    while (start > 0 && /[\w$]/.test(code[start - 1])) start--
    if (start === end) return
  }
  const before = code[beforeSpace(code, start) - 1]
  if (before === '{' || before === ',') return literal?.text ?? code.slice(start, end)
}

/** 中文的可读键按源码顺序编号。只有结构身份唯一且一致的英文才共用那个键。 */
function pairEntries(rows) {
  const out = { zh: new Map(), en: new Map() }
  const used = new Set(), chinese = new Map(), englishCounts = new Map()
  for (const row of rows.en) englishCounts.set(row.identity, (englishCounts.get(row.identity) ?? 0) + 1)
  for (const row of rows.zh) {
    const key = freeKey(used, row.name)
    used.add(key)
    out.zh.set(key, row.entry)
    chinese.set(row.identity, chinese.has(row.identity) ? undefined : key)
  }
  for (const row of rows.en) {
    const match = englishCounts.get(row.identity) === 1 ? chinese.get(row.identity) : undefined
    const key = match ?? freeKey(used, row.name)
    used.add(key)
    out.en.set(key, row.entry)
  }
  return out
}

/**
 * 源码里的中英文词典：键 → 文字。同一个文件里的几本中文词典合在一起，英文的也是。
 * 键名重复的（嵌套对象里的同名键、几本词典里的同名键）都读：第二个起键名后面加 #2、#3。
 * 中英文按变量词典的名字或语言对象的共同父对象，以及词条的完整成员路径配对。
 * @param {string} src JavaScript 源码。
 * @returns {{zh: Map<string, {text: string, line: number}>, en: Map<string, {text: string, line: number}>}} 两种语言的词条和所在行。
 */
export function dictionaries(src) {
  const rows = { zh: [], en: [] }
  if (!/(?:\b|_)(?:zh|en)(?=\b|_)/i.test(src)) return pairEntries(rows)
  const literals = [], objects = new Map(), chunks = [], languageWords = []
  let parent, from = 0
  scanCode(src, 0, false, literals, {
    onBrace(kind, pos, grouping) {
      if (kind === '{') {
        parent = { open: pos, parent, grouping, close: src.length }
        objects.set(pos, parent)
      } else if (parent) {
        parent.close = pos
        parent = parent.parent
      }
    },
    onComment(start, end) {
      chunks.push(src.slice(from, start), ' '.repeat(end - start))
      from = end
    },
    onWord(word, pos, grouping) {
      if (parent?.grouping === grouping && (word === 'zh' || word === 'en')) languageWords.push({ word, pos, parent })
    },
  })
  const code = chunks.length ? chunks.join('') + src.slice(from) : src
  const quotedEnds = new Map()
  for (const literal of literals) if (literal.quote !== '`') quotedEnds.set(literal.end, literal)
  const declarations = new Map(), inline = []
  for (const match of code.matchAll(DICT_START)) {
    const object = objects.get(match.index + match[0].length - 1)
    if (!object) continue // 字符串和正则里的花括号不是代码。
    const named = match[1] === undefined ? null : DICT_NAME.exec(match[1])
    if (match[1] !== undefined && !named) continue
    const lang = (named?.[1] ?? match[2]).toLowerCase()
    const family = named ? match[1].slice(0, -named[1].length) : null
    object.scope = { lang, group: [object.parent?.open ?? -1, family], path: [] }
    if (named) {
      if (!declarations.has(object.parent)) declarations.set(object.parent, new Map())
      declarations.get(object.parent).set(match[1], object.scope.group)
    } else inline.push(object)
  }
  // rc.3 的语言表也会把命名词典作为简写成员放在另一种语言旁边：{ en, zh: {…} }。
  for (const { word, pos, parent: table } of languageWords) {
    if (!'{,'.includes(code[beforeSpace(code, pos) - 1]) || !/^\s*[,}]/.test(code.slice(pos + word.length))) continue
    for (let scope = table; ; scope = scope.parent) {
      const group = declarations.get(scope)?.get(word)
      if (group) { table.languageGroup = group; break }
      if (!scope) break
    }
  }
  for (const object of inline) if (object.parent?.languageGroup) object.scope.group = object.parent.languageGroup
  for (const object of objects.values()) {
    if (object.scope || !object.parent?.scope) continue
    const name = propertyBefore(code, object.open, quotedEnds)
    if (name !== undefined) object.scope = { ...object.parent.scope, path: [...object.parent.scope.path, name] }
  }
  const starts = lineStarts(src)
  const ordered = objects.values()
  let next = ordered.next().value, current
  for (const literal of literals.sort((a, b) => a.start - b.start)) {
    while (next && next.open < literal.start) {
      current = next
      next = ordered.next().value
    }
    while (current && current.close < literal.start) current = current.parent
    if (!current?.scope || literal.quote === '`' && literal.text.includes('${…}')) continue
    const name = propertyBefore(code, literal.start, quotedEnds)
    if (name === undefined) continue
    const { lang, group, path } = current.scope
    const identity = JSON.stringify([group, ...path, name])
    rows[lang].push({ name, identity, entry: { text: literal.text, line: lineOf(starts, literal.start) } })
  }
  return pairEntries(rows)
}

/** JSON 词典的文件名：zh.json、en.json，可以带两个字母的地区后缀（zh-CN.json、en_US.json）。 */
const DICT_JSON = /^(zh|en)(?:[-_][A-Za-z]{2})?\.json$/i

/**
 * 一个文件名是不是 JSON 词典，是哪种语言。
 * @param {string} name 文件名，不含目录。
 * @returns {'zh' | 'en' | undefined} 语言；package.json、packs.json 这类不是词典，返回 undefined。
 */
export function jsonDictionaryLang(name) {
  return DICT_JSON.exec(name)?.[1].toLowerCase()
}

// 对外保留可读的键。比较两份 JSON 时，用各自的路径段区分扁平的带点键和嵌套字段。
const jsonPaths = new WeakMap()

export function jsonTranslations(zh, english) {
  const matched = new Map()
  const zhPaths = jsonPaths.get(zh)
  for (const en of english) {
    const enPaths = jsonPaths.get(en)
    const byPath = new Map()
    if (enPaths) for (const [key, path] of enPaths) byPath.set(path, en.get(key))
    for (const key of zh.keys()) {
      if (matched.has(key)) continue
      const entry = zhPaths && enPaths ? byPath.get(zhPaths.get(key)) : en.get(key)
      if (entry) matched.set(key, entry)
    }
  }
  return matched
}

/**
 * JSON 词典里的字符串叶子：键是路径（`meta.title`，数组下标也算一段），值带所在行。数字、布尔和 null 不是文字，跳过。
 * @param {string} text JSON 文本。
 * @returns {Map<string, {text: string, line: number}>} 词条，顺序同文件里的顺序。
 * @throws {SyntaxError} 不是合法的 JSON。
 */
export function jsonDictionary(text) {
  text = text.replace(/^\uFEFF/, '')
  JSON.parse(text)
  const starts = lineStarts(text)
  const out = new Map()
  const paths = new Map()
  jsonPaths.set(out, paths)
  let i = 0
  const skipSpace = () => { while (i < text.length && /\s/.test(text[i])) i++ }
  /** `text[i]` 是字符串开头的引号：返回字符串的值和起点，i 停在结尾引号后面。 */
  const readString = () => {
    const start = i++
    while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1
    i++
    return [JSON.parse(text.slice(start, i)), start]
  }
  /** 上面已经用 JSON.parse 验过，这里按合法的 JSON 读。 */
  const readValue = path => {
    skipSpace()
    if (text[i] === '"') {
      const [value, start] = readString()
      const key = freeKey(out, path.join('.'))
      paths.set(key, JSON.stringify(path))
      out.set(key, { text: value, line: lineOf(starts, start) })
    } else if (text[i] === '{' || text[i] === '[') {
      const close = text[i++] === '{' ? '}' : ']'
      for (let n = 0; ; n++) {
        skipSpace()
        if (text[i] === close) break
        if (close === '}') {
          const [key] = readString()
          skipSpace()
          i++
          readValue([...path, key])
        } else readValue([...path, n])
        skipSpace()
        if (text[i] === ',') i++
      }
      i++
    } else while (i < text.length && !/[\s,\]}]/.test(text[i])) i++
  }
  readValue([])
  return out
}
