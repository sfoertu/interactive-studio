import { create } from 'zustand';
import type { ChoiceDesign, RichRun, StampName } from '../lib/choiceDesign';
import { useProject, type AudioClip, type Overlay, type ProjectState, type SequenceItem } from './project';

/**
 * Undo / redo for timeline edits — the sequence (order, trims, transitions, speed, audio, colour) and the
 * overlay track and the free audio clips — and for choice design: the project / scene designs and each choice's title, subtitle, stamp and own button look.
 * Other media-library changes (import, rename, choice targets) are not part of it.
 *
 * Every change becomes one history step, except inside a gesture (a drag, a slider movement, typing into a
 * field): the whole gesture is recorded as one step.
 */
interface ChoiceText {
  label: string;
  title?: RichRun[];
  subtitle?: string;
  stamp?: StampName;
  buttonStyle?: string;
  color?: string;
  effect?: string;
}
interface DesignDoc {
  project: ChoiceDesign;
  scenes: Record<string, { design?: ChoiceDesign; text: Record<string, ChoiceText> }>;
}
interface Doc {
  sequence: SequenceItem[];
  overlays: Overlay[];
  audio: AudioClip[];
  design: DesignDoc;
}

function designOf(s: ProjectState): DesignDoc {
  const scenes: DesignDoc['scenes'] = {};
  for (const c of s.clips) {
    const text: Record<string, ChoiceText> = {};
    for (const ch of c.choices) text[ch.id] = { label: ch.label, title: ch.title, subtitle: ch.subtitle, stamp: ch.stamp, buttonStyle: ch.buttonStyle, color: ch.color, effect: ch.effect };
    scenes[c.id] = { design: c.choiceDesign, text };
  }
  return { project: s.choiceDesign, scenes };
}

/**
 * Same design, comparing only scenes and choices present in both (adding or removing clips / choices is
 * not a design step).
 */
function sameDesign(a: DesignDoc, b: DesignDoc) {
  if (a.project !== b.project) return false;
  for (const id in a.scenes) {
    const x = a.scenes[id];
    const y = b.scenes[id];
    if (!y) continue;
    if (x.design !== y.design) return false;
    for (const cid in x.text) {
      const p = x.text[cid];
      const q = y.text[cid];
      if (
        q &&
        (p.label !== q.label || p.title !== q.title || p.subtitle !== q.subtitle || p.stamp !== q.stamp || p.buttonStyle !== q.buttonStyle || p.color !== q.color || p.effect !== q.effect)
      )
        return false;
    }
  }
  return true;
}

const LIMIT = 100;
let past: Doc[] = [];
let future: Doc[] = [];
let depth = 0;
let gestureStart: Doc | null = null;
let applying = false;

export const useHistory = create<{ canUndo: boolean; canRedo: boolean }>()(() => ({ canUndo: false, canRedo: false }));

const current = (): Doc => {
  const s = useProject.getState();
  return { sequence: s.sequence, overlays: s.overlays, audio: s.audioClips, design: designOf(s) };
};
const same = (a: Doc, b: Doc) =>
  a.sequence === b.sequence && a.overlays === b.overlays && a.audio === b.audio && sameDesign(a.design, b.design);
const publish = () => useHistory.setState({ canUndo: past.length > 0, canRedo: future.length > 0 });

/** Forgets every undo / redo step (another project was opened). */
export function clearHistory() {
  past = [];
  future = [];
  depth = 0;
  gestureStart = null;
  publish();
}

function push(doc: Doc) {
  past.push(doc);
  if (past.length > LIMIT) past = past.slice(-LIMIT);
  future = [];
  publish();
}

useProject.subscribe((state, prev) => {
  if (applying || depth > 0) return;
  const timeline = state.sequence !== prev.sequence || state.overlays !== prev.overlays || state.audioClips !== prev.audioClips;
  const before = designOf(prev);
  if (!timeline && sameDesign(before, designOf(state))) return;
  push({ sequence: prev.sequence, overlays: prev.overlays, audio: prev.audioClips, design: before });
});

/** Starts a gesture: changes until the matching endGesture() become a single history step. */
export function beginGesture() {
  if (depth++ === 0) gestureStart = current();
}

export function endGesture() {
  if (depth === 0) return;
  if (--depth > 0) return;
  const start = gestureStart;
  gestureStart = null;
  if (start && !same(start, current())) push(start);
}

/** For pointer-driven controls (sliders): one step from pointer down until it is released anywhere. */
export function gestureUntilPointerUp() {
  beginGesture();
  const end = () => {
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    endGesture();
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

function apply(doc: Doc) {
  applying = true;
  useProject.setState((s) => {
    const clipIds = new Set(s.clips.map((c) => c.id));
    // Media removed from the library since then stays removed.
    const sequence = doc.sequence.filter((i) => clipIds.has(i.clipId));
    const audioClips = doc.audio.filter((a) => clipIds.has(a.clipId));
    // Choice design and text of scenes / choices that still exist.
    const clips = s.clips.map((c) => {
      const saved = doc.design.scenes[c.id];
      if (!saved) return c;
      const next = { ...c, choices: c.choices.map((ch) => (saved.text[ch.id] ? { ...ch, ...saved.text[ch.id] } : ch)) };
      if (saved.design) next.choiceDesign = saved.design;
      else delete next.choiceDesign;
      return next;
    });
    return {
      clips,
      choiceDesign: doc.design.project,
      sequence,
      audioClips,
      overlays: doc.overlays,
      selectedItemId: sequence.some((i) => i.id === s.selectedItemId) ? s.selectedItemId : null,
      selectedOverlayId: doc.overlays.some((o) => o.id === s.selectedOverlayId) ? s.selectedOverlayId : null,
    };
  });
  applying = false;
}

export function undo() {
  if (depth > 0) return false;
  const doc = past.pop();
  if (!doc) return false;
  future.push(current());
  apply(doc);
  publish();
  return true;
}

export function redo() {
  if (depth > 0) return false;
  const doc = future.pop();
  if (!doc) return false;
  past.push(current());
  apply(doc);
  publish();
  return true;
}
