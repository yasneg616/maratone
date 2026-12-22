const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`

export const f1 = (n: number) => n.toFixed(4)

/** Whether the processor has to do what a graphics card is for: then every point
    of a picture is dear. */
export function bySoftware() {
  if (software !== undefined) return software
  const gl = document.createElement('canvas').getContext('webgl')
  const info = gl?.getExtension('WEBGL_debug_renderer_info')
  const name = info && gl?.getParameter(info.UNMASKED_RENDERER_WEBGL)
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  const known = /swiftshader|llvmpipe|softpipe|software|basic render/i
  return (software = known.test(String(name)))
}
let software: boolean | undefined

/** One fragment shader over the whole canvas: the ring and the loader wall. */
export function surface(canvas: HTMLCanvasElement, frag: string) {
  const gl = canvas.getContext('webgl', {
    antialias: false,
    premultipliedAlpha: true,
  })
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
