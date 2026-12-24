import type { GlKind, GlPass } from '../fx';
import type { GlTransitionKind, Uniforms } from '../transitionsGl';
import { BLOOM, COPY, CRT, OLD_FILM, PIXELATE, SHOCKWAVE, SPLIT_TONE, VERTEX, ZOOM_BLUR } from './shaders';
import { LIGHT_STREAKS, WHIP_PAN } from './transitions';

/**
 * One shared WebGL context renders every shader effect (monitor slots, Preview, library cards); each
 * consumer copies the result into its own 2D canvas, so the browser never runs out of WebGL contexts.
 * This module is loaded on first use (dynamic import), so the shaders are not in the main bundle.
 */

type ProgramKind = GlKind | GlTransitionKind | 'copy';

const SOURCES: Record<ProgramKind, string> = {
  copy: COPY,
  whipPan: WHIP_PAN,
  lightStreaks: LIGHT_STREAKS,
  bloom: BLOOM,
  shockwave: SHOCKWAVE,
  zoomBlur: ZOOM_BLUR,
  crt: CRT,
  pixelate: PIXELATE,
  vintageFilm: OLD_FILM,
  splitTone: SPLIT_TONE,
};

/** The pass drawn when there are no effects: a plain copy (one shared object, not one per frame). */
const COPY_PASS: { kind: 'copy'; u: Record<string, number> } = { kind: 'copy', u: {} };

interface Program {
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
}

interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

class Stage {
  readonly canvas = document.createElement('canvas');
  private gl: WebGLRenderingContext;
  private programs = new Map<string, Program>();
  private source: WebGLTexture;
  /** Second input of a two-texture transition (texture unit 1). */
  private source2: WebGLTexture;
  private quad: WebGLBuffer;
  private targets: Target[] = [];

  constructor() {
    const gl = this.canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error('WebGL is not available');
    this.gl = gl;
    const buf = gl.createBuffer();
    if (!buf) throw new Error('WebGL buffer');
    this.quad = buf;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.source = this.texture();
    this.source2 = this.texture();
  }

  private texture() {
    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) throw new Error('WebGL texture');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  private program(kind: ProgramKind): Program {
    const cached = this.programs.get(kind);
    if (cached) return cached;
    const gl = this.gl;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) throw new Error('WebGL shader');
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(`${kind}: ${gl.getShaderInfoLog(sh)}`);
      return sh;
    };
    const program = gl.createProgram();
    if (!program) throw new Error('WebGL program');
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, SOURCES[kind]));
    gl.bindAttribLocation(program, 0, 'aPos');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`${kind}: ${gl.getProgramInfoLog(program)}`);
    const p = { program, uniforms: new Map<string, WebGLUniformLocation | null>() };
    this.programs.set(kind, p);
    return p;
  }

  private target(i: number, w: number, h: number): Target {
    const gl = this.gl;
    let t = this.targets[i];
    if (!t) {
      const fb = gl.createFramebuffer();
      if (!fb) throw new Error('WebGL framebuffer');
      t = { fb, tex: this.texture(), w: 0, h: 0 };
      this.targets[i] = t;
    }
    if (t.w !== w || t.h !== h) {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
      t.w = w;
      t.h = h;
    }
    return t;
  }

  /** Cached uniform location (looked up once per program and name). */
  private loc(prog: Program, name: string): WebGLUniformLocation | null {
    let l = prog.uniforms.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(prog.program, name);
      prog.uniforms.set(name, l);
    }
    return l;
  }

  /**
   * Draws `source` through `passes` at w × h into `out` (a 2D canvas of that size).
   * Returns false when the source has no picture yet.
   */
  render(source: TexImageSource, passes: readonly GlPass[], out: HTMLCanvasElement): boolean {
    const gl = this.gl;
    const w = out.width;
    const h = out.height;
    if (!w || !h) return false;
    if (this.canvas.width < w || this.canvas.height < h) {
      this.canvas.width = Math.max(this.canvas.width, w);
      this.canvas.height = Math.max(this.canvas.height, h);
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.source);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } catch {
      return false;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Runs every frame: no arrays, closures or entry lists are created here.
    const count = passes.length || 1;
    let input = this.source;
    for (let i = 0; i < count; i++) {
      const pass = passes.length ? passes[i] : COPY_PASS;
      const last = i === count - 1;
      const target = last ? null : this.target(i % 2, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
      gl.viewport(0, 0, w, h);
      const prog = this.program(pass.kind);
      gl.useProgram(prog.program);
      gl.uniform1i(this.loc(prog, 'uTexture'), 0);
      gl.uniform2f(this.loc(prog, 'uSize'), w, h);
      for (const name in pass.u) {
        const v = pass.u[name];
        const l = this.loc(prog, name);
        if (!l) continue;
        if (typeof v === 'number') gl.uniform1f(l, v);
        else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
        else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
        else if (v.length === 4) gl.uniform4f(l, v[0], v[1], v[2], v[3]);
      }
      gl.bindTexture(gl.TEXTURE_2D, input);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (target) input = target.tex;
    }

    return this.copyOut(out, w, h);
  }

  /**
   * Draws a two-texture transition (K-5): `from` and `to` (same aspect as `out`) through one shader pass at
   * out's size. Returns false when a source has no picture yet. Runs every frame: no allocations here.
   */
  renderTransition(kind: GlTransitionKind, from: TexImageSource, to: TexImageSource, u: Uniforms, out: HTMLCanvasElement): boolean {
    const gl = this.gl;
    const w = out.width;
    const h = out.height;
    if (!w || !h) return false;
    if (this.canvas.width < w || this.canvas.height < h) {
      this.canvas.width = Math.max(this.canvas.width, w);
      this.canvas.height = Math.max(this.canvas.height, h);
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    try {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.source2);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, to);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.source);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from);
    } catch {
      gl.activeTexture(gl.TEXTURE0);
      return false;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    const prog = this.program(kind);
    gl.useProgram(prog.program);
    gl.uniform1i(this.loc(prog, 'uFrom'), 0);
    gl.uniform1i(this.loc(prog, 'uTo'), 1);
    for (const name in u) {
      const v = u[name];
      const l = this.loc(prog, name);
      if (!l) continue;
      if (typeof v === 'number') gl.uniform1f(l, v);
      else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
      else gl.uniform3f(l, v[0], v[1], v[2]);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.copyOut(out, w, h);
  }

  private copyOut(out: HTMLCanvasElement, w: number, h: number) {
    const ctx = out.getContext('2d');
    if (!ctx) return false;
    // The default framebuffer was drawn at the bottom-left w × h of the (possibly larger) stage canvas.
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.canvas, 0, this.canvas.height - h, w, h, 0, 0, w, h);
    return true;
  }
}

let stage: Stage | null | undefined;

/** The shared stage, or null when the browser has no WebGL. */
export function getStage(): Stage | null {
  if (stage === undefined) {
    try {
      stage = new Stage();
    } catch {
      stage = null;
    }
  }
  return stage;
}

export type { Stage };
