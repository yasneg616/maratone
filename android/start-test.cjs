// The app on a phone whose web view nobody brought up to date: it opens and plays there,
// or says why it does not. Playwright cannot talk to one that old, so this does it itself.
//   node android/start-test.cjs      on the one device that adb sees, a debug build started
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { inflateSync } = require('node:zlib')

const APP = 'local.maratone.player'
/** what shell/start.js asks for */
const OLDEST = 88
const home = process.env.ANDROID_HOME
const program = home ? path.join(home, 'platform-tools/adb') : 'adb'
const adb = (...args) =>
  execFileSync(program, args, { maxBuffer: 64 * 1024 * 1024 })
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const shots = path.resolve('test-output')

/** The points of a picture of the screen, as the phone hands it over (PNG, 8 bits). */
function points(png) {
  const wide = png.readUInt32BE(16)
  const high = png.readUInt32BE(20)
  const size = png[25] === 6 ? 4 : 3
  const parts = []
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at))
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT')
      parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)))
  const raw = inflateSync(Buffer.concat(parts))
  const row = wide * size
  const out = Buffer.alloc(row * high)
  for (let y = 0; y < high; y++) {
    const way = raw[y * (row + 1)]
    for (let i = 0; i < row; i++) {
      const left = i < size ? 0 : out[y * row + i - size]
      const up = y ? out[(y - 1) * row + i] : 0
      const both = y && i >= size ? out[(y - 1) * row + i - size] : 0
      const p = left + up - both
      const [a, b, c] = [left, up, both].map((n) => Math.abs(p - n))
      const near = a <= b && a <= c ? left : b <= c ? up : both
      out[y * row + i] =
        raw[y * (row + 1) + 1 + i] + [0, left, up, (left + up) >> 1, near][way]
    }
  }
  return {
    wide,
    high,
    at: (x, y) => [...out.subarray(y * row + x * size, y * row + x * size + 3)],
  }
}

async function open() {
  const pid = adb('shell', 'pidof', APP).toString().trim()
  assert.ok(pid, 'the app is not there')
  adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + pid)
  const [page] = await (await fetch('http://127.0.0.1:9333/json')).json()
  const line = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((done, fail) => {
    line.onopen = done
    line.onerror = () => fail(Error('no way into the page'))
  })
  const asked = new Map()
  const errors = []
  let count = 0
  line.onmessage = ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data)
    if (method === 'Runtime.exceptionThrown') {
      const { exception, text } = params.exceptionDetails
      errors.push(exception?.description || text)
    }
    asked.get(id)?.(error ? { exceptionDetails: error } : result)
    asked.delete(id)
  }
  const send = (method, params = {}) =>
    new Promise((done) => {
      asked.set(++count, done)
      line.send(JSON.stringify({ id: count, method, params }))
    })
  await send('Runtime.enable')
  return {
    errors,
    async run(what) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression: `(${what})()`,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      })
      if (exceptionDetails) throw Error(JSON.stringify(exceptionDetails))
      return result.value
    },
    close: () => line.close(),
  }
}
/** Asks until the answer is yes. */
async function until(page, what, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(500))
    if (await page.run(what)) return
  throw Error('It never came to this: ' + what)
}

/** For a wall that stays dark: which ways there are from a canvas to the graphics chip. */
async function ways() {
  const out = [
    [...document.querySelectorAll('.arc canvas')]
      .map((c) => `${c.className} ${c.hidden} ${c.width}x${c.height}`)
      .join(', '),
  ]
  const flat = (options) => {
    const c = document.createElement('canvas')
    c.width = 361
    c.height = 761
    const x = c.getContext('2d', options)
    x.fillStyle = '#7b37ea'
    x.fillRect(0, 0, 361, 761)
    return [c, x]
  }
  const colour = (c) => {
    const x = document.createElement('canvas').getContext('2d')
    x.drawImage(c, 0, 0, 8, 8)
    return x.getImageData(4, 4, 1, 1).data.join()
  }
  const glass = document.createElement('canvas')
  glass.width = glass.height = 8
  const gl = glass.getContext('webgl', {
    antialias: false,
    premultipliedAlpha: true,
  })
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  out.push(info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
  const program = gl.createProgram()
  for (const [type, text] of [
    [
      gl.VERTEX_SHADER,
      'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }',
    ],
    [
      gl.FRAGMENT_SHADER,
      'precision highp float; uniform sampler2D t; void main() { gl_FragColor = texture2D(t, vec2(.5)); }',
    ],
  ]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, text)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  )
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D, key, gl.NEAREST)
  for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE)
  const seen = (what, ...from) => {
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ...from)
    const wrong = gl.getError()
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    const p = new Uint8Array(4)
    gl.readPixels(4, 4, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p)
    out.push(
      `${what}: ${p.join()} error ${wrong}/${gl.getError()}, on another canvas ${colour(glass)}`,
    )
  }
  for (const premultiplied of [false, true]) {
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied)
    for (const options of [undefined, { willReadFrequently: true }]) {
      const [c, x] = flat(options)
      const what = `${options ? 'read often' : 'plain'}, premultiplied ${premultiplied}`
      out.push('itself, ' + what + ': ' + colour(c))
      seen('canvas, ' + what, gl.RGBA, gl.UNSIGNED_BYTE, c)
      seen(
        'pixels, ' + what,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        x.getImageData(0, 0, 361, 761),
      )
    }
  }
  return out.join('\n')
}

