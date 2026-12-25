import { useEffect, useRef } from 'react'

/* What the system shows of the song: beside the volume and on the lock screen in
   Windows, in the menu bar on a Mac, in the panel on Linux. The keys there and those
   of a keyboard or a headset come in here as well. Android has its own notification
   (PlayService.java), and Spotify and Apple Music tell the system themselves. */

type Song = { title: string; artist: string; album?: string; cover: string }
type Acts = {
  toggle: () => void
  prev: () => void
  next: () => void
}

/** The largest of them that is any use there. */
const EDGE = 512

/** The system fetches pictures from the net only: one from this computer is drawn
    into the address itself. */
async function picture(cover: string) {
  if (/^https:/.test(cover)) return cover
  const image = await createImageBitmap(await (await fetch(cover)).blob())
  const sheet = document.createElement('canvas')
  const k = Math.min(1, EDGE / Math.max(image.width, image.height))
  sheet.width = Math.round(image.width * k)
  sheet.height = Math.round(image.height * k)
  sheet.getContext('2d')!.drawImage(image, 0, 0, sheet.width, sheet.height)
  image.close()
  return sheet.toDataURL('image/jpeg', 0.85)
}

export function useOverlay(song: Song | undefined, acts: Acts) {
  const now = useRef(acts)
  now.current = acts
  const session =
    window.media.os === 'android' ? undefined : navigator.mediaSession
  useEffect(() => {
    if (!session) return
    const keys: Partial<Record<MediaSessionAction, () => void>> = {
      play: () => now.current.toggle(),
      pause: () => now.current.toggle(),
      previoustrack: () => now.current.prev(),
      nexttrack: () => now.current.next(),
    }
    const set = (on: boolean) => {
      for (const [key, act] of Object.entries(keys))
        session.setActionHandler(key as MediaSessionAction, on ? act : null)
    }
    set(true)
    return () => {
      set(false)
      session.metadata = null
    }
  }, [])
  const { title, artist, album = '', cover } = song || { title: '', cover: '' }
  useEffect(() => {
    if (!session || !title) return
    let here = true
    const show = (src?: string) => {
      if (here)
        session.metadata = new MediaMetadata({
          title,
          artist,
          album,
          artwork: src ? [{ src }] : [],
        })
    }
    // the name at once, and the picture when it is there
    show()
    if (cover) picture(cover).then(show, () => {})
    return () => {
      here = false
    }
  }, [title, artist, album, cover])
}
