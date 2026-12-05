# dsh-ui-guard

[English](README.en.md)

DSH 插件集合（dsh-one-whale、dsh-workbench、dsh-model-settings、dsh-plugin-sync、media look 的 DSH 入口）的界面图标和用语在这里定规矩，也在这里检查。规矩只写在这一处，各仓库的 AGENTS.md、DESIGN.md 链接到这里，不再各写一份。

检查对照的是装在 `/Applications` 里的 DSH App：从 app.asar 读出 DSH 自己的中英文词典和组件库图标（App 0.2.2-rc.5 为 3908 条词条、87 个图标）。App 更新后自动重读。

## 使用要求

- DeepSeek Harness 桌面端：读取本机 App 的 `app.asar` 对照词典和图标（非 DSH 插件，`package.json` 不声明 `engines.dsh`）；已在 App 0.2.2-rc.5 上验证。
- Node.js `>=22`（只用内置模块，无外部依赖）。

## 规矩

1. **图标只用 DSH 组件库的**，即 `@deepseek-ai/dsh-client-ui-primitives` 的 `Icon…OutlineRegular`，`dsh-terms --icons` 列出全部。不手打 ›、+、×、✓ 这类符号，不手画 SVG，不用表情当图标。DSH 组件库里没有意思对得上的图标时，照 DSH 的画法自己画（16 格、1px 线，能借官方路径就借），在那一行或上面三行写注释 `dsh-ui-guard: DSH 没有…图标`，说明缺的是什么；不要为了守这一条用意思不明的图标，也不要靠加文字补救；按 DSH 风格自绘比含义不明或加小字更清楚。表情本身是内容时（比如表情回应的选项），在那一行或上面三行写注释 `ui-guard: emoji-content`。
2. **右键菜单的每一项、右侧栏新标签页的每个入口都带图标**，和 DSH 自己的菜单一样。项里写 `icon: { key }`，再用 `ctx.slots.inject('contextMenu.icon', …)` 给每个 key 注册图标，写法照 dsh-client-ui-file-actions。开始页的入口在 `guide` 项里写 `icon: (props) => h(ui.Icon…OutlineRegular, props)`，不写会显示成灰色立方体占位。DSH 没有完全对应的图标时，选意思最近的一个，交付时说明选了哪个。
3. **界面文字用 DSH 已有的叫法。** 同一件事 DSH 已经有叫法的，照 DSH 写；英文一样时，中文也要一样。DSH 的中文只是在这个词上多了修饰时（确认框的按钮「确认停用」，英文同为 Disable），用这个词本身不算不一样。替换已有功能时，DSH 没有叫法的，沿用已有功能惯用的说法，不自己换词（例如用量卡片替换 dsh-usage 时保留「今日用量」，不改成「今天的用量」）。DSH 没有的，用标准的书面说法（运行中、已停止、未找到、移除），产品名写真实名字（写 NapCat，不写 QQ）。写之前先用 `dsh-terms <词>` 查 DSH 怎么说。DSH 的标签里没有的短标签只作建议。需要略过这条建议时，可以在仓库 `ui-guard.json` 的 `allow.terms` 里登记并写明原因。
4. **不做悬停才出现的控件**（悬停弹出容易分散注意力）。鼠标停上去才出现的工具条和按钮都不做；条目的操作放进右键菜单（`ctx.contextMenus`）。选中文字后可以在选区旁边出一个小按钮。悬停只改底色。已登记的例外只有 dsh-workbench 的用量卡片（鼠标悬停时自动展开），它同时有按钮可以常驻、能按 Esc 收回。
5. **不和 DSH 自己的控件重复。** 对话头部（`conversation.session.header.utilities`）已经有 DSH 自己的按钮，插件不往那里加（11-06 头部出现了两个一样图标的「分屏」）。新入口放进 DSH 已有的菜单，或者右侧栏的开始页（`ctx.sidebarRightTabs.register` 的 `guide`）。加任何入口之前，先在 App 里看同一个位置 DSH 已经放了什么。
6. **交付时附截图。** 和 DSH 的控件放在一起好不好看、会不会打架，机器判断不了。改了界面就在 App 里截桌面宽度和窄宽度的图，连同选了哪些图标一起附在交付记录里供审阅。
7. **样稿和界面守同一套规矩。** 供审阅的样稿也要用 DSH 的叫法、DSH 的图标，字不小于 12px，内容不靠悬停才出现。样稿写成静态 HTML 才查得到文字。审阅说明放在 `<!-- ui-guard:skip-start -->` 和 `<!-- ui-guard:skip-end -->` 之间，会话标题、工作区名这类真实数据写在带 `data-content` 属性的元素里。被新样稿取代的旧样稿，第一行写 `<!-- ui-guard:skip-page 已被 <文件名> 取代 -->`。
8. **图标和旁边的文字对齐**（避免图标与同行文字错位）。图标中心和同一行文字中心差不超过 1px。常见原因是 svg 按基线排：外层写 `display:inline-flex; align-items:center; line-height:0`，svg 写 `display:block`。源码看不出来，交付前在渲染好的页面里跑 `lib/icon-offset.browser.js`，`off` 要是空的，把结果写进报告。样稿和真实页面都要量。
9. **只有一句的悬停提示是短语，结尾不加句号。** 字典里键名以 `Tip` 结尾的就是悬停提示；两句以上的照常用句号分句。值和时间之间也不用逗号，用「 · 」分隔：写「本周 40% · 12-11 00:00 重置」，不写「本周 40%，12-11 00:00 重置」；「{models} 无价格信息，未计入估算费用」结尾不加句号。

