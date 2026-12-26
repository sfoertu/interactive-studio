import { create } from 'zustand';
import { getLayout, itemAt } from '../lib/sequence';
import { beginGesture, endGesture } from './history';
import { player, playheadSource, seekToTrimEdge, usePlayer } from './player';
import { useProject, type SequenceItem } from './project';

export type TrimEdge = 'in' | 'out';

export interface TrimSession {
  itemId: string;
  /** The copy's range when Trim Mode opened (Cancel restores it). */
  origIn: number;
  origOut: number;
  /** The whole sequence when Trim Mode opened: Cancel puts it back exactly (a shorter draft may have clamped a
   *  transition, fade or effect, which restoring In / Out alone would not undo). */
  before: SequenceItem[];
  /** The edge being worked on: drawn as the amber cut line, followed by the monitor. */
  edge: TrimEdge;
}

/**
 * Trim Mode (session only, never stored): Trim Start / Trim End open it instead of cutting at the playhead. The
 * draft is applied to the copy live inside one open undo gesture, so the monitor, Inspector and length follow it;
 * Apply closes that gesture (one undo step), Cancel restores the original range (no step).
 */
export const useTrim = create<{ session: TrimSession | null }>(() => ({ session: null }));

const itemOf = (id: string) => getLayout().items.find((i) => i.id === id);

/** Opens Trim Mode on the selected copy, else the copy under the playhead. Returns false when there is none. */
export function openTrim(edge: TrimEdge, itemId?: string): boolean {
  const open = useTrim.getState().session;
  if (open) {
    focusTrimEdge(edge);
    return true;
  }
  const st = useProject.getState();
  const layout = getLayout();
  const item =
    (itemId && layout.items.find((i) => i.id === itemId)) ||
    layout.items.find((i) => i.id === st.selectedItemId) ||
    itemAt(layout, usePlayer.getState().currentTime);
  if (!item) return false;
  player.pause();
  st.selectItem(item.id);
  beginGesture();
  useTrim.setState({ session: { itemId: item.id, origIn: item.inPoint, origOut: item.outPoint, edge, before: st.sequence } });
  seekToTrimEdge(item.id, edge);
  return true;
}

export function focusTrimEdge(edge: TrimEdge) {
  const s = useTrim.getState().session;
  if (!s) return;
  if (s.edge !== edge) useTrim.setState({ session: { ...s, edge } });
  if (itemOf(s.itemId)) seekToTrimEdge(s.itemId, edge);
}

/** Sets one edge of the draft (source seconds; the store clamps to 0 … source and MIN_TRIM). */
export function setTrimEdge(edge: TrimEdge, seconds: number) {
  const s = useTrim.getState().session;
  if (!s) return;
  useProject.getState().setTrim(s.itemId, edge === 'in' ? { inPoint: seconds } : { outPoint: seconds });
  focusTrimEdge(edge);
}

/** The playhead's source time when it is on the copy in Trim Mode (for "Use playhead"), else null. */
export function trimPlayheadTime(): number | null {
  const s = useTrim.getState().session;
  const src = playheadSource();
  return s && src && src.item.id === s.itemId ? src.time : null;
}

export function applyTrim() {
  if (!useTrim.getState().session) return;
  useTrim.setState({ session: null });
  endGesture();
}

export function cancelTrim() {
  const s = useTrim.getState().session;
  if (!s) return;
  useProject.setState({ sequence: s.before });
  useTrim.setState({ session: null });
  endGesture();
}

/** Closes Trim Mode without touching the sequence (its copy is gone, or another project opened). */
export function dropTrim() {
  if (!useTrim.getState().session) return;
  useTrim.setState({ session: null });
  endGesture();
}
