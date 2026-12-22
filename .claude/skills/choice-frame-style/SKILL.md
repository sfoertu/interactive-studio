---
name: choice-frame-style
description:
  "Use when adding, changing or reviewing a choice-button image frame or stamp in public/styles/ (FRAMES, STAMPS,
  textPreset in src/lib/choiceDesign.ts; frame / stamp drawing in src/components/ChoiceButtons.tsx), or when a new
  stamp or style reference arrives and must become a textPreset typography recipe: live title typography on blank
  frames, stamp rules, the stamp inspiration catalogue, sizing, contrast and fallbacks."
---

# Choice frame style

Rules for the transparent 1344 × 756 WebP choice graphics in `public/styles/`. CLAUDE.md (§3 licences, §4 design
system, §5.9 Choice Design) wins over this skill; add no packages and import animation from `framer-motion`.

## 1. Two kinds of graphic — never mix them

| Kind | Files | Text | Where |
| --- | --- | --- | --- |
| **Blank frame** | `kinetic-brush`, `tactical-hud`, `sticker-badge`, `comic-burst`, `hazard-tape`, `glitch-hud`, `neon-bar`, `frame-comic-blast`, `frame-cyber-graffiti` | The choice's **live** `RichRun[]` title + subtitle, drawn by the frame's `textPreset` | `FRAMES` → a preset's `traits.frame` |
| **Stamp** | `stamp-*.webp` (7), plus `victory-royale`, `danger-zone`, `boss-fight`, `do-it-now`, `final-round`, `take-the-risk`, `watch-this` (added as fixed graphics on request) | **None added.** The words are baked into the image; the live title is hidden and stays the button's `aria-label` | `STAMPS`, the panel's **Stamps** tab, per choice (`choice.stamp`) |
| **Test** | `deneme` | — | Kept on disk, registered nowhere |

- Never draw live text, a text layer or a `textPreset` on a `stamp-*.webp`. A stamp is a fixed graphic preset.
- Stamps never get live text, whatever their file name: the stamp branch in `ChoiceButtons.tsx` draws only the image
  (`FrameLayer`), and `StampMeta` has no text fields. The Stamps tab and the stamp drawing read `STAMPS` / `STAMP_NAMES`,
  so registering a stamp in `src/lib/choiceDesign.ts` (`StampName`, `STAMPS`, `STYLE_FILES.stamp`) wires both.
- A **new** stamp or style reference becomes a `textPreset` recipe, not another fixed graphic (§3). The 7 `stamp-*` files are
  the inspiration catalogue for recipes (§4).
- The classification lives in code as `STYLE_FILES` (`src/lib/choiceDesign.ts`); keep it, this table and the folder in step.
- **Canonical ids.** A file's id is its stem without the `frame-` / `stamp-` prefix, in camelCase
  (`frame-comic-blast.webp` → `comicBlast`, `stamp-go-all-in.webp` → `goAllIn`; `assetId()`). `FRAMES` and `STAMPS`
  are keyed by it (a dev-only warning flags a mismatch), and the panel's test ids follow it (`stamp-<id>`). A frame's
  preset may have its own name (`kineticBrush` → Kinetic Poster); a frame added later gets a preset with the same id
  (`comicBlast` → Comic Blast). New frame files use the `frame-` prefix; registered files are never renamed. A file
  that arrives with spaces or capitals (`boss fight.webp`) is renamed to kebab-case on arrival, before it is registered
  (the name the user gives wins: `ranger zone.webp` → `danger-zone.webp`). A stamp the user names without the
  `stamp-` prefix keeps that name; its id is still `assetId(file)`.
- A stamp that is removed from `STAMPS` (the old `deneme` test entry) needs no migration: `isStamp` drops the unknown
  name when the project loads and that choice shows its text button again.

## 2. `textPreset` — the live-typography recipe of a blank frame

Every blank frame has one `FrameTextPreset` (CapCut-style title look). All lengths are px on the 720 px reference
frame (`DESIGN_REF_HEIGHT`) and are multiplied by the frame scale `k` when drawn.

