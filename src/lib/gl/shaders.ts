/*! Shaders adapted from pixi-filters (https://github.com/pixijs/filters) — MIT License,
 * Copyright (c) 2013-2025 Mathew Groves, Chad Engler. See THIRD_PARTY_NOTICES.md. */
/*
 * Fragment shaders for the WebGL effects.
 *
 * Ported to GLSL ES 1.00 (WebGL 1) from pixi-filters — https://github.com/pixijs/filters
 * (commit bbad64db7384b166315612aa7babdf27afc891b0), MIT License,
 * Copyright (c) 2013-2025 Mathew Groves, Chad Engler. Full notice: THIRD_PARTY_NOTICES.md.
 *
 * Adaptations: sizes are fractions of the picture width instead of pixels (so the look does not depend on
 * the render size), the filter-area uniforms (uInputSize / uInputClamp) are replaced by the full frame, and
 * the time / seed inputs are driven by the clip's timeline time (src/lib/fx.ts glPasses) so scrubbing and
 * playback give the same frame.
 */

export const VERTEX = /* glsl */ `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const HEAD = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTexture;
uniform vec2 uSize; // render size in px
`;

/** Plain copy (used when a pass list is empty). */
export const COPY = HEAD + /* glsl */ `
void main() { gl_FragColor = texture2D(uTexture, vUv); }`;

/**
 * Bloom — from src/advanced-bloom/extract-brightness.frag + advanced-bloom.frag (pixi-filters).
 * The brightness extraction and the additive bloom are pixi's; the separate Kawase blur pass is replaced
 * by a single 37-tap ring blur so the effect is one pass.
 */
export const BLOOM = HEAD + /* glsl */ `
uniform float uThreshold;
uniform float uRadius;
uniform float uScale;
uniform float uBrightness;

// A simple & fast algorithm for getting brightness (pixi-filters ExtractBrightnessFilter).
vec3 extractBright(vec2 uv) {
  vec3 color = texture2D(uTexture, uv).rgb;
  float _max = max(max(color.r, color.g), color.b);
  float _min = min(min(color.r, color.g), color.b);
  float brightness = (_max + _min) * 0.5;
  return brightness > uThreshold ? color : vec3(0.0);
}

void main() {
  vec4 color = texture2D(uTexture, vUv);
  vec2 r = vec2(uRadius, uRadius * uSize.x / uSize.y);
  vec3 sum = extractBright(vUv);
  float total = 1.0;
  for (int ring = 1; ring <= 3; ring++) {
    float k = float(ring) / 3.0;
    float w = 1.0 - k * 0.6;
    for (int i = 0; i < 12; i++) {
      float a = 6.2831853 * (float(i) + 0.5 * float(ring)) / 12.0;
      sum += extractBright(vUv + vec2(cos(a), sin(a)) * r * k) * w;
      total += w;
    }
  }
  vec3 bloomColor = sum / total;
  color.rgb *= uBrightness;
  gl_FragColor = vec4(color.rgb + bloomColor * uScale, 1.0);
}`;

/** Shockwave — from src/shockwave/shockwave.frag (pixi-filters). */
export const SHOCKWAVE = HEAD + /* glsl */ `
uniform vec2 uCenter;
uniform float uRadius;   // current radius (fraction of width)
uniform float uHalfWave; // half wavelength (fraction of width)
uniform float uAmp;      // amplitude (fraction of width)
uniform float uBright;
uniform float uFade;

const float PI = 3.14159;

void main() {
  vec2 dir = vec2(vUv - uCenter);
  dir.y *= uSize.y / uSize.x;
  float dist = length(dir);

  if (dist <= 0.0 || dist < uRadius - uHalfWave || dist > uRadius + uHalfWave) {
    gl_FragColor = texture2D(uTexture, vUv);
    return;
  }

  vec2 diffUV = normalize(dir);
  float diff = (dist - uRadius) / uHalfWave;
  float p = 1.0 - pow(abs(diff), 2.0);
  float powDiff = 1.25 * sin(diff * PI) * p * (uAmp * uFade);
  vec2 offset = diffUV * powDiff * vec2(1.0, uSize.x / uSize.y);

  // Do clamp :
  vec2 coord = vUv + offset;
  vec2 clampedCoord = clamp(coord, vec2(0.0), vec2(1.0));
  vec4 color = texture2D(uTexture, clampedCoord);
  if (coord != clampedCoord) {
    color *= max(0.0, 1.0 - length(coord - clampedCoord));
  }
  color.rgb *= 1.0 + (uBright - 1.0) * p * uFade;
  gl_FragColor = color;
}`;

