import type { GlKind, GlPass } from '../fx';
import { BLOOM, COPY, CRT, PIXELATE, SHOCKWAVE, VERTEX, ZOOM_BLUR } from './shaders';

/**
 * One shared WebGL context renders every shader effect (monitor slots, Preview, library cards); each
 * consumer copies the result into its own 2D canvas, so the browser never runs out of WebGL contexts.
 * This module is loaded on first use (dynamic import), so the shaders are not in the main bundle.
 */

const SOURCES: Record<GlKind | 'copy', string> = {
  copy: COPY,
  bloom: BLOOM,
  shockwave: SHOCKWAVE,
  zoomBlur: ZOOM_BLUR,
  crt: CRT,
  pixelate: PIXELATE,
};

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

  private program(kind: GlKind | 'copy'): Program {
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

    const list: (GlPass | { kind: 'copy'; u: Record<string, number> })[] = passes.length ? [...passes] : [{ kind: 'copy', u: {} }];
    let input = this.source;
    list.forEach((pass, i) => {
      const last = i === list.length - 1;
      const target = last ? null : this.target(i % 2, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
      gl.viewport(0, 0, w, h);
      const prog = this.program(pass.kind);
      gl.useProgram(prog.program);
      const loc = (name: string) => {
        if (!prog.uniforms.has(name)) prog.uniforms.set(name, gl.getUniformLocation(prog.program, name));
        return prog.uniforms.get(name) ?? null;
      };
      gl.uniform1i(loc('uTexture'), 0);
      gl.uniform2f(loc('uSize'), w, h);
      for (const [name, v] of Object.entries(pass.u)) {
        const l = loc(name);
        if (!l) continue;
        if (typeof v === 'number') gl.uniform1f(l, v);
        else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
        else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
        else if (v.length === 4) gl.uniform4f(l, v[0], v[1], v[2], v[3]);
      }
      gl.bindTexture(gl.TEXTURE_2D, input);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (target) input = target.tex;
    });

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
