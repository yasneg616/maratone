// For web views from version 88 to 104, as phones have them that nobody brought up to
// date: what the player's code and its styles take for granted there. Newer ones go
// past all of this; older ones get a page that says so (start.js).
if (window.outdated) throw Error('This web view is too old')

const give = (on, all) => {
  for (const [name, value] of Object.entries(all))
    if (!(name in on))
      Object.defineProperty(on, name, {
        value,
        configurable: true,
        writable: true,
      })
}
function at(n) {
  n = Math.trunc(n) || 0
  return this[n < 0 ? this.length + n : n]
}
give(Array.prototype, {
  at,
  findLast(fn) {
    for (let i = this.length - 1; i >= 0; i--)
      if (fn(this[i], i, this)) return this[i]
  },
})
give(String.prototype, { at })
give(Object.getPrototypeOf(Uint8Array.prototype), { at })
give(Object, {
  hasOwn: (of, name) => Object.prototype.hasOwnProperty.call(of, name),
})
give(AbortSignal.prototype, {
  throwIfAborted() {
    if (this.aborted)
      throw this.reason ?? new DOMException('Aborted', 'AbortError')
  },
})
give(AbortSignal, {
  timeout(ms) {
    const late = new AbortController()
    setTimeout(() => late.abort(new DOMException('Late', 'TimeoutError')), ms)
    return late.signal
  },
})
give(Element.prototype, {
  checkVisibility() {
    return (
      this.getClientRects().length > 0 &&
      getComputedStyle(this).visibility === 'visible'
    )
  },
})

/* ───────── the styles ───────── */

/** Where the bracket that opens at `from` is closed. */
function closing(text, from) {
  const pairs = { '(': ')', '[': ']', '{': '}' }
  const open = []
  for (let i = from; i < text.length; i++) {
    const c = text[i]
    if (c === '"' || c === "'") {
      while (text[++i] !== c) if (text[i] === '\\') i++
    } else if (pairs[c]) open.push(pairs[c])
    else if (c === open.at(-1)) {
      open.pop()
      if (!open.length) return i
    }
  }
  return text.length
}
/** Cuts a text at a letter that stands in no bracket and no quote. */
function cut(text, by) {
  const parts = []
  let from = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"' || c === "'") {
      while (text[++i] !== c) if (text[i] === '\\') i++
    } else if ('([{'.includes(c)) i = closing(text, i)
    else if (c === by) {
      parts.push(text.slice(from, i))
      from = i + 1
    }
  }
  return [...parts, text.slice(from)]
}

/** what :has() asks: a selector, what has to be in it, and the mark for a yes */
const asks = new Map()
/** what is asked of the boxes that others are measured by */
const sizes = new Map()
/** these boxes: their selector, and under which @media */
const boxes = []