## 规则表

| 规则 | 由什么拦住 |
|---|---|
| 图标只用 DSH 组件库的 | dsh-ui-guard 的 `svg`、`glyph`、`emoji`、`icon` |
| 右键菜单项带图标 | dsh-ui-guard 的 `menu-icon` |
| 右侧栏新标签页的入口带图标 | dsh-ui-guard 的 `guide-icon` |
| 右侧栏新标签页的入口名字说清是什么，不只写「会话」这种通用词 | dsh-ui-guard 的 `guide-title` |
| 界面文字用 DSH 的叫法、不用口语 | dsh-ui-guard 的 `term`（已登记的错误写法；英文相同、中文不同）。`term-new`（DSH 的标签里没有的短标签）只是建议，不算要改 |
| 不做悬停工具 | dsh-ui-guard 的 `hover` |
| 不往 DSH 头部加按钮 | dsh-ui-guard 的 `slot` |
| 样稿用 DSH 的叫法，中文和英文数字之间留空格，字不小于 12px，不靠悬停 | dsh-ui-guard 的样稿检查：`term`、`spacing`、`font-size`、`hover`、`glyph`、`emoji`；`term-new` 同样只是建议 |
| 图标和旁边的文字对齐 | 渲染后跑 `lib/icon-offset.browser.js`（要浏览器，静态检查查不到），报告里写结果 |
| 不和 DSH 的控件重复，放在一起好看 | 交付截图，人工审阅 |

## 接进一个仓库

守卫是插件仓库的开发依赖，`npm test` 时一并检查。接进去要做三件事：`package.json` 加开发依赖，根目录放 `ui-guard.json`，照抄一个测试文件。

`package.json` 加这一项，跑一次 `npm install`，把生成的 `package-lock.json` 一起提交（用 pnpm 的仓库写法一样，锁文件是 `pnpm-lock.yaml`，下面的 `npm ci` 换成 `pnpm install --frozen-lockfile`）：

```json
"devDependencies": {
  "dsh-ui-guard": "https://github.com/Miint-Sunny/dsh-ui-guard/releases/download/v0.1.1/dsh-ui-guard-0.1.1.tgz"
}
```

仓库根目录放 `ui-guard.json`：

```json
{
  "sources": ["lib/client.js"],
  "allow": {
    "terms": { "贴表情": "沿用叫法；DSH 没有表情回应" },
    "slots": {}
  }
}
```

`sources` 是界面源码的文件或目录，目录里递归找。界面文字的词典认这几种写法，中文词典走同一套用语检查：
- JS、TS 里的对象：`const zh = {…}`、`export const WORKSPACE_FOLDERS_ZH = {…}`（名字的最后一段是 `zh`、`en`，前面可以有任意多段）、`zh: {…}`。
  嵌套对象或几本词典里的同名键分别检查，报告中的第二个同名键起加 `#2`、`#3`。中英文按词典名字或语言对象的共同父对象、词条的完整成员路径配对。调换成员顺序或缺少一个翻译时，其余词条仍逐项对照。
- JSON 词典：文件名是 `zh.json`、`en.json`（可以带两个字母的地区后缀，`zh-CN.json`）。每个字符串叶子保留自己的行号和路径段，带点的字面键和嵌套字段分别检查。英文取同目录的 `en.json`，缺少的键按其他英文词典文件名顺序补齐。别的 JSON（`package.json`、`scripts/packs.json`）不当词典。

**`sources` 里的每一项都要读到至少一个中文词条。** 读不到的项，等于没被用语检查查过，却不会有任何发现，所以检查直接报错，把读不到的项一次全列出来。指错了地方，就改成有词典的文件或目录；里面没有界面文字，就从 `sources` 里删掉；词典写法没被认出来，改 `lib/strings.mjs` 并加测试。

