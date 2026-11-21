// dsh-workbench 3646a71 的 src/client/split.js 原文摘录（11-06）：头部加了「分屏」按钮，图标和 DSH 自己的「打开侧边栏」一样（出现两个相同图标的按钮），还写了「右边栏」。
const SPLIT_ZH = {
  'split.openInSidebar': '在右边栏打开',
  'split.button': '分屏',
}
const SPLIT_EN = {
  'split.openInSidebar': 'Open in right sidebar',
  'split.button': 'Split',
}
  keep(ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities', id: 'dsh-workbench-split', order: -4,
  }, SplitHeaderButton)), 'dsh-workbench/split: header button'))
