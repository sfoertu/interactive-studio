# Technique sources — audit of 2026-12-23

Read-only audit of shallow clones (nothing installed, built or run). Purpose: which **techniques** our own engine
(`fx.ts` pure time functions, `lib/gl/stage.ts` shared WebGL 1 stage, `exporter.ts` canvas compositor) can take, and
under what licence. None of these projects becomes a dependency.

**Rule of provenance:** the repo licence is not enough. A ported file is clean only if (1) its own header licence is
MIT / ISC, **and** (2) any upstream it says it was "ported from / based on / adapted from" is MIT / ISC too, or the
part we take is our own rewrite. Easing and spring maths are rewritten from the physics / maths, never copied.

| Repo | Commit read | Repo licence | Runtime deps (would ship) |
|---|---|---|---|
| motiondivision/ai-kit | 293de53 (2026-11-28) | **no LICENSE file**; `"license": "MIT"` only in `packages/motion-ai/package.json` and the Cursor plugin manifest | CLI + hosted MCP (`https://mcp.motion.dev`, `/plus`) |
| gl-transitions/gl-transitions | 938f483 (2026-12-23) | MIT; per-file header licence | none for the GLSL files |
| pixijs/filters | bbad64d (2026-12-06) — same commit as our existing ports | MIT | `@types/gradient-parser`; peer `pixi.js >= 8.5` |
| juliangarnier/anime | 271ec67 (2026-12-16) | MIT | none |
| motion-canvas/motion-canvas | 7b91435 (2026-07-02) | MIT | core: `chroma-js`; 2d: `mathjax-full`, `@codemirror/*`, `@lezer/*`, `code-fns`, … |
| tweenjs/tween.js | 09f2a63 (2026-11-17) | MIT | none |
| mrdoob/three.js | 6f694ad (2026-12-23), sparse: `examples/jsm/shaders`, `postprocessing`, `src/math` | MIT | none (but the shaders assume three's `ShaderMaterial`) |
| airbnb/lottie-web | bede03d (2024-11-19, last commit) | MIT | bundled 3rd-party: BezierEaser (MIT, Gaëtan Renaudeau), seedrandom (MIT, David Bau), transformation-matrix (MIT, header required), howler (MIT) |

## Per project: take / avoid

### Motion AI Kit (free Claude Code skill)
- What it is: `plugins/motion/skills/motion/SKILL.md` is a **router**. It tells the agent to read skills served live by
  the hosted MCP server; `npx motion-ai` writes that MCP config into the agent. The source of the free skills is in
  `skills/` (animate, css-spring, docs, transition-preview, performance-audit, upgrade, add-component).
- Fit for us: **do not install.** (1) It adds an external network service to every session; (2) `upgrade/SKILL.md`
  step 4 says "swap `framer-motion` imports to `motion/react` and uninstall `framer-motion`" — against CLAUDE.md;
  (3) the performance audit, transition editor and example source are Motion+ (paid); (4) it targets DOM / React UI
  motion, not frame-exact video rendering; (5) the skill texts carry no licence file of their own — paraphrase only.
- Worth keeping (already reflected in SKILL.md, in our words): animate transform / opacity / clip-path / filter;
  no allocation, no `Object.entries`, `for` loops inside per-frame code; UI motion 150–300 ms (≤ 500 ms for large
  surfaces); every animation shows a state change, relationship or feedback; no overshoot in serious contexts;
  springs can be sampled into CSS `linear()` (UI only — not for exported layers).

### gl-transitions
- Spec v1 is exactly what our stage needs: `vec4 transition(vec2 uv)` with `getFromColor`, `getToColor`, `progress`,
  `ratio`; GLSL ES 1.00 (WebGL 1, our stage); no `gl_FragCoord` / resolution → size-independent; straight RGBA;
  continuity rule (no early return on progress); `p = 0` → only *from*, `p = 1` → only *to*.
- 501 files: 499 `License: MIT`, `InvertedPageCurl` BSD-3-Clause (Hewlett-Packard), `StereoViewer` BSD-2-Clause →
  **excluded** (need an owner decision).
- MIT header but upstream unclear → **avoid unless the upstream is verified**: `BurnThrough`, `PerlinDissolve`
  (noise "based on Morgan McGuire", shadertoy.com/view/4dS3Wd — Shadertoy's default licence is not MIT),
  `TangentMotionBlur` (ported from a blog page), `GlitchMemories` ("based on work from natewave"),
  `LuminanceMelt` (simplex "copied and pasted"), `DisplacementMap` (Codrops article), `HsvFade`, `CrossZoom` and
  `DefocusBlur` (gists — likely fine, verify first).
- Preferred: files written by the collection's maintainer (`Author: gre`) with no upstream: `WhipPan`,
  `LightStreaks`, `LensFlare`, `SpeedLines`, `ParallaxPush`, `ImpactFrames`, `FlashFade`. Also `FilmBurn`
  (Anastasia Dunbar), `GlitchDisplace` (Matt DesLauriers), `Overexposure` (Ben Zhang), `DirectionalWarp` (pschroen).
- v2 renamed transitions; our notices pin `ae34704`. New ports pin the commit actually read (938f483 here).
- Architectural note: our timeline transitions are CSS on two `<video>` slots today. A gl-transition needs **both
  frames in one shader** → a two-texture "transition pass" in `stage.ts` (see SKILL.md §5). Same GLSL in monitor and
  exporter = best parity we can get.

### pixijs/filters
- Our five shader effects already come from here (same commit). All filter sources are MIT (Mathew Groves, Chad
  Engler); some credit original authors in the TS file (`@author Vico`, Julien Clerel, Viktor Persson) — keep those
  names in notices.
- Good next techniques: **old-film** (sepia, scratches, vignette, noise — no upstream), **kawase-blur** (fast blur;
  method from an Intel article → fine as technique, write the passes ourselves or port with notice), **advanced-bloom**
  (already), **rgb-split**, **glitch** (slice displacement), **color-map** (LUT grading — needs a LUT texture: generate
  procedurally), **tilt-shift** (MIT, from glfx.js by Evan Wallace, MIT — credit both), **adjustment**, **godray**
  (Alain Galvan codepen — verify; its `perlin.frag` is the Ashima / Gustavson webgl-noise without its MIT header →
  write our own noise or carry that header), **bulge-pinch / twist** (lens accents).
- Avoid: `simplex-noise` (noise "from" shadertoy.com/view/4sc3z2). Their `MotionBlurFilter` is velocity-per-object;
  our whip-pan blur is a different, full-frame technique.

### anime.js
- Techniques: text **split** (chars / words / lines) and **scramble** (seedable), **stagger** grids and from-centre
  orders, **irregular** easing (seeded steps → deterministic), cubic-bezier and steps easings, timeline offsets.
- Licence chain: `easings/eases/parser.js` — "adapted and simplified from robertpenner.com/easing, (c) 2001 Robert
  Penner" (Penner's equations are BSD-3-Clause); `easings/spring/index.js` — "adapted from webkit.org/demos/spring/
  spring.js" (Apple, BSD-style). → **Do not copy these files.** Write easing / spring maths ourselves.
- Its engine is clock-driven (rAF); never use it for exported layers.

### motion-canvas
- Best idea to borrow: **everything is a function of the scene's time** (generators + signals), rendered to canvas
  frame by frame for export — the same model as ours. Also: `tween(duration, value => ...)`, `map` / `remap`
  helpers, transitions between scenes, typed signals.
- Licence chain: `tweening/timingFunctions.ts` says "All easing implementations taken from https://easings.net/" —
  the easings.net repository (ai/easings.net) is **GPL-3.0** → **do not copy**. `spring.ts` integrates numerically
  per step (not seekable in O(1)) — use a closed-form spring instead.
- Runtime deps (chroma-js, mathjax, codemirror) — nothing we want.

### tween.js
- Easing groups In / Out / InOut, interpolation (linear, Bézier, Catmull-Rom) for paths, chaining, yoyo / repeat.
- README: "incorporating optimised Robert Penner's equations" → same BSD-3 chain as above → **do not copy**
  `Easing.ts`; Catmull-Rom / Bézier interpolation are textbook maths — write our own.

### three.js (examples/jsm/shaders — technique only, never import three)
- Clean (no external credit, MIT three.js authors): `FilmShader` (grain + grayscale), `HalftoneShader`,
  `LuminosityHighPassShader` (bloom bright-pass), `ColorCorrectionShader`, `MirrorShader`, `SepiaShader`,
  `HueSaturationShader`, `BrightnessContrastShader`, `ColorifyShader`, `Horizontal/VerticalTiltShiftShader`.
- Avoid / verify: `FXAAShader` (NVIDIA algorithm), `BleachBypassShader` ("based on Nvidia Shader library"),
  `BokehShader` (Martins Upitis blog), `DigitalGlitch` (staffantan unityglitch), `VignetteShader` (dataarts
  3-dreams-of-black — licence not verified), `RGBShiftShader` (archived blog), `KaleidoShader` (pixelshaders.com).
- Avoid by design: `AfterimageShader` / feedback trails — they read the **previous output frame**, so a seek or
  export frame depends on history and breaks scrub = play = export.
- `src/math` (Color, easing-free utilities, Matrix3) — textbook; no need to port.

### lottie-web
- Techniques: keyframes with per-segment cubic-Bézier in/out tangents and **hold** keys; **BezierEaser** (Newton-
  Raphson + binary subdivision solver, MIT — fine to port with notice, or write our own); layer parenting; trim paths
  (stroke-dashoffset); track mattes (alpha / luma masks); time remapping; seeded randomness.
- Do not ship the player (~250 KB+, `eval` for After Effects expressions, last commit Nov 2024). Lottie JSON import
  would be a product decision.
