import { tr } from './language'
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Folder, Song } from './Cloud'

/* The music folders of this computer or phone, as the library and the settings show them.
   desktop/library.cjs keeps the list and reads the files. */

let folders: Folder[] = []
let asked = false
const eyes = new Set<() => void>()
function take(next: Folder[]) {
  folders = next
  eyes.forEach((f) => f())
}
/** false in a browser, which hands out single files only */
export const hasFolders = () => !!window.media.library

export function useFolders() {
  const list = useSyncExternalStore(
    (f) => {
      eyes.add(f)
      return () => eyes.delete(f)
    },
    () => folders,
  )
  useEffect(() => {
    if (asked || !hasFolders()) return
    asked = true
    void window.media.library!('folders').then(take)
  }, [])
  return list
}
/** Opens the system's own dialog. Says what has come in, if anything has. */
export async function addFolder() {
  const old = new Set(folders.map((f) => f.id))
  const next = await window.media.library!('add')
  read = undefined
  take(next)
  return next.filter((f) => !old.has(f.id))
}
export async function dropFolder(id: number) {
  read = undefined
  take(await window.media.library!('remove', id))
}

/** All of them together, where there is more than one. */
export const EVERY: Folder = {
  id: 0,
  name: '全部本机音乐',
  path: '',
  count: 0,
}
export async function openFolder(folder: Folder) {
  const scan = window.media.library!
  const parts = await Promise.all(
    folder.id
      ? [scan('scan', folder.id)]
      : folders.map((f) => scan('scan', f.id)),
  )
  // the numbers in the list are right again
  void scan('folders').then(take)
  const songs = new Map<number, Song>()
  for (const part of parts) for (const s of part.songs) songs.set(s.id, s)
  const refused = parts.reduce((sum, p) => sum + p.refused, 0)
  const missing = parts.some((p) => p.missing)
  return {
    name: folder.id ? folder.name : tr(folder.name),
    // where a phone keeps everything is not a place that anybody knows
    description: folder.path.replace(/^\/storage\/emulated\/\d+\//, ''),
    songs: [...songs.values()],
    note: missing
      ? tr('找不到这个文件夹。如果在移动硬盘或存储卡上，请先接上再重新扫描。')
      : refused
        ? tr('有些文件的格式无法播放，没有列出：') + refused
        : undefined,
  }
}
/** Whether a song is meant: every word stands somewhere in its title, its artist or
    its album. */
export function meant(s: Song, words: string) {
  const all = (s.title + ' ' + s.artist + ' ' + (s.album?.name || ''))
    .normalize('NFKC')
    .toLowerCase()
  return words
    .normalize('NFKC')
    .toLowerCase()
    .split(/\s+/)
    .every((word) => all.includes(word))
}
let read: { at: number; songs: Promise<Song[]> } | undefined
/** What the search finds in the folders. For a minute they are not read again: one
    looks for one thing after another. */
export async function searchFolders(words: string) {
  if (!hasFolders() || !words.trim()) return []
  if (!folders.length) take(await window.media.library!('folders'))
  if (!folders.length) return []
  if (!read || Date.now() - read.at > 60000) {
    const songs = openFolder(EVERY).then((all) => all.songs)
    read = { at: Date.now(), songs }
    songs.catch(() => (read = undefined))
  }
  return (await read.songs).filter((s) => meant(s, words))
}
/** How far the reading of new files is. */
export function useReading() {
  const [state, set] = useState<{ done: number; total: number }>()
  useEffect(() => window.media.onLibrary?.(set), [])
  return state
}
