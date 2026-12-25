// The same page as on the desktop, started through android/shell.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import places from '../places.mjs'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

export default {
  root: here('..'),
  base: './',
  build: {
    outDir: here('app/src/main/assets'),
    emptyOutDir: true,
    // the oldest web view that the player opens in (shell/older.js, shell/start.js)
    target: 'chrome88',
    commonjsOptions: { include: [/node_modules/, /desktop/] },
  },
  resolve: {
    alias: {
      electron: here('shell/electron.js'),
      'node:crypto': here('shell/crypto.js'),
      'node:fs/promises': here('shell/files.js'),
      'node:path': here('shell/path.js'),
      'node:url': here('shell/files.js'),
    },
  },
  define: { 'process.platform': '"android"' },
  plugins: [
    places(),
    {
      // After a finger has gone the key that it touched still counts as pointed at, until
      // it touches something else. So on a phone a key looks like that while it is held,
      // and as on a computer only under a mouse (shell/bridge.js tells). Neither changes
      // which rule comes first.
      name: 'android-hover',
      enforce: 'pre',
      transform: (code, id) =>
        /\.css$/.test(id)
          ? code.replace(/:hover\b/g, ':is(:active, :where(.mouse *):hover)')
          : undefined,
    },
    {
      name: 'android-start',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'start.js',
          source: readFileSync(here('shell/start.js'), 'utf8'),
        })
      },
      // after the page is put together: this one stays as it is written
      transformIndexHtml: {
        order: 'post',
        handler: () => [
          {
            tag: 'script',
            attrs: { src: './start.js' },
            injectTo: 'head-prepend',
          },
        ],
      },
    },
    {
      name: 'android-page',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          html.replace('/src/main.tsx', '/android/shell/main.js').replace(
            '<meta charset="UTF-8" />',
            `<meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
    <meta name="referrer" content="no-referrer" />`,
          ),
      },
    },
  ],
}
