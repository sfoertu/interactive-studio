import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { CURRENT_SCHEMA, LEGACY_KEY } from '../lib/projectFormat';
import { projectStorage } from '../lib/projectStorage';
import { clamp } from '../lib/time';
import { clampKeys, normalizeColorKeys, splitKeys, type ColorKey } from '../lib/colorKeys';
import { A1_LANE, audioEnd, audioLength, clampFade, clampGain, compactLanes, laneCount, MIN_AUDIO, routeLane, type Span } from '../lib/audio';
import { DEFAULT_DESIGN, editRuns, isStamp, normalizeDesign, normalizeRuns, PRESET_DESIGNS, runsText, type ChoiceDesign, type RichRun, type StampName } from '../lib/choiceDesign';

/** Shortest a timeline copy can be trimmed to (source seconds); also the split guard at a copy's edges. */
export const MIN_TRIM = 0.2;
export const MAX_CHOICES = 4;
export const MAX_ZOOM = 8;
export const SPEEDS = [0.5, 1, 2] as const;
/** Split is refused this close (timeline seconds) to an item edge or a transition. */
export const SPLIT_EDGE = 0.1;

export type AspectRatio = '16:9' | '9:16';
export type WorkspaceTab = 'editor' | 'flow';
export type WaveformStatus = 'pending' | 'ready' | 'none';

export type ChoiceTransitionKind = 'cut' | 'crossfade';

/** How branching Preview moves from a scene's last frame to the chosen clip. */
export interface ChoiceTransition {
  kind: ChoiceTransitionKind;
  /** Crossfade length in seconds (kept when switching to Cut, so switching back restores it). */
  duration: number;
}

export const CUT: ChoiceTransition = { kind: 'cut', duration: 0.5 };
export const CHOICE_FADE_MIN = 0.1;
export const CHOICE_FADE_MAX = 2;

export interface Choice {
  id: string;
  label: string;
  targetClipId: string | null;
  /** Missing on choices saved before v6 — treated as a cut. */
  transition?: ChoiceTransition;
  /** Formatted title (Choice Design). Its plain text always equals `label`; absent = `label` unformatted. */
  title?: RichRun[];
  /** Optional second line under the title. */
  subtitle?: string;
  /** Ready-made stamp graphic shown instead of the drawn button (absent = text button). Optional: older projects need no migration. */
  stamp?: StampName;
  /** Own button look from Story Flow (lib/buttonLook.ts): Solid / Outline / Glass. Absent = the scene's Choice Design. Optional (v10). */
  buttonStyle?: string;
  /** Colour of the own button look (#RRGGBB). */
  color?: string;
  /** Hover / click effect in Preview: none, sparkle, glow, pop. Optional (v10). */
  effect?: string;
}

/** The title runs of a choice (plain label when it has no formatting). */
export const choiceTitleRuns = (choice: Choice): RichRun[] =>
  choice.title && runsText(choice.title) === choice.label ? choice.title : [{ text: choice.label }];

export const choiceTransition = (choice: Choice): ChoiceTransition => choice.transition ?? CUT;

export interface Waveform {
  /** Normalised peak amplitudes (0–1), evenly spread over `duration`. */
  peaks: number[];
  duration: number;
}

/**
 * Clip metadata only. Media lives in session memory (see store/media.ts) and is
 * never written to localStorage.
 */
export interface Clip {
  id: string;
  name: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  duration: number;
  width: number;
  height: number;
  /** Legacy (≤ v3): volume used to live on the clip; it now belongs to each timeline item. */
  volume?: number;
  /** Small JPEG data URL generated on import (not a blob URL). */
  thumbnail: string;
  waveform: Waveform | null;
  waveformStatus: WaveformStatus;
  choices: Choice[];
  position: { x: number; y: number } | null;
  /** This scene's own choice design; absent = the project default. */
  choiceDesign?: ChoiceDesign;
  /**
   * Fixed clip number shown as #01, #02… (optional, persist stays v10): given on import as the next free number and
   * never changed, so removing a clip does not renumber the others. Older projects get them in Media order on load.
   */
  serial?: number;
  /**
   * 'audio' = an imported audio file (MP3 / WAV): a sound source for the audio lanes only — never on V1, in the Media
   * grid or in the story. Optional (persist stays v10); missing = a video clip.
   */
  kind?: 'video' | 'audio';
}

/** True for an imported audio file (a sound source, not a scene). */
export const isAudioSource = (c: Pick<Clip, 'kind'>) => c.kind === 'audio';

/** whipPan and lightStreaks are shader transitions (K-5, lib/transitionsGl.ts) with CSS fallbacks. */
export type TransitionKind = 'crossfade' | 'dip' | 'slide' | 'wipe' | 'zoom' | 'whipPan' | 'lightStreaks';

export const TRANSITION_LABELS: Record<TransitionKind, string> = {
  crossfade: 'Crossfade',
  dip: 'Dip to Black',
  slide: 'Slide',
  wipe: 'Directional Wipe',
  zoom: 'Zoom',
  whipPan: 'Whip Pan',
  lightStreaks: 'Light Streaks',
};

/**
 * Forward compatibility (K-1): a transition kind saved by a newer build is kept in the project unchanged and
 * played as a crossfade (transitionStyle's default); the UI names it UNKNOWN_TRANSITION_LABEL.
 */
export const isKnownTransition = (kind: string): kind is TransitionKind =>
  Object.prototype.hasOwnProperty.call(TRANSITION_LABELS, kind);
export const UNKNOWN_TRANSITION_LABEL = 'Unavailable transition';
export const transitionLabel = (kind: string) => (isKnownTransition(kind) ? TRANSITION_LABELS[kind] : UNKNOWN_TRANSITION_LABEL);

/** Direction the edge of a Directional Wipe travels in (screen space). */
export type WipeDirection = 'right' | 'left' | 'up' | 'down' | 'upRight' | 'upLeft' | 'downRight' | 'downLeft';

export interface Transition {
  fromItemId: string;
  duration: number;
  kind: TransitionKind;
  /**
   * Directional Wipe: edge direction (default right) and edge softness 0–1 (default 0.5).
   * Whip Pan: direction the pictures move, and motion blur (softness). Light Streaks: up / down = vertical
   * streaks, and streak intensity (softness). Same optional fields, so persist stays v10.
   */
  direction?: WipeDirection;
  softness?: number;
  /** Zoom: share of the transition spent zooming, 0.2–1 (default 0.8). */
  quickness?: number;
}

/** Colour adjustments of one timeline item; 1 = unchanged (CSS filter factors). */
export interface Effects {
  brightness: number;
  contrast: number;
  saturation: number;
}

export const NEUTRAL_EFFECTS: Effects = { brightness: 1, contrast: 1, saturation: 1 };
export const EFFECT_PRESETS = {
  bw: { label: 'Black & White', effects: { brightness: 1.05, contrast: 1.1, saturation: 0 } },
  cinematic: { label: 'Cinematic', effects: { brightness: 0.92, contrast: 1.2, saturation: 0.75 } },
} as const satisfies Record<string, { label: string; effects: Effects }>;

