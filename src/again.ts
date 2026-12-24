/* What the network took away is fetched once more when it may be back. The system
   says so, but not always and sometimes too early, so time does it as well: soon at
   first, and then less and less often. */

const WAITS = [2, 4, 8, 15, 30]
const LONG = 60
/** from the word of the system until an address can really be reached */
const SETTLE = 800

/** Returns the way to call it off. */
export function again(f: () => void, tries: number) {
  let timer = 0
  const after = (ms: number) => {
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      off()
      f()
    }, ms)
  }
  const back = () => after(SETTLE)
  const off = () => {
    clearTimeout(timer)
    window.removeEventListener('online', back)
  }
  window.addEventListener('online', back)
  after(1000 * (navigator.onLine ? (WAITS[tries] ?? LONG) : LONG))
  return off
}
