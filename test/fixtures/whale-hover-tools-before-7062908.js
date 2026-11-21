// dsh-one-whale 7062908 之前的 lib/client.js 原文摘录（11-05）：鼠标停在气泡上才出现的工具条，悬停弹出抢注意力。
    const QUOTE_CSS = `
[data-whale-bubbles] [data-whale-who] { position: relative }
[data-whale-bubbles] [data-whale-tools] { position: absolute; top: -14px; display: flex; gap: 4px; opacity: 0; pointer-events: none; transition: opacity 120ms; user-select: none; z-index: 1 }
[data-whale-bubbles] [data-whale-who="her"] > [data-whale-tools] { right: -6px }
[data-whale-bubbles] [data-whale-who="me"] > [data-whale-tools] { left: -6px }
[data-whale-bubbles] [data-whale-who]:hover > [data-whale-tools], [data-whale-bubbles] [data-whale-tools]:focus-within { opacity: 1; pointer-events: auto }
[data-whale-bubbles] [data-whale-quoted] { box-shadow: 0 0 0 2px var(--dsw-alias-border-focus, rgba(76, 139, 245, 0.75)) }`