| Field | Meaning |
| --- | --- |
| `fontFamily` | A `ChoiceFont` (Inter, Montserrat, Bebas Neue, Playfair Display, Syne, IBM Plex Mono — OFL, loaded only when used). Never a new font file or package. |
| `fontWeight` | `ChoiceWeight`; ignored for single-weight faces (`FONT_META.fixedWeight`, e.g. Bebas). |
| `uppercase` | Caps via `text-transform` (follows the viewer's language, e.g. Turkish İ). |
| `letterSpacing` | A `ChoiceTracking` (tight / normal / wide / cinematic → `TRACKING_EM`). |
| `skewDeg` | Italic-like slant of the title block, `skewX(-deg)`; 0 = upright. Keep within ±10. |
| `strokeWidth`, `strokeColor` | Outline under the fill (`-webkit-text-stroke` + `paint-order: stroke fill`); 0 = none. |
| `shadows` | Layers `{ x, y, blur, color, alpha? }`, listed front to back; `color: 'accent'` uses the design's accent. |
| `safePadding` | `[vertical, horizontal]` inset inside the measured `safe` box so glyphs never touch the artwork. |
| `fit` | Base size multiplier for this frame (the stored title size is unchanged). |
| `autoShrink` | `{ minScale, maxLines }`: long titles shrink (container-query font size, no JS measuring) down to `minScale × size` so they stay within `maxLines`. |
| `fill` *(optional)* | `{ stops: string[] }`: 2–3 #rrggbb stops, top → bottom, spread evenly, drawn on Clean (and non-pill Highlight Word) words without their own colour (§3.3). Absent = flat title colour. |
| `inkFallback` | `{ ink, inkSoft, minContrast }`: title / subtitle colours below `minContrast` (WCAG ratio) on the frame's `surface` are drawn in `ink` / `inkSoft`. |

Applying the recipe:

- `fontFamily`, `fontWeight`, `uppercase` and `letterSpacing` are the frame preset's **defaults**. The preset brings
  them through `PRESET_TRAITS[p].type`, and `PRESET_DESIGNS[p].title.weight` is set from them. What the user then
  picks in Typography wins. Never force them at render.
- `skewDeg`, stroke, `shadows`, `safePadding`, `fit`, `autoShrink` and `inkFallback` are **render-only**. They are
  applied while the frame image is usable and are never written to the design.
- A title text effect other than Clean / Highlight Word / Chromatic (Cinema Gold, Neon Glow, Hard Outline) keeps
  its own fill / glow / stroke. The recipe's stroke and shadows only replace the plain shadow.
- Rich runs stay rich: a word's bold / italic / colour is always kept. A word colour too close to the surface gets
  the thin outline in the title colour, which takes precedence over the recipe stroke.

## 3. A new reference → a new `textPreset` (standard procedure)

When someone hands over a new `stamp-*` image or any style reference (screenshot, poster, CapCut template), **do not
copy the picture in as another fixed graphic.** Read its typography and write it down as a `textPreset` recipe in
`src/lib/choiceDesign.ts`, so the choice's own live `RichRun[]` title wears the look. The 7 existing stamps stay as
they are (Stamps tab); new stamp graphics are added only when the user explicitly asks for a fixed graphic (Victory
Royale, Danger Zone, Boss Fight, Do It Now!, Final Round, Take the Risk! and Watch This! were added this way). Even then, write the recipe sketch into §4.

1. **Read the reference.** Note each of these (a cropped headless-Edge screenshot helps; never trace the image):
   - **Letter family and slant.** Map to the nearest `ChoiceFont`. Tall condensed caps → `bebas`; heavy geometric
     caps → `montserrat` 700; wide display → `syne`; technical label → `mono`; editorial serif → `playfair`. Slant →
     `skewDeg` (forward italics are usually 6–12°; keep ≤ 10). Caps → `uppercase`; letter spacing → `letterSpacing`.
   - **Fill.** Flat colour, or a **top-to-bottom gradient** (sample 2–3 stops from top, middle and bottom of a glyph).
   - **Outer contour.** The outline around the fill: width in px at a 720 px frame and colour → `strokeWidth` /
     `strokeColor`. It is drawn with `paint-order: stroke fill`, so the stroke sits *outside* the fill and does not
     thin the letters.
   - **Depth and glow.** Write every layer as a shadow, front to back:
     - *3D extrusion*: 3–6 stacked hard layers stepping 1 px down-right (`{ x: n, y: n, blur: 0 }`) in a dark tone
       of the fill, then one soft drop (`blur` 12–24, alpha ≈ 0.4).
     - *Neon*: a white core (`blur` 1–2), then 2–3 accent layers widening (`blur` ≈ 6 → 14 → 28, alpha falling).
       Use `color: 'accent'` so the user's accent colour drives the glow.
     - *Sticker / hard offset*: one hard layer (`x`/`y` 3–5, `blur` 0) in near-black.
   - **Breathing room.** How far the letters stay from the edge of their plate → `safePadding` `[vertical,
     horizontal]` px, plus `fit` / `autoShrink` for long titles.
2. **Write the recipe.** Add it to the frame it belongs to (`FRAMES[id].textPreset`). If there is no blank frame for
   it, put it on the closest existing frame or add a new blank frame (§7). Give every value as data; never put CSS
   strings in the recipe.
3. **Gradient fill.** Set `fill: { stops: [top, middle, bottom] }` on the recipe. `gradientFill` in
   `ChoiceButtons.tsx` (called from `frameLook`) draws it the way Cinema Gold does:
   - a `linear-gradient(180deg, …)` background, `background-clip: text` and a transparent `-webkit-text-fill-color`,
     with `box-decoration-break: clone` so every wrapped line gets the whole gradient;
   - the outline and depth as one `filter: drop-shadow(…)` chain. A `text-shadow` would show through the
     transparent fill, and a `-webkit-text-stroke` paints over the gradient's edge and thins the letters. The outline
     is four hard one-direction shadows, half the stroke width each, which is the part of a `paint-order: stroke fill`
     stroke that shows. Each drop-shadow shadows everything before it, so consecutive hard layers are converted to
     steps from the previous one: 1 / 2 / 3 px stays 3 px deep. Write the recipe's `shadows` as usual;
   - only Clean words and non-pill Highlight Word words without their own colour get it. A coloured word keeps its
     colour, recipe stroke and shadows. Cinema Gold, Neon Glow, Hard Outline and Chromatic keep their own fill;
   - like every other recipe value it is render-only: no stored field, so v10 stays. It replaces the design's title
     colour while the frame is usable. Give the preset the middle stop as its title colour: that is the look
     without the frame image.
4. **What does not translate.** Textures (rust, halftone, cracks, paper), chrome bevels, script lettering, and
   pictures inside the letters stay in the image, never in the recipe. The small label above a stamp ("ACTION",
   "DANGER ZONE") is the design's **Kicker**. Chevrons and arrows belong to the frame art.
5. **Two-tone titles** (white first line, coloured second line) are not a recipe value. They come from the user's
   own rich-text word colours or from Highlight Word, which the recipe must keep (§2).
6. **Check, then document.** Screenshot 16:9 and 9:16 with a short title, a long title and a coloured word. Then run
   `npm run typecheck` and `npm run build` and add a line to §4 if the reference was a new stamp.

### Stamp → live `textPreset` (hard rule)

A `stamp-*` file, or any badge with baked-in words (Victory Royale, Do It Now!, …), is a **reading source, not a
template**. Never copy its picture, cut its words out, or rebuild it as another fixed graphic. Extract its look into
`FRAMES[id].textPreset` in `src/lib/choiceDesign.ts`, so the choice's own `RichRun[]` title wears it.

**Extract these five values, as data only (no CSS strings in the recipe):**

| From the stamp | Into the recipe | Limit |
| --- | --- | --- |
| Slant of the letters | `skewDeg` (drawn as `skewX(-deg)`) | ≤ 10 |
| Top-to-bottom gradient in the glyphs | `fill.stops` (2–3 stops, top → bottom) | Drawn by `gradientFill` (§3.3); the preset's title colour = the middle stop |
| Outer contour | `strokeWidth` + `strokeColor` (px on 720 px), drawn with `paint-order: stroke fill`, so the stroke sits outside the fill and never thins the letters | 1–3 px |
| 3D extrusion / neon / sticker offset | `shadows[]`, front to back (§3.1 patterns); neon glow uses `color: 'accent'` | ≤ 6 layers |
| Room between the letters and the plate | `safePadding` `[vertical, horizontal]` + `fit` + `autoShrink` | see the diacritics bounds below |

Texture, chrome bevel, script lettering, chevrons and sparkles stay in the art (§3.4). Two-tone lines come from the
user's word colours or Highlight Word (§3.5).

**Turkish diacritics: overflow and clipping bounds.** Capital `İ Ö Ü` (dots) and `Ğ` (breve) rise above cap height;
`Ç Ş` (cedilla) drop below the baseline. With a stroke and a hard shadow they reach furthest of all. The rules:

1. **Line height is a floor the recipe never touches.** `titleCss` sets 1.05 (Bebas) / 1.25 (others); a recipe has no
   line-height field and must not add one. The diacritics' room comes from that line box, never from negative margins.
2. **Vertical `safePadding[0]` ≥ `strokeWidth` + the largest `|y|` of a hard (`blur` 0) shadow layer.** Then an
   outlined, extruded `Ğ` or `Ş` still sits inside the plate's empty area. Horizontal `safePadding[1]` ≥
   `title size × tan(skewDeg)` (≈ 0.18 × size at 10°), because the slant pushes the top-right corner outward.
3. **Nothing in the frame title clips.** The frame button is `overflow: visible`; the safe box limits by padding,
   never by `overflow: hidden`, `line-clamp` or an ellipsis. A mask that must clip during a text animation leaves
   room above (≥ 0.2 em) and below (≥ 0.12 em) and lets go entirely once the text rests. Slide Mask clips with
   `inset(-20% … -20% …)`. Word Reveal (`RevealWord`) is a `clip-path` that cuts only the bottom edge while the
   word rises: the word starts 150 % down, so dots above its caps stay under the edge. Its last keyframe opens the
   clip completely, with no completion callback, so a resting word's stroke, shadows and glow are never cut. A new
   mask follows the same pattern: never an `overflow: hidden` that stays on after the animation.
4. **Caps follow the language.** Uppercase only through `text-transform` with the viewer's `lang`
   (`i` → `İ`, `ı` → `I`). Never uppercase the stored text.

**Two lines at most, in 16:9 rows and 9:16 stacks.** Every recipe has `autoShrink.maxLines: 2` and `minScale` ≥ 0.6
(all current frames do). A title that would need a third line shrinks first, down to `minScale × size`. A title that is
still too long wraps to a third line rather than being cut: losing words is worse than one extra line. Test with
`ÇIĞLIK ŞÖYLE İÇERİ ÜŞÜDÜ` (short) and `GÜNEŞ DOĞMADAN ÖNCE ŞEHRİN İÇİNDEN ÇIKIŞI BUL` (long) in 16:9 side by side and
in 9:16 stacked, plus one coloured word. Check that no dot, breve or cedilla touches or crosses the artwork.

**Only in the render layer.** Apply recipes in `src/components/ChoiceButtons.tsx` (`frameLook`, `gradientFill`,
`frameTitleCss`, `titlePieces`):
- `RichRun` stays `{ text, b?, i?, color? }`: no new run fields, no stored markup, never HTML.
- A word with its own `color` keeps it: no gradient, and the contrast outline (§2) beats the recipe stroke.
- No new stored design or choice field, so persist stays at v10 and undo / redo (`store/history.ts`) is unchanged.
- Stamp images themselves still draw no live text (§1); the recipe goes on a **blank frame**.

### Checklist: stamp → blank frame

Tick every line before you wire a stamp recipe onto a blank frame (`FRAMES[id].textPreset`):

1. **Frame match.** The frame's own colours agree with the stamp's palette (warm gold on an amber / red border, not on
   a lime tape). Pick one frame; one recipe per frame.
2. **Palette / `fill` stops.** 2–3 stops, top → bottom, sampled from the stamp's glyphs. The preset's title colour =
   the middle stop (`PRESET_DESIGNS[p].title.color`): the look when the frame image fails.
3. **Slant.** `skewDeg` ≤ 10.
4. **Contour.** `strokeWidth` 1–3 px (720 px frame), a dark tone of the fill or of the frame's inside.
5. **Depth.** Hard 3D steps `{ n, n, 0 }`, 1 px apart, darkening, then the glow and one soft drop. With a `fill`,
   write them as usual; `gradientFill` turns them into steps.
6. **Room.** `safePadding[0]` ≥ `strokeWidth` + the largest hard-shadow `|y|`; `safePadding[1]` ≥ title size ×
   tan(`skewDeg`). `autoShrink.maxLines` 2, `minScale` ≥ 0.6, `fit` set so the short test title sits on one or two lines.
7. **Turkish and two lines.** Run a temporary harness (delete it afterwards) with `ÇIĞLIK ŞÖYLE İÇERİ ÜŞÜDÜ` (one
   word coloured) and `GÜNEŞ DOĞMADAN ÖNCE ŞEHRİN İÇİNDEN ÇIKIŞI BUL`. Use `--lang=tr-TR`, 16:9 side by side and 9:16
   stacked, Instant and Word Reveal. Pass when every title has ≤ 2 lines, its box is inside the button (DOM check),
   no dot, breve or cedilla is cut or touches the artwork, and the coloured word keeps its colour.
8. **Untouched.** `RichRun[]`, persist v10 and undo / redo. Then run `npm run typecheck` and `npm run build`, and add a
   note under §4.

## 4. Inspiration catalogue — the stamps

The baked-in stamps are the reference set for recipes. Read them for typography only; never cut text out of them.

| Stamp (`id`) | Letters and slant | Fill | Contour | Depth / glow | Recipe sketch |
| --- | --- | --- | --- | --- | --- |
| Proceed to Next Level (`nextLevel`) | Heavy condensed caps, forward slant ≈ 8° | Line 1 white; line 2 yellow → amber gradient | Thin dark teal outline | Hard teal 3D step under line 1; warm yellow glow around line 2 | `bebas`, `skewDeg` 8, stroke 1.5 `#0f3b4a`, shadows: 3 hard steps + accent glow 14 |
| Make Your Decision (`makeDecision`) | Heavy condensed caps, slant ≈ 6° | Line 1 white; line 2 flat lime `#d4f41c` | Black outline | Hard lime offset under line 1, black offset under line 2 (sticker look) | `bebas`, `skewDeg` 6, stroke 2 `#0a0a0a`, shadow `{3,3,0}` accent; kicker "Press to select" |
| Escape the City (`escapeCity`) | Line 1 neon brush script; line 2 wide extended caps, upright | Line 2 chrome: violet top → pink → orange bottom | Silver bevel edge | Pink neon glow (line 1), cyan haze behind | Script → not a font we ship: use `syne` caps, gradient fill (§3.3), neon shadows (white core + accent 6/14/28) |
| Go All In (`goAllIn`) | Wide blocky caps, upright | Cracked stone / metal texture | Dark metallic rim | Orange ember glow from behind, smoke | Texture stays in art: `montserrat` 700, `letterSpacing` wide, stroke 1.5 `#1a1a1a`, shadows: 4 hard dark steps + orange glow 22 |
| Choose the Dangerous Path (`choosePath`) | Three lines: outlined caps / condensed white caps / heavy caps, slant ≈ 6° | Line 1 hollow (cyan stroke only); line 3 yellow → orange gradient | Black on line 3; cyan neon on line 1 | Cyan neon glow; warm glow under line 3 | `bebas`, `skewDeg` 6, stroke 2 `#0a0a0a`, gradient fill, accent glow 12 / 24; mixed lines come from word colours |
| Do Not Enter (`doNotEnter`) | Line 1 brush caps; line 2 rounded heavy caps, upright | Line 2 red with a halftone check pattern | Thick white sticker border + black outer line | Hard black offset (die-cut sticker) | `montserrat` 700, stroke 3 `#ffffff` + hard shadow `{4,4,0}` `#0a0a0a` (the white border is the stroke; pattern stays in art) |
| Take the Shot (`takeShot`) | Heavy italic caps, strong slant ≈ 10° | Line 1 white; line 2 yellow → orange → red gradient with speed streaks | Line 1 blue outline; line 2 dark red rim | Line 2 3D extrusion in dark red | `bebas`, `skewDeg` 10, stroke 2 `#1d4ed8` (line 1 look), gradient fill, 4 hard `#7f1d1d` steps; kicker "Final call" |
| Victory Royale (`victoryRoyale`) | Heavy italic caps, slant ≈ 10°, two lines | Glossy gold: yellow top → amber → orange bottom, specular highlight | Dark navy rim + outer white sticker border | Deep orange-red 3D extrusion; sparkles and burst behind | `montserrat` 700, `skewDeg` 10, stroke 2.5 `#111827`, gradient fill, 5 hard `#9a3412` steps + soft drop |
| Danger Zone (`dangerZone`) | Stencil-cut blocky caps, rotated ≈ −8° on a plate | Yellow with diagonal orange hazard stripes, scratched | Thick dark plate + white outer border | Dark extrusion; tape strips behind | Stripes and stencil cuts stay in art: `bebas`, `letterSpacing` wide, stroke 2.5 `#111111`, hard shadow `{4,4,0}`, accent `#facc15` |
| Do It Now! (`doItNow`) | Heavy italic caps, slant ≈ 10°, two lines, chevrons after line 2 | Line 1 white (scratched); line 2 yellow → orange gradient | Lime inner line + black outline + white sticker border | Dark purple 3D extrusion; spray splatter | Grunge / chevrons stay in art: `montserrat` 700, `skewDeg` 10, stroke 2.5 `#0a0a0a`, gradient fill (yellow → orange), 4 hard `#2e1065` steps |
| Final Round (`finalRound`) | Wide engraved caps, slant ≈ 8°, two lines | Polished gold over crimson, engraved inner line | Dark maroon rim + white sticker border | Deep crimson 3D extrusion; sparkles, laurels | Laurels / engraving stay in art: `syne` 800, `skewDeg` 8, stroke 2 `#3b0a0a`, gradient fill (gold → amber), 5 hard `#7f1d1d` steps + soft drop |
| Take the Risk! (`takeTheRisk`) | Heavy italic caps, slant ≈ 10°, two lines | Hollow neon tubes: lime line 1, yellow → orange line 2 | Teal / dark rim | Lime and cyan neon glow over a violet haze; slime drips | `montserrat` 700, `skewDeg` 10, stroke 2 `#0f172a`, neon shadows (white core + accent 6 / 14 / 28) |
| Watch This! (`watchThis`) | Heavy rounded italic caps, slant ≈ 8°, two lines | Line 1 white; line 2 yellow → orange gradient | Black outline | Pink / cyan glow halo, sparkles | `montserrat` 700, `skewDeg` 8, stroke 2.5 `#0a0a0a`, gradient fill, pink glow 18 + hard shadow `{3,3,0}` |
| Boss Fight (`bossFight`) | Jagged comic caps, slight bounce | Red → orange → yellow lava with cracks and halftone | Black outline + white outer border | Comic explosion burst behind | Cracks / burst stay in art: `bebas`, `skewDeg` 4, stroke 2.5 `#0a0a0a`, gradient fill (red → yellow), hard shadow `{3,3,0}` |

Notes:
- The first seven are two-tone (a light lead line plus a coloured key line), with heavy caps, a slant or a strong 3D
  edge, and a kicker label. The key line is the user's formatted words.
- `neonBar` wears the Take the Risk! recipe (Montserrat 700, 10° slant, dark rim + hard step, white core + accent
  glow 6 / 14 / 28). The Neon Bar preset's title colour is lime `#bef264`; its lime → yellow gradient is still only a
  `// fill:` comment, so the wired Neon Bar look has not changed.
- The Final Round recipe (Syne 700, 8° slant, maroon contour, three crimson 3D steps, warm glow; gold gradient
  `fill` `#fde68a` → `#fbbf24` → `#d97706`; title colour gold `#fbbf24`) is kept as the reference in
  `STAMP_RECIPES.finalRound` (`src/lib/choiceDesign.ts`). `comicBurst` wears a fitted copy: `fit` 0.88,
  `safePadding` [5, 10], `minScale` 0.62, a softer drop `{0, 6, 12}`, `inkSoft` `#fcd34d`. The Comic Burst preset's
  title colour is `#fbbf24`. `tacticalHud` keeps its original mono + cyan phosphor look. Stamp recipes not yet on a
  frame go in `STAMP_RECIPES`, typed as `FrameTextPreset`, so the type check keeps them valid.
- Stamp looks are also **text effects**: `TEXT_EFFECT_RECIPES` maps Gold Extrude → `STAMP_RECIPES.finalRound` and
  Neon Tube → `STAMP_RECIPES.takeTheRisk`. `recipeEffectCss` draws the recipe's `fill`, contour and shadows
  (`gradientFill`) on any title, framed or not; a coloured word keeps its colour and wears the contour / shadows. The
  recipe's font, slant, padding and fit stay with frames, so Typography choices win. A frame's own recipe applies
  only under Clean / Highlight Word; these effects keep their own look on a frame too. To add one: put the recipe in
  `STAMP_RECIPES`, add the effect id to `ChoiceTextEffect`, `TEXT_EFFECTS`, `TEXT_EFFECT_LABELS` and
  `TEXT_EFFECT_RECIPES`. No migration is needed, because `normalizeDesign` validates against `TEXT_EFFECTS`.
- **Metallic fills** (Brushed Gold, Liquid Chrome, Copper Ember, Rose Gold) are the same kind of effect, built by
  `metal(stops, strokeColor, glow)` in `TEXT_EFFECT_RECIPES` and listed in `METALLIC_EFFECTS`. They appear in the
  panel's Color / Fill menu (Title scope), not in the Text effect list. A new metallic: add the id there and in
  `ChoiceTextEffect`, `TEXT_EFFECTS` and `TEXT_EFFECT_LABELS`; keep 4–5 stops (light → mid → dark → highlight → deep).
- `comicBurst` is the first wired frame with a `fill`. Next Level, Escape the City, Choose the Dangerous Path, Take
  the Shot and Take the Risk! (`neonBar`) are the next candidates.

## 5. Sizing — the visible frame, not the canvas

- `bar` is the measured visible body (alpha > 200, sparse spikes / grain ignored). The button **is** that box: its
  `aspect-ratio` is `frameAspect(bar)` and its width is the layout's (row max / stacked width).
- The full canvas is an `absolute` layer that is larger than the button (`FrameLayer`, `background-size: 100% 100%`)
  with `overflow: visible`. Glow, spikes and transparent margins spill out and **never** add to layout size, so
  16:9 rows and 9:16 stacks space buttons by the visible bodies only.
- Text sits in `safe` (measured empty interior) plus `safePadding`, via % padding (relative to width) + px. Measure
  `bar` / `safe` from the pixels (a temporary canvas page in headless Edge); never guess or hand-tune by eye.

## 6. Contrast, fallbacks, compatibility

- **Contrast at render time only.** `inkFallback` swaps unreadable colours while drawing; the project's stored
  colours, runs and sizes are never rewritten. Leaving the frame (or the image failing) shows the stored colours
  again.
- **Missing image.** `useFrameUsable` / `useFramesUsable` track loading. A frame that cannot load falls back to the
  preset's CSS / framer-motion look (full `traits`, no `textPreset`). A per-choice stamp falls back to the drawn text
  button, and its panel tile shows **Unavailable**.
- **Undo / redo.** Design edits go through `setChoiceDesign`; per-choice `stamp` through `updateChoice`. Both are
  covered by `store/history.ts`. Never keep frame state outside them.
- **Persistence.** No new stored field for frame typography: `textPreset` is static code. The v10 format stays.
  Optional per-choice fields need no migration; unknown stamp names are dropped on load.
- Motion: entrance / text animations wrap the recipe's title. All loops stop under reduced motion and in thumbnails
  (`still`).

## 7. Checklist for a new frame

1. Put the transparent 1344 × 756 WebP in `public/styles/` (kebab-case name; `stamp-` prefix only for baked text).
2. Measure `bar`, `safe`, `surface` from the pixels.
3. Add `FRAMES[name]` with its `textPreset`, then point a preset at it (`traits.frame`, `traits.type` from the recipe).
4. Check 16:9 side by side, 9:16 stacked, a long two-line title, a coloured word, and the missing-image fallback.
   Delete temporary harness files.
5. Run `npm run typecheck` and `npm run build` (zero errors). Update CLAUDE.md §5.9.
