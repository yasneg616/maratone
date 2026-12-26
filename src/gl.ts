const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`

export const f1 = (n: number) => n.toFixed(4)

/** What draws here, by its name; '' where there is nothing of the kind. A graphics
    card that has failed a few times is not used any more until the next start. */
let drawer: string | undefined
export function drawnBy() {
  if (drawer !== undefined) return drawer
  const gl = document.createElement('canvas').getContext('webgl')
  const info = gl?.getExtension('WEBGL_debug_renderer_info')
  const name = gl
    ? String(info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
    : ''
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  // ANGLE (maker, name (number) Direct3D11 …, …)
  const [, card] =
    /^ANGLE \([^,]*, (.+?)(?: \(0x| Direct3D| OpenGL|,)/.exec(name) || []
  return (drawer = card || name)
}
/** Whether the processor has to do what a graphics card is for: then every point
    of a picture is dear. */
export const bySoftware = () =>
  !drawnBy() ||
  /swiftshader|llvmpipe|softpipe|software|basic render/i.test(drawnBy())

/** Lets the style sheets know (`data-plain` on <html>), also when the graphics card
    gives up later on: then every canvas loses what it draws with, this one too. */
export function followDrawing(gone: () => void) {
  const look = () =>
    document.documentElement.toggleAttribute('data-plain', bySoftware())
  const watch = () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const gl = canvas.getContext('webgl')
    if (!gl) return
    canvas.addEventListener('webglcontextlost', () => {
      gone()
      // the system needs a moment to put another one in its place
      setTimeout(() => {
        drawer = undefined
        look()
        watch()
      }, 1500)
    })
    // it is there for as long as somebody has it
    kept.clear()
    kept.add(canvas)
  }
  look()
  watch()
}
const kept = new Set<HTMLCanvasElement>()

/** One fragment shader over the whole canvas: the ring and the loader wall. */
export function surface(
  canvas: HTMLCanvasElement,
  frag: string,
  kind: 'webgl' | 'webgl2' = 'webgl',
) {
  const gl = canvas.getContext(kind, {
    antialias: false,
    premultipliedAlpha: true,
  }) as WebGLRenderingContext | null
  if (!gl) return null
  const program = gl.createProgram()!
  for (const [type, text] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, text)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'p')
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  const corners = gl.createBuffer()
  const textures: WebGLTexture[] = []
  gl.bindBuffer(gl.ARRAY_BUFFER, corners)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  )
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  return {
    gl,
    at: (name: string) => gl.getUniformLocation(program, name),
    /** Binds a new texture to a unit: hard cells, or smooth for pictures. */
    texture(unit: number, filter: number) {
      gl.activeTexture(gl.TEXTURE0 + unit)
      const made = gl.createTexture()
      textures.push(made)
      gl.bindTexture(gl.TEXTURE_2D, made)
      for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, key, filter)
      for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE)
    },
    paint() {
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    /** Another one takes its place on the same canvas. */
    drop() {
      for (const made of textures) gl.deleteTexture(made)
      gl.deleteBuffer(corners)
      gl.deleteProgram(program)
    },
  }
}
