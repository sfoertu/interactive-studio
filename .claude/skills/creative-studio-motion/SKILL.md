---
name: creative-studio-motion
description:
  "Use when designing, adding, changing or reviewing motion in Interactive Studio / Creative Studio: animated
  effects (src/lib/fx.ts FX_LIBRARY, fxFrame, glPasses, src/lib/gl/), cinematic camera moves (push-in, pan, shake,
  whip, crash zoom, Ken Burns), kinetic typography on overlays or choice buttons, timeline transitions
  (transitionStyle in src/lib/sequence.ts), easing / keyframes / parallax, reusable effect and style-pack presets,
  Canvas / WebGL performance, or anything that must look the same in Editor Play, scrubbing, Preview and the MP4
  export (src/lib/export/exporter.ts)."
---

# Creative Studio motion

How to build motion in this editor so that it looks expensive, is original, is easy to apply, costs nothing to run,
and renders the **same frame** in the monitor, in Preview and in the exported MP4.

CLAUDE.md wins over this skill (§3 licences, §4 design system, §5.4 effects, §6 export). Product Master Plan V3.0
(`docs/AI_Creative_Studio_Product_Master_Plan_V3.0.docx`, §7–§10) and `docs/Faz1_UX_Arayuz_Plani.md` (§8.1, §9)
set the scope. Related skills: `choice-frame-style` (frames / stamps), `motion` (framer-motion API reference only).

## 0. Ask the owner first

Stop and ask before any of these. Say what it is, why, its licence and its cost:

- a new npm package (runtime **or** dev), a CDN script, a web font not already in `index.html`, a WASM blob;
- a paid API, a cloud render, an upload of user media, any AI call;
- a persist schema bump (v10 → v11), a new required field, or a change to the render engine's structure;
- a GLSL / easing / algorithm port from another project (must be MIT / ISC; add a row to `THIRD_PARTY_NOTICES.md`
  and a `/*!` header).

Never: add the `motion` package or rewrite imports to `motion/react` (use `framer-motion`); use GSAP, Lottie, three.js,
pixi.js, anime.js, tween.js, motion-canvas or similar at runtime; install Motion AI Kit (`npx motion-ai`) or its
hosted MCP; copy another editor's presets, names, art or look (CapCut, Premiere, After Effects packs, etc.).
Write the maths yourself — every curve in §3 is a one-liner.

**Porting a technique** (shader, algorithm) is allowed only from a file whose own header licence is MIT / ISC **and**
whose stated upstream ("ported from", "based on", Shadertoy, gist, blog) is MIT / ISC too. Pin the commit, keep the
author in `THIRD_PARTY_NOTICES.md` and a `/*!` header. The audited sources, file by file, with what to take and what
to avoid, are in [references/technique-sources.md](references/technique-sources.md) — read it before porting.
Known traps: easing code in tween.js / anime.js derives from Penner (BSD-3-Clause), motion-canvas easings from
easings.net (GPL-3.0), anime.js spring from WebKit (BSD) — never copy those files.

## 1. Where motion lives (read before changing)

| Layer | File | Drawn by | In export? |
|---|---|---|---|
| Effect definitions + CSS-side maths | `src/lib/fx.ts` — `FX_LIBRARY`, `FX_KINDS`, `GL_FX_KINDS`, `fxFrame()`, `glPasses()` | — | yes |
| CSS / SVG rendering of `FxFrame` | `src/components/editor/FxLayers.tsx` (`fxPicture`, `FxDefs`, `FxOverlay`) | DOM | mirrored |
| Shader effects | `src/lib/gl/shaders.ts`, `src/lib/gl/stage.ts` (one shared WebGL context, lazy chunk) → `editor/GlCanvas.tsx` | WebGL → 2D canvas | yes (capped to 1280 px wide) |
| Playback engine | `editor/SequenceVideo.tsx` (two alternating `<video>` slots, rAF) | DOM | — |
| Timeline maths, transitions, fades | `src/lib/sequence.ts` — `buildLayout`, `computeFrame`, `transitionStyle`, `wipeMask` / `wipeAt`, `fadeGain`, `effectsFilter` | — | yes |
| Overlays (title / subtitle / logo) | `editor/OverlayLayer.tsx`; `exporter.drawOverlays` | DOM / canvas | yes — **static today** |
| Export | `src/lib/export/exporter.ts` — 30 fps, seeks each item, re-draws every layer on canvas (blur as separable taps, glitch as channel shifts, wipe as gradient) | canvas | — |
| Choice buttons + text animations | `components/ChoiceButtons.tsx`, `choiceFlagships.tsx`, `lib/choiceDesign.ts` (`TEXT_ANIMATIONS`) | framer-motion | **no** (Preview only) |
| Branching Preview | `components/preview/` (`BranchingPreview`) — scene by scene, no overlays | DOM | no |
| Library cards / hover preview | `components/EffectsLibrary.tsx`; `SequenceVideo` `previewFx` loop | DOM | — |
| Inspector panel | `components/inspector/FxPanel.tsx` — built from `FxDef.params` | — | — |

