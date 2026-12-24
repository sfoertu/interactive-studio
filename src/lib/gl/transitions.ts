/*! Transitions adapted from gl-transitions (https://github.com/gl-transitions/gl-transitions):
 * WhipPan.glsl and LightStreaks.glsl by gre — MIT License,
 * Copyright (c) 2017-present gl-transitions contributors. See THIRD_PARTY_NOTICES.md. */
/*
 * Two-texture fragment shaders for the shader transitions (K-5), drawn by Stage.renderTransition.
 *
 * Source: gl-transitions, commit 938f483816ad85bfb93d5ea20201e9be211f3d07, transitions/WhipPan.glsl and
 * transitions/LightStreaks.glsl (header "Author: gre, License: MIT"; no other credited upstream).
 * The transition code is kept as written (some explanatory comments shortened). Adaptations: the gl-transitions harness (getFromColor /
 * getToColor / progress / ratio) is supplied by HEAD below for WebGL 1; LightStreaks' `uniform bool vertical`
 * is a float (> 0.5 = vertical) because the stage sets uniforms as floats. Uniform values come from
 * src/lib/transitionsGl.ts (glTransitionUniforms), a pure function of the transition progress.
 */

const HEAD = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform float progress;
uniform float ratio;
vec4 getFromColor(vec2 uv) { return texture2D(uFrom, uv); }
vec4 getToColor(vec2 uv) { return texture2D(uTo, uv); }
`;

const MAIN = /* glsl */ `
void main() { gl_FragColor = transition(vUv); }`;

export const WHIP_PAN = HEAD + /* glsl */ `
// Author: gre
// License: MIT
// Description: A fast camera pan that streaks both images with motion blur, the incoming one arriving from the opposite side

uniform vec2 direction; // = vec2(-1.0, 0.0)
uniform float blur; // = 0.4

const int SAMPLES = 24;

vec4 strip(vec2 q, vec2 d) {
  vec2 qt = q + d;
  if (dot(q - 0.5, -d) < 0.5 * dot(d, d)) {
    return getFromColor(clamp(q, 0.0, 1.0));
  }
  return getToColor(clamp(qt, 0.0, 1.0));
}

float rand(vec2 co) {
  return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
}

vec4 transition(vec2 uv) {
  vec2 d = sign(direction);
  float p = progress;
  float h = 1.0 - abs(2.0 * p - 1.0);
  float e = 0.5 * h * (0.1 + 0.9 * h * h);
  float pos = p < 0.5 ? e : 1.0 - e;
  float len = blur * h * (0.1 + 2.7 * h * h) / 2.8;

  vec2 q = uv - d * pos;
  float jitter = rand(uv);
  vec3 color = vec3(0.0);
  float alpha = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    float t = (float(i) + jitter) / float(SAMPLES) - 0.5;
    vec4 c = strip(q + d * t * len, d);
    color += c.rgb * c.a;
    alpha += c.a;
  }
  return vec4(color / max(alpha, 1e-5), alpha / float(SAMPLES));
}
` + MAIN;

export const LIGHT_STREAKS = HEAD + /* glsl */ `
// Author: gre
// License: MIT
// Description: The highlights of the outgoing image flare into long horizontal (or vertical) lens streaks while it smears with motion blur; at the peak the incoming image takes over and its streaks shrink back into its highlights as it sharpens

uniform float reach; // = 0.6
uniform float threshold; // = 0.7
uniform float intensity; // = 1.5
uniform vec3 tint; // = vec3(0.45, 0.7, 1.0)
uniform float blur; // = 0.1
uniform float vertical; // = 0.0 (bool in the original)

const int BLUR_TAPS = 6;
const int STREAK_TAPS = 11;

float hash12(vec2 v) {
  vec3 v3 = fract(vec3(v.xyx) * 0.1031);
  v3 += dot(v3, v3.yzx + 33.33);
  return fract((v3.x + v3.y) * v3.z);
}

vec2 mirror(vec2 v) {
  return 1.0 - abs(1.0 - mod(v, 2.0));
}

vec4 frame(vec2 st, float m) {
  if (m <= 0.0) return getFromColor(st);
  if (m >= 1.0) return getToColor(st);
  return mix(getFromColor(st), getToColor(st), m);
}

vec3 glow(vec4 c, float knee) {
  float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  return c.rgb * c.a * smoothstep(knee, knee + 0.2, lum);
}

vec4 light(vec2 st, float m, bool incoming) {
  if (m <= 0.0) return getFromColor(st);
  if (m >= 1.0) return getToColor(st);
  return incoming ? getToColor(st) : getFromColor(st);
}

float lightWeight(float m, bool incoming) {
  if (m <= 0.0 || m >= 1.0) return 1.0;
  return incoming ? 2.0 * m : 2.0 * (1.0 - m);
}

vec4 transition(vec2 uv) {
  float p = progress;
  float amount = p < 0.5 ? smoothstep(0.0, 0.5, p) : pow(2.0 - 2.0 * p, 3.0);
  float peak = amount * amount * amount;
  float m = smoothstep(0.44, 0.56, p);
  vec2 axis = vertical > 0.5 ? vec2(0.0, 1.0) : vec2(1.0, 0.0);
  float jitter = hash12(floor(uv * vec2(ratio, 1.0) * 997.0)) - 0.5;

  float smear = blur * amount;
  vec3 base = vec3(0.0);
  float alpha = 0.0;
  float total = 0.0;
  for (int i = 0; i < BLUR_TAPS; i++) {
    float t = (float(i) + 0.5 + jitter) / float(BLUR_TAPS) - 0.5;
    float w = 1.0 - abs(t);
    total += w;
    bool incoming = mod(float(i), 2.0) > 0.5;
    w *= lightWeight(m, incoming);
    vec4 c = light(mirror(uv + axis * t * smear), m, incoming);
    base += w * c.rgb * c.a;
    alpha += w * c.a;
  }
  base /= total;
  alpha /= total;

  float falloff = 0.25 * reach * amount;
  float knee = mix(threshold, 0.8 * threshold, peak);
  vec3 streak = glow(frame(uv, m), knee);
  float weights = 1.0;
  for (int k = 1; k <= STREAK_TAPS; k++) {
    float d = exp(0.14 * (float(k) + 0.8 * jitter)) - 1.0;
    float span = 0.14 * (d + 1.0);
    vec3 hue = mix(vec3(1.0), tint, smoothstep(0.0, 0.8, d));
    hue *= exp(-d * vec3(0.6, 0.2, -0.15));
    float w = exp(-d) * span * 4.0;
    bool incoming = mod(float(k), 2.0) > 0.5;
    vec4 ahead = light(mirror(uv + axis * d * falloff), m, incoming);
    vec4 behind = light(mirror(uv - axis * d * falloff), m, !incoming);
    streak += w * hue * (glow(ahead, knee) * lightWeight(m, incoming) + glow(behind, knee) * lightWeight(m, !incoming));
    weights += 2.0 * w;
  }
  streak *= intensity * amount * (0.6 + 2.4 * peak) * 2.0 / weights;
  streak = 0.85 * (1.0 - exp(-streak));

  base = min(base * (1.0 + 0.2 * peak), vec3(alpha));
  vec3 color = base + streak - base * streak;
  float a = alpha + max(streak.r, max(streak.g, streak.b)) * (1.0 - alpha);
  return vec4(clamp(color / max(a, 1e-5), 0.0, 1.0), a);
}
` + MAIN;