/** x:has(y) becomes x[data-has3], and watch() puts that mark on. */
function without(selector) {
  for (;;) {
    const from = selector.lastIndexOf(':has(')
    if (from < 0) return selector
    const to = closing(selector, from + 4)
    const inner = selector.slice(from + 5, to)
    // whatever stands before it in the same place, also before a :not( around it
    let start = from
    while (/:not\($/.test(selector.slice(0, start))) start -= 5
    const head = selector.slice(0, start)
    const own = /(?:[\w-]|[#.*]|\[[^\]]*\]|:[\w-]+(?:\([^()]*\))?)*$/.exec(
      head,
    )[0]
    const base = own.replace(/:has\(.*$/, '').replace(/::.*$/, '') || '*'
    const key = base + ' ' + inner
    if (!asks.has(key))
      asks.set(key, {
        base,
        inner: cut(inner, ',')
          .map((one) => ':scope ' + one.trim())
          .join(),
        mark: 'data-has' + asks.size,
      })
    selector =
      selector.slice(0, from) +
      `[${asks.get(key).mark}]` +
      selector.slice(to + 1)
  }
}
/** 40cqw becomes a part of what the box around it has told (see `measure`). */
const units = (value) =>
  value.replace(/(?<![\w-])(\d*\.?\d+)cq(w|h|min)\b/g, (_, n, unit) =>
    unit === 'min'
      ? `calc(min(var(--cqw), var(--cqh)) * ${n})`
      : `calc(var(--cq${unit}) * ${n})`,
  )
const moves = ['translate', 'rotate', 'scale']
function declarations(body, selector, media) {
  const out = []
  const moved = {}
  let own = false
  for (const line of cut(body, ';')) {
    const colon = line.indexOf(':')
    if (colon < 0) continue
    const name = line.slice(0, colon).trim()
    let value = units(line.slice(colon + 1).trim())
    if (name === 'container' || name === 'container-type') {
      const [first, second] = value.split('/').map((x) => x.trim())
      boxes.push({
        selector,
        media,
        name: second ? first : '',
        both: (second || first) === 'size',
      })
      // what is in such a box does not make it any larger
      out.push(
        'contain:' +
          ((second || first) === 'size' ? 'size ' : '') +
          'layout style',
      )
      continue
    }
    if (moves.includes(name) && !CSS.supports('translate', '0px')) {
      moved[name] = value
      continue
    }
    own ||= name === 'transform'
    if (name.startsWith('transition') || name === 'will-change')
      value = value.replace(/\b(translate|rotate|scale)\b/g, 'transform')
    if (name === 'overflow' && !CSS.supports('overflow', 'clip'))
      value = value.replace('clip', 'hidden')
    out.push(name + ':' + value)
  }
  if (!own && Object.keys(moved).length)
    out.push(
      'transform:' +
        moves
          .filter((name) => moved[name])
          .map((name) =>
            moved[name] === 'none'
              ? ''
              : `${name}(${cut(moved[name], ' ').filter(Boolean).join()})`,
          )
          .join(' '),
    )
  return out.join(';')
}
/** a selector, and the pseudo-element at its end, which stays there; the build writes
    ::before with one colon */
const PSEUDO = /^(.*?)(::[\w-]+(?:\([^)]*\))?|:(?:before|after))?$/s
/** Only under a box of this size: `:where` leaves the order of the rules alone. */
const under = (selector, mark) =>
  cut(selector, ',')
    .map((one) => {
      const [, plain, end] = PSEUDO.exec(one)
      return `${plain}:where([${mark}] *)${end || ''}`
    })
    .join()
function rewrite(text, media = [], marks = [], frames = false) {
  let out = ''
  for (let i = 0; i < text.length;) {
    const open = text.indexOf('{', i)
    const end = text.indexOf(';', i)
    if (end >= 0 && (open < 0 || end < open)) {
      out += text.slice(i, end + 1)
      i = end + 1
      continue
    }
    if (open < 0) break
    const close = closing(text, open)
    const head = text.slice(i, open).trim()
    const body = text.slice(open + 1, close)
    i = close + 1
    if (head.startsWith('@container')) {
      if (!sizes.has(head)) {
        const [, name, wanted] = /^@container\s*([\w-]*)\s*(.*)$/s.exec(head)
        sizes.set(head, { name, wanted, mark: 'data-box' + sizes.size })
      }
      out += rewrite(body, media, [...marks, sizes.get(head).mark])
    } else if (head.startsWith('@media'))
      out += `${head}{${rewrite(body, [...media, head.slice(6).trim()], marks)}}`
    else if (/^@(supports|layer)/.test(head))
      out += `${head}{${rewrite(body, media, marks)}}`
    else if (/^@(-webkit-)?keyframes/.test(head))
      out += `${head}{${rewrite(body, media, [], true)}}`
    else if (head.startsWith('@')) out += `${head}{${body}}`
    else {
      const selector = frames ? head : marks.reduce(under, without(head))
      out += `${selector}{${declarations(body, selector, media)}}`
    }
  }
  return out
}

/** Whether a box fits what an @container asks: `(max-width: 460px)`, `(width < 540px)`. */
const fits = (wanted, { width, height }) =>
  wanted.split(/\)\s*and\s*\(/).every((one) => {
    const [, most, side, sign, px] =
      /(?:(max|min)-)?(width|height)\s*(<=|>=|<|>|:)\s*([\d.]+)px/.exec(one) ||
      []
    const have = side === 'width' ? width : height
    if (most) return most === 'max' ? have <= px : have >= px
    return {
      '<': have < px,
      '<=': have <= px,
      '>': have > px,
      '>=': have >= px,
    }[sign]
  })
function watch() {
  const known = new Map()
  const measure = (el, { width, height }) => {
    const box = known.get(el)
    if (!box) return
    el.style.setProperty('--cqw-in', width / 100 + 'px')
    if (box.both) el.style.setProperty('--cqh-in', height / 100 + 'px')
    for (const { name, wanted, mark } of sizes.values())
      el.toggleAttribute(
        mark,
        (!name || name === box.name) &&
          (box.both || !/height/.test(wanted)) &&
          fits(wanted, { width, height }),
      )
  }
  const eye = new ResizeObserver((all) => {
    for (const { target, contentRect } of all) measure(target, contentRect)
  })
  const inside = (el) => {
    const s = getComputedStyle(el)
    const less = (...sides) =>
      sides.reduce((sum, side) => sum + (parseFloat(s[side]) || 0), 0)
    return {
      width: el.clientWidth - less('paddingLeft', 'paddingRight'),
      height: el.clientHeight - less('paddingTop', 'paddingBottom'),
    }
  }
  function look() {
    for (const { base, inner, mark } of asks.values()) {
      const yes = new Set()
      for (const el of document.querySelectorAll(base))
        if (el.querySelector(inner)) yes.add(el)
      for (const el of document.querySelectorAll(`[${mark}]`))
        if (!yes.has(el)) el.removeAttribute(mark)
      for (const el of yes)
        if (!el.hasAttribute(mark)) el.setAttribute(mark, '')
    }
    const now = new Map()
    for (const { selector, media, ...box } of boxes)
      if (media.every((m) => matchMedia(m).matches))
        for (const el of document.querySelectorAll(selector)) now.set(el, box)
    for (const el of known.keys())
      if (!now.has(el)) {
        known.delete(el)
        eye.unobserve(el)
        el.removeAttribute('data-measure')
        for (const { mark } of sizes.values()) el.removeAttribute(mark)
      }
    for (const [el, box] of now) {
      const old = known.get(el)
      known.set(el, box)
      if (old?.both === box.both && old.name === box.name) continue
      el.setAttribute('data-measure', box.both ? 'both' : 'width')
      if (!old) eye.observe(el)
      measure(el, inside(el))
    }
  }
  // told before the next picture is drawn, so nothing is ever seen half done
  new MutationObserver(look).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [
      'class',
      ...new Set(
        [...asks.values(), ...boxes].flatMap(
          ({ inner = '', base = '', selector = '' }) =>
            [...(inner + base + selector).matchAll(/\[([\w-]+)/g)]
              .map(([, name]) => name)
              .filter((name) => !/^data-(has|box)\d/.test(name)),
        ),
      ),
    ],
  })
  for (const event of ['resize', 'change', 'focusin', 'focusout'])
    addEventListener(event, look)
  look()
}

if (!CSS.supports('selector(:has(a))') || !CSS.supports('width', '1cqw')) {
  const sheet = document.querySelector('link[rel=stylesheet]')
  if (sheet) {
    // now, and not later: the page is about to be built on it. It is a file of the app.
    const ask = new XMLHttpRequest()
    ask.open('GET', sheet.href, false)
    ask.send()
    const own = document.createElement('style')
    const from = sheet.href.replace(/[^/]*$/, '')
    own.textContent =
      `:root{--cqw:1vw;--cqh:1vh}
[data-measure]>*,[data-measure]::before,[data-measure]::after{--cqw:var(--cqw-in)}
[data-measure=both]>*,[data-measure=both]::before,[data-measure=both]::after{--cqh:var(--cqh-in)}
[inert]{pointer-events:none}` +
      rewrite(ask.responseText.replace(/\/\*.*?\*\//gs, '')).replace(
        /url\((["']?)\.\//g,
        (_, quote) => `url(${quote}${from}`,
      )
    sheet.replaceWith(own)
    watch()
  }
}