export type FxKind =
  | 'zoomIn'
  | 'shake'
  | 'motionBlur'
  | 'glitch'
  | 'flash'
  | 'grain'
  | 'kenBurns'
  | 'crashZoom'
  | 'lightLeak'
  // A still image from a texture pack (public/fx/<pack>/), named by ClipEffect.asset
  | 'texture'
  // WebGL shader effects (bloom … pixelate, vintageFilm ported from pixi-filters, MIT — see THIRD_PARTY_NOTICES.md;
  // splitTone is our own shader)
  | 'bloom'
  | 'shockwave'
  | 'zoomBlur'
  | 'crt'
  | 'pixelate'
  | 'vintageFilm'
  | 'splitTone';

/**
 * An animated effect on one timeline copy. `start` / `duration` are timeline seconds measured from the
 * copy's own start, so the effect moves with the clip and never applies to other copies.
 */
export interface ClipEffect {
  id: string;
  kind: FxKind;
  start: number;
  duration: number;
  /** 0–1; 0 shows the original picture. */
  intensity: number;
  params: Record<string, number>;
  /**
   * `texture` only: the pack asset id (`pack-02/fx-bokeh-06-large-soft-rose`, see lib/texturePack.ts). Optional, so
   * persist stays v10; an id the pack does not have is kept and drawn as nothing.
   */
  asset?: string;
}

export const MIN_FX = 0.1;

export type OverlayKind = 'title' | 'subtitle' | 'logo';

/** A title, typed subtitle or logo on the overlay track above V1 (sequence time). */
export interface Overlay {
  id: string;
  kind: OverlayKind;
  start: number;
  end: number;
  text: string;
  /** Text: font size in % of the frame's shorter side. Logo: width in % of the frame width. */
  size: number;
  color: string;
  /** Centre of the element in % of the video frame. */
  x: number;
  y: number;
  /** Logo only: downscaled image as a data URL (small, safe to persist — never a blob URL). */
  image?: string;
  /** Logo only: width / height of the image. */
  aspect?: number;
  /**
   * Text only, optional (persist stays v10; missing = static): entrance / exit text animation and seconds per
   * line or word. Values this build does not know are kept and drawn static (lib/overlayText.ts).
   */
  animation?: OverlayAnimation;
}

export type TextAnimKind = 'maskReveal' | 'wordSlam';

export interface OverlayAnimation {
  in?: TextAnimKind;
  out?: TextAnimKind;
  duration?: number;
}

/**
 * One placement of a clip on the V1 timeline. Items play back to back in array order.
 * Each placement has its own trim, so the same source can be used several times with different In/Out.
 */
export interface SequenceItem {
  id: string;
  clipId: string;
  /** Source-time In/Out of this placement (seconds). */
  inPoint: number;
  outPoint: number;
  /**
   * Crossfade from the previous timeline item into this one: the two overlap for `duration` seconds.
   * Only valid while `fromItemId` is still the item directly before this one.
   */
  transition?: Transition | null;
  /** Playback speed (0.5, 1 or 2): the item lasts (Out − In) / speed on the timeline. */
  speed: number;
  /** 0–1 */
  volume: number;
  muted: boolean;
  /** Audio fade lengths in timeline seconds. */
  fadeIn: number;
  fadeOut: number;
  /** Colour correction (brightness / contrast / saturation). */
  effects: Effects;
  /**
   * Keyframed colour (optional, persist stays v10; lib/colorKeys.ts): with keys, the colour is interpolated between
   * them (times in timeline seconds from the copy's start) and `effects` is not used.
   */
  colorKeys?: ColorKey[];
  /** Animated effects (zoom, shake, blur, glitch, flash, grain). */
  fx: ClipEffect[];
}

/**
 * A free audio clip on the audio lanes under A1 (A2 = lane 0, A3 = lane 1…): the sound of a Media clip placed at its
 * own time, independent of V1. Clips play at once when they overlap; two on one lane crossfade (lib/audio.ts).
 * Optional in stored projects (`audioClips`, persist stays v10; missing = none).
 */
export interface AudioClip {
  id: string;
  clipId: string;
  /** Project time where the clip starts (seconds). */
  start: number;
  /** Source In / Out (seconds); the clip lasts Out − In on the timeline (always 1×). */
  inPoint: number;
  outPoint: number;
  /** 0 = A2, 1 = A3… */
  lane: number;
  /** Gain 0–2 (0 % – 200 %). */
  volume: number;
  muted: boolean;
  /** Fade lengths in seconds. */
  fadeIn: number;
  fadeOut: number;
  /** The V1 copy (item id) whose sound this clip was detached from (optional; Restore audio finds it by this). */
  detachedFrom?: string;
}

export type AudioClipPatch = Partial<Omit<AudioClip, 'id' | 'clipId'>>;

export type ItemSettings = Partial<Pick<SequenceItem, 'speed' | 'volume' | 'muted' | 'fadeIn' | 'fadeOut' | 'effects'>>;

/** Timeline length of an item (seconds). */
export const itemLength = (item: Pick<SequenceItem, 'inPoint' | 'outPoint' | 'speed'>) =>
  Math.max(0, item.outPoint - item.inPoint) / (item.speed || 1);

type Trim = { inPoint?: number; outPoint?: number };

interface ProjectData {
  title: string;
  clips: Clip[];
  sequence: SequenceItem[];
  overlays: Overlay[];
  /** Free audio clips on lanes A2, A3… (optional when stored; always an array in the store). */
  audioClips: AudioClip[];
  selectedItemId: string | null;
  selectedOverlayId: string | null;
  startClipId: string | null;
  activeClipId: string | null;
  aspectRatio: AspectRatio;
  tab: WorkspaceTab;
  timelineZoom: number;
  /** Project default look of choice buttons (scenes may override it). */
  choiceDesign: ChoiceDesign;
  /**
   * Highest clip number ever given in this project (optional, persist stays v10): a new clip always gets a higher one,
   * so a removed clip's #ID is never reused. Missing = the highest serial of the current clips.
   */
  lastSerial?: number;
}