/** Zoom Blur — from src/zoom-blur/zoom-blur.frag (pixi-filters); outer radius fixed at infinity. */
export const ZOOM_BLUR = HEAD + /* glsl */ `
uniform float uStrength;
uniform vec2 uCenter;
uniform float uInner; // inner (sharp) radius, fraction of width

const float MAX_KERNEL_SIZE = 32.0;

// author: http://byteblacksmith.com/improvements-to-the-canonical-one-liner-glsl-rand-for-opengl-es-2-0/
highp float rand(vec2 co, float seed) {
  const highp float a = 12.9898, b = 78.233, c = 43758.5453;
  highp float dt = dot(co + seed, vec2(a, b)), sn = mod(dt, 3.14159);
  return fract(sin(sn) * c + seed);
}

void main() {
  float minGradient = uInner * 0.3;
  float innerRadius = uInner + minGradient * 0.5;
  float countLimit = MAX_KERNEL_SIZE;

  vec2 dir = vec2(uCenter - vUv);
  float dist = length(vec2(dir.x, dir.y * uSize.y / uSize.x));
  float strength = uStrength;

  float delta = 0.0;
  float gap = 1.0;
  if (dist < innerRadius) {
    delta = innerRadius - dist;
    gap = minGradient;
  }
  if (delta > 0.0) {
    float normalCount = gap;
    delta = (normalCount - delta) / normalCount;
    countLimit *= delta;
    strength *= delta;
    if (countLimit < 1.0) {
      gl_FragColor = texture2D(uTexture, vUv);
      return;
    }
  }

  // randomize the lookup values to hide the fixed number of samples
  float offset = rand(vUv, 0.0);
  float total = 0.0;
  vec4 color = vec4(0.0);
  dir *= strength;
  for (float t = 0.0; t < MAX_KERNEL_SIZE; t++) {
    float percent = (t + offset) / MAX_KERNEL_SIZE;
    float weight = 4.0 * (percent - percent * percent);
    vec2 p = vUv + dir * percent;
    color += texture2D(uTexture, p) * weight;
    total += weight;
    if (t > countLimit) break;
  }
  gl_FragColor = color / total;
}`;

