// dsh-one-whale 7062908 的 lib/client.js 原文摘录（11-06）：气泡的右键菜单项没带图标，选区引用写成「引用」，「取消引用」和 DSH 的「移除引用」不一致。
const zh = {
      'quote.action': '引用',
      'menu.copy': '复制',
      'menu.copyFailed': '复制失败',
      'quote.cancel': '取消引用',
      'react.action': '贴表情',
}
const en = {
      'quote.action': 'Quote',
      'menu.copy': 'Copy',
      'menu.copyFailed': 'Copy failed',
      'quote.cancel': 'Remove quote',
      'react.action': 'React',
}
    const BUBBLE_TARGET = 'whale.bubble'

    /**
     * The entries of a bubble's right-click menu: 「复制」 always, 「引用」 where
     * quotes can be added, 「贴表情」 on her bubbles in the main Session. With
     * text selected inside the bubble, copy and quote take the selection.
     * @param value - the captured bubble: `list`, `key`, `side`, `at`, `text`,
     *   `selection`, and whether it may be quoted (`quote`) and reacted to (`react`).
     * @param list - the actions of the bubble list the value names: `copy`, `quote`, `react`.
     * @param t - the client dictionary.
     * @returns the menu entries, none when the list is gone.
     */
    function bubbleMenuActions(value, list, t) {
      if (list === undefined) return []
      return [
        { id: 'copy', label: t('menu.copy'), failureLabel: t('menu.copyFailed'), run: () => list.copy(value) },
        ...(value.quote ? [{ id: 'quote', label: t('quote.action'), run: () => { list.quote(value) } }] : []),
        ...(value.react ? [{ id: 'react', label: t('react.action'), run: () => { list.react(value) } }] : []),
      ]

      /** The bubble lists on screen by id: what the entries of their bubbles' menus do. */
      const bubbleLists = new Map()
      ctx.effect(() => ctx.contextMenus.register({
        id: `${NS}.bubble`,
        target: BUBBLE_TARGET,
        order: 100,
        resolve: value => bubbleMenuActions(value, bubbleLists.get(value.list), t),
      }), `${NS}: bubble menu`)