interface ProjectActions {
  setTitle: (title: string) => void;
  setTab: (tab: WorkspaceTab) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  setTimelineZoom: (zoom: number) => void;
  addClip: (clip: Clip) => void;
  removeClip: (id: string) => void;
  setActiveClip: (id: string | null) => void;
  updateClip: (id: string, patch: Partial<Omit<Clip, 'id'>>) => void;
  /** Trims one timeline item; other placements of the same clip are untouched. */
  setTrim: (itemId: string, edges: Trim) => void;
  /** Sets the crossfade between an item and the item before it (0 removes it). Clamped to what fits. */
  setOverlap: (itemId: string, duration: number) => void;
  /** Re-clamps every placement of a clip to its (possibly changed) duration, e.g. after re-linking. */
  fitItemsToClip: (clipId: string) => void;
  setStartClip: (id: string | null) => void;
  addChoice: (clipId: string, targetClipId?: string | null, label?: string) => void;
  updateChoice: (clipId: string, choiceId: string, patch: Partial<Omit<Choice, 'id'>>) => void;
  removeChoice: (clipId: string, choiceId: string) => void;
  reorderChoices: (clipId: string, choices: Choice[]) => void;
  /** Sets a choice's formatted title (its label follows the plain text). */
  setChoiceTitle: (clipId: string, choiceId: string, runs: RichRun[]) => void;
  /** Sets the project default design (clipId null) or a scene's own design. */
  setChoiceDesign: (clipId: string | null, design: ChoiceDesign) => void;
  /** Gives a scene its own design (a copy of the default) or removes it. */
  setSceneDesign: (clipId: string, custom: boolean) => void;
  /** Makes a scene's own design the project default (the scene then follows the default). */
  makeSceneDesignDefault: (clipId: string) => void;
  setClipPosition: (id: string, position: { x: number; y: number }) => void;
  /** Inserts a clip at a boundary index (0 = before the first item). Returns the new item id. */
  insertItem: (clipId: string, index: number) => string;
  /** Moves an item to a boundary index of the current sequence (0…length). */
  moveItem: (itemId: string, boundary: number) => void;
  removeItem: (itemId: string) => void;
  selectItem: (itemId: string | null) => void;
  /** Volume, mute, fades, speed or colour of one timeline item. */
  setItemSettings: (itemId: string, patch: ItemSettings) => void;
  setTransitionKind: (itemId: string, kind: TransitionKind) => void;
  setTransitionSettings: (itemId: string, patch: Pick<Transition, 'direction' | 'softness' | 'quickness'>) => void;
  /**
   * Cuts an item at sequence time `t` into two independent items (the first keeps the id and the
   * incoming transition; the second takes over the outgoing one). Returns the new item's id, or null.
   */
  splitItem: (itemId: string, t: number) => string | null;
  addOverlay: (overlay: Omit<Overlay, 'id'>) => string;
  updateOverlay: (id: string, patch: Partial<Omit<Overlay, 'id'>>) => void;
  removeOverlay: (id: string) => void;
  selectOverlay: (id: string | null) => void;
  /** Adds an animated effect to one timeline copy (clamped to the copy). Returns its id. */
  addFx: (itemId: string, fx: Omit<ClipEffect, 'id'>) => string;
  updateFx: (itemId: string, fxId: string, patch: Partial<Omit<ClipEffect, 'id' | 'kind'>>) => void;
  /** Replaces a copy's colour keys (cleaned and clamped to its length); empty / undefined removes them. */
  setColorKeys: (itemId: string, keys: ColorKey[] | undefined) => void;
  removeFx: (itemId: string, fxId: string) => void;
  /** Places a Media clip's sound at `start` on a free audio lane (routed down when it does not fit). Returns its id. */
  addAudioClip: (clipId: string, start: number, lane?: number) => string;
  /** Changes an audio clip; values are clamped (start ≥ 0, trim inside the source, gain 0–2, fades inside the clip). */
  updateAudioClip: (id: string, patch: AudioClipPatch) => void;
  removeAudioClip: (id: string) => void;
  /** Cuts an audio clip at project time `t` into two. Returns the new part's id, or null. */
  splitAudioClip: (id: string, t: number) => string | null;
  /** Removes empty lanes between used ones. */
  compactAudioLanes: () => void;
  /**
   * Detach: the sound of a 1× timeline copy becomes a free audio clip at the same time (same trim, volume and fades,
   * first lane that fits) and the copy is muted. One undo step. Returns the audio clip's id, or null.
   */
  detachItemAudio: (itemId: string) => string | null;
  /** Unmutes a copy whose sound was detached and (by default) removes its detached audio clips — one undo step. */
  restoreItemAudio: (itemId: string, removeCopies?: boolean) => void;
}

export type ProjectState = ProjectData & ProjectActions;

export const DEFAULT_TITLE = 'Untitled Story';

const initialData: ProjectData = {
  title: DEFAULT_TITLE,
  clips: [],
  sequence: [],
  overlays: [],
  audioClips: [],
  selectedItemId: null,
  selectedOverlayId: null,
  startClipId: null,
  activeClipId: null,
  aspectRatio: '16:9',
  tab: 'editor',
  timelineZoom: 1,
  choiceDesign: DEFAULT_DESIGN,
};

/** Applies In/Out edits to an item, keeping it inside the source duration and at least MIN_TRIM long. */
function applyTrim<T extends { inPoint: number; outPoint: number }>(item: T, duration: number, edges: Trim): T {
  if (duration < MIN_TRIM) return item;
  let inPoint = edges.inPoint ?? item.inPoint;
  let outPoint = edges.outPoint ?? item.outPoint;
  outPoint = clamp(outPoint, MIN_TRIM, duration);
  if (edges.inPoint !== undefined) {
    inPoint = clamp(inPoint, 0, outPoint - MIN_TRIM);
  } else {
    inPoint = clamp(inPoint, 0, duration - MIN_TRIM);
    outPoint = clamp(outPoint, inPoint + MIN_TRIM, duration);
  }
  if (inPoint === item.inPoint && outPoint === item.outPoint) return item;
  return { ...item, inPoint, outPoint };
}

const ITEM_DEFAULTS = { speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0 };

const newItem = (clip: Pick<Clip, 'id' | 'duration'>): SequenceItem => ({
  id: crypto.randomUUID(),
  clipId: clip.id,
  inPoint: 0,
  outPoint: clip.duration,
  transition: null,
  ...ITEM_DEFAULTS,
  effects: { ...NEUTRAL_EFFECTS },
  fx: [],
});

/** Load-time cleanup of a copy's optional colour keys (dropped when none are valid). */
function cleanItemKeys(item: SequenceItem): SequenceItem {
  if (item.colorKeys === undefined) return item;
  const colorKeys = normalizeColorKeys(item.colorKeys, itemLength(item));
  if (colorKeys) return { ...item, colorKeys };
  const { colorKeys: _drop, ...rest } = item;
  return rest;
}

/** Keeps every effect inside its copy: start ≥ 0, at least MIN_FX long, ending by the copy's end. */
function clampFx(list: ClipEffect[], len: number): ClipEffect[] {
  let changed = false;
  const next = list.flatMap((e) => {
    if (len < MIN_FX) return [];
    const start = Math.min(Math.max(0, e.start), Math.max(0, len - MIN_FX));
    const duration = Math.min(Math.max(MIN_FX, e.duration), len - start);
    if (start === e.start && duration === e.duration) return [e];
    changed = true;
    return [{ ...e, start, duration }];
  });
  return changed || next.length !== list.length ? next : list;
}

const snapSpeed = (speed: number) =>
  SPEEDS.reduce((best, s) => (Math.abs(s - speed) < Math.abs(best - speed) ? s : best), 1 as number);

const floorTenth = (n: number) => Math.floor(n * 10 + 1e-6) / 10;

/**
 * Keeps the timeline valid after any change (trim, speed, delete, reorder, split):
 * - a transition survives only while its `fromItemId` is still the previous item, and is clamped so it
 *   never exceeds either item's free timeline length — at most two items ever overlap;
 * - audio fades are clamped to the item's timeline length.
 */
/** Session memory of a transition's type / settings while its overlap is dragged to zero and back. */
const lastTransitionSettings = new Map<string, Transition>();