/** CRT — from src/crt/crt.frag (pixi-filters); measured on a virtual 480-line frame. */
export const CRT = HEAD + /* glsl */ `
uniform vec4 uLine;
uniform vec2 uNoise;
uniform vec3 uVignette;
uniform float uSeed;
uniform float uTime;

const float SQRT_2 = 1.414213;

vec2 dims() { return vec2(480.0 * uSize.x / uSize.y, 480.0); }

float rand(vec2 co) {
  return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
}

float vignette(vec3 co, vec2 coord) {
  float outter = SQRT_2 - uVignette[0] * SQRT_2;
  vec2 dir = vec2(0.5) - coord;
  dir.y *= dims().y / dims().x;
  float darker = clamp((outter - length(dir) * SQRT_2) / (0.00001 + uVignette[2] * SQRT_2), 0.0, 1.0);
  return darker + (1.0 - darker) * (1.0 - uVignette[1]);
}

float noise(vec2 coord) {
  vec2 pixelCoord = coord * dims();
  pixelCoord.x = floor(pixelCoord.x / uNoise[1]);
  pixelCoord.y = floor(pixelCoord.y / uNoise[1]);
  return (rand(pixelCoord * uNoise[1] * uSeed) - 0.5) * uNoise[0];
}

vec3 interlaceLines(vec3 co, vec2 coord) {
  vec3 color = co;
  float curvature = uLine[0];
  float lineWidth = uLine[1];
  float lineContrast = uLine[2];
  float verticalLine = uLine[3];
  vec2 d = dims();
  vec2 dir = vec2(coord - 0.5);
  float _c = curvature > 0. ? curvature : 1.;
  float k = curvature > 0. ? (length(dir * dir) * 0.25 * _c * _c + 0.935 * _c) : 1.;
  vec2 uv = dir * k;
  float v = verticalLine > 0.5 ? uv.x * d.x : uv.y * d.y;
  v *= min(1.0, 2.0 / lineWidth) / _c;
  float j = 1. + cos(v * 1.2 - uTime) * 0.5 * lineContrast;
  color *= j;
  float segment = verticalLine > 0.5 ? mod((dir.x + .5) * d.x, 4.) : mod((dir.y + .5) * d.y, 4.);
  color *= 0.99 + ceil(segment) * 0.015;
  return color;
}

void main(void) {
  vec4 finalColor = texture2D(uTexture, vUv);
  vec2 coord = vUv;
  if (uNoise[0] > 0.0 && uNoise[1] > 0.0) {
    float n = noise(vUv);
    finalColor += vec4(n, n, n, 0.0);
  }
  if (uVignette[0] > 0.) {
    float v = vignette(finalColor.rgb, coord);
    finalColor *= vec4(v, v, v, 1.0);
  }
  if (uLine[1] > 0.0) {
    finalColor = vec4(interlaceLines(finalColor.rgb, vUv), 1.0);
  }
  gl_FragColor = vec4(finalColor.rgb, 1.0);
}`;

/** Pixelate — from src/pixelate/pixelate.frag (pixi-filters); samples the block centre. */
export const PIXELATE = HEAD + /* glsl */ `
uniform float uBlock; // block size, fraction of width

vec2 pixelate(vec2 coord, vec2 size) {
  return floor(coord / size) * size;
}

void main(void) {
  float b = max(1.0, uBlock * uSize.x);
  vec2 coord = vUv * uSize;
  coord = pixelate(coord, vec2(b));
  gl_FragColor = texture2D(uTexture, (coord + 0.5 * b) / uSize);
}`;

/**
 * Vintage Film — from src/old-film/old-film.frag (pixi-filters, commit bbad64db, MIT): sepia overlay, vignette,
 * scratches and noise are pixi's. Adaptations: the filter area is the full frame (coord = vUv); the scratch width
 * and noise grain are given in px of a 1280 px wide picture and scaled with the render width; the seed is set per
 * 1/24 s from the clip time (glPasses), never randomly per draw. The gate weave and flicker are the CSS part.
 */
