import { useSyncExternalStore } from 'react'

/* What went wrong, as a code that can be read out to somebody, and the file and line
   it went wrong in. The word says what the player was doing, the number why it did
   not work; docs/ERRORS.md has the list. */

export type Area =
  /** a platform was to be connected */
  | 'RELAY'
  /** the start page, recommendations */
  | 'ENCORE'
  /** the library: lists, albums, artists, search, likes */
  | 'CHORUS'
  /** 心动模式 */
  | 'SOLO'
  /** the address of a song's sound */
  | 'TEMPO'
  /** the sound itself */
  | 'MUTE'
  | 'LYRIC'
  /** a music video */
  | 'REEL'
  /** Spotify's and Apple's own pages */
  | 'SIGNAL'
  /** an error nobody was waiting for */
  | 'GLITCH'
  /** the same while drawing: the page is gone */
  | 'BLACKOUT'

export type Fault = { at: string; code: string; text: string; place: string }

let lately: Fault[] = []
const listeners = new Set<() => void>()
function keep(next: Fault[]) {
  lately = next.slice(-5)
  for (const tell of listeners) tell()
}
const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}
/** The last five, the newest at the end. */
export const useFaults = () => useSyncExternalStore(listen, () => lately)

/** Addresses can hold keys to an account, and paths the name of whoever sits there:
    of the first only the host stays, and of the second nothing. */
const plain = (text: string) =>
  text
    .replace(/\b(https?:\/\/[^/\s?#]+)\S*/g, '$1')
    .replace(
      /(file:\/\/|\b[a-z]:[\\/]|\/(home|Users|storage)\/).*/gis,
      '(path)',
    )
    .replace(/[`\s]+/g, ' ')
    .trim()
    .slice(0, 110)

function reason(text: string, error: unknown) {
  if (error instanceof MediaError) return '1' + error.code
  const http = /\bHTTP (\d{3})\b/.exec(text)?.[1]
  if (http) return http
  if (/^NotSupportedError/.test(text)) return '14'
  if (/^NotAllowedError/.test(text)) return '15'
  if (/^Refused/.test(text)) return '05'
  if (/INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|ENOTFOUND/.test(text))
    return '01'
  if (/TimeoutError|TIMED_OUT|ETIMEDOUT/.test(text)) return '02'
  if (/net::|fetch failed|Failed to fetch|ECONN/.test(text))
    return navigator.onLine ? '03' : '01'
  if (/^(Type|Reference|Range|Internal)Error|^(Invalid|Inactive)/.test(text))
    return '09'
  return '04'
}

/** It was the way there that failed, and it may be open again in a while; not what
    was asked for. */
export const unplugged = (error: unknown) =>
  error instanceof MediaError
    ? error.code === MediaError.MEDIA_ERR_NETWORK || !navigator.onLine
    : /^(0[123]|50[234])$/.test(reason(String(error), error))

type Table = { files: string[]; lines: number[][] }
let table: Promise<Table | undefined> | undefined
/** The places in the program's own files, out of what the browser says of the built
    one (places.mjs). */
async function trace(stack: string) {
  const spots = [...stack.matchAll(/\/assets\/index-[\w-]+\.js:(\d+):(\d+)/g)]
  if (!spots.length) return []
  const beside = 'places.js'
  table ??= import(
    /* @vite-ignore */ new URL(beside, import.meta.url).href
  ).then(
    (m) => m.default as Table,
    () => undefined,
  )
  const { files = [], lines = [] } = (await table) || {}
  return spots.flatMap(([, line, column]) => {
    const row = lines[+line - 1] || []
    let at = 0
    let found = ''
    for (let i = 0; i < row.length; i += 3) {
      at += row[i]
      if (at >= +column) break
      found = row[i + 1] < 0 ? '' : files[row[i + 1]] + ':' + row[i + 2]
    }
    return found || []
  })
}

/** Remembers it, and gives back its code as a second line for the message; nothing
    for what was only called off. */
export function fault(area: Area, error: unknown, spot = '') {
  let text =
    error instanceof MediaError ? error.message : String(error ?? 'Unknown')
  if (/\bAbortError\b/.test(text)) return ''
  // the browser's way of saying that it lays out once more
  if (text.includes('ResizeObserver loop')) return ''
  let place = ''
  text = text
    .replace(/Error invoking remote method '[^']*': /, '')
    .replace(/ @ ([\w./:-]+(?: < [\w./:-]+)*)$/, (_, at) => {
      place = at
      return ''
    })
    .replace(/^(Error: )+/, '')
  const code = area + '-' + reason(text, error)
  const item = {
    at: new Date().toTimeString().slice(0, 8),
    code,
    text: plain(text),
    place,
  }
  const last = lately.at(-1)
  if (last?.code === code && last.text === item.text)
    lately = lately.slice(0, -1)
  keep([...lately, item])
  // from where it was thrown to where it was caught
  const stack =
    ((error as Error | undefined)?.stack || '') +
    '\n' +
    (spot || new Error().stack!.split('\n').slice(2).join('\n'))
  void trace(stack).then((own) => {
    const all = [...new Set([...place.split(' < ').filter(Boolean), ...own])]
    if (all.length)
      keep(
        lately.map((f) =>
          f === item ? { ...f, place: all.slice(0, 3).join(' < ') } : f,
        ),
      )
  })
  return '\n' + code
}
window.addEventListener('error', (e) => {
  if (e.message)
    fault(
      'GLITCH',
      e.error ?? e.message,
      `${e.filename}:${e.lineno}:${e.colno}`,
    )
})
window.addEventListener('unhandledrejection', (e) =>
  fault('GLITCH', e.reason, ' '),
)
