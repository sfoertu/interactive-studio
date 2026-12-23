/**
 * Hand-written examples of projects as older builds stored them in localStorage
 * (`interactive-studio:project` → `{ state, version }`), one per schema change of the persist migration.
 * Field sets follow the comments in `store/project.ts` migrate(); values are arbitrary test data.
 */
const clipBase = (id: string, duration: number) => ({
  id,
  name: id.toUpperCase(),
  fileName: `${id}.mp4`,
  fileSize: 1000,
  mimeType: 'video/mp4',
  duration,
  width: 1280,
  height: 720,
  thumbnail: 'data:image/jpeg;base64,',
  waveform: null,
  waveformStatus: 'none',
  position: null,
});

const common = { title: 'Legacy story', aspectRatio: '16:9', tab: 'editor', timelineZoom: 1 };

/** v1: no timeline; one shared trim and volume on each clip; choices without a transition. */
export const v1 = () => ({
  ...common,
  clips: [
    { ...clipBase('a', 10), inPoint: 2, outPoint: 8, volume: 0.5, choices: [{ id: 'c1', label: 'Go', targetClipId: 'b' }] },
    { ...clipBase('b', 5), choices: [] },
  ],
  startClipId: 'a',
  activeClipId: 'a',
  selectedItemId: 'stale',
});

/** v3: timeline items with their own trim; volume still on the clip; transitions without a kind; no fx. */
export const v3 = () => ({
  ...common,
  clips: [
    { ...clipBase('a', 10), volume: 0.8, choices: [] },
    { ...clipBase('b', 5), choices: [{ id: 'c1', label: 'Back', targetClipId: 'a' }] },
  ],
  sequence: [
    { id: 'i1', clipId: 'a', inPoint: 1, outPoint: 9 },
    { id: 'i2', clipId: 'b', inPoint: 0, outPoint: 5, transition: { fromItemId: 'i1', duration: 1 } },
  ],
  startClipId: null,
  activeClipId: 'a',
  selectedItemId: null,
});

const fullItem = (id: string, clipId: string, outPoint: number) => ({
  id,
  clipId,
  inPoint: 0,
  outPoint,
  transition: null,
  speed: 1,
  volume: 1,
  muted: false,
  fadeIn: 0,
  fadeOut: 0,
  effects: { brightness: 1, contrast: 1, saturation: 1 },
  fx: [],
});

/** v6: choices carry a transition; there is no choice design yet (→ Classic). */
export const v6 = () => ({
  ...common,
  clips: [
    { ...clipBase('a', 10), choices: [{ id: 'c1', label: 'Fade to B', targetClipId: 'b', transition: { kind: 'crossfade', duration: 1 } }] },
    { ...clipBase('b', 5), choices: [] },
  ],
  sequence: [fullItem('i1', 'a', 10), fullItem('i2', 'b', 5)],
  overlays: [{ id: 'o1', kind: 'title', start: 0, end: 3, text: 'Hello', size: 8, color: '#ffffff', x: 50, y: 20 }],
  startClipId: 'a',
  activeClipId: 'a',
  selectedItemId: null,
  selectedOverlayId: 'o1',
});

/** v8: a partial choice design (no typography, no v10 fields) and an out-of-range value. */
export const v8 = () => ({
  ...v6(),
  choiceDesign: { preset: 'editorial', opacity: 5, stagger: 0.2 },
});

/** v10: current schema, with data a hand edit or a newer build could leave behind. */
export const v10 = () => ({
  ...v6(),
  clips: [
    {
      ...clipBase('a', 10),
      choiceDesign: { preset: 'minimalLine', offsetX: 0.9, scale: 3 },
      choices: [
        { id: 'c1', label: 'Go now', targetClipId: 'b', transition: { kind: 'cut', duration: 0.5 }, title: [{ text: 'Go', color: 'red' }, { text: ' now', b: true, junk: 1 }], stamp: 'notAStamp' },
        { id: 'c2', label: 'All in', targetClipId: 'b', transition: { kind: 'cut', duration: 0.5 }, stamp: 'nextLevel' },
      ],
    },
    { ...clipBase('b', 5), choices: [] },
  ],
  choiceDesign: { preset: 'cinemaGlass', focusDimming: true, timerSeconds: 99, kicker: 'Choose' },
});
