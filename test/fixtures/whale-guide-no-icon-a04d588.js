// dsh-one-whale a04d588 的 lib/client.js 原文摘录（11-06）：右侧栏开始页的入口没写图标，显示成灰色立方体占位，和 DSH 自己的「工作区文件」「浏览器」不一样。
      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: TAB_ID,
        kind: 'whale-bubbles',
        title: () => t('tab.title'),
        guide: [{ id: 'open', order: 70, title: () => t('tab.title'), description: () => t('tab.description') }],
      }), `${NS}: sidebar tab`)