export function normalizeTransitions(sequence: SequenceItem[]): SequenceItem[] {
  let prevFree = 0;
  let changed = false;
  const next = sequence.map((item, i) => {
    const len = itemLength(item);
    const prev = sequence[i - 1];
    let tr = item.transition ?? null;
    if (tr && (!prev || tr.fromItemId !== prev.id)) tr = null;
    if (tr) {
      const d = Math.min(Math.round(tr.duration * 10) / 10, floorTenth(Math.min(prevFree, len)));
      tr = d >= 0.05 ? (d === tr.duration ? tr : { ...tr, duration: d }) : null;
    }
    prevFree = len - (tr?.duration ?? 0);
    const fadeIn = Math.min(item.fadeIn, floorTenth(len));
    const fadeOut = Math.min(item.fadeOut, floorTenth(len - fadeIn));
    const fx = clampFx(item.fx ?? [], len);
    const colorKeys = item.colorKeys && item.colorKeys.some((k) => k.t > len + 1e-6) ? clampKeys(item.colorKeys, len) : item.colorKeys;
    if (tr === (item.transition ?? null) && fadeIn === item.fadeIn && fadeOut === item.fadeOut && fx === item.fx && colorKeys === item.colorKeys) return item;
    changed = true;
    return colorKeys ? { ...item, transition: tr, fadeIn, fadeOut, fx, colorKeys } : { ...item, transition: tr, fadeIn, fadeOut, fx };
  });
  return changed ? next : sequence;
}

const mapClip = (clips: Clip[], id: string, fn: (clip: Clip) => Clip) =>
  clips.map((clip) => (clip.id === id ? fn(clip) : clip));

/** A blank project (new project, and the state before a project is loaded). */
export const blankProjectData = (): ProjectData => ({ ...initialData, clips: [], sequence: [], overlays: [], audioClips: [], lastSerial: undefined });

/** Clamps one audio clip to its source and the gain / fade limits (same object when already valid). */
export function fitAudioClip(a: AudioClip, sourceDuration: number): AudioClip {
  const dur = Math.max(MIN_AUDIO, sourceDuration || 0);
  const outPoint = clamp(Number.isFinite(a.outPoint) ? a.outPoint : dur, MIN_AUDIO, dur);
  const inPoint = clamp(Number.isFinite(a.inPoint) ? a.inPoint : 0, 0, outPoint - MIN_AUDIO);
  const start = Math.max(0, Number.isFinite(a.start) ? a.start : 0);
  const lane = Number.isInteger(a.lane) && a.lane >= A1_LANE ? a.lane : 0;
  const volume = clampGain(a.volume);
  const muted = a.muted === true;
  const len = outPoint - inPoint;
  const fadeIn = clampFade(a.fadeIn, len, 0);
  const fadeOut = clampFade(a.fadeOut, len, fadeIn);
  if (
    outPoint === a.outPoint && inPoint === a.inPoint && start === a.start && lane === a.lane && volume === a.volume &&
    muted === a.muted && fadeIn === a.fadeIn && fadeOut === a.fadeOut
  )
    return a;
  return { ...a, start, inPoint, outPoint, lane, volume, muted, fadeIn, fadeOut };
}

/**
 * Audio clips as loaded: drops entries without an id or whose Media clip is gone, clamps the rest and closes empty
 * lanes. Returns the same array when nothing changes.
 */
export function normalizeAudioClips(list: unknown, clips: readonly Clip[]): AudioClip[] {
  if (!Array.isArray(list)) return [];
  const byId = new Map(clips.map((c) => [c.id, c]));
  let changed = false;
  const out: AudioClip[] = [];
  for (const raw of list as AudioClip[]) {
    const clip = raw && typeof raw.id === 'string' ? byId.get(raw.clipId) : undefined;
    if (!clip) {
      changed = true;
      continue;
    }
    let fit = fitAudioClip(raw, clip.duration);
    if (fit.detachedFrom !== undefined && typeof fit.detachedFrom !== 'string') {
      const { detachedFrom: _drop, ...rest } = fit;
      void _drop;
      fit = rest;
    }
    if (fit !== raw) changed = true;
    out.push(fit);
  }
  const compact = compactLanes(out);
  return changed || compact !== out ? compact : (list as AudioClip[]);
}

/** The fields that are saved (metadata + settings only; object URLs live in the unpersisted media store). */
/** What is stored: `audioClips` only when there are any (older builds never see an empty list). */
export type StoredProject = Omit<ProjectData, 'audioClips'> & { audioClips?: AudioClip[] };

export const partializeProject = (s: ProjectData): StoredProject => ({
  title: s.title,
  clips: s.clips,
  sequence: s.sequence,
  overlays: s.overlays,
  ...(s.audioClips.length > 0 && { audioClips: s.audioClips }),
  selectedItemId: s.selectedItemId,
  selectedOverlayId: s.selectedOverlayId,
  startClipId: s.startClipId,
  activeClipId: s.activeClipId,
  aspectRatio: s.aspectRatio,
  tab: s.tab,
  timelineZoom: s.timelineZoom,
  choiceDesign: s.choiceDesign,
  ...(s.lastSerial !== undefined && { lastSerial: s.lastSerial }),
});

/** Each copy's project-time span (the timeline layout's maths: a transition overlaps the previous copy). */
export function itemSpans(sequence: readonly SequenceItem[]): (Span & { id: string })[] {
  const out: (Span & { id: string })[] = [];
  let end = 0;
  sequence.forEach((it, k) => {
    const prev = sequence[k - 1];
    const overlap = prev && it.transition?.fromItemId === prev.id ? it.transition.duration : 0;
    const start = end - overlap;
    end = start + itemLength(it);
    out.push({ id: it.id, start, end });
  });
  return out;
}

/** True when a copy's sound has been detached (a free audio clip remembers it): A1 then shows that clip instead. */
export const isDetached = (audioClips: readonly AudioClip[], itemId: string) => audioClips.some((a) => a.detachedFrom === itemId);

/**
 * Where A1 is taken by sound still linked to its copy (every copy whose sound is not detached, muted ones included):
 * a free clip may sit on A1 only outside these spans.
 */
export function a1Blocked(sequence: readonly SequenceItem[], audioClips: readonly AudioClip[], except?: string): (Span & { id: string })[] {
  return itemSpans(sequence).filter((sp) => sp.id !== except && !isDetached(audioClips, sp.id));
}

/**
 * Keeps A1 clean after any edit: a free clip on A1 that now overlaps linked sound (the copies moved, a detached clip was
 * deleted and its copy's linked sound came back…) moves to the first lane under A1 that fits. Runs inside the same
 * state update, so it is part of the same undo step.
 */
function settleA1(s: ProjectState, patch: Partial<ProjectState>): Partial<ProjectState> {
  const sequence = patch.sequence ?? s.sequence;
  const list = patch.audioClips ?? s.audioClips;
  if ((patch.sequence === undefined && patch.audioClips === undefined) || !list.some((a) => a.lane === A1_LANE)) return patch;
  const blocked = a1Blocked(sequence, list);
  let next = list;
  for (const a of list) {
    if (a.lane !== A1_LANE || !blocked.some((b) => b.start < audioEnd(a) - 1e-6 && b.end > a.start + 1e-6)) continue;
    const others = next.filter((o) => o.id !== a.id);
    next = next.map((o) => (o.id === a.id ? { ...o, lane: routeLane(others, o, 0) } : o));
  }
  return next === list ? patch : { ...patch, audioClips: next };
}