`pages`（可选）是样稿页面的文件或目录，比如 `["docs/mocks"]`，写上之后 `npm test` 连样稿一起查，列出的位置不存在时报错。样稿只在本机检出里有、不随公开仓库发布时，写进 `localPages`（可选）：存在的才查，不存在不报错。几种例外的值都写原因：
- `allow.terms`：英文和 DSH 某条一样、意思却不同的词（NapCat 的「启动」不是引导页的「开始」）。DSH 没有的叫法不用登记；登记了的不再出现在建议里。
- 图标：DSH 组件库确实没有（`dsh-terms --icons` 查过）时，在 SVG 这一行或上面三行内写注释 `// dsh-ui-guard: DSH 没有键盘图标`，线条照 DSH 的图标：16×16、1 px、`currentColor`。
- `allow.slots`：确实要往 DSH 的位置里加东西的地方。
- `allow.charts`：画数据图的源码文件，键是相对仓库的路径。DSH 没有图表组件，热力图和走势只能自己画；图标不算，这个文件里的 `glyph`、`icon` 照查。
- `allow.hover`：照 DSH 自己的同类控件做的悬停效果，键是选择器，值写 DSH 的出处（比如左栏会话行的 `sessionRow:hover .rowActions`）。

再照抄测试文件 `test/ui-guard.test.mjs`（放在根目录下一层，`new URL('..', import.meta.url)` 就是仓库根目录）：

```js
import test from 'node:test'
import { pathToFileURL } from 'node:url'

test('界面的图标和用语跟 DSH 一致（dsh-ui-guard）', async t => {
  // 先用 DSH_UI_GUARD_PATH 指的守卫（本机检出里的 index.mjs），再找开发依赖。
  const local = process.env.DSH_UI_GUARD_PATH
  let guard
  try {
    guard = local ? pathToFileURL(local).href : import.meta.resolve('dsh-ui-guard')
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    return t.skip('未找到 dsh-ui-guard：先 npm ci')
  }
  const { runGuardTest } = await import(guard)
  runGuardTest(t, new URL('..', import.meta.url))
})
```

克隆以后先 `npm ci` 再 `npm test`。这条测试：
- `ui-guard.json` 写错时失败，没装 App 也一样；
- 找不到守卫时跳过，提示先 `npm ci`；
- 找到了守卫、找不到 DSH App 时跳过，写明没装 App，或者 `DSH_APP_ASAR` 指的文件不存在（GitHub 的运行机上就是这样）；
- 都找到了就查一遍，查出要改的就失败，逐条列出；建议不算要改。

改守卫本身时，把 `DSH_UI_GUARD_PATH` 设成守卫检出里 `index.mjs` 的完整路径，插件仓库的测试就用这一份，不用开发依赖；指的文件不存在时测试失败。

## 命令

在装了开发依赖的仓库里（守卫自己的检出里也一样）：

```sh
npx dsh-ui-guard .              # 查当前仓库，逐条列出该改成什么
npx dsh-ui-guard --page <页面>   # 查一个样稿页面，例外取它所在仓库的 ui-guard.json
npx dsh-terms <词>               # DSH 里含这个词的叫法和出处，例如 npx dsh-terms 引用
npx dsh-terms --icons           # DSH 组件库的全部图标
```

找 App 的 app.asar：环境变量 `DSH_APP_ASAR` 设了就只用它（文件不在直接报错，不换别的位置）。没设时，Mac 上读 `/Applications/DeepSeek Harness.app/Contents/Resources/app.asar`；Windows 上照 dsh-kit 的 `src/platform.mjs` 的候选顺序，依次找注册表卸载信息里登记的安装位置、`%LOCALAPPDATA%\Programs\DeepSeek Harness`、`%ProgramFiles%\DeepSeek Harness` 下的 `resources\app.asar`，取第一个存在的（注册表用 PowerShell 读，读不出来就跳过这一项）。都找不到时报错，列出找过的每个位置，并写明怎么设 `DSH_APP_ASAR`（PowerShell：`$env:DSH_APP_ASAR = '<路径>\DeepSeek Harness\resources\app.asar'`；命令提示符：`set DSH_APP_ASAR=<路径>\DeepSeek Harness\resources\app.asar`）。插件仓库的测试（`runGuardTest`）在这两种情况下不报错，跳过并写明原因。要自己判断有没有 App，用 `locateAppAsar()`：不报错，返回 `{ path, tried }`，没找到时 `path` 为 `undefined`。`sources` 里有读不到中文词条的项时，检查直接报错，不当成通过；命令行先列出其余的发现，再把要改的项写到 stderr，退出码 1。

命令行在要改的发现后面另列「建议」：DSH 的标签里没有的短标签，不影响退出码。`runGuard(repo)`、`runPage(file)` 默认不返回建议，传 `{ advice: true }` 才一起返回，建议带 `advice: true`。

## 加一条新规矩

新增一条要拦住的写法时：在 `lib/checks.mjs` 的 `KNOWN_WRONG` 加一行，写上 DSH 的叫法和出处；再把真犯过的那段原文放进 `test/fixtures/`，加一个测试。先确认测试在原文上报错，改正后的写法不报错。
