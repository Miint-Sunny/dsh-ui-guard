// Run in a real browser page (DevTools, Playwright `page.evaluate`): lists icons whose vertical center
// is more than 1px away from the single line of text beside them. Layout can't be read from source, so
// this needs a rendered page. Returns { checked, off: [{ icon, text, offset }] }; `off` must be empty
// before delivery. Icons above their text and icons beside several lines of text are not compared.
(() => {
  const textOf = (node) => (node ? (node.textContent || '').trim() : '')
  const neighbourText = (start) => {
    for (const step of ['nextSibling', 'previousSibling']) {
      let node = start[step]
      while (node && !textOf(node)) node = node[step]
      if (node) return node
    }
    return null
  }
  const off = []
  let checked = 0
  for (const svg of document.querySelectorAll('svg')) {
    const box = svg.getBoundingClientRect()
    if (!box.height || box.height > 32) continue
    // A collapsed panel keeps its layout outside the window; nobody can see those icons.
    if (box.right <= 0 || box.left >= innerWidth || box.bottom <= 0 || box.top >= innerHeight) continue
    // Climb out of wrappers that hold nothing but the icon, then look for the text beside them.
    let anchor = svg
    while (anchor.parentElement && !textOf(anchor.parentElement) && anchor.parentElement !== document.body) anchor = anchor.parentElement
    const neighbour = neighbourText(anchor)
    if (!neighbour) continue
    const range = document.createRange()
    range.selectNodeContents(neighbour)
    const text = range.getBoundingClientRect()
    if (!text.height) continue
    const host = neighbour.nodeType === 1 ? neighbour : neighbour.parentElement
    const lineHeight = parseFloat(getComputedStyle(host).fontSize) * 1.8
    const beside = text.top < box.bottom && box.top < text.bottom
    if (text.height > lineHeight || !beside) continue
    checked += 1
    const offset = (box.top + box.height / 2) - (text.top + text.height / 2)
    if (Math.abs(offset) > 1) {
      off.push({
        icon: svg.querySelector('use')?.getAttribute('href') ?? anchor.getAttribute?.('data-icon-name') ?? 'svg',
        text: textOf(neighbour).slice(0, 12),
        offset: Number(offset.toFixed(1)),
      })
    }
  }
  return { checked, off }
})()
