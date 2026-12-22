import { create } from 'zustand';
import { getLayout, itemAt, localTime } from '../lib/sequence';
import { clamp } from '../lib/time';
import { useMedia } from './media';
import { useProject } from './project';

export interface TransportState {
  /** Playhead on the sequence time scale (seconds from the first timeline item). */
  currentTime: number;
  /** Transport intent: true while the sequence should be playing. */
  playing: boolean;
  /** Bumped on every external seek so the video slots re-sync. */
  seekId: number;
}

/**
 * A sequence transport: playhead state plus play / pause / seek. The editor uses the shared
 * `player`; Preview's plain-edit mode creates its own so both can drive a SequenceVideo.
 */
export function createTransport() {
  const store = create<TransportState>()(() => ({ currentTime: 0, playing: false, seekId: 0 }));
  const transport = {
    store,
    /** The two <video> slots of the SequenceVideo currently bound to this transport. */
    els: [] as HTMLVideoElement[],

    seek(time: number) {
      const total = getLayout().total;
      store.setState((s) => ({ currentTime: clamp(time, 0, total), seekId: s.seekId + 1 }));
    },

    pause() {
      store.setState({ playing: false });
      for (const el of transport.els) el.pause();
    },

    play() {
      const layout = getLayout();
      if (layout.items.length === 0) return;
      let t = store.getState().currentTime;
      if (t >= layout.total - 0.05) t = 0;
      store.setState((s) => ({ currentTime: t, playing: true, seekId: s.seekId + 1 }));
    },

    toggle() {
      if (store.getState().playing) transport.pause();
      else transport.play();
    },
  };
  return transport;
}

export type Transport = ReturnType<typeof createTransport>;

/** The editor's transport (timeline, toolbar, Inspector and shortcuts drive it). */
export const player = createTransport();
export const usePlayer = player.store;

/** Selects a clip everywhere and, if it is on the timeline, parks the playhead at its first placement. */
export function focusClip(clipId: string) {
  const store = useProject.getState();
  useMedia.getState().selectTransition(null);
  useMedia.getState().selectFx(null);
  store.setActiveClip(clipId);
  const layout = getLayout();
  const current = itemAt(layout, usePlayer.getState().currentTime);
  if (current?.clip.id === clipId) {
    store.selectItem(current.id);
    return;
  }
  const item = layout.items.find((i) => i.clip.id === clipId);
  if (item) {
    store.selectItem(item.id);
    player.pause();
    player.seek(item.start);
  } else {
    store.selectItem(null);
  }
}

/** After a trim, shows the edited frame of that item: its first frame for In, its last frame for Out. */
export function seekToTrimEdge(itemId: string, edge: 'in' | 'out') {
  const item = getLayout().items.find((i) => i.id === itemId);
  if (!item) return;
  player.seek(edge === 'in' ? item.start : Math.max(item.start, item.end - 1 / 30));
}

/** Source time of the clip under the playhead, plus that timeline item. */
export function playheadSource() {
  const layout = getLayout();
  const item = itemAt(layout, usePlayer.getState().currentTime);
  if (!item) return null;
  return { item, time: localTime(item, usePlayer.getState().currentTime) };
}
