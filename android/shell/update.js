// What desktop/update.cjs is on a computer. A phone puts a new version in the place of
// the old one itself, once its browser has loaded it: here it is only looked for.
import { version } from '../../package.json'
import { HOME, look, pageOf } from '../../desktop/latest.cjs'
import { reach } from './electron.js'

const FILE = 'MARATONE-android.apk'
const eyes = new Set()
let state = { version, can: 'file', phase: 'idle' }
function tell(next) {
  state = { ...state, error: undefined, ...next }
  eyes.forEach((f) => f(state))
  return state
}
const get = (url, headers) =>
  reach(url, { headers, signal: AbortSignal.timeout(20000) })
const actions = {
  state: () => state,
  async check() {
    if (state.phase === 'checking') return state
    tell({ phase: 'checking' })
    return tell(await look(get, version))
  },
  load() {
    Native.release(HOME + '/releases/download/v' + state.next + '/' + FILE)
    return state
  },
  page() {
    Native.release(pageOf(state.next))
    return state
  },
}
export const update = async (action) => actions[action]()
export function onUpdate(callback) {
  eyes.add(callback)
  return () => eyes.delete(callback)
}