Data: `ClipEffect { id, kind, start, duration, intensity 0–1, params }` lives on a **timeline copy** (`item.fx[]`),
in timeline seconds from the copy's start. `normalizeTransitions` clamps it; split hands it to its part. Transitions
are `item.transition { fromItemId, duration, kind, direction?, softness?, quickness? }` on the incoming copy.

## 2. The one law: motion is a pure function of time

Everything that can reach the MP4 is computed as `look = f(params, u)` where `u` is clip / sequence time — never
from `Date.now()`, `performance.now()`, frame counts, `Math.random()`, CSS animations, CSS transitions or
framer-motion's internal clock. That is why Play, scrubbing, plain Preview and the exporter (which seeks frame by
frame at 30 fps) agree. Concretely:

- Randomness: use `rand(n)` in `fx.ts` (deterministic hash) on a stepped time, e.g. `rand(Math.floor(local * 24))`.
- Noise textures: generated once (`grainTileUrl()`), moved by deterministic offsets.
- No frame feedback: never read the previous output frame (afterimage trails, accumulation, temporal blur). A seek
  or an export frame would depend on history. Fake trails by sampling the source along the motion path instead.
- Envelopes: every effect ramps in and out (`edge = min(0.12, duration / 4)`) so nothing pops; keep that.
- `intensity 0` must give the untouched picture; `intensity 1` is the designed maximum, not "broken".
- Sizes are resolution-independent: % of the frame or a fraction of `width` (`fxFrame(..., width)`), uniforms as
  fractions of the width. A 360 px monitor and a 1920 px export must look the same.
- framer-motion is fine for **UI** and **choice buttons** (never exported). It is **not** allowed for anything the
  exporter draws (overlays, picture effects, transitions): the exporter cannot seek a framer-motion animation.

## 3. Craft toolkit

### Easing (write locally, `p` in 0–1)

| Name | Formula | Use |
|---|---|---|
| linear | `p` | channel offsets, scanline roll only |
| easeInOut (quad) | in `fx.ts` | camera push / pan, the default |
| smoothstep | in `sequence.ts` | fades, masks |
| outCubic | `1 - (1-p)**3` | entrances, things that arrive |
| inCubic | `p**3` | exits, things that leave |
| outExpo | `p === 1 ? 1 : 1 - 2 ** (-10 * p)` | snappy titles, crash zoom settle |
| outBack(s=1.4) | `1 + (s+1)*(p-1)**3 + s*(p-1)**2` | pop / overshoot (keep s ≤ 1.7) |
| spring (closed form) | `1 - Math.exp(-z*w*t) * Math.cos(w*Math.sqrt(1-z*z)*t)`, z 0.5–0.8 | bounce that is still seekable |
| bell | `Math.sin(Math.PI * p)` | in-and-back effects (blur, pixelate) |

All curves live in `src/lib/ease.ts` (Stage 2): `progress`, `mix`, `edgeEnvelope`, `smoothstep`, `bell`, `steps`, the in / out / inOut families, `outBack` / `inBack` (parameter = visible overshoot), `cubicBezier`, `spring` and `easingByName` (unknown name → linear). Import from there; never re-declare a curve in another file. Every easing clamps its input and returns exactly 0 at 0 and 1 at 1; `ease.test.ts` checks that for each one — add a new curve to its `ALL` list.

- **Cubic-Bézier** (`cubic-bezier(x1, y1, x2, y2)`, what designers hand over): solve x(s) = p with a few
  Newton-Raphson steps, fall back to bisection when the slope is ~0, then return y(s). Pure and seekable.
