// Horizon's sky in WebGL 2: the twin of SkyKit's Metal renderer and Android's GLES one. The noise is baked
// once on the GPU, so a frame costs a few texture samples. Draws only when asked.
import { FULL_VERT, SKY_FRAG, NOISE_FRAG, GRAIN_FRAG, SPRITE_VERT, SPRITE_FRAG } from './shaders.js';
import { compose, canvasWidth } from './look.js';

export class Sky {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    this.loc = new Map();
    this.sky = this.program(FULL_VERT, SKY_FRAG);
    this.spriteProgram = this.program(SPRITE_VERT, SPRITE_FRAG);
    const halfOK = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.noise = this.bake(this.program(FULL_VERT, NOISE_FRAG), 1024, halfOK);
    this.grain = this.bake(this.program(FULL_VERT, GRAIN_FRAG), 256, false);
    this.layers = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.layers);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.emptyVao = gl.createVertexArray();
    this.spriteVao = gl.createVertexArray();
    this.spriteBuffer = gl.createBuffer();
    gl.bindVertexArray(this.spriteVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
  }

  program(vs, fs) {
    const gl = this.gl;
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  u(p, name) {
    const key = p === this.sky ? 's' + name : 'p' + name;
    if (!this.loc.has(key)) this.loc.set(key, this.gl.getUniformLocation(p, name));
    return this.loc.get(key);
  }

  bake(program, size, half) {
    const gl = this.gl;
    const tex = gl.createTexture();
    const fb = gl.createFramebuffer();
    const attach = (internal, type) => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, size, size, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    };
    if (!(half && attach(gl.RGBA16F, gl.HALF_FLOAT))) attach(gl.RGBA8, gl.UNSIGNED_BYTE);
    gl.viewport(0, 0, size, size);
    gl.useProgram(program);
    gl.uniform1f(gl.getUniformLocation(program, 'uSize'), size);
    gl.bindVertexArray(this.emptyVao || (this.emptyVao = gl.createVertexArray()));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    return tex;
  }

  /** Sizes the drawing buffer to the canvas. Caps the pixel ratio: the sky is soft, and grain carries the detail. */
  resize(maxRatio = 1.5) {
    const ratio = Math.min(window.devicePixelRatio || 1, maxRatio);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }

  draw(input) {
    if (this.lost) return null;
    const gl = this.gl;
    const cw = canvasWidth(this.canvas.clientWidth, this.canvas.clientHeight);
    const sky = compose(input, cw);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.BLEND);
    gl.useProgram(this.sky);
    const names = ['uView', 'uCounts', 'uHaze', 'uShade', 'uFx', 'uQibla', 'uGround'];
    names.forEach((n, i) => gl.uniform4fv(this.u(this.sky, n), sky.uniforms.subarray(i * 4, i * 4 + 4)));
    gl.uniform4fv(this.u(this.sky, 'uStops'), sky.stops);
    const layers = sky.layers.length ? sky.layers : new Float32Array(4);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.layers);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, layers.length / 4, 1, 0, gl.RGBA, gl.FLOAT, layers);
    gl.uniform1i(this.u(this.sky, 'uLayers'), 2);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.uniform1i(this.u(this.sky, 'uNoise'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.grain);
    gl.uniform1i(this.u(this.sky, 'uGrain'), 1);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (sky.spriteCount > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.spriteProgram);
      gl.uniform1f(this.u(this.spriteProgram, 'uCanvasWidth'), cw);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, sky.sprites, gl.STREAM_DRAW);
      gl.bindVertexArray(this.spriteVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sky.spriteCount);
    }
    gl.bindVertexArray(null);
    return sky;
  }
}