export const useProject = create<ProjectState>()(
  persist(
    (rawSet) => {
      // Every update passes through settleA1 (A1 never shows a free clip over linked sound).
      const set = ((partial: Partial<ProjectState> | ((s: ProjectState) => Partial<ProjectState>)) =>
        rawSet((s) => settleA1(s, typeof partial === 'function' ? partial(s) : partial))) as typeof rawSet;
      return {
      ...initialData,

      setTitle: (title) => set({ title: title.trim() || DEFAULT_TITLE }),
      setTab: (tab) => set({ tab }),
      setAspectRatio: (aspectRatio) => set({ aspectRatio }),
      setTimelineZoom: (zoom) => set({ timelineZoom: clamp(zoom, 1, MAX_ZOOM) }),

      addClip: (clip) =>
        set((s) => {
          const clips = assignSerials([...s.clips, clip], s.lastSerial);
          return {
            clips,
            lastSerial: highestSerial(clips, s.lastSerial),
            // New clips go to the end of the timeline, back to back (audio files stay off V1).
            sequence: isAudioSource(clip) ? s.sequence : [...s.sequence, newItem(clip)],
            activeClipId: isAudioSource(clip) ? s.activeClipId : (s.activeClipId ?? clip.id),
          };
        }),

      removeClip: (id) =>
        set((s) => {
          // Links into the removed scene go with it: no empty, unlinked rows are left behind.
          const clips = s.clips
            .filter((c) => c.id !== id)
            .map((c) => (c.choices.some((ch) => ch.targetClipId === id) ? { ...c, choices: c.choices.filter((ch) => ch.targetClipId !== id) } : c));
          const sequence = normalizeTransitions(s.sequence.filter((item) => item.clipId !== id));
          const audioClips = s.audioClips.some((a) => a.clipId === id) ? compactLanes(s.audioClips.filter((a) => a.clipId !== id)) : s.audioClips;
          return {
            clips,
            sequence,
            audioClips,
            selectedItemId: sequence.some((i) => i.id === s.selectedItemId) ? s.selectedItemId : null,
            startClipId: s.startClipId === id ? null : s.startClipId,
            activeClipId: s.activeClipId === id ? (clips[0]?.id ?? null) : s.activeClipId,
          };
        }),

      setActiveClip: (activeClipId) => set({ activeClipId }),

      updateClip: (id, patch) =>
        set((s) => ({ clips: mapClip(s.clips, id, (c) => ({ ...c, ...patch })) })),

      setTrim: (itemId, edges) =>
        set((s) => ({
          sequence: normalizeTransitions(
            s.sequence.map((item) => {
              if (item.id !== itemId) return item;
              const clip = s.clips.find((c) => c.id === item.clipId);
              return clip ? applyTrim(item, clip.duration, edges) : item;
            }),
          ),
        })),

      setOverlap: (itemId, duration) =>
        set((s) => {
          const i = s.sequence.findIndex((item) => item.id === itemId);
          const prev = s.sequence[i - 1];
          if (i < 1 || !prev) return {};
          const sequence = [...s.sequence];
          const old = sequence[i].transition;
          // Keep the type and its settings while the overlap is dragged (and when it is re-created).
          const keep = old ?? lastTransitionSettings.get(sequence[i].id) ?? { kind: 'crossfade' as const };
          if (old) lastTransitionSettings.set(sequence[i].id, old);
          sequence[i] = {
            ...sequence[i],
            transition: duration > 0 ? { ...keep, fromItemId: prev.id, duration } : null,
          };
          return { sequence: normalizeTransitions(sequence) };
        }),

      fitItemsToClip: (clipId) =>
        set((s) => {
          const clip = s.clips.find((c) => c.id === clipId);
          if (!clip) return {};
          return {
            sequence: normalizeTransitions(
              s.sequence.map((item) =>
                item.clipId === clipId ? applyTrim(item, clip.duration, { outPoint: item.outPoint }) : item,
              ),
            ),
            audioClips: s.audioClips.map((a) => (a.clipId === clipId ? fitAudioClip(a, clip.duration) : a)),
          };
        }),

      setStartClip: (startClipId) => set({ startClipId }),

      addChoice: (clipId, targetClipId = null, label) =>
        // A scene never links to itself, nor twice to the same clip: such a link is not created at all.
        targetClipId === clipId ? undefined : set((s) => ({
          clips: mapClip(s.clips, clipId, (c) =>
            isAudioSource(c) ||
            s.clips.some((t) => t.id === targetClipId && isAudioSource(t)) ||
            c.choices.length >= MAX_CHOICES || (targetClipId !== null && c.choices.some((ch) => ch.targetClipId === targetClipId))
              ? c
              : {
                  ...c,
                  choices: [
                    ...c.choices,
                    {
                      id: crypto.randomUUID(),
                      label: label ?? `Button ${c.choices.length + 1}`,
                      targetClipId,
                      transition: { ...CUT },
                    },
                  ],
                },
          ),
        })),

      updateChoice: (clipId, choiceId, patch) =>
        set((s) => ({
          clips: mapClip(s.clips, clipId, (c) => ({
            ...c,
            choices: c.choices.map((ch) => {
              if (ch.id !== choiceId) return ch;
              const next = { ...ch, ...patch };
              // A scene never links to itself: such a target is refused and the old one kept.
              if (patch.targetClipId === clipId) next.targetClipId = ch.targetClipId === clipId ? null : ch.targetClipId;
              // Nor twice to the same clip: a target another link already has is refused too.
              else if (patch.targetClipId && c.choices.some((o) => o.id !== ch.id && o.targetClipId === patch.targetClipId)) next.targetClipId = ch.targetClipId;
              // Editing the plain label keeps the title's formatting on the unchanged characters.
              if (patch.label !== undefined && ch.title && !patch.title) next.title = editRuns(choiceTitleRuns(ch), patch.label);
              return next;
            }),
          })),
        })),

      setChoiceTitle: (clipId, choiceId, runs) =>
        set((s) => ({
          clips: mapClip(s.clips, clipId, (c) => ({
            ...c,
            choices: c.choices.map((ch) => {
              if (ch.id !== choiceId) return ch;
              const title = normalizeRuns(runs) ?? [];
              const formatted = title.some((r) => r.b || r.i || r.color);
              return { ...ch, label: runsText(title), title: formatted ? title : undefined };
            }),
          })),
        })),

      setChoiceDesign: (clipId, design) =>
        set((s) =>
          clipId
            ? { clips: mapClip(s.clips, clipId, (c) => ({ ...c, choiceDesign: normalizeDesign(design) })) }
            : { choiceDesign: normalizeDesign(design) },
        ),

      setSceneDesign: (clipId, custom) =>
        set((s) => ({
          clips: mapClip(s.clips, clipId, (c) => {
            const next = { ...c };
            if (custom) next.choiceDesign = c.choiceDesign ?? s.choiceDesign;
            else delete next.choiceDesign;
            return next;
          }),
        })),

      makeSceneDesignDefault: (clipId) =>
        set((s) => {
          const clip = s.clips.find((c) => c.id === clipId);
          if (!clip?.choiceDesign) return {};
          return {
            choiceDesign: clip.choiceDesign,
            clips: mapClip(s.clips, clipId, (c) => {
              const next = { ...c };
              delete next.choiceDesign;
              return next;
            }),
          };
        }),

      removeChoice: (clipId, choiceId) =>
        set((s) => ({
          clips: mapClip(s.clips, clipId, (c) => ({
            ...c,
            choices: c.choices.filter((ch) => ch.id !== choiceId),
          })),
        })),

      reorderChoices: (clipId, choices) =>
        set((s) => ({ clips: mapClip(s.clips, clipId, (c) => ({ ...c, choices })) })),

      setClipPosition: (id, position) =>
        set((s) => ({ clips: mapClip(s.clips, id, (c) => ({ ...c, position })) })),

      insertItem: (clipId, index) => {
        const clip = useProject.getState().clips.find((c) => c.id === clipId);
        if (!clip || isAudioSource(clip)) return '';
        // Every placement is a new item with its own id and a full-length trim.
        const item = newItem(clip);
        set((s) => {
          const sequence = [...s.sequence];
          sequence.splice(clamp(index, 0, sequence.length), 0, item);
          return { sequence: normalizeTransitions(sequence), selectedItemId: item.id, activeClipId: clipId };
        });
        return item.id;
      },

      moveItem: (itemId, boundary) =>
        set((s) => {
          const from = s.sequence.findIndex((i) => i.id === itemId);
          if (from < 0 || boundary === from || boundary === from + 1) return {};
          const sequence = [...s.sequence];
          const [item] = sequence.splice(from, 1);
          sequence.splice(boundary > from ? boundary - 1 : boundary, 0, item);
          // Crossfades whose neighbour changed are dropped; the moved clip meets its new neighbours with a cut.
          return { sequence: normalizeTransitions(sequence) };
        }),

      removeItem: (itemId) =>
        set((s) => ({
          sequence: normalizeTransitions(s.sequence.filter((i) => i.id !== itemId)),
          selectedItemId: s.selectedItemId === itemId ? null : s.selectedItemId,
        })),

      selectItem: (itemId) =>
        set((s) => {
          const item = s.sequence.find((i) => i.id === itemId);
          return item
            ? { selectedItemId: item.id, activeClipId: item.clipId, selectedOverlayId: null }
            : { selectedItemId: null };
        }),

      setItemSettings: (itemId, patch) =>
        set((s) => ({
          sequence: normalizeTransitions(
            s.sequence.map((item) => {
              if (item.id !== itemId) return item;
              const next = { ...item, ...patch };
              if (patch.speed !== undefined) next.speed = snapSpeed(patch.speed);
              if (patch.volume !== undefined) next.volume = clampGain(patch.volume);
              const len = itemLength(next);
              if (patch.fadeIn !== undefined) next.fadeIn = clamp(Math.round(patch.fadeIn * 10) / 10, 0, floorTenth(len - next.fadeOut));
              if (patch.fadeOut !== undefined) next.fadeOut = clamp(Math.round(patch.fadeOut * 10) / 10, 0, floorTenth(len - next.fadeIn));
              if (patch.effects) {
                next.effects = {
                  brightness: clamp(patch.effects.brightness, 0, 2),
                  contrast: clamp(patch.effects.contrast, 0, 2),
                  saturation: clamp(patch.effects.saturation, 0, 2),
                };
              }
              return next;
            }),
          ),
        })),

      setTransitionSettings: (itemId, patch) =>
        set((s) => ({
          sequence: s.sequence.map((item) =>
            item.id === itemId && item.transition ? { ...item, transition: { ...item.transition, ...patch } } : item,
          ),
        })),

      setTransitionKind: (itemId, kind) =>
        set((s) => ({
          sequence: s.sequence.map((item) =>
            item.id === itemId && item.transition ? { ...item, transition: { ...item.transition, kind } } : item,
          ),
        })),

      splitItem: (itemId, t) => {
        const s = useProject.getState();
        const index = s.sequence.findIndex((i) => i.id === itemId);
        const item = s.sequence[index];
        if (!item) return null;
        // Sequence start of the item (same maths as the timeline layout).
        let start = 0;
        let end = 0;
        for (let k = 0; k <= index; k++) {
          const it = s.sequence[k];
          const prev = s.sequence[k - 1];
          const overlap = prev && it.transition?.fromItemId === prev.id ? it.transition.duration : 0;
          start = end - overlap;
          end = start + itemLength(it);
        }
        const next = s.sequence[index + 1];
        const outOverlap = next?.transition?.fromItemId === item.id ? next.transition.duration : 0;
        const inOverlap = item.transition?.fromItemId === s.sequence[index - 1]?.id ? (item.transition?.duration ?? 0) : 0;
        if (t <= start + inOverlap + SPLIT_EDGE || t >= end - outOverlap - SPLIT_EDGE) return null;
        const cut = Math.round((item.inPoint + (t - start) * item.speed) * 1000) / 1000;
        if (cut - item.inPoint < MIN_TRIM || item.outPoint - cut < MIN_TRIM) return null;
        // Effects go to the part they fall in; one spanning the cut is split into both parts.
        const at = t - start;
        const fx = item.fx ?? [];
        // Colour keys too: each part keeps its own, plus one at the cut holding the colour there.
        const [keysA, keysB] = splitKeys(item.colorKeys, at, itemLength(item));
        const first: SequenceItem = {
          ...item,
          ...(keysA ? { colorKeys: keysA } : {}),
          outPoint: cut,
          fadeOut: 0,
          fx: fx.filter((e) => e.start < at - 1e-6).map((e) => ({ ...e, duration: Math.min(e.duration, at - e.start) })),
        };
        const second: SequenceItem = {
          ...item,
          ...(keysB ? { colorKeys: keysB } : {}),
          id: crypto.randomUUID(),
          inPoint: cut,
          transition: null,
          fadeIn: 0,
          fx: fx
            .filter((e) => e.start + e.duration > at + 1e-6)
            .map((e) => ({
              ...e,
              id: e.start < at ? crypto.randomUUID() : e.id,
              start: Math.max(0, e.start - at),
              duration: e.start < at ? e.start + e.duration - at : e.duration,
            })),
        };
        const sequence = [...s.sequence];
        sequence.splice(index, 1, first, second);
        // The outgoing transition now starts from the second part.
        const after = sequence[index + 2];
        if (after?.transition?.fromItemId === item.id) {
          sequence[index + 2] = { ...after, transition: { ...after.transition, fromItemId: second.id } };
        }
        set({ sequence: normalizeTransitions(sequence), selectedItemId: first.id, activeClipId: item.clipId, selectedOverlayId: null });
        return second.id;
      },

      addOverlay: (overlay) => {
        const id = crypto.randomUUID();
        set((s) => ({ overlays: [...s.overlays, { ...overlay, id }], selectedOverlayId: id, selectedItemId: null }));
        return id;
      },

      updateOverlay: (id, patch) =>
        set((s) => ({ overlays: s.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)) })),

      removeOverlay: (id) =>
        set((s) => ({
          overlays: s.overlays.filter((o) => o.id !== id),
          selectedOverlayId: s.selectedOverlayId === id ? null : s.selectedOverlayId,
        })),

      addFx: (itemId, fx) => {
        const id = crypto.randomUUID();
        set((s) => ({
          sequence: normalizeTransitions(
            s.sequence.map((item) => (item.id === itemId ? { ...item, fx: [...(item.fx ?? []), { ...fx, id }] } : item)),
          ),
        }));
        return id;
      },

      setColorKeys: (itemId, keys) =>
        set((s) => ({
          sequence: s.sequence.map((item) => {
            if (item.id !== itemId) return item;
            const clean = keys && keys.length ? clampKeys(keys, itemLength(item)) : undefined;
            if (clean) return { ...item, colorKeys: clean };
            if (!item.colorKeys) return item;
            const { colorKeys: _drop, ...rest } = item;
            return rest;
          }),
        })),

      updateFx: (itemId, fxId, patch) =>
        set((s) => ({
          sequence: normalizeTransitions(
            s.sequence.map((item) =>
              item.id === itemId
                ? {
                    ...item,
                    fx: item.fx.map((e) =>
                      e.id === fxId
                        ? {
                            ...e,
                            ...patch,
                            intensity: clamp(patch.intensity ?? e.intensity, 0, 1),
                            params: patch.params ? { ...e.params, ...patch.params } : e.params,
                          }
                        : e,
                    ),
                  }
                : item,
            ),
          ),
        })),

      removeFx: (itemId, fxId) =>
        set((s) => ({
          sequence: s.sequence.map((item) => (item.id === itemId ? { ...item, fx: item.fx.filter((e) => e.id !== fxId) } : item)),
        })),

      addAudioClip: (clipId, start, lane = 0) => {
        const clip = useProject.getState().clips.find((c) => c.id === clipId);
        if (!clip) return '';
        const id = crypto.randomUUID();
        set((s) => {
          const cand = fitAudioClip(
            { id, clipId, start, inPoint: 0, outPoint: clip.duration, lane: 0, volume: 1, muted: false, fadeIn: 0, fadeOut: 0 },
            clip.duration,
          );
          // At most one new lane under the lanes in use.
          const wanted = Math.min(lane, laneCount(s.audioClips));
          return { audioClips: [...s.audioClips, { ...cand, lane: routeLane(s.audioClips, cand, wanted) }] };
        });
        return id;
      },

      updateAudioClip: (id, patch) =>
        set((s) => {
          const a = s.audioClips.find((x) => x.id === id);
          const clip = a && s.clips.find((c) => c.id === a.clipId);
          if (!a || !clip) return {};
          // A fade edit gives way to the other fade (it never shortens it).
          const len = audioLength(fitAudioClip({ ...a, ...patch, fadeIn: 0, fadeOut: 0 }, clip.duration));
          const p = { ...patch };
          if (p.fadeIn !== undefined && p.fadeOut === undefined) p.fadeIn = clampFade(p.fadeIn, len, a.fadeOut);
          const next = fitAudioClip({ ...a, ...p }, clip.duration);
          if (next === a) return {};
          return { audioClips: s.audioClips.map((x) => (x.id === id ? next : x)) };
        }),

      removeAudioClip: (id) =>
        set((s) => (s.audioClips.some((a) => a.id === id) ? { audioClips: compactLanes(s.audioClips.filter((a) => a.id !== id)) } : {})),

      splitAudioClip: (id, t) => {
        const s = useProject.getState();
        const a = s.audioClips.find((x) => x.id === id);
        if (!a) return null;
        const cut = Math.round((a.inPoint + (t - a.start)) * 1000) / 1000;
        if (t <= a.start || t >= audioEnd(a) || cut - a.inPoint < MIN_AUDIO || a.outPoint - cut < MIN_AUDIO) return null;
        const first: AudioClip = { ...a, outPoint: cut, fadeOut: 0 };
        first.fadeIn = clampFade(a.fadeIn, audioLength(first), 0);
        const second: AudioClip = { ...a, id: crypto.randomUUID(), start: a.start + (cut - a.inPoint), inPoint: cut, fadeIn: 0 };
        second.fadeOut = clampFade(a.fadeOut, audioLength(second), 0);
        set({ audioClips: s.audioClips.flatMap((x) => (x.id === id ? [first, second] : [x])) });
        return second.id;
      },

      detachItemAudio: (itemId) => {
        const s = useProject.getState();
        const index = s.sequence.findIndex((i) => i.id === itemId);
        const item = s.sequence[index];
        const clip = item && s.clips.find((c) => c.id === item.clipId);
        // Never locked: a copy already detached (muted) can be detached again; only 1× copies (the lane is always 1×).
        if (!item || !clip || item.speed !== 1) return null;
        const start = itemSpans(s.sequence)[index].start;
        const id = crypto.randomUUID();
        const cand = fitAudioClip(
          { id, clipId: clip.id, start, inPoint: item.inPoint, outPoint: item.outPoint, lane: 0, volume: item.volume, muted: false, fadeIn: item.fadeIn, fadeOut: item.fadeOut, detachedFrom: item.id },
          clip.duration,
        );
        // In place on A1 (the copy's linked sound there gives way to it); only where that would overlap sound still
        // linked to a neighbour (a transition) or another clip on A1 does it go to a lane under A1.
        set({
          audioClips: [...s.audioClips, { ...cand, lane: routeLane(s.audioClips, cand, A1_LANE, a1Blocked(s.sequence, s.audioClips, item.id)) }],
          sequence: s.sequence.map((i) => (i.id === itemId ? { ...i, muted: true } : i)),
        });
        return id;
      },

      restoreItemAudio: (itemId, removeCopies = true) =>
        set((s) => {
          const audioClips = removeCopies ? s.audioClips.filter((a) => a.detachedFrom !== itemId) : s.audioClips;
          return {
            sequence: s.sequence.map((i) => (i.id === itemId ? { ...i, muted: false } : i)),
            ...(audioClips.length !== s.audioClips.length ? { audioClips: compactLanes(audioClips) } : {}),
          };
        }),

      compactAudioLanes: () =>
        set((s) => {
          const audioClips = compactLanes(s.audioClips);
          return audioClips === s.audioClips ? {} : { audioClips };
        }),

      selectOverlay: (selectedOverlayId) =>
        set(selectedOverlayId ? { selectedOverlayId, selectedItemId: null } : { selectedOverlayId: null }),
      };
    },
    {
      name: LEGACY_KEY,
      version: CURRENT_SCHEMA,
      // Loaded explicitly at startup (store/library.ts) once the project to open is known.
      skipHydration: true,
      // Every load (any schema version) drops links that cannot be followed — no target, a missing scene, or the
      // scene itself — so cards never show empty "Not linked" rows.
      merge: (persisted, current) => {
        const data = persisted as Partial<ProjectData>;
        // The Story Flow tab is retired: a project saved on it opens in the Editor.
        const clips = data.clips ? assignSerials(pruneLinks(data.clips), data.lastSerial) : current.clips;
        return {
          ...current,
          ...data,
          tab: 'editor',
          clips,
          // Optional colour keys are cleaned (sorted, clamped to each copy, malformed ones dropped).
          ...(Array.isArray(data.sequence) ? { sequence: data.sequence.map(cleanItemKeys) } : {}),
          // Optional field: projects saved without free audio clips (or by older builds) have none.
          audioClips: normalizeAudioClips(data.audioClips ?? [], clips),
          lastSerial: data.clips ? highestSerial(clips, data.lastSerial) : current.lastSerial,
        };
      },
      migrate: (persisted, version) => {
        // The storage never hands over a newer project; this guards any other path.
        if (version > CURRENT_SCHEMA) throw new Error(`Project schema v${version} is newer than this build (v${CURRENT_SCHEMA}).`);
        // v1 clips had no timeline; v1–v2 clips carried one shared trim (inPoint/outPoint on the clip).
        type LegacyClip = Clip & { inPoint?: number; outPoint?: number };
        type LegacyItem = Partial<SequenceItem> & { id: string; clipId: string; transition?: Partial<Transition> | null };
        const data = persisted as Omit<ProjectData, 'clips' | 'sequence'> & {
          clips?: LegacyClip[];
          sequence?: LegacyItem[];
        };
        const clips = data.clips ?? [];
        let sequence: LegacyItem[] = data.sequence ?? [];
        if (version < 2) {
          sequence = clips.map((c) => ({ id: crypto.randomUUID(), clipId: c.id }));
          data.selectedItemId = null;
        }
        if (version < 3) {
          const byId = new Map(clips.map((c) => [c.id, c]));
          // Each placement starts with the trim that used to be stored on its source clip.
          sequence = sequence.flatMap((item) => {
            const clip = byId.get(item.clipId);
            if (!clip) return [];
            const seeded = { id: item.id, clipId: item.clipId, inPoint: clip.inPoint ?? 0, outPoint: clip.outPoint ?? clip.duration };
            return [applyTrim(seeded, clip.duration, { outPoint: seeded.outPoint })];
          });
          for (const clip of clips) {
            delete clip.inPoint;
            delete clip.outPoint;
          }
        }
        if (version < 4) {
          // v4: audio, speed and colour move onto each timeline item; transitions gain a kind.
          const byId = new Map(clips.map((c) => [c.id, c]));
          sequence = sequence.map((item) => ({
            ...ITEM_DEFAULTS,
            volume: byId.get(item.clipId)?.volume ?? 1,
            effects: { ...NEUTRAL_EFFECTS },
            ...item,
            transition: item.transition ? { ...item.transition, kind: item.transition.kind ?? 'crossfade' } : null,
          }));
          for (const clip of clips) delete clip.volume;
        }
        if (version < 5) {
          // v5: animated effects per timeline copy.
          sequence = sequence.map((item) => ({ ...item, fx: item.fx ?? [] }));
        }
        if (version < 6) {
          // v6: each choice carries its Preview transition; existing choices keep the hard cut they had.
          for (const clip of clips) clip.choices = (clip.choices ?? []).map((ch) => ({ ...ch, transition: ch.transition ?? { ...CUT } }));
        }
        // v7: Choice Design. Projects saved before it keep the original choice look (Classic).
        // v8: text animation, speed, stagger, bottom scrim and accent — filled from the preset by normalizeDesign.
        // v9: title font, text effect, tracking and uppercase (Inter / Clean / Normal / off).
        // v10: kicker, focus dimming and decision timer (empty / off / off).
        const choiceDesign = version < 7 ? PRESET_DESIGNS.classic : normalizeDesign((data as Partial<ProjectData>).choiceDesign);
        for (const clip of clips) {
          if (clip.choiceDesign) clip.choiceDesign = normalizeDesign(clip.choiceDesign);
          clip.choices = (clip.choices ?? []).map((ch) => {
            const next = ch.title ? { ...ch, title: normalizeRuns(ch.title) } : { ...ch };
            // An unknown stamp name (hand-edited or from a newer build) is dropped: the choice shows its text button.
            if (next.stamp !== undefined && !isStamp(next.stamp)) delete next.stamp;
            return next;
          });
        }
        return {
          ...data,
          clips,
          sequence,
          choiceDesign,
          overlays: (data as Partial<ProjectData>).overlays ?? [],
          selectedOverlayId: null,
        } as ProjectData;
      },
      storage: createJSONStorage(() => projectStorage),
      // Metadata + settings only. Object URLs live in the (unpersisted) media store.
      partialize: (s): StoredProject => partializeProject(s),
    },
  ),
);