- **Spring:** use the closed-form damped oscillator (underdamped, critically damped and overdamped cases) evaluated
  at `t` — never a step-by-step simulation, which cannot be seeked in O(1) and drifts between 60 fps play and
  30 fps export. Expose it as `bounce` (0–1) + perceived `duration`, normalised so it ends at 1.
- **Seeded steps** ("irregular" progress, typewriter jitter, flicker): `rand(n)` on a stepped time, so a seek lands
  on the same value.

### Timing (30 fps export → one frame = 33.3 ms)

- Micro (hover, press): 120–200 ms. Titles in: 350–700 ms. Camera moves: 1–4 s. Impacts (flash, shake, crash zoom):
  150–500 ms. Transitions: 0.3–1.2 s.
- An impact reads as one hit when the peak lands on a whole frame and lasts ≥ 2 frames. Anything under 2 frames
  disappears in the MP4.
- Stagger lists 40–90 ms; total entrance of a group ≤ 900 ms.
- Exits are ~70 % of the entrance length and use in-curves.

### Cinematic camera moves (on the picture `transform` in `fxFrame`)

The video is one layer, so a "camera" is scale + translate + rotate about the centre. Always scale up enough to
hide the edges: `scale ≥ 1 + 2 * |maxTranslate%| / 100` (shake already does this).

| Move | Recipe | Feel |
|---|---|---|
| Push-in / Pull-out | scale 1 → 1.06–1.15 (out: reverse), easeInOut over 2–4 s | calm, luxury, documentary |
| Ken Burns | scale 1.04 → 1.12 + translate 0 → ±3 % on one axis, easeInOut | photos, memories |
| Pan / Tilt | translate X or Y ±4–8 % at scale 1.1, easeInOut | reveal, landscape |
| Crash zoom | scale 1 → 1.35 in 150–250 ms outExpo, hold, optional `zoomBlur` bell | comedy, sport, hook |
| Whip pan | existing `motionBlur` (bell blur + swing) at a cut; pair two copies across the cut | energetic transition |
| Handheld | sum of 2–3 sines with non-integer ratios (see `shake`), 0.3–1.2 Hz, amplitude ≤ 1 % | documentary realism |
| Impact shake | `shake` 12–20 Hz, 0.3–0.5 s, with `flash` count 1 on the first frame | hits, drops |
| Dolly-zoom feel | scale up 1 → 1.12 while a centred overlay scales down 1 → 0.9 | tension (needs overlay motion, §4) |

### Keyframes (future — Plan V3.0 Faz 4; design so it fits)

