# Interactive Studio — Master SOP

A browser-based, client-side desktop video editor for short video clips (`.mp4` / `.webm`) that produces
**branching interactive stories**. the Editor's **Link to** control edits branching during post-production; **Preview** opens the
full-screen interactive viewer overlay.

## Commands

- `npm run dev` — start the Vite dev server
- `npm run build` — type-check (`tsc`) and produce a production bundle; must finish with zero errors
- `npm run typecheck` — type-check only (also type-checks the `*.test.ts` files)
- `npm test` — Vitest unit tests in Node (`src/**/*.test.ts`: timeline maths, store rules, persist migrations with
  legacy fixtures in `src/test/legacyProjects.ts`, `fxFrame`, undo / redo, interactive routing). Any new persist
  version needs a new fixture and migration test. On Windows run it from `C:\…` (PowerShell); a lower-case `c:` working
  directory (Git Bash `/c/…`) makes Vitest load twice and fail with “failed to find the current suite”.
- `npm run test:smoke [-- <url>]` — dependency-free browser smoke test (`scripts/smoke.mjs`, headless Edge / Chrome over
  the DevTools protocol, throwaway profile) against a running `npm run dev`: empty state, import, Editor Link to (no self-link, no duplicate), multi-link list numbered 1–4 and renumbered after a removal with the Link to menu and the Inspector showing the same numbers, Link Settings popover, edge-grip trim of an unselected clip under a crossfade, Trim Mode (no one-click cut, bracket drag, Cancel, Apply), Choice
  Design Studio, branching Preview, 1080p export, reload recovery, legacy import, Projects dialog, duplicate / rename /
  open, recovery restore, project file, newer-version refusal, second tab read-only, clean console
- `npm run licenses` — fails if the shipped dependency tree has anything but MIT / ISC or an approved exception with its notice

## 1. Reference images rule

The UI mockups (full-screen Editor, Story Flow, Preview, 01 Empty State, 02 Timeline & Trim, 03 Connection Editing)
are **UI design references only**.

- Do NOT import, bundle, or hardcode their sample text, durations, or film frames. Derive all UI content
  dynamically from live project state.
- If mockups disagree, follow the **full-screen Editor** layout. The timeline stays strictly inside the
  **center workspace** (never under the left panel).

## 2. Language & product rules

All UI labels, buttons, tooltips, empty states and placeholders are in clean, natural **English**.
Translations from the mockups: Medya → Media, Editör → Editor, Story Akışı → Story Flow, Önizle → Preview,
Dışa Aktar → Export, Denetleyici → Inspector, Klipleri içe aktar → Import Clips, Başlangıç → Start,
İnteraktif Seçenekler → Interactive Choices, Seçenek ekle → Link to (Editor), Giriş / Çıkış → In / Out,
Ses Düzeyi → Volume, Renk Filtresi → Color Filter, Sahne Geçişi → Transition,
Başlamak için bir klip ekle → Add a clip to get started, Düzenlemek için bir klip seç → Select a clip to edit.

## 3. Tech stack (strictly MIT / ISC licensed — zero GPL/AGPL packages)

- UI & build: React 19, Vite, TypeScript, Tailwind CSS v4, Lucide React
- State & persistence: Zustand (`localStorage` for metadata/settings only)
- Branching graph: `@xyflow/react`
- Video export (Phase 3): browser WebCodecs (H.264 + AAC/Opus) + `mp4-muxer` (MIT), **pinned to exactly 5.2.2**.
  Maintenance risk (recorded Faz 0): the package is deprecated on npm ("superseded by Mediabunny", last release July 2025).
  Keep it and keep the render engine; it is used only in `lib/export/exporter.ts`. Re-evaluate only if the export smoke test
  breaks in a browser release, a security issue is reported, or a container feature is needed (fragmented MP4, HEVC, chapters).
  `@webav/av-cliper` is not used (removed in Faz 0; its `@webav/mp4box.js` dependency is BSD-3-Clause) and `mediabunny` is MPL-2.0.
- Animations: `framer-motion`
- **Limited licence exception (owner decision, Faz 0):** `d3-ease` (BSD-3-Clause) is allowed **only** as the transitive
  dependency of `@xyflow/react` (`@xyflow/system` → `d3-zoom` → `d3-transition` → `d3-ease`) that Story Flow needs; its
  copyright notice and licence text are reproduced in `THIRD_PARTY_NOTICES.md`, which the build ships in `dist/`. Any other
  non-MIT/ISC package — direct or transitive — needs a new owner decision.
- **Development-only licence exception (owner decision, Faz 0 Paket 3):** `expect-type` (Apache-2.0), pulled in by the
  `vitest` dev dependency, is allowed **only** in the development environment (unit tests). It is never imported by
  `src/` app code, never bundled into `dist/` and never shipped; `npm run licenses` checks the production tree
  (`--omit=dev`), which must stay MIT / ISC + the d3-ease exception. A runtime use of an Apache-2.0 package still needs a
  new owner decision.
- **Development-only build tool licences (owner decision, Faz 0 → Faz 1):** the build / test toolchain may carry these
  non-MIT/ISC packages **only in the development environment**: `typescript` and its platform binaries
  (`@typescript/typescript-*`) and `detect-libc` (Apache-2.0), `lightningcss` and its platform binaries (MPL-2.0, the
  Tailwind / Vite CSS compiler — its output CSS is ours, its source is not shipped), `graceful-fs` (BlueOak-1.0.0),
  `source-map-js` (BSD-3-Clause), optional `tslib` (0BSD). None of them is imported by `src/` or bundled into
  `dist/`; `npm run licenses` keeps checking only the production tree (`--omit=dev`). Moving any of them into the
  production tree, or adding another non-MIT/ISC dev package, needs a new owner decision.