export const selectActiveClip = (s: ProjectState): Clip | null =>
  s.clips.find((c) => c.id === s.activeClipId) ?? null;

export const getActiveClip = () => selectActiveClip(useProject.getState());

/**
 * Removes every choice that cannot be followed: no target, a scene that no longer exists, or the scene itself.
 * Returns the same array (and clip objects) when nothing changes.
 */
export function pruneLinks(clips: Clip[]): Clip[] {
  const ids = new Set(clips.map((c) => c.id));
  const ok = (clip: Clip, ch: Choice) => !!ch.targetClipId && ch.targetClipId !== clip.id && ids.has(ch.targetClipId);
  let changed = false;
  const next = clips.map((clip) => {
    const list = clip.choices ?? [];
    if (clip.choices && list.every((ch) => ok(clip, ch))) return clip;
    changed = true;
    return { ...clip, choices: list.filter((ch) => ok(clip, ch)) };
  });
  return changed ? next : clips;
}

const validSerial = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0;

/** The highest clip number in use or ever given (`floor` = the project's `lastSerial`). */
export const highestSerial = (clips: readonly Clip[], floor = 0): number =>
  clips.reduce((m, c) => (validSerial(c.serial) ? Math.max(m, c.serial) : m), validSerial(floor) ? floor : 0);

