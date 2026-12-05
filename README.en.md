# dsh-ui-guard

[中文](README.md)

Rules and automated checks for UI icons and terminology across the DSH plugin suite (`dsh-one-whale`, `dsh-workbench`, `dsh-model-settings`, `dsh-plugin-sync`, and the DSH entry of `media-look`). The rules live in this single place; `AGENTS.md` and `DESIGN.md` in the individual repositories link here instead of duplicating them.

Checks compare against the DSH App installed under `/Applications`: the tool reads DSH's own Chinese and English dictionaries and component-library icons from `app.asar` (App 0.2.2-rc.5 has 3,908 term entries and 87 icons). It re-reads automatically when the App updates.

## Requirements

- DeepSeek Harness desktop app: reads the local App's `app.asar` to check terms and icons (not a DSH plugin; `engines.dsh` is not declared in `package.json`); verified on App 0.2.2-rc.5.
- Node.js `>=22` (uses built-in modules only, with no external dependencies).

## Rules

1. **Use icons only from the DSH component library**, namely `Icon…OutlineRegular` from `@deepseek-ai/dsh-client-ui-primitives` (`dsh-terms --icons` lists all of them). Do not type symbols such as `›`, `+`, `×`, or `✓`, do not hand-draw SVGs, and do not use emoji as icons. When the DSH component library has no icon with the right meaning, draw one in DSH's style (16×16 grid, 1 px stroke, reusing official paths where possible) and put a comment `dsh-ui-guard: DSH 没有…图标` on that line or within three lines above it explaining what is missing; do not pick an unclear icon or add explanatory text just to satisfy this rule, since a custom icon matching DSH style is clearer than ambiguous icons or extra small labels. When an emoji itself is content (such as reaction options), put a comment `ui-guard: emoji-content` on that line or within three lines above it.
2. **Every context-menu item and every right-sidebar new-tab entry must have an icon**, matching DSH's own menus. Set `icon: { key }` on the item and register the icon for each key via `ctx.slots.inject('contextMenu.icon', …)`, following `dsh-client-ui-file-actions`. For new-tab `guide` entries, write `icon: (props) => h(ui.Icon…OutlineRegular, props)`; omitting it renders a gray placeholder cube. If DSH has no exact icon, choose the closest match and note which icon was picked when delivering.
3. **Use DSH's existing wording for UI copy.** When DSH already has a term for the same concept, match it; when the English matches, the Chinese must match too. If DSH only adds a modifier to the same word (for example, confirmation button `确认停用` where the English is `Disable`), using the base word still counts as consistent. When replacing an existing feature and DSH has no term of its own, keep the established wording instead of inventing a new phrase (for example, when the usage card replaced `dsh-usage`, it kept `今日用量` rather than changing to `今天的用量`). For concepts DSH does not have, use standard formal wording (`运行中`, `已停止`, `未找到`, `移除`) and real product names (`NapCat`, not `QQ`). Before writing copy, check DSH wording with `dsh-terms <term>`. Short labels absent from DSH dictionaries are treated as advice only. To suppress an advice item, record it with a reason in `allow.terms` in the repository's `ui-guard.json`.
4. **Do not create hover-only controls** (hover-revealed controls distract attention). Do not build toolbars or buttons that appear only on hover; put item actions in context menus (`ctx.contextMenus`). A small button may appear next to selected text after selection. Hover states should only change background color. The only registered exception is the `dsh-workbench` usage card (which expands automatically on hover), and it still offers a pin button and `Esc` to collapse.
5. **Do not duplicate DSH's own controls.** The conversation header (`conversation.session.header.utilities`) already contains DSH's own buttons; plugins must not add buttons there (a previous change added a second split button with the same icon in the header). Place new entries in an existing DSH menu or in the right sidebar's new-tab `guide` (`ctx.sidebarRightTabs.register`). Before adding any entry, inspect the same spot in the App to see what DSH already places there.
6. **Attach screenshots when delivering.** Whether a control looks good alongside DSH's UI and avoids clashes cannot be judged statically. After any UI change, capture screenshots in the App at both desktop and narrow widths and include them in the delivery notes along with which icons were chosen.
7. **Mockups follow the same rules as the live UI.** HTML mockups prepared for review must also use DSH wording and DSH icons, keep text at least 12 px, and avoid hover-only content. Write mockups as static HTML so text can be inspected. Place review notes between `<!-- ui-guard:skip-start -->` and `<!-- ui-guard:skip-end -->`, and mark real sample data such as session titles or workspace names with the `data-content` attribute. Mark a superseded mockup on its first line with `<!-- ui-guard:skip-page 已被 <filename> 取代 -->`.
8. **Align icons with adjacent text** (to avoid vertical misalignment with same-line text). The vertical centers of the icon and its adjacent text must differ by at most 1 px. A common cause is SVG baseline alignment: set `display:inline-flex; align-items:center; line-height:0` on the wrapper and `display:block` on the `<svg>`. Since source inspection cannot verify rendering, run `lib/icon-offset.browser.js` in the rendered page before delivery, verify `off` is empty, and include the result in the report. Measure both mockups and live pages.
9. **A one-sentence tooltip is a phrase and ends without a period.** Dictionary keys ending in `Tip` are tooltips; tooltips with two or more sentences keep their periods. Separate a value from its time with " · ", not a comma: write 「本周 40% · 12-11 00:00 重置」, not 「本周 40%，12-11 00:00 重置」, and end 「{models} 无价格信息，未计入估算费用」 without a period.