Not in the data model today. When it is approved, model it as `keys: { t, value, ease }[]` sorted by `t`, sampled by
one pure `sampleKeys(keys, u)` used by both the monitor and the exporter; ease belongs to the segment that starts at
the key. It is an optional field of v10 data (missing = today's behaviour) unless the owner approves v11. Until then,
express motion as an effect with params, not ad-hoc per-frame state.

### Parallax

True depth parallax needs several picture layers; the editor has one video layer plus overlays. Today the honest
parallax is **video vs. overlay**: move the picture slowly (push-in / pan) and an overlay 1.5–2.5× faster or in the
opposite direction. Logo stamps and lower thirds gain depth from a 2–4 px drop shadow that moves less than the text.
Do not fake depth with heavy blurs or perspective warps on the video.

## 4. Kinetic typography

- **Choice buttons** (Preview only): extend `TEXT_ANIMATIONS` / `ChoiceTextAnimation`; wrap words or characters of
  `RichRun[]`, never restyle them; words never break across lines; honour reduced motion via
  `useReducedMotionLive()` in `ChoiceButtons.tsx`; loops never run in thumbnails. Follow the existing Slam / Tracking /
  Glitch / Wave / Neon Flicker pattern.
- **Overlay titles** (exported): currently static. Animating them (Plan Faz 2A: "12 text animations moved to
  overlays") requires one pure `overlayFrame(overlay, t) → { opacity, transform, clip, perWord[] }` used by **both**
  `OverlayLayer.tsx` and `exporter.drawOverlays`, plus a T-8 parity test (§7). Port a choice animation by rewriting its
  framer-motion timeline as that function — do not mount framer-motion in the overlay layer.
- Quality bar: 1–2 type families per project; one emphasis device per title (colour word, marker band, or scale —
  not all three); readable for ≥ 1.5 s after the animation settles; safe area 5 % (16:9) / 8 % top and 15 % bottom
  (9:16, social UI); sizes in % of the shorter side; outline or shadow only when contrast demands it.
- Signature moves to build originally: mask reveal (clip-path rising from a baseline), word-by-word slam with recoil,
  tracking collapse, marker band paint-in behind one word, lower third with a 2-step line-then-text reveal, number
  counter for prices (deterministic, rounded per frame).

## 5. Transitions

Add a timeline transition in one pass (all or nothing):

1. `TransitionKind` + `TRANSITION_LABELS` in `src/store/project.ts`.
2. `transitionStyle(kind, p, role, settings)` in `src/lib/sequence.ts` — opacity / transform / mask for `'out'` and
   `'in'`; `p = 0` must be the pure outgoing frame, `p = 1` the pure incoming frame.
3. The canvas reproduction in `exporter.ts` (masks are gradients there; check `wipeGradient`).
4. Inspector controls (reuse `direction`, `softness`, `quickness` before inventing new settings).
5. Audio stays an inverse mix; max two clips overlap — `normalizeTransitions` handles clamping.
6. Tests in `src/lib/sequence.test.ts` (endpoints, monotonic progress, default settings) + a smoke check.

Choice transitions (`cut` / `crossfade` in `BranchingPreview`) are separate, Preview-only, and part of persist v6.

### Shader transitions (gl-transitions spec v1) — needs owner approval first

Today every timeline transition is CSS on two `<video>` slots. A shader transition (whip pan with real blur, light
streaks, lens flare) needs **both frames in one shader**. The planned shape, to be approved as a render-engine
extension before any code:

- `stage.ts` gains `renderTransition(from, to, kind, progress, uniforms, out)`: two source textures, one fragment
  shader that wraps the spec — `getFromColor` / `getToColor` / `progress` / `ratio` + the ported
  `vec4 transition(vec2 uv)` — on the same shared context; then the existing effect passes may still run after it.
- Monitor: while a shader transition is active, `SequenceVideo` draws both slots through one `GlCanvas` instead of
  styling two layers; outside the overlap nothing changes.
- Exporter: `drawSlot` for the overlap calls the same `renderTransition` with both seeked `<video>` elements (same
  1280 px cap rule) — the same GLSL on both sides is the parity guarantee.
- Fallback without WebGL: the kind's CSS cousin (whip → slide, streaks → crossfade), the same in monitor and export.
- Spec rules to keep: `p = 0` only *from*, `p = 1` only *to*, no early return on progress, no `gl_FragCoord`,
  straight alpha, ≤ 24 texture samples per pixel at 1080p.

## 6. Presets and style packs

- **An effect preset is data**, not code: `FxDef` (label, hint, default duration, `params` with min / max / step /
  default / format, `gl?`). The Inspector and library card build themselves from it. Default values must already
  look finished — users mostly never open Advanced.
- Effect card standard (Plan §7): looping real preview on hover / focus, name, type, Free / Pro flag, one-click apply
  to the selected copy (else the copy under the playhead) at the playhead; hover previews without editing.
- Planned metadata for effect packs (Faz 1 plan §8.1): version, parameter schema, layer type, in / out length,
  render backend (css / gl), dependencies, licence. Add fields as optional; no persist bump without approval.
- **Style packs** (Luxury, Vintage, Cyberpunk, Documentary, Romantic, Dynamic) compose existing pieces — colour
  (`Effects` brightness / contrast / saturation), `fx[]`, transition kind + settings, overlay type, choice design —
  never copies of effect code. Apply to clip / selected scenes / project, pick parts (e.g. only colour and title),
  preview before applying, one undo step (`beginGesture()` / `endGesture()` in `store/history.ts`), and never
  silently overwrite a value the user changed by hand.
- Catalogue discipline: target ~30 (12 text, 6 motion, 6 transitions, 6 looks). Do not grow it until each item
  passes preview ↔ export parity. Fewer, stronger, original. The first ten, their order, sources and acceptance
  tests are in `docs/Motion_Ilk_10_Animasyon_Plani.md`.

Starting recipes (original; tune by eye on real footage):

| Pack | Colour | Motion | Transition | Type |
|---|---|---|---|---|
| Luxury | contrast 1.12, saturation 0.85, brightness 0.95 | push-in 1 → 1.06 over 3 s | crossfade 0.8 s / dip 1 s | serif (Playfair), wide tracking, slow fade-up |
| Vintage | brightness 1.03, contrast 0.95, saturation 0.7 | handheld ≤ 0.6 %, grain 0.5 | dip 0.6 s | Bebas or Plex Mono, tracking collapse |
| Cyberpunk | contrast 1.25, saturation 1.3 | glitch bursts 0.3 s, bloom on highlights | wipe, softness 0.2 | Syne / Mono, glitch-in |
| Documentary | neutral, contrast 1.05 | slow pan 4 % / Ken Burns | crossfade 0.5 s | Inter lower third, line-then-text |
| Romantic | brightness 1.05, contrast 0.92, saturation 0.9 | Ken Burns 1.04 → 1.10, bloom 0.4 | crossfade 1.2 s | Playfair, mask reveal |
| Dynamic | contrast 1.18, saturation 1.15 | crash zoom + impact shake on beats | slide / zoom, quickness 0.9 | Bebas slam, short holds |

## 7. Preview ↔ export parity (the quality gate)

For every new or changed effect, transition or overlay motion:

- [ ] The look comes from a pure function of time shared by monitor and exporter (no second implementation of the
      maths; the exporter may only differ in *how* it draws: canvas taps instead of SVG, gradients instead of CSS masks).
- [ ] Monitor drawing in `FxLayers` / `SequenceVideo` / `OverlayLayer` and canvas drawing in `exporter.ts` were both
      updated in the same change.
- [ ] GL effects look right at the export cap (source scaled to ≤ 1280 px wide before shader passes) and at a 360 px
      monitor.
- [ ] 16:9 and 9:16 both checked; nothing important leaves the frame or the safe area.
- [ ] Unit test in `src/lib/fx.test.ts` (or `sequence.test.ts`): pure (same `u` → same result), untouched outside its
      range, intensity 0 = original, visibly changes mid-way, envelope has no jump at start / end.
- [ ] T-8 reference frames (Faz 0 / Faz 1 plan §9): 5 fixed times, frame computed by the monitor vs. frame decoded
      from the exported MP4, PSNR above the agreed threshold. Until T-8 is automated, compare screenshots by hand at
      the same times and say so.

## 8. Performance and running cost

- All rendering is local (browser): no server, no GPU rental, no per-user cost. Keep it that way.
- One WebGL context (`getStage()`), loaded on first shader use; never create a context per component. Cache programs
  and uniform locations (the stage does); no allocations inside the per-frame path (no new arrays / objects per frame
  in hot loops where avoidable, no string building beyond the transform).
- Prefer compositor-only properties (transform, opacity) in the DOM; SVG blur and canvas filters are expensive — keep
  radii proportional and bounded.
- rAF only while playing, scrubbing or hovering a card; stop loops for cards off screen and in thumbnails; follow
  `prefers-reduced-motion` live.
- Exporter: `VideoFrame.close()` every frame, `AudioData.close()`, no growing caches; a new effect must not add
  seeks. Check 30 s and 2 min exports stay within M-2 / M-3 budgets when those are measured.
- Assets: generate procedurally (noise, gradients, SVG) instead of shipping images or video; any image asset must be
  original, small (WebP) and recorded with its source.

## 9. Compatibility traps

- `FX_LIBRARY[e.kind]` is read without a guard (Timeline, Inspector, FxPanel, fx.ts). A new `FxKind` saved in a v10
  project will crash an **older build** that opens it. Before shipping a new kind, raise this with the owner (options:
  filter unknown kinds on load, or treat it as a schema decision).
- Don't change the meaning of an existing param or its default — old projects would change look silently. Add a new
  param with a default that reproduces the old look.
- Undo: a drag, slider movement or text edit is one step (`beginGesture` / `endGesture`).
- UI copy is English and follows CLAUDE.md §2; layout and colours follow §4 (no neon gradients in the editor chrome —
  neon belongs only inside a user's video look).

## 10. Before saying "done"

Run (PowerShell, from `C:\Projects\interactive-studio`, capital `C:`):
`npm run typecheck`, `npm test`, `npm run build`, `npm run licenses`; with `npm run dev` running,
`npm run test:smoke`. Report what ran, what passed, and any parity check that was manual. Do not commit, push or
deploy without the owner's go-ahead.