/**
 * Gives every clip without a valid, unique fixed number (`serial`) the next one above all numbers in use and `floor`
 * (the highest ever given), in list order; a repeated number keeps its first holder. Returns the same array (and
 * clip objects) when every clip already has its own number.
 */
export function assignSerials(clips: Clip[], floor = 0): Clip[] {
  const seen = new Set<number>();
  let next = highestSerial(clips, floor);
  let changed = false;
  const out = clips.map((c) => {
    if (validSerial(c.serial) && !seen.has(c.serial)) {
      seen.add(c.serial);
      return c;
    }
    changed = true;
    seen.add(++next);
    return { ...c, serial: next };
  });
  return changed ? out : clips;
}

/** A clip's fixed number as shown, "#01", "#12" (falls back to its Media position for a clip without one). */
export function clipTag(clip: Clip, clips: readonly Clip[]): string {
  const n = clip.serial ?? clips.indexOf(clip) + 1;
  return `#${String(n).padStart(2, '0')}`;
}

/** A choice's target when it can be followed: an existing scene other than its own (self-links are ignored). */
export const linkTarget = (clip: Clip, choice: Choice, clips: readonly Clip[]): string | null =>
  choice.targetClipId && choice.targetClipId !== clip.id && clips.some((c) => c.id === choice.targetClipId) ? choice.targetClipId : null;

/** Choices that can actually be followed in Preview (have an existing target that is not the scene itself). */
export const playableChoices = (clip: Clip, clips: Clip[]) => clip.choices.filter((ch) => linkTarget(clip, ch, clips) !== null);

/** The design a scene's choices use: its own, else the project default. */
export const sceneDesign = (clip: Clip | null | undefined, project: ChoiceDesign) => clip?.choiceDesign ?? project;