export const OLD_FILM = HEAD + /* glsl */ `
uniform float uSepia;
uniform vec2 uNoise;      // amount, grain size (px at 1280)
uniform vec3 uScratch;    // brightness, density, width (px at 1280)
uniform vec3 uVignetting; // size, alpha, blur
uniform float uSeed;

const float SQRT_2 = 1.414213;
const vec3 SEPIA_RGB = vec3(112.0 / 255.0, 66.0 / 255.0, 20.0 / 255.0);

float rand(vec2 co) {
  return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
}

vec3 Overlay(vec3 src, vec3 dst) {
  return vec3((dst.x <= 0.5) ? (2.0 * src.x * dst.x) : (1.0 - 2.0 * (1.0 - dst.x) * (1.0 - src.x)),
              (dst.y <= 0.5) ? (2.0 * src.y * dst.y) : (1.0 - 2.0 * (1.0 - dst.y) * (1.0 - src.y)),
              (dst.z <= 0.5) ? (2.0 * src.z * dst.z) : (1.0 - 2.0 * (1.0 - dst.z) * (1.0 - src.z)));
}

void main() {
  vec4 finalColor = texture2D(uTexture, vUv);
  vec3 color = finalColor.rgb;
  float px = uSize.x / 1280.0;

  if (uSepia > 0.0) {
    float gray = (color.x + color.y + color.z) / 3.0;
    vec3 grayscale = vec3(gray);
    color = Overlay(SEPIA_RGB, grayscale);
    color = grayscale + uSepia * (color - grayscale);
  }

  vec2 coord = vUv;

  float vignette = uVignetting[0];
  float vignetteAlpha = uVignetting[1];
  float vignetteBlur = uVignetting[2];
  if (vignette > 0.0) {
    float outter = SQRT_2 - vignette * SQRT_2;
    vec2 dir = vec2(vec2(0.5, 0.5) - coord);
    dir.y *= uSize.y / uSize.x;
    float darker = clamp((outter - length(dir) * SQRT_2) / (0.00001 + vignetteBlur * SQRT_2), 0.0, 1.0);
    color.rgb *= darker + (1.0 - darker) * (1.0 - vignetteAlpha);
  }

  float scratch = uScratch[0];
  float scratchDensity = uScratch[1];
  float scratchWidth = uScratch[2];
  if (scratchDensity > uSeed && scratch != 0.0) {
    float phase = uSeed * 256.0;
    float s = mod(floor(phase), 2.0);
    float dist = 1.0 / scratchDensity;
    float d = distance(coord, vec2(uSeed * dist, abs(s - uSeed * dist)));
    if (d < uSeed * 0.6 + 0.4) {
      float period = scratchDensity * 10.0;
      float xx = coord.x * period + phase;
      float aa = abs(mod(xx, 0.5) * 4.0);
      float bb = mod(floor(xx / 0.5), 2.0);
      float yy = (1.0 - bb) * aa + bb * (2.0 - aa);
      float kk = 2.0 * period;
      float dw = scratchWidth / 1280.0 * (0.75 + uSeed);
      float dh = dw * kk;
      float tine = (yy - (2.0 - dh));
      if (tine > 0.0) {
        float _sign = sign(scratch);
        tine = s * tine / period + scratch + 0.1;
        tine = clamp(tine + 1.0, 0.5 + _sign * 0.5, 1.5 + _sign * 0.5);
        color.rgb *= tine;
      }
    }
  }

  float noise = uNoise[0];
  float noiseSize = uNoise[1] * px;
  if (noise > 0.0 && noiseSize > 0.0) {
    vec2 pixelCoord = vUv * uSize;
    pixelCoord.x = floor(pixelCoord.x / noiseSize);
    pixelCoord.y = floor(pixelCoord.y / noiseSize);
    float _noise = rand(pixelCoord * noiseSize * uSeed) - 0.5;
    color += _noise * noise;
  }

  gl_FragColor = vec4(color, finalColor.a);
}`;

/**
 * Split Tone — written for this project (not from pixi-filters): shifts the chroma of the shadows towards one
 * colour and of the highlights towards another, keeping each pixel's luminance, with a balance that moves the
 * pivot between them. Pure black and white are protected a little.
 */
export const SPLIT_TONE = HEAD + /* glsl */ `
uniform vec3 uShadow;
uniform vec3 uHighlight;
uniform float uBalance; // −1 favours the shadow colour, +1 the highlight colour
uniform float uAmount;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

void main() {
  vec4 c = texture2D(uTexture, vUv);
  float l = dot(c.rgb, LUMA);
  float pivot = 0.5 - 0.3 * uBalance;
  float h = smoothstep(pivot - 0.3, pivot + 0.3, l);
  vec3 tint = mix(uShadow, uHighlight, h);
  vec3 chroma = tint - vec3(dot(tint, LUMA));
  float keep = 1.0 - 2.4 * (l - 0.5) * (l - 0.5);
  gl_FragColor = vec4(clamp(c.rgb + chroma * uAmount * keep, 0.0, 1.0), c.a);
}`;