## 4. Design system (Apple / Linear / Stripe aesthetic)

- Layout: `48px` top header, `260px` left Media Bin, flexible center canvas, `300px` right Inspector.
- Colors: canvas `#09090B`; panels `#111114` / `#18181B`; borders `1px solid rgba(255,255,255,0.08)`;
  primary text `#FAFAFA`; secondary text `#A1A1AA`; active controls & edges `#3B82F6`.
- Typography: Inter; `tabular-nums` for all timecodes and durations.
- Spacing & radius: 8px grid, 8–12px radius.
- Forbidden: heavy neon gradients, rotated vertical text, cluttered overlapping labels, decorative stock clutter.

## 5. Phase 1 — Working MVP

1. **Empty state:** opens in Editor with the upload dropzone visible. Playback and Preview disabled with no clips.
2. **Media import:** local `.mp4` / `.webm` via drag-and-drop or file picker; generated thumbnail, filename, duration.
3. **Video monitor:** selected clip in the center monitor; `16:9` / `9:16` toggle; play/pause; scrub from the ruler.
4. **Sequence timeline:** imported clips are appended back to back (no gaps) to the end of V1 in import order; the
   timeline shows the whole sequence. Clips dragged from Media onto V1 are inserted at the drop point (thin insertion
   line). Timeline clips can be dragged to reorder; trimming or removing a clip ripples later clips to close the gap.
   Editor **Play** runs the whole sequence: at an item's Out it continues from the next item's In. Each timeline item
   (even repeated uses of one video) has its own In/Out; the selected item's handles and the Inspector's In/Out
   inputs are two-way bound. **Trim drag** (10 px ew-resize grips on both edges of every copy; grabbing an unselected copy's edge selects it and
   trims in the same drag; the grips sit above crossfade bands — only the body slides / reorders, a band is grabbed
   between the grips or by its label): values snap to frames (1/30 s, `roundFrame`) and update
   live (bar, Inspector, playback range); In stays within 0 … Out − `MIN_TRIM` (0.2 s), Out within In + `MIN_TRIM` …
   the source duration; one undo step per drag. The selected copy's edges are bold amber brackets (`trim-in` / `trim-out`).
   **Trim Mode** (`store/trim.ts`, `editor/TrimBar.tsx`): Trim Start / Trim End (toolbar, I / O, the clip menu's Trim) never cut
   on one click — they open Trim Mode on the selected copy (else the one under the playhead). The Trim Bar replaces the
   timeline toolbar: Start / End fields (type, ▲▼ ±0.1 s, arrows), Use playhead, "Keeps x of y", Cancel (Esc) and Apply Trim
   (Enter). The timeline draws the copy at its whole source length (`trimViewLayout`, display only): cut-off head / tail
   hatched and dimmed, amber brackets on the kept range (draggable), an amber cut line at the active edge; overlay and
   effect tracks dim and clip bodies don't move. The draft applies live inside one open undo gesture (monitor, Inspector,
   length follow it): Apply = one undo step, Cancel restores the sequence snapshot taken on open (no step); undo, split and
   delete wait until the mode closes; if the copy disappears the mode closes untouched (`dropTrim`).
   **Ruler scale:** the timeline width shows a session-only span (`media.timelineSpan`, `nextTimelineSpan`) that grows when the
   sequence grows but never shrinks on its own, so trims, deletes and splits visibly shorten the clip against the same
   ruler; only Fit and the zoom slider / ± re-fit it (a newly opened project fits afresh). While the In edge is dragged it follows the pointer and the copy's Out
   end and later clips stay put on screen (`holdTrimEnd`, display only); the ripple shows on release. Preview uses the played item's range; a clip reached by a choice uses its first
   timeline placement, or the whole clip if it isn't on the timeline.
   **Crossfade:** dragging a clip's body left onto the previous clip creates a crossfade over the overlap (blue band
   + live "Crossfade · n s" label); dragging back to the contact point removes it; dragging ~24 px past either limit
   becomes a reorder. Each crossfade shows thin vertical lines at its exact start/end (across V1 and A1) and a
   fixed-width duration label along the bottom of V1 (clip names sit at the top), kept inside the timeline and pushed
   apart from other labels. Clicking the band or label selects it (session-only `selectedTransitionId` in the media
   store) and the Inspector shows read-only Start / End / Duration in project time plus the type: **Crossfade**
   (default), **Dip to Black**, **Slide** (incoming enters from the right), **Directional Wipe** (8 directions + edge
   softness; gl-transitions DirectionalWipe maths as a CSS mask on the incoming slot), **Zoom** (zoom share;
   gl-transitions SimpleZoom as a scale on the outgoing slot + fade), and the **shader transitions** (K-5,
   `lib/transitionsGl.ts`, GLSL in `lib/gl/transitions.ts` from gl-transitions WhipPan / LightStreaks by gre, MIT,
   commit 938f483): **Whip Pan** (both pictures pan with motion blur, the incoming from the opposite side; 4
   directions = `direction`, motion blur = `softness`) and **Light Streaks** (highlights flare into lens streaks,
   the incoming picture takes over at the peak; Horizontal / Vertical = `direction` right / up, intensity =
   `softness`). Both sides are painted in full by the shared `Compositor` (`lib/render/compositor.ts`: picture,
   colour, animated and shader effects) and combined by one two-texture pass (`Stage.renderTransition`); the
   monitor shows it on a canvas over the slots (`GlTransitionCanvas`), the export draws the same. Without WebGL:
   Whip Pan = both slots slide along the shader's curve + motion blur, Light Streaks = crossfade + flash
   (`glTransitionFallbackStyle` / `glTransitionFallbackFx`, same in both). Settings live on `transition` (`direction`,
   `softness`, `quickness`; defaults right / 0.5 / 0.8). Stored on the incoming item as
   `transition { fromItemId, duration, kind }`; `normalizeTransitions` drops it when the neighbour changes and clamps
   it (and audio fades) to the items' free timeline lengths (max two clips overlap) after trim/speed/delete/reorder/split.
   Playback uses two alternating <video> slots (`SequenceVideo`, `transitionStyle`), audio mixes inversely; the idle
   slot preloads the next clip so cuts are gapless. Editor Play, scrubbing and Preview's plain-edit mode (no choices
   in the project) share this engine and the overlay layer; branching Preview plays scene by scene (each item's speed,
   colour, audio and animated effects at its own clip time; no overlays). Playhead, overlay track, V1 and A1 share one scale.
   **Per-copy settings:** every item has its own speed (0.5× / 1× / 2×; timeline length = (Out − In) / speed), volume,
   mute, Fade In / Fade Out (timeline seconds, multiplied with transition mixes) and **Color** (brightness /
   contrast / saturation as CSS filter factors; presets Black & White and Cinematic; Reset).
   **Animated effects** (`lib/fx.ts`): the left panel's **Effects** tab (also the toolbar Effects button) is a library
   of **Slow Push** (kind `zoomIn`; Push in / Pull out + curve Smooth / Glide / Ease out / Linear, defaults = the old
   Zoom In), **Ken Burns** (slow zoom + pan in 8 directions, scaled so no edge shows), **Crash Zoom** (spring punch-in,
   bounce ≤ 0.3, plus a short shader zoom blur — one strip, `FxDef.css` + `gl`, `drawsCss`), Camera Shake, Motion Blur,
   RGB Glitch, Flash, Film Grain and **Light Leak** (three drifting warm radial blobs, `mix-blend-mode: screen` in the
   monitor / `'screen'` composite in the export, `FxFrame.leak`, `leakStops`; **Sweep** None / Left / Right / Up / Down carries
   the glows ~30 % of the frame across the effect). **Speed** (`speed`, 0–3×, default 1 = the original frames, 0 = held
   still) scales the own animation of Light Leak (drift, flicker, sweep), Film Grain (new grain 24 × Speed / s), Bloom
   (breathing) and Vintage Film (weave, flicker, scratch seed); effects without their own animation get no Speed or
   direction control. New params are optional — a stored effect without them draws exactly as before.
   Plus the **Shader effects · WebGL** group:
   **Vintage Film** (pixi old-film port: sepia, vignette, scratches, noise; + frame weave and flicker), **Split Tone**
   (own shader: shadow / highlight hues + balance), Bloom, Shockwave, Zoom Blur, CRT and Pixelate, and the
   **Light & texture** section: **Texture** (kind `texture`, `lib/texturePack.ts`) lays one still image of the
   **Pack-02** set (`public/fx/pack-02/`, 88 WebPs ≤ 1920 px + `manifest.json`; tabs Light leaks, Lens flares, Light
   beams, Bokeh, Particles, Prism, Neon, Smoke & fog, Film grain, Dust; originals stay in gitignored `assets/`) over the
   picture. The manifest is the single source of each image's **blend** (`overlay` for the film-grain plates on a
   mid-grey ground — contrast-boosted in the files to 6–10 levels of luma variation around their own mean, WebP q0.98, 04 fine-digital
   luma-only so no colour blotches; `screen` for the rest), **edge fade** (`edgeFade`: masked out over 12 % of each side —
   `EDGE_FADE_STOPS`, intersected with a wipe mask) and **orientation** (portrait images get a 9:16 badge and sort
   first in 9:16 projects); every image is **cover-fitted** to the frame. The image is named by the optional
   `ClipEffect.asset` (`pack-02/<file stem>`; persist stays v10). Controls: **Direction** (`motionDirection`: Auto = each
   image's own slow drift + breathe, Static, Left, Right, Up, Down, Zoom in, Zoom out), **Speed** (`motionSpeed` 0–3×;
   grain plates re-seat 24 × Speed times a second, 0 = still) and **Amount** (stored `motion`, 0–1: travel), always
   scaled so no image edge shows (scale ≥ 1 + 2 |translate|). `fxFrame` returns `FxFrame.textures` (above the leak glows); `FxTexture` draws each as its own blended
   sibling, the compositor as a cover-fitted, masked layer with the same blend (export decodes the images first,
   `loadTextureImages`). The manifest is fetched only when the library opens or a project uses a texture; an asset
   it lacks is kept, drawn as nothing and labelled "Missing texture". Branching Preview draws textures too. Without WebGL,
   Vintage Film and Split Tone fall back to a CSS filter (`FxFrame.fallbackFilter`, also used by the export when the
   GL stage is missing). All timing comes from `lib/ease.ts`. Effect kinds this build does not know are kept in the
   data, drawn as nothing and labelled "Unavailable effect" (unknown transitions play as a crossfade). Shader GLSL is
   ported from pixi-filters or our own, drawn by `glPasses(effects, u)`
   through one shared WebGL context in `lib/gl/stage.ts`, which is a lazy chunk loaded the first time a shader effect
   is shown — opening the library or playing one; `GlCanvas` copies the result into a 2D canvas over the slot). Hovering / focusing a card animates the
   card and previews the effect on the monitor without editing; clicking applies it to the selected copy (else the
   copy under the playhead) at the playhead. Each effect (`item.fx[]`: kind, start / duration in timeline seconds from
   the copy's start, intensity 0–1, params) is a strip on the Effects track between the overlay track and V1 — drag
   to move, edges to resize, lanes when overlapping; Delete removes only the effect. Copies never share effects;
   `normalizeTransitions` clamps them to the copy's length and split hands each to its part. `fxFrame(effects, u)` is a
   pure, deterministic function of clip time u, so Play, scrubbing and plain Preview render the same frame (transform
   + SVG blur / RGB-split filters + flash / grain overlays, `FxLayers.tsx`); intensity 0 is the original picture.
   Branching Preview does not render animated effects. The Inspector's effect panel (`FxPanel`): header toolbar
   **Before / After** (hold the eye: the monitor leaves that effect out — session `fxBypassId`, never stored), **Replay**
   (loops the effect's range until the transport stops), **Reset** (defaults at 80 %) and Delete; preset pills
   **Subtle / Balanced / Punchy** (`FxDef.presets`: intensity + only the params they name, Balanced = those params'
   defaults; `activeFxPreset`); Intensity + main settings; **Timing** (Start / Duration + **Fit to clip**); params flagged
   `advanced` in a closed **Advanced** group. Preset, Reset and Fit are one undo step each. Changing a setting while the
   playhead is outside the effect parks it on the effect's strongest frame (`FxDef.peak`, default 0.5, `fxPeakTime`).
   0–1 amounts read as percentages. All of this is UI only (no stored field, persist stays v10). The timeline toolbar's
   labels collapse to icons when the centre column is narrower than 50 rem, so it never runs under the Inspector.
   **Double-click menu** on a timeline item (`ClipMenu`): Delete, Trim (highlights handles + Inspector In/Out), Split
   (at the playhead; disabled outside the item, within 0.2 s (`MIN_TRIM`) of its edges or inside a transition — the outgoing
   transition moves to the second part), Effects (opens the library), Color, **Download Last Frame** (`lib/frameGrab.ts`:
   a hidden <video> seeks to Out − 1 ms of the copy's trim and saves that raw source frame as `<clip name>-son-kare.png` at the
   source resolution — no transition, neighbour, colour, effects or overlays; playhead untouched; an offline source shows
   "Offline" and a notice naming the file to re-link), Speed. Esc / outside click closes it; a double-click keeps the
   playhead where it was. Delete key removes the selected effect, else overlay, else selected transition, else selected copy —
   never while typing in a field. S splits at the playhead.
   **Overlay track** above V1: titles, typed subtitles and logos (local image downscaled to a ≤480 px PNG data URL,
   persisted — never a blob URL). Drag to move, edges to set start/end; overlapping overlays stack into lanes.
   Positions are % of the video frame, text size % of the frame's shorter side, logo width % of the frame width.
   Text lines come from one wrapper (`lib/overlayText.ts`: canvas `measureText` at a 100 px reference size, scaled),
   used by `OverlayLayer` and the exporter, so the monitor and the MP4 break lines in the same places; the export sets
   the baseline as CSS does (font ascent + descent centred in the line). **Text animation** (Inspector → Animation,
   optional `overlay.animation { in, out, duration }`, persist stays v10): Entrance / Exit **Mask Reveal** (each line
   rises from behind its own baseline mask, outCubic, 80 ms between lines; exit sinks back, inCubic) and **Word Slam**
   (each word 1.6× + blur → 1× on `spring(0.25)`, landing with a slight recoil, 90 ms between words; exit fades, grows
   to 1.25× and blurs); Time per line / word 0.2–1.5 s. Entrance starts at the overlay's start, exit ends at its end;
   together they use at most 90 % of it (both compressed alike). `overlayAnimFrame(o, t, layout)` is pure, so Play,
   scrubbing, plain Preview and the export draw the same frame; animation values this build does not know are kept
   and drawn static ("Unavailable animation"). Logos are not animated.
   **Undo / redo** (`store/history.ts`): Ctrl/⌘+Z, Ctrl/⌘+Shift+Z (Ctrl+Y) and toolbar buttons cover the sequence,
   overlays and choice design / choice text; a drag, slider movement or focused text edit is one step (`beginGesture`/`endGesture`). Media library
   actions (import, rename, adding / removing choices, targets) are not undoable.
5. **Shared active clip:** Media Bin, Editor (Link to) and Inspector share one `activeClipId`.
6. **Inspector:** clip header, Set as Start Scene toggle (the only place to set it), In/Out, collapsible Speed / Audio / Effects / Color (opened on demand,
   e.g. from the double-click menu), Interactive Choices (the clip's links as "Leads to" rows — the same numbered badge 1, 2, 3… and
   the target's name — or "Not linked"; and, with buttons, a quiet **Advanced button design** link that opens the
   Choice Design Studio), Transition. A selected animated effect shows its panel on top. Selecting an overlay shows the overlay Inspector
   (timing, text / size / colour / position, logo size / position).
7. **Links (optional branching — plain editing needs no Start scene or links), in the Editor:** there is no separate
   Story Flow tab (the header has no workspace tabs; a project saved on the old `tab: 'flow'` opens in the Editor). The
   transport bar under the monitor carries, after the aspect toggle, **Link to** (`editor/LinkControl.tsx`) for the selected
   clip (`activeClipId`, so picking a clip in Media or on the timeline updates it): a listbox opening upward over the
   monitor (`editorLinkRows`): the clips already linked first, in link order with the same numbered badge as their
   "Leads to" card (`LinkBadge`), then every other clip — never the clip itself — unnumbered (a dashed placeholder) until
   it is linked. One numbering everywhere: menu, cards, Inspector and the Link Settings header ("Link 2 → name") use the
   link's position, never the Media order. A clip may link to **several** clips: choosing an
   unlinked row **adds** a link (a new choice, default label "Button N") and the menu stays open; rows already linked show
   a check and are disabled (a clip is never linked twice: `addChoice` refuses a duplicate target, `updateChoice` keeps
   the old one, the Studio's Behavior target menu marks used clips "(already linked)"); at `MAX_CHOICES` (4) the menu
   says "4 of 4 links. Remove one to add another." The trigger reads "N linked" / "None". Beside the monitor, **only when
   the selected clip has links**, `editor/LinkedStrip.tsx` shows a w-52 column headed "Leads to ›", top-aligned and
   scrolling, one card per link in link order, numbered **1, 2, 3, 4 by position** (`linkedClips` — the order of the
   buttons in Preview; renumbered when one is removed): the target's aspect-video thumbnail, the navy number badge (black
   border, bold white digit) on the top-left outer corner, its duration, the video name (truncated, full name on hover),
   and on hover a **Link Settings** gear and a × that unlinks (`removeChoice`). When the large cards would not all fit,
   the list switches to compact rows (small thumbnail, name and duration beside it). The gear opens a popover beside the
   card with the shared form (`components/LinkForm.tsx`, `ButtonForm` without its target field): Button Text (trash top
   right), Style Solid | Outline | Glass + colour pill (swatches / hex; clicking the active style again returns to the
   scene's design), Cut | Fade + duration, button effect (None / Sparkle flash / Glow pulse / Scale pop), Cancel / Save
   Button — one undo step (adding / removing and targets stay non-undoable); Esc or an outside click closes it. Clicking a
   card selects that clip
   (`focusClip`: playhead to its first timeline copy). With links the monitor moves flush to the top-left of its area
   (`Monitor align="start"`); without them it stays centred. The data keeps `choices` / `Choice` (v10) with the optional `buttonStyle` / `color` / `effect` (no
   migration; missing = the scene's design). `ChoiceButtons` draws them through `lib/buttonLook.ts` (surface, border, text
   contrast, accent only — image frames, stamps and flagship art keep their own look); effects play in Preview on hover /
   press, never in thumbnails or under reduced motion. **A scene never links to itself**: `addChoice` creates nothing,
   `updateChoice` keeps the old target, and every load (persist `merge`, any schema version) runs `pruneLinks`, which removes
   choices with no target, a missing scene or the scene itself; removing a scene removes the links into it;
   `linkTarget` / `playableChoices` ignore self-links and the Studio's Behavior target menu leaves the scene out.
   **Retired Story Flow canvas:** `components/flow/` (cards, `FlowLinks`, `ChoiceEdge` with `lib/flowRoute.ts`) and
   `lib/sceneOrder.ts`'s `flowColumns` / `sceneNumbers` / `flowLinks` stay in the repo, unmounted and not in the bundle, with
   `@xyflow/react` still a dependency; removing them (and the package) is a separate owner decision.
8. **Preview (full-screen overlay):** starts at the optional Start scene, else the first timeline clip, and plays
   In → Out. A scene with choices then holds its last frame and shows subtle glassmorphic choice buttons
   (framer-motion); a choice starts the target clip at its In point with the choice's **transition**: **Cut** (default;
   pre-v6 choices migrate to it) or **Crossfade** (0.1–2 s, capped at the target's length) — the target fades in over
   the held frame, opacity = its clip time / duration, its effects running from clip time 0. Two alternating
   `<video>` slots (`BranchingPreview`) make this work. Set per link in the Editor's Link Settings (Cut | Fade) or the Studio's Behavior category (`ChoiceTransitionControl`). A scene without choices continues with the next timeline clip; the end of the
   timeline offers Restart and Back to Editor.
9. **Choice Design** (`lib/choiceDesign.ts`, `components/ChoiceDesignPanel.tsx`, `components/ChoiceButtons.tsx`): the Inspector's
   **Advanced button design** link opens the **Choice Design Studio** (`ChoiceDesignPanel.tsx` is the shell; parts in
   `components/choiceStudio/`, shared through `StudioContext`). Left rail: **Design · Text · Style · Layout · Animation · Behavior ·
   Scene** (keys 1–7; one category at a time, the last one is remembered for the session). Centre: the stage — the scene's real
   choice buttons over its trimmed last frame (first timeline copy, `captureLastFrame`), same size in every category; click a
   button to select it, drag the buttons or the **Choices** grip to move the group, drag a corner handle to resize it, double-click
   a button to edit its title in place (one undo step), and a floating toolbar (Edit text, Duplicate, Delete with a second click
   to confirm; adding / removing choices stays non-undoable). Under it a strip: Replay + entrance progress, timing, the choice list
   and + Add Choice (no second timeline). Right: only the active category — Design (style library: All / Favorites / Recent /
   categories / Stamps, large live cards, hover previews on the stage, star = favourite; favourites and recents are a browser
   preference in localStorage `interactive-studio-choice-library`, not in the project), Text (choice title / subtitle, Color /
   Fill, font, size, weight, alignment, tracking, uppercase, text effects), Style (surface, text colours + title gradient,
   border, accent), Layout (anchor, X / Y offset, align, button size, spacing, arrangement, scrim), Animation (entrance and text
   animation cards that play the real animation on hover, speed, stagger), Behavior (target, transition, timer, focus dimming,
   kicker), Scene (project default / this scene only, make default, reset). **Placement** fields `offsetX` / `offsetY` (fraction of
   the frame, ±0.45, from the Position anchor), `scale` (0.6–1.6, multiplies every button length) and `spacing` (0.5–2.5 × gap)
   are drawn by `ChoiceButtons`, so Preview matches; the stage clamps a drag so the buttons stay inside the frame. They are
   optional in stored data (missing = 0 / 1, `normalizeDesign`; persist stays v10) and kept when switching presets. Presets **Cinema Glass**,
   **Editorial**, **Image Cards** (target thumbnail; text card when it fails), **Obsidian Glass** (blurred dark glass + top
   inset highlight), **Minimal Line** (no surface; a line under the text fills left → right in the accent on hover / when
   selected), **Accent Rail** (glass + 3 px accent rail), **Numbered Pill** (01 / 02 badge, arrow), plus Daylight Frost, Anamorphic Bar, Velvet Vignette, 35mm Analog,
   Ghost Frame, Monochrome Ink, Kinetic Poster, Sticker Tag, Duotone Block, Split Media Preview, Tactical HUD (key
   `cockpitTelemetry`), Signal Badge, Radar Glass, Comic Burst, Hazard Tape, Glitch HUD, Neon Bar, Comic Blast, Cyber Graffiti — 26 styles in tabs All ·
   Cinema · Editorial · Social · HUD. **Image frames** (`FRAMES` in `lib/choiceDesign.ts`, transparent 1344 × 756 WebPs in
   `public/styles/`): kinetic-brush → Kinetic Poster, tactical-hud → Tactical HUD, sticker-badge → Sticker Tag, and the
   six styles named after their frame (frame-comic-blast → Comic Blast, frame-cyber-graffiti → Cyber Graffiti). `STYLE_FILES` classifies
   every file (frame / stamp / test `deneme`, unused); canonical id = file stem without `frame-` / `stamp-`, camelCase (`assetId`). The button covers the frame's visible box (`bar`), the canvas is stretched over it (`background-size:
   100% 100%`), the text is centred in its empty area (`safe`, per-frame `fit` size); unreadable title colours take the
   frame's ink. A frame that fails to load falls back to the style's CSS look. **Stamps** (`STAMPS`, `stamp-*.webp`, text baked in: Proceed to Next Level, Make Your Decision, Escape
   the City, Go All In, Choose the Dangerous Path, Do Not Enter, Take the Shot; plus victory-royale / danger-zone / boss-fight / do-it-now / final-round / take-the-risk / watch-this → Victory Royale, Danger Zone, Boss Fight, Do It Now!, Final Round, Take the Risk!, Watch This!): the panel's **Stamps** tab gives the selected choice
   `choice.stamp` ("No stamp" clears it, and so does picking a style card for the selected choice — one undo step with the style; undoable; unknown names dropped on load). A stamped choice is only that image —
   live title / subtitle hidden (kept as aria-label), transparent margins spill out, hover lifts 1.04 + glow; sound, dimming,
   timer and entrance unchanged; a missing image falls back to the text button. Each blank frame carries a `textPreset`
   (font / weight / caps / tracking = the preset's defaults; skew, stroke, layered shadows, safe padding, fit, cqi auto-shrink and
   ink fallback render-only; an optional gradient `fill` is drawn with `background-clip: text` and a drop-shadow outline / depth chain) — rules in the `choice-frame-style` skill. **Flagships** (`components/choiceFlagships.tsx`, inline SVG + framer-motion): Kinetic Poster — no box,
   big Bebas caps, the highlighted word on an SVG brush band that paints in (clip-path), the text slams onto it, one light
   sweep; Split Media Preview — 16:9 card (2.4:1 stacked), target thumbnail zooms to 1.08 and its dark wash lifts on hover,
   glass 01 / 02 badge, line arrow, light travelling round the border; Tactical HUD — SVG corner brackets, grid + scanlines,
   reticle + live dot, moving 5-bar waveform, scanner-line reveal. Other styles idle gently (breathing glow; glint / breath on
   frameless lines, corners, smoke) and on hover extend a short underline under the title. Loops never run in thumbnails or
   under reduced motion. Dark glass and frameless styles carry a static 3 % SVG film grain. Preview plays interface
   sounds synthesized with Web Audio (`lib/uiSound.ts`, no files): tick on hover, whoosh + confirm on choose (not on timer
   timeout); speaker toggle beside Close, stored in its own localStorage key, not in the project. Thumbnails are the real ChoiceButtons, `still`, zoomed on the buttons, with the choices' stamps left out (a stamp hides the style) — `PRESET_TRAITS`. A preset may
   bring its own type (`traits.type`); leaving it resets that type if the user did not change it. A word colour too close to an
   opaque surface gets a thin outline in the title colour;
   switching keeps text, targets, transitions, position, arrangement and all animation settings. Per choice: title (`label` + formatted `title: RichRun[]` — bold / italic / colour
   on selected words, plain React spans, never HTML) and optional `subtitle`. Design: title / subtitle size, weight, colour,
   alignment; background, opacity, border colour / opacity / width, radius; position bottom / center; side by side /
   stacked (auto-stacked when 9:16 or too narrow; buttons stay inside the frame); button entrance Instant / Fade In / Slide Up;
   **text animation** Instant / Fade / Slide Up / Word Reveal (masked) / Typewriter / Blur In / Pop / Slide Mask / Shimmer /
   kinetic **Slam** (1.7× + blur → hit + recoil), **Tracking** (0.35 em → resting), **Glitch** (250 ms red / cyan copies + jitter),
   **Wave** (letters overshoot and settle; words never break), **Neon Flicker** (two flickers, then lit) — wraps words /
   characters of the runs, never restyles them; **Typography** (title only; subtitle stays Inter): font Inter / Montserrat /
   Bebas Neue (single weight, ×1.3) / Playfair Display / Syne / IBM Plex Mono (OFL Google Fonts in index.html, downloaded only when used),
   text effect Clean / Cinema Gold (gold gradient fill + glow) / Neon Glow (white core, accent glow) / Hard Outline
   (text-stroke + hard shadow) / Highlight Word (formatted words — else the first word — as pills) / Chromatic (red / cyan
   edges) / Gold Extrude and Neon Tube (stamp recipes `STAMP_RECIPES.finalRound` / `.takeTheRisk` via
   `TEXT_EFFECT_RECIPES`: their gradient `fill`, contour and shadows on any title, framed or not; new values of the
   v10 field, no migration), listed one per row (sample + name + note); **Color / Fill** menu under the title field
   (`ColorFillMenu`, the only title / subtitle / word colour picker): scope Selected word / Title / Subtitle, swatches + custom,
   Reset (Clear word formatting in word scope) and **Metallic fill** Brushed Gold / Liquid Chrome / Copper Ember / Rose Gold
   (`METALLIC_EFFECTS`, `textEffect` values drawn by the recipe `fill` / `gradientFill`; Title scope only — word and
   subtitle colours stay hex; a solid title colour or Reset returns to Clean in the same step; Esc closes the menu first);
   a word colour from the title is always kept; tracking Tight / Normal / Wide / Cinematic; Uppercase (follows the
   viewer's language, e.g. Turkish İ); **Kicker** (small uppercase label above the choices), **Focus dimming** (others to 45 %
   on hover / focus; on for new projects, off when a stored design lacks it), **Decision timer** (0 = off, 3–30 s; glowing countdown bar; Preview takes the first choice when it ends,
   the panel only replays it); speed slow / normal / fast; stagger between choices
   (0–400 ms); optional **bottom scrim**; accent colour. **Cinematic finish** (all styles but Classic): ~20 % more padding / min-width / gaps, glass as a vertical gradient + blur(18) saturate(140 %) + inset top light + two-layer depth shadow (`PRESET_TRAITS` fill glass / frost / flat, saturate, glow, textShadow); Daylight Frost white frost gradient; Cinema / Obsidian Glass go amber (border + hover glow) with Cinema Gold; Ghost Frame glows white on hover; Sticker Tag −1.5° with a hard 4 → 6 px shadow; Kinetic Poster draws a real skewed marker band (`choice-marker`); Duotone divider; Split Media 76 px with a left → right tint; thin 1.5 arrows; the bottom scrim is its own element (`choice-scrim`, bottom 35 %, 55 % stacked, full frame when centred). Hover lifts the button (y −2, scale 1.015), slides the arrow 4 px
   and raises a soft sheen; press scales 0.98. Hovering a text-animation tile previews it on the stage without saving;
   Replay remounts the layer (entrance + text). All motion is off when the system asks for reduced motion (followed live). Sizes are px on a 720 px tall frame, scaled with the frame, so the panel and
   Preview (same `ChoiceButtons`) match. Project default `choiceDesign` + optional per-scene `clip.choiceDesign`
   (This scene only / Make this the project default). Persist v7: older projects get the hidden **Classic** preset (the
   original look); v8 fills the animation / scrim / accent fields from the preset; v9 adds typography (Inter / Clean / Normal); v10 kicker / focus dimming / timer (empty / off / off). Design and choice text are part of undo / redo.

## 6. Future phases & persistence constraints

- **Phase 2 (Effects & Audio):** implemented per timeline copy — colour, animated effects, volume / mute / fades, speed,
  split, transition types, titles / subtitles / logos (see §5.4).
- **Phase 3 (Export):** implemented. Header **Export** opens `ExportDialog`: MP4, 1080p (1920×1080 or 1080×1920 by
  aspect), 30 fps, progress + Cancel, auto-download (+ Download again). Lists offline source files (export disabled)
  and, when the story has choices, states that the MP4 is the timeline order (plain edit). `lib/export/exporter.ts`
  (lazy chunk) renders each frame on a canvas with the same functions as the monitor (computeFrame, transitionStyle
  incl. wipe mask, effectsFilter, fxFrame — blur/glitch reproduced with canvas taps/channels (blurs wider than σ 8 px
  on a copy shrunk along the axis, so they do not band; the monitor's SVG blur is clipped to the frame like the
  canvas) — shader transitions via `Compositor.drawGlTransition` — glPasses via the GL
  stage, overlays) from muted per-item <video>s seeked frame by frame, mixes audio in an OfflineAudioContext with the
  same gains (volume, mute, fades, transition mixes) and encodes with WebCodecs. Known gap: 0.5×/2× audio changes
  pitch in the file (the editor preserves pitch).
- **Persistence:** all media is processed client-side. **Never write video files or blob/object URLs to
  `localStorage` or to a project record.** The UI clearly shows when local media must be re-linked after a reload.
- **Project library (Faz 0 Paket 3, `store/library.ts`):** projects live in IndexedDB `interactive-studio-projects` v1
  (`lib/projectDb.ts`: `projects` — one record per project holding the persist payload string `{ state, version }` plus a
  summary; `snapshots` — recovery points; `meta` — current project, legacy import time). The zustand `persist` of
  `useProject` keeps schema v10 and its migrations but writes through `lib/projectStorage.ts` (debounced ~400 ms
  autosave of the open project; `skipHydration`, loaded by `startLibrary()` in `main.tsx` before the first render).
  Without IndexedDB it falls back to the old single project in `localStorage`. **Legacy:** the pre-library project in
  `localStorage` `interactive-studio:project` is imported once as a project (with an "Imported from browser storage"
  recovery point and, being older, a "Before upgrade" one); the key is never changed or removed. **Newer schema:** a
  payload / record / project file with a version above `CURRENT_SCHEMA` is never migrated or overwritten — the project
  opens read-only with a banner (a file is refused with a notice); a payload that fails to load is read-only too.
  **Multi-tab:** a Web Lock `interactive-studio:project:<id>` per open project; a second tab opens it read-only
  (Read-only status, banner with Try again / Make a copy) and its storage refuses writes. **Recovery points:** on open,
  every 5 min when changed, before switching / restoring / deleting / upgrading; newest 20 per project; restoring into the
  open project keeps a "Before restoring" point, otherwise it opens as "(recovered)". Header: Projects button
  (`ProjectsDialog`: list with Open / Rename / Duplicate / Delete, recovery points, Open from file…, Save to file…, New
  project) and the save status (Saved / Saving… / Not saved / Read-only). **Project files** (`.isproj.json`,
  `lib/projectFormat.ts`): `{ format, formatVersion 1, schemaVersion, mediaIncluded: false, media[], project }` — the
  edit and settings (logos included as data URLs), **never the video files**; the Save to file view says so and lists
  the videos. Opening a file creates a new project; missing videos reconnect with Locate files. Duplicates and opened
  files keep clip ids, so media links / copies are shared: media of a clip is only cleaned up when no project or
  recovery point uses its id (`restoreLinks(keep)` / `restoreStoredMedia(keep)`, `clipUsedElsewhere`).
- **Automatic media reconnect** (no user choice; IndexedDB DB `interactive-studio-media` v2, never localStorage, never
  uploaded). Where File System Access exists (Edge / Chrome), Import Clips / drop / Locate file go through
  `showOpenFilePicker` / `getAsFileSystemHandle` and each `FileSystemFileHandle` is stored in `handles` under its clip id —
  no copy (`store/links.ts`). At startup: permission granted + file still there → reopened read-only automatically;
  permission `prompt` → **Allow access** (card, banner, monitor; `requestPermission({mode:'read'})`, no re-picking);
  handle can't be opened (moved / renamed / deleted) → **Locate file** on that clip only. Locating keeps the clip id
  (copies, trims, effects, transitions stay), updates its file name and stores the new handle for next time. The Media
  banner's Locate files matches picked files to missing clips by name + size and never imports new clips. When no handle
  can be had or stored (no API, a drop without a handle, handle write refused), `store/keep.ts` keeps a copy in `files`
  if `navigator.storage.estimate()` shows room; failures show a notice and a "Not saved" card badge. Startup restores
  links first, then copies. **Settings → Manage stored media** (header gear, `SettingsDialog`) lists each clip's link /
  copy with Allow access, Locate file, Forget link, Remove copy, Try again, Remove all copies and Forget all links.

## Claude Code skills (`.claude/skills/`, sources & licences in `SOURCES.md`)

`frontend-design`, `tailwind-css`, `motion`, `webapp-testing`, `choice-frame-style` (project rules for frames / stamps). This SOP wins over any skill: keep the §4 design system
(it is a fixed brief, not open to restyling), import from `framer-motion` (do not add the `motion` package or rewrite
imports to `motion/react`), and add no packages a skill suggests unless asked (§3 licence rule).

## Architecture notes

- `src/store/project.ts` — persisted project state (clips, trims, choices, `sequence` of timeline items, optional
  start scene, active clip / selected item, settings). **Trims live on timeline items**, not clips: every placement
  of a video is its own item (unique id, own In/Out, starting at full length). Trim handles and Inspector In/Out
  edit only the selected item. Items also carry speed, volume, mute, fades and effects; `overlays` hold titles,
  subtitles and logos (text ones with an optional `animation`, no version bump). Choices carry `transition { kind: 'cut' | 'crossfade', duration }` (persist v6), `title` runs and `subtitle`; the project
  and scenes carry `choiceDesign` (persist v7; v8 adds textAnimation, animationSpeed, stagger, bottomScrim, accent; v9 font, textEffect, tracking, uppercase; v10 kicker, focusDimming, timerSeconds; optional offsetX, offsetY, scale, spacing without a version bump). Persist v3 copied the clip's trim to each item; v4 copies the clip's volume to each item, adds
  default speed / fades / effects, gives transitions `kind: 'crossfade'` and starts with no overlays; v5 adds `fx: []`.
- `src/lib/ease.ts` — shared easing / timing (own maths: polynomials, cubic-Bézier, closed-form spring); no third-party
  easing code. `src/lib/overlayText.ts` — overlay line wrapping, word layout and text animations (DOM + export).
- `src/lib/fx.ts` — effect library definitions + `fxFrame`; `components/editor/FxLayers.tsx` renders a frame;
  `components/EffectsLibrary.tsx` (left panel tab), `components/inspector/FxPanel.tsx`.
- **Licences:** only MIT / ISC code. Ported shader code keeps its notices in `THIRD_PARTY_NOTICES.md` (emitted into
  `dist/` by a Vite plugin) and `/*!` headers (kept by `comments.legal`). Add a row there for any new port.
- `src/store/history.ts` — undo / redo of `sequence` + `overlays` + choice design / choice text, with gesture coalescing.
- `src/lib/commands.ts` — edit commands shared by toolbar, menu and shortcuts (split, delete, undo/redo, overlays, logo loading).
- `src/lib/sequence.ts` — timeline layout math (speed-aware positions, item under a time, drop boundaries), transition
  styles, fade envelope, effects filter, split checks. `src/lib/transitionsGl.ts` — shader transitions: kinds,
  uniforms, CSS / Canvas fallbacks. `src/lib/render/compositor.ts` — canvas frame compositor (slot picture + effects,
  shader transitions, overlays) shared by the export and the monitor's shader transitions.
- `src/store/library.ts` — project library (start-up, open / new / duplicate / rename / delete, recovery points, Web Lock
  multi-tab, project files); `src/lib/projectStorage.ts` — the persist storage adapter; `src/lib/projectDb.ts` — the
  projects database; `src/lib/projectFormat.ts` — pure helpers (schema status, summaries, project file build / parse).
- `src/store/media.ts` — session-only state: object URLs per clip, import progress, notices, preview open flag.
  Never persisted; a clip without a URL is "offline" and must be re-linked.
- `src/store/player.ts` — editor transport on the sequence time scale (`currentTime`, `playing` intent, `seekId`);
  `createTransport()` makes independent transports (editor `player`, Preview's plain-edit mode); each drives a
  `SequenceVideo`.
- `src/lib/importer.ts` — import / relink pipeline (probe duration + thumbnail, decode waveform peaks).
- Importing a file whose name and size match an offline clip relinks it instead of duplicating it.