async function test() {
  fs.mkdirSync(shots, { recursive: true })
  const system = adb('shell', 'getprop', 'ro.build.version.release')
    .toString()
    .trim()
  const shot = (name) => {
    const png = adb('exec-out', 'screencap', '-p')
    fs.writeFileSync(path.join(shots, `android-${system}-${name}.png`), png)
    return png
  }
  const page = await open()
  const version = await page.run(() =>
    Number(/Chrome\/(\d+)/.exec(navigator.userAgent)[1]),
  )
  console.log('Android', system, 'with web view', version)
  try {
    if (version < OLDEST) {
      await until(page, () => !!document.getElementById('unopened'))
      const said = await page.run(
        () => document.getElementById('unopened').innerText,
      )
      console.log(said)
      assert.ok(said.includes(OLDEST) && said.includes(version))
      return shot('outdated')
    }
    await until(page, () => !!document.querySelector('h1'))
    assert.equal(
      await page.run(() => !!document.getElementById('unopened')),
      false,
    )
    await page.run(() => document.querySelector('.opening')?.click())
    await until(page, () => !document.querySelector('.opening'))
    await wait(2000)
    // what was missing there: the cover, the title and the size of its letters
    for (const part of ['.plate', '.title h1', '.seam', '.controls .play']) {
      const [w, h] = await page.run(
        `() => { const b = document.querySelector('${part}').getBoundingClientRect(); return [b.width, b.height] }`,
      )
      console.log(part, Math.round(w), 'x', Math.round(h))
      assert.ok(w > 30 && h > 20, part + ' cannot be seen')
    }
    shot('split')
    await page.run(() => document.querySelector('.controls .play').click())
    await until(page, () => document.querySelector('audio').currentTime > 0.5)
    await page.run(() => document.querySelector('.seam').click())
    await wait(4000)
    shot('ring')
    await page.run(() => shell.back())
    await wait(2000)
    await page.run(() =>
      [...document.querySelectorAll('button')]
        .find((key) => /沉浸|Immersive/.test(key.ariaLabel || ''))
        .click(),
    )
    await until(page, () => !!document.querySelector('.arc[data-phase="on"]'))
    await page.run(() => {
      document.querySelector('audio').loop = true
    })
    // through a change of its picture
    await wait(12000)
    // between the head and the song's name there is nothing but the wall
    const { wide, high, at: point } = points(shot('wall'))
    let lit = 0
    for (let i = 0; i < 4000; i++) {
      const x = Math.floor(((i % 50) / 50) * wide)
      const y = Math.floor((0.12 + (Math.floor(i / 50) / 80) * 0.45) * high)
      if (Math.max(...point(x, y)) > 40) lit++
    }
    console.log('The wall is lit at', lit, 'of 4000 points')
    if (lit < 200 || version < 100) console.log(await page.run(ways))
    assert.ok(lit >= 200, 'there is nothing on the wall')
    const at = await page.run(() => document.querySelector('audio').currentTime)
    await wait(1500)
    assert.notEqual(
      at,
      await page.run(() => document.querySelector('audio').currentTime),
    )
    await page.run(() => shell.back())
    // where there is no network the page says so, and that is no fault of its own
    assert.deepEqual(page.errors, [])
  } catch (error) {
    shot('failed')
    console.error(page.errors)
    throw error
  } finally {
    page.close()
  }
}
test().then(
  () => console.log('PASS: a web view that is not new'),
  (error) => {
    console.error(error)
    process.exitCode = 1
  },
)
