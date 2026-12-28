/* Things come in as small blocks, some of them at a time. The blocks are the pictures of a
   mask, one beside the other: the first is empty and the last one full, and the style sheet
   goes through them in steps. */
export function blocks(
  cols: number,
  rows: number,
  steps: number,
  seed: number,
  aside = 0,
) {
  let s = seed
  const luck = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
  const all = Array.from({ length: cols * rows }, (_, i) => ({
    x: i % cols,
    y: Math.floor(i / cols),
    // a little earlier at one side
    at: luck() + (aside * (i % cols)) / cols,
  })).sort((a, b) => a.at - b.at)
  let d = ''
  for (let f = 1; f <= steps; f++)
    for (const { x, y } of f === steps
      ? []
      : all.slice(0, Math.round((all.length * f) / steps)))
      d += `M${(f + 1) * cols + x} ${y}h1.04v1.04h-1.04z`
  d += `M${(steps + 1) * cols} 0h${cols}v${rows}h-${cols}z`
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${cols * (steps + 2)} ${rows}' preserveAspectRatio='none'><path d='${d}'/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}
const { style } = document.documentElement
style.setProperty('--row-a', blocks(14, 2, 6, 7, 0.7))
style.setProperty('--row-b', blocks(14, 2, 6, 91, 0.7))
style.setProperty('--row-c', blocks(14, 2, 6, 401, 0.7))
style.setProperty('--sheet', blocks(7, 7, 7, 33))
