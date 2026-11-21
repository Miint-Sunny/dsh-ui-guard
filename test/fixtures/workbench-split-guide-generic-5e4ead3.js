// dsh-workbench 5e4ead3 的 src/client/split.js 节选：右侧栏新标签页的入口只写了「会话」。
const SPLIT_ZH = {
  'split.guide.title': '会话',
  'split.guide.description': '在右侧栏打开另一个会话',
}
const SPLIT_EN = {
  'split.guide.title': 'Session',
  'split.guide.description': 'Open another session in the right sidebar',
}
ctx.sidebarRightTabs.register({
  id: 'dsh-workbench-split',
  guide: [{
    id: 'open',
    order: 40,
    title: () => splitT('split.guide.title'),
    description: () => splitT('split.guide.description'),
    icon: (props) => h(ui.IconCompareSplitOutlineRegular, props),
  }],
})