## Rule summary

| Rule | Enforced by |
|---|---|
| Use icons only from the DSH component library | `svg`, `glyph`, `emoji`, `icon` checks in `dsh-ui-guard` |
| Context-menu items have icons | `menu-icon` check in `dsh-ui-guard` |
| Right-sidebar new-tab entries have icons | `guide-icon` check in `dsh-ui-guard` |
| Right-sidebar new-tab entry titles explain what they open, not generic words like "Session" | `guide-title` check in `dsh-ui-guard` |
| UI copy uses DSH terminology rather than colloquial phrasing | `term` check in `dsh-ui-guard` (registered banned phrasing; same English, different Chinese). `term-new` (short labels absent from DSH dictionaries) is advice only and does not block |
| No hover-only controls | `hover` check in `dsh-ui-guard` |
| Do not add buttons to DSH's conversation header | `slot` check in `dsh-ui-guard` |
| Mockups use DSH wording, space between Hanzi and Latin/digits, >= 12 px font, no hover-only content | Mockup checks in `dsh-ui-guard`: `term`, `spacing`, `font-size`, `hover`, `glyph`, `emoji`; `term-new` is likewise advice only |
| Icons align with adjacent text | Run `lib/icon-offset.browser.js` after rendering (requires a browser; static checks cannot see this) and report the result |
| No duplication with DSH controls; visually cohesive | Attach screenshots for human review |

## Integrating into a repository

The guard is a dev dependency of each plugin repository and runs as part of `npm test`. Integration takes three steps: add the dev dependency to `package.json`, create `ui-guard.json` at the root, and copy one test file.

Add this entry to `package.json`, run `npm install` once, and commit the generated `package-lock.json` (pnpm repositories use the same entry, with `pnpm-lock.yaml` as the lockfile and `pnpm install --frozen-lockfile` in place of `npm ci` below):

```json
"devDependencies": {
  "dsh-ui-guard": "https://github.com/Miint-Sunny/dsh-ui-guard/releases/download/v0.1.1/dsh-ui-guard-0.1.1.tgz"
}
```

Create `ui-guard.json` at the repository root:

```json
{
  "sources": ["lib/client.js"],
  "allow": {
    "terms": { "贴表情": "沿用叫法；DSH 没有表情回应" },
    "slots": {}
  }
}
```

`sources` lists UI source files or directories (directories are walked recursively). Dictionary scanning recognizes these forms, and Chinese dictionaries all go through the same terminology checks:
- JS/TS objects: `const zh = {…}`, `export const WORKSPACE_FOLDERS_ZH = {…}` (an identifier whose final segment is `zh` or `en`, with any number of prefix segments), or `zh: {…}`.
  Duplicate keys within nested objects or across multiple dictionaries in one file are checked individually, suffixed `#2`, `#3`, … from the second occurrence onward. Chinese and English entries are paired by dictionary name or shared parent object and full member path; reordering keys or missing a translation still preserves per-entry alignment for the rest.
- JSON dictionaries: files named `zh.json` or `en.json` (with an optional two-letter region suffix, such as `zh-CN.json`). Each leaf string retains its line number and path segments; literal dotted keys and nested fields are checked separately. English translations come from `en.json` in the same directory, with missing keys filled from regional English files in filename order. Other JSON files (`package.json`, `scripts/packs.json`) are not treated as dictionaries.

**Every entry in `sources` must yield at least one Chinese dictionary entry.** An entry that yields nothing would skip terminology checks silently, so `runGuard` throws and lists every unreadable entry at once. If a path points to the wrong location, update it to the file or directory containing dictionaries; if it has no UI copy, remove it from `sources`; if a dictionary syntax was not recognized, update `lib/strings.mjs` and add a test.

