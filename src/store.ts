import { useSyncExternalStore } from 'react'
import { resetSizes } from './sizes'

/* What is set once and then left alone. Every setting is one word in
   localStorage, so that any part of the player, and the window with the desktop
   lyrics, can read it. */

/** on or off, and what each is until somebody touches it */
const switches = {
  /** three seconds of fade at both ends of a song */
  fade: false,
  /** volume and repeat come back at the next start */
  keep: true,
  /** the song that was on goes on at the next start */
  autoplay: false,
  /** the drum hits move the ring */
  beat: true,
  /** the cover comes apart: paused, from song to song, and on the hits */
  cover: true,
  fx: true,
  /** moves although the system asks for less of it (still.ts) */
  'fx-anyway': false,
  'arc-mv': true,
  /** the second line under a foreign lyric */
  translate: true,
  /** the desktop lyrics open with the player, and let the mouse through */
  'desk-start': false,
  'desk-lock': false,
  /** a phone's notification shows the line that is sung */
  'note-words': false,
  /** the close button leaves the player in the notification area */
  tray: false,
  /** over all other windows */
  top: false,
  /** keys that work in every program */
  keys: false,
  /** what was played is written down */
  history: true,
  /** asks GitHub for a new version once a day */
  updates: true,
}
/** one of several; the first is what it is until somebody chooses */
export const choices = {
  quality: ['standard', 'higher', 'exhigh', 'lossless', 'hires'],
  'qq-quality': ['standard', 'exhigh', 'lossless'],
  /** what KuGou gives to everybody; it is not in the settings */
  'kugou-quality': ['standard'],
  /** over a network that is paid for by what goes over it */
  'data-quality': ['standard', 'same'],
  'mv-data': ['ask', 'never', 'always'],
  'mv-size': ['1080', '720', '480'],
  /** what is seen when the player is started */
  opening: ['full', 'short', 'off'],
  /** where the 环盘视图 has the title: in the corner, or on the ring's wall */
  'ring-name': ['corner', 'arm'],
  /** on which side the words of the desktop lyrics begin */
  'desk-align': ['left', 'center', 'right'],
  /** where on the screen they were put: top, middle, bottom; left, centre, right.
      From there on they grow away from that side, also after they were dragged */
  'desk-spot': ['free', 'tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'],
  /** how far the ring's slabs fly on a hit */
  'beat-size': ['m', 's', 'l'],
  eq: [
    'flat',
    'bass',
    'pop',
    'rock',
    'electronic',
    'classical',
    'vocal',
    'treble',
    'own',
  ],
}
/** anything, as text */
const texts = {
  /** ten numbers, from low to high, in decibels */
  'eq-own': '',
  /** seconds that the words come earlier */
  'lyric-shift': '0',
  /** a loudspeaker: how the system calls it for this page, and for people */
  output: '',
  /** the colours that somebody chose, as tint.ts writes them down */
  tint: '',
  'output-name': '',
}
export type Setting = keyof typeof switches
export type Choice = keyof typeof choices
export type Text = keyof typeof texts
type Name = Setting | Choice | Text

const CHANGED = 'maratone-setting'
// asked for on every frame of the ring, and localStorage is not made for that
const known = new Map<string, string | null>()
function read(name: string) {
  if (!known.has(name)) known.set(name, localStorage.getItem(name))
  return known.get(name)!
}
window.addEventListener('storage', () => {
  known.clear()
  window.dispatchEvent(new Event(CHANGED))
})
function write(name: Name, value: string) {
  localStorage.setItem(name, value)
  known.set(name, value)
  window.dispatchEvent(new Event(CHANGED))
}
export function onSetting(f: () => void) {
  window.addEventListener(CHANGED, f)
  return () => window.removeEventListener(CHANGED, f)
}

export function setting(name: Setting) {
  const saved = read(name)
  // the lock of the desktop lyrics used to be a 1 or a 0
  if (saved === 'on' || saved === '1') return true
  if (saved === 'off' || saved === '0') return false
  return switches[name]
}
export function put(name: Setting, on: boolean) {
  write(name, on ? 'on' : 'off')
}
export function choice(name: Choice) {
  const saved = read(name)
  return saved && choices[name].includes(saved) ? saved : choices[name][0]
}
export function choose(name: Choice, value: string) {
  write(name, value)
}
export const text = (name: Text) => read(name) ?? texts[name]
export function note(name: Text, value: string) {
  write(name, value)
}
/** Everything as it was on the first day. The language stays: whoever cannot
    read the page could not set it back. */
export function reset() {
  for (const name of [
    ...Object.keys(switches),
    ...Object.keys(choices),
    ...Object.keys(texts),
  ]) {
    localStorage.removeItem(name)
    known.delete(name)
  }
  window.dispatchEvent(new Event(CHANGED))
  resetSizes()
}

export const useSetting = (name: Setting) =>
  useSyncExternalStore(onSetting, () => setting(name))
export const useChoice = (name: Choice) =>
  useSyncExternalStore(onSetting, () => choice(name))
export const useText = (name: Text) =>
  useSyncExternalStore(onSetting, () => text(name))

/** Whether the network costs by what goes over it. Only a phone can tell. */
export const metered = () => !!window.media.metered?.()
