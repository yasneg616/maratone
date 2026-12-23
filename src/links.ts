import type { Source } from './Cloud'

const site = (name: string) =>
  RegExp(String.raw`(?<![\w.-])(?:[\w-]+\.)*(?:${name})\/\S`, 'i')
const sites: Record<Source, RegExp> = {
  cloud: site(String.raw`music\.163\.com|163cn\.(?:tv|link)`),
  qq: site(String.raw`y\.qq\.com`),
  kugou: site(String.raw`kugou\.com`),
}
/** The platform that a text has a link to. One to a file of music is none. */
export const linkOf = (text: string) =>
  /\.(mp3|m4a|aac|flac|ogg|wav)(\?|$)/i.test(text)
    ? undefined
    : (Object.keys(sites) as Source[]).find((key) => sites[key].test(text))
/** as much of a text as a search takes: what an app shares is long */
export const asked = (text: string) =>
  text.trim().slice(0, linkOf(text) ? 1000 : 100)