`pages` (optional) lists mockup HTML files or directories, such as `["docs/mocks"]`, so `npm test` checks mockups as well; a listed location that does not exist is an error. Mockups that exist only in local checkouts and are not published with the public repository go in `localPages` (optional): existing locations are checked, missing ones are not an error. Document reasons for every exception:
- `allow.terms`: terms whose English matches a DSH entry while meaning something different (for example, NapCat's `启动` vs. a guide page's `开始`). Phrases DSH does not have do not need to be registered; registered entries are omitted from advice.
- Icons: when an icon genuinely does not exist in DSH (checked with `dsh-terms --icons`), place `// dsh-ui-guard: DSH 没有键盘图标` on the SVG line or within three lines above it, and match DSH icon styling: 16×16, 1 px stroke, `currentColor`.
- `allow.slots`: slots where adding to a DSH chrome area is genuinely required.
- `allow.charts`: source files drawing data visualizations, keyed by repository-relative path. DSH has no chart components, so heatmaps and trend charts must be drawn directly; `svg` is exempted there while `glyph` and `icon` are still checked.
- `allow.hover`: hover rules modeled after an equivalent DSH control, keyed by CSS selector with the DSH source noted in the value (for example, sidebar `sessionRow:hover .rowActions`).

Then copy the test file `test/ui-guard.test.mjs` (one level below the root, so `new URL('..', import.meta.url)` is the repository root):

```js
import test from 'node:test'
import { pathToFileURL } from 'node:url'

test('UI icons and copy match DSH (dsh-ui-guard)', async t => {
  // Prefer the guard at DSH_UI_GUARD_PATH (index.mjs in a local checkout), then the dev dependency.
  const local = process.env.DSH_UI_GUARD_PATH
  let guard
  try {
    guard = local ? pathToFileURL(local).href : import.meta.resolve('dsh-ui-guard')
  } catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    return t.skip('dsh-ui-guard not found: run npm ci first')
  }
  const { runGuardTest } = await import(guard)
  runGuardTest(t, new URL('..', import.meta.url))
})
```

After cloning, run `npm ci` and then `npm test`. This test:
- fails when `ui-guard.json` is invalid, even without the App;
- is skipped with a hint to run `npm ci` first when the guard cannot be found;
- is skipped when the guard is found but the DSH App is not, stating that the App is not installed or that the file named by `DSH_APP_ASAR` does not exist (as on GitHub-hosted runners);
- otherwise runs the check and fails on required changes, listing each one; advice items do not count.

When working on the guard itself, set `DSH_UI_GUARD_PATH` to the full path of `index.mjs` in the guard checkout; plugin repository tests then use that copy instead of the dev dependency, and fail if the file does not exist.

## Commands

In a repository with the dev dependency installed (and in the guard's own checkout):

```sh
npx dsh-ui-guard .              # Check the current repository and list required changes
npx dsh-ui-guard --page <file>  # Check a mockup page using its repo's ui-guard.json
npx dsh-terms <term>            # Look up DSH terms containing <term> and their sources, e.g. npx dsh-terms 引用
npx dsh-terms --icons           # List all icons in the DSH component library
```

Locating the App's `app.asar`: if `DSH_APP_ASAR` is set, only that path is checked (it fails immediately if missing rather than falling back). When unset, macOS reads `/Applications/DeepSeek Harness.app/Contents/Resources/app.asar`; Windows follows `dsh-kit`'s `src/platform.mjs` candidate order—the install location recorded in the uninstall registry, `%LOCALAPPDATA%\Programs\DeepSeek Harness`, and `%ProgramFiles%\DeepSeek Harness`, checking `resources\app.asar` under each and taking the first that exists (registry lookup runs via PowerShell and is skipped if unreadable). If none are found, it throws an error listing every checked location and how to set `DSH_APP_ASAR` (PowerShell: `$env:DSH_APP_ASAR = '<path>\DeepSeek Harness\resources\app.asar'`; Command Prompt: `set DSH_APP_ASAR=<path>\DeepSeek Harness\resources\app.asar`). Plugin repository tests (`runGuardTest`) do not error in either case; they are skipped with the reason stated. To decide yourself whether the App is present, use `locateAppAsar()`: it does not throw and returns `{ path, tried }`, where `path` is `undefined` when nothing was found. If any `sources` entry yields no Chinese dictionary terms, the check errors instead of passing; the CLI prints any other findings first, writes the unread entries to stderr, and exits with code 1.

The CLI prints `advice` items separately after required fixes: short labels absent from DSH dictionaries do not affect the exit code. `runGuard(repo)` and `runPage(file)` omit advice by default; pass `{ advice: true }` to include items marked `advice: true`.

## Adding a new rule

When adding a new banned phrasing rule: add a row to `KNOWN_WRONG` in `lib/checks.mjs` with DSH's wording and source, place the original offending snippet under `test/fixtures/`, and add a test. Verify the test fails on the original snippet and passes after the fix.
