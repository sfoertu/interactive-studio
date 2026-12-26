import { Captions, Eye, Gauge, Image as ImageIcon, Type, VolumeX, Volume2, WandSparkles } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { addOverlayAtPlayhead, loadLogo } from '../../lib/commands';
import { useElementSize } from '../../lib/hooks';
import {
  boundaryAt,
  boundaryTime,
  effectsFilter,
  getLayout,
  holdTrimEnd,
  nextTimelineSpan,
  trimViewLayout,
  useTimelineLayout,
  type TimelineItem,
} from '../../lib/sequence';
import { clamp, formatTime, roundFrame, roundTenth } from '../../lib/time';
import { beginGesture, endGesture } from '../../store/history';
import { useMedia } from '../../store/media';
import { player, seekToTrimEdge, usePlayer } from '../../store/player';
import { focusTrimEdge, useTrim } from '../../store/trim';
import { useLibrary } from '../../store/library';
import { MIN_FX, transitionLabel, useProject, type ClipEffect, type Overlay } from '../../store/project';
import { effectLabel } from '../../lib/fx';
import { useTexturePack } from '../../lib/texturePack';
import { Tooltip } from '../ui';
import { ClipMenu } from './ClipMenu';

/** dataTransfer type used when dragging a clip from the Media panel. */
export const CLIP_DRAG_TYPE = 'application/x-interactive-studio-clip';

const PAD = 28;
const RULER_H = 44;
/** Overlay track (titles, subtitles, logos) above V1. */
const OV_H = 40;
/** Effect strips (Slow Push, Camera Shake…) of the clips below. */
const FX_H = 32;
const V1_TOP = RULER_H + OV_H + FX_H;
const V1_H = 84;
const A1_H = 60;
const EMPTY_DURATION = 8;
const DRAG_THRESHOLD = 4;
/** How far past the crossfade range a slide may go before the drag turns into a reorder. */
const SLIDE_ESCAPE_PX = 24;
/** Fixed width of a transition duration label, so labels never get cut and can be kept apart. */
const XF_LABEL_W = 124;
const XF_LABEL_H = 18;
const MIN_OVERLAY = 0.2;
const DOUBLE_CLICK_MS = 450;
const TICK_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

/** Drags that cancel the pointer default keep focus where it was; release it from inputs so keys act on the timeline. */
function releaseFocus() {
  const el = document.activeElement as HTMLElement | null;
  if (el && el !== document.body && el.matches('input, textarea, select, [role="slider"]')) el.blur();
}

/** Captures the pointer and reports moves until release. */
function trackPointer(
  e: ReactPointerEvent<HTMLElement>,
  onMove: (ev: PointerEvent) => void,
  onUp?: (ev: PointerEvent) => void,
) {
  // Listen on window, not on the pressed element: a drag often re-renders the timeline (selection, trims), and an
  // element that unmounts mid-drag would otherwise take its listeners with it and freeze the gesture.
  const id = e.pointerId;
  try {
    e.currentTarget.setPointerCapture(id);
  } catch {
    /* capture is only an optimisation */
  }
  const move = (ev: PointerEvent) => {
    if (ev.pointerId === id) onMove(ev);
  };
  const end = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    onUp?.(ev);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

function WaveformPath({ peaks, className, style }: { peaks: number[]; className?: string; style?: CSSProperties }) {
  const d = useMemo(
    () =>
      peaks
        .map((p, i) => {
          const h = Math.max(p, 0.03) * 44;
          return `M${i + 0.5} ${50 - h}V${50 + h}`;
        })
        .join(''),
    [peaks],
  );
  return (
    <svg viewBox={`0 0 ${peaks.length} 100`} preserveAspectRatio="none" className={className} style={style} aria-hidden>
      <path d={d} stroke="currentColor" strokeWidth={0.62} fill="none" />
    </svg>
  );
}

function TrackHeader({ icon: Icon, name, kind, height }: { icon: typeof Eye; name: string; kind: string; height: number }) {
  return (
    <div className="flex items-center gap-3 border-t border-line px-4" style={{ height }}>
      <Icon className="size-4 text-fg-muted" strokeWidth={1.75} />
      <div className="leading-tight">
        <p className="text-[13px] font-semibold text-fg">{name}</p>
        <p className="text-[11px] text-fg-muted">{kind}</p>
      </div>
    </div>
  );
}

/** Header of the overlay track: add a title, a subtitle or a logo at the playhead. */
function OverlayTrackHeader({ enabled }: { enabled: boolean }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const btn =
    'flex size-6 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-white/[0.08] hover:text-fg disabled:text-fg-subtle disabled:hover:bg-transparent';
  const tip = (what: string) => (enabled ? `Add ${what} at the playhead` : 'Add clips to the timeline first');
  return (
    <div className="flex items-center justify-center gap-1.5 border-t border-line px-2" style={{ height: OV_H }} role="group" aria-label="Text and logo track">
      <Tooltip label={tip('a title')} side="top" align="start">
        <button type="button" className={btn} disabled={!enabled} aria-label="Add title" onClick={() => addOverlayAtPlayhead('title')}>
          <Type className="size-3.5" />
        </button>
      </Tooltip>
      <Tooltip label={tip('a subtitle')} side="top" align="start">
        <button type="button" className={btn} disabled={!enabled} aria-label="Add subtitle" onClick={() => addOverlayAtPlayhead('subtitle')}>
          <Captions className="size-3.5" />
        </button>
      </Tooltip>
      <Tooltip label={tip('a logo from a local image')} side="top" align="start">
        <button type="button" className={btn} disabled={!enabled} aria-label="Add logo" onClick={() => fileRef.current?.click()}>
          <ImageIcon className="size-3.5" />
        </button>
      </Tooltip>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
        hidden
        data-testid="logo-input"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            addOverlayAtPlayhead('logo', await loadLogo(file));
          } catch {
            useMedia.getState().showNotice(`“${file.name}” could not be read as an image.`, 'error');
          }
        }}
      />
    </div>
  );
}

const OVERLAY_ICON = { title: Type, subtitle: Captions, logo: ImageIcon } as const;
/** Stacks overlapping strips into lanes (at most 3) so none hides another on the track. */
function overlayLanes(overlays: { id: string; start: number; end: number }[]) {
  const ends: number[] = [];
  const lane = new Map<string, number>();
  for (const o of [...overlays].sort((a, b) => a.start - b.start || a.end - b.end)) {
    let k = ends.findIndex((e) => e <= o.start + 1e-6);
    if (k < 0) k = ends.length < 3 ? ends.length : ends.indexOf(Math.min(...ends));
    ends[k] = Math.max(ends[k] ?? 0, o.end);
    lane.set(o.id, k);
  }
  return { lane, count: Math.max(1, ends.length) };
}

const overlayName = (o: Overlay) => (o.kind === 'logo' ? 'Logo' : o.text.trim() || (o.kind === 'title' ? 'Title' : 'Subtitle'));

export function Timeline() {
  const storeLayout = useTimelineLayout();
  /** While an In edge is dragged: the dragged item's index and the display shift that holds its Out end in place. */
  const [trimHold, setTrimHold] = useState<{ index: number; dt: number } | null>(null);
  /** Trim Mode: the copy is drawn at its whole source length, cut-off head / tail beside the kept range. */
  const trimSession = useTrim((s) => s.session);
  const trimMode = useMemo(
    () => (trimSession ? trimViewLayout(storeLayout, trimSession.itemId) : null),
    [storeLayout, trimSession],
  );
  const tv = trimMode?.view ?? null;
  const layout = useMemo(
    () => (trimMode ? trimMode.layout : trimHold ? holdTrimEnd(storeLayout, trimHold.index, trimHold.dt) : storeLayout),
    [storeLayout, trimHold, trimMode],
  );
  const hasClips = useProject((s) => s.clips.length > 0);
  const zoom = useProject((s) => s.timelineZoom);
  const selectedItemId = useProject((s) => s.selectedItemId);
  const selectedOverlayId = useProject((s) => s.selectedOverlayId);
  const activeClipId = useProject((s) => s.activeClipId);
  const overlays = useProject((s) => s.overlays);
  const urls = useMedia((s) => s.urls);
  const selectedTransitionId = useMedia((s) => s.selectedTransitionId);
  const inspectorFocus = useMedia((s) => s.inspectorFocus);
  const currentTime = usePlayer((s) => s.currentTime);

  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const { width: viewportW } = useElementSize(viewportRef);

  /** Boundary index (0…items) where a dropped or dragged clip would land. */
  const [dropBoundary, setDropBoundary] = useState<number | null>(null);
  /** Item being reordered and its horizontal pointer offset. */
  const [reorder, setReorder] = useState<{ id: string; dx: number } | null>(null);
  /** While sliding or trimming, the time scale is frozen so the clip stays under the pointer. */
  const [scaleLock, setScaleLock] = useState<number | null>(null);
  /** Double-click menu of a timeline copy. */
  const [menu, setMenu] = useState<{ itemId: string; x: number; y: number } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  /** Playhead before the first click of a possible double-click (a double-click must not move it). */
  const clickRef = useRef<{ itemId: string; time: number; at: number } | null>(null);
  /** Briefly emphasises the trim handles after "Trim" was chosen. */
  const [trimPulse, setTrimPulse] = useState(false);

  useEffect(() => {
    if (inspectorFocus?.section !== 'trim') return;
    setTrimPulse(true);
    const id = window.setTimeout(() => setTrimPulse(false), 1600);
    return () => window.clearTimeout(id);
  }, [inspectorFocus]);

  const lanes = useMemo(() => overlayLanes(overlays), [overlays]);
  const selectedFxId = useMedia((s) => s.selectedFxId);
  useTexturePack(); // texture strips are named once the pack manifest has loaded
  const fxStrips = useMemo(
    () =>
      layout.items.flatMap((item) => {
        const base = item.start + (tv && item.id === tv.itemId ? tv.head : 0);
        return item.fx.map((e) => ({ item, e, id: e.id, start: base + e.start, end: base + e.start + e.duration }));
      }),
    [layout, tv],
  );
  const fxLanes = useMemo(() => overlayLanes(fxStrips), [fxStrips]);
  const hasItems = layout.items.length > 0;
  const overlayEnd = overlays.reduce((m, o) => Math.max(m, o.end), 0);
  // The ruler scale only re-fits on Fit / zoom: a shorter sequence keeps the span, so trims visibly shrink in place.
  const span = useMedia((s) => s.timelineSpan);
  const fitTotal = Math.max(storeLayout.total, overlayEnd, 0.1);
  useEffect(() => {
    const next = hasItems ? nextTimelineSpan(span, fitTotal) : null;
    if (next !== span) useMedia.getState().setTimelineSpan(next);
  }, [hasItems, fitTotal, span]);
  const projectId = useLibrary((s) => s.currentId);
  useEffect(() => useMedia.getState().setTimelineSpan(null), [projectId]); // another project fits afresh
  const duration = hasItems ? Math.max(layout.total, overlayEnd, span ?? 0, scaleLock ?? 0, 0.1) : EMPTY_DURATION;
  const contentW = Math.max(0, viewportW - PAD * 2) * zoom;
  const pps = contentW > 0 ? contentW / duration : 0;
  const x = (t: number) => PAD + t * pps;

  const timeAt = (clientX: number) => {
    const rect = contentRef.current?.getBoundingClientRect();
    if (!rect || pps <= 0) return 0;
    return clamp((clientX - rect.left - PAD) / pps, 0, duration);
  };

  // Ruler ticks: majors at least ~72px apart, minors subdivide them.
  const ruler = useMemo(() => {
    if (pps <= 0) return { path: '', labels: [] as { t: number; x: number }[] };
    const major = TICK_STEPS.find((s) => s * pps >= 72) ?? 1200;
    const division = major * pps >= 110 ? 10 : 5;
    const minor = major / division;
    let path = '';
    const labels: { t: number; x: number }[] = [];
    const count = Math.floor(duration / minor + 1e-6);
    for (let i = 0; i <= count; i++) {
      const t = i * minor;
      const tx = Math.round(PAD + t * pps) + 0.5;
      const isMajor = i % division === 0;
      path += `M${tx} ${RULER_H}v-${isMajor ? 10 : 5}`;
      if (isMajor) labels.push({ t, x: tx });
    }
    const last = labels[labels.length - 1];
    const endX = PAD + duration * pps;
    if (hasItems && (!last || endX - last.x >= 60)) {
      labels.push({ t: duration, x: endX });
      path += `M${Math.round(endX) + 0.5} ${RULER_H}v-10`;
    }
    return { path, labels };
  }, [pps, duration, hasItems]);

  // Keep the playhead in view when zoomed in.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || zoom <= 1 || pps <= 0) return;
    const px = PAD + currentTime * pps;
    if (px < vp.scrollLeft + 24 || px > vp.scrollLeft + vp.clientWidth - 24) {
      vp.scrollLeft = px - vp.clientWidth * 0.25;
    }
  }, [currentTime, zoom, pps]);

  /* ---------- Scrubbing (ruler and empty track space) ---------- */
  const onScrub = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!hasItems || e.button !== 0) return;
    player.pause();
    const seq = (v: number) => (tv ? tv.fromView(v) : v); // Trim Mode draws on its own display scale
    player.seek(seq(timeAt(e.clientX)));
    trackPointer(e, (ev) => player.seek(seq(timeAt(ev.clientX))));
  };

  /* ---------- Click to select · slide to crossfade · drag further to reorder ---------- */
  const onItemPointerDown = (item: TimelineItem, asTransition = false) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (tv) {
      // Trim Mode: clip bodies don't move; a click only moves the playhead.
      player.pause();
      player.seek(tv.fromView(timeAt(e.clientX)));
      return;
    }
    const now = performance.now();
    const last = clickRef.current;
    if (!last || last.itemId !== item.id || now - last.at > DOUBLE_CLICK_MS) {
      clickRef.current = { itemId: item.id, time: usePlayer.getState().currentTime, at: now };
    } else {
      last.at = now;
    }
    const startX = e.clientX;
    const prev = layout.items[item.index - 1];
    const origOverlap = item.overlapIn;
    // Overlap may use the previous item's free tail (not already in its own transition) and this item's length.
    const maxOverlap = prev ? Math.floor(Math.min(prev.length - prev.overlapIn, item.length) * 10 + 1e-6) / 10 : 0;
    const escape = pps > 0 ? SLIDE_ESCAPE_PX / pps : 0;
    let mode: 'pending' | 'slide' | 'reorder' = 'pending';
    let boundary: number | null = null;
    useProject.getState().selectItem(item.id);
    useMedia.getState().selectTransition(asTransition ? item.id : null);
    useMedia.getState().selectFx(null);
    beginGesture();
    trackPointer(
      e,
      (ev) => {
        const dx = ev.clientX - startX;
        if (mode === 'pending') {
          if (Math.abs(dx) < DRAG_THRESHOLD) return;
          mode = prev ? 'slide' : 'reorder';
          player.pause();
          if (mode === 'slide') setScaleLock(duration);
        }
        if (mode === 'slide') {
          const want = origOverlap - dx / pps;
          if (want >= -escape && want <= maxOverlap + escape) {
            useProject.getState().setOverlap(item.id, clamp(roundTenth(want), 0, maxOverlap));
            return;
          }
          mode = 'reorder'; // dragged past the crossfade range: continue as a reorder
        }
        boundary = boundaryAt(getLayout(), timeAt(ev.clientX));
        setReorder({ id: item.id, dx });
        setDropBoundary(boundary);
      },
      (ev) => {
        setReorder(null);
        setDropBoundary(null);
        setScaleLock(null);
        if (mode === 'pending') {
          endGesture();
          player.pause();
          // A click on a transition jumps to where it starts; a click on a clip seeks under the pointer.
          player.seek(asTransition ? item.start : timeAt(ev.clientX));
          return;
        }
        if (mode === 'reorder' && boundary !== null) useProject.getState().moveItem(item.id, boundary);
        endGesture();
        clickRef.current = null;
        const moved = getLayout().items.find((i) => i.id === item.id);
        if (moved) player.seek(moved.start);
      },
    );
  };

  /* ---------- Double-click: clip menu, playhead stays where it was ---------- */
  const onItemDoubleClick = (item: TimelineItem) => (e: ReactMouseEvent<HTMLElement>) => {
    e.stopPropagation();
    if (tv) return;
    const before = clickRef.current;
    if (before?.itemId === item.id) player.seek(before.time);
    clickRef.current = null;
    useProject.getState().selectItem(item.id);
    useMedia.getState().selectTransition(null);
    setMenu({ itemId: item.id, x: e.clientX, y: e.clientY });
  };

  /* ---------- Ripple trim on the selected item ---------- */
  const onTrimStart = (item: TimelineItem, edge: 'in' | 'out') => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    releaseFocus();
    player.pause();
    // Any clip's edge can be grabbed: the drag selects that copy and trims it in one gesture.
    useProject.getState().selectItem(item.id);
    useMedia.getState().selectTransition(null);
    useMedia.getState().selectFx(null);
    clickRef.current = null;
    if (trimSession) {
      if (item.id !== trimSession.itemId) return;
      focusTrimEdge(edge);
    }
    const startX = e.clientX;
    // Stored values: in Trim Mode the drawn copy is the whole source, not the kept range.
    const { inPoint, outPoint, speed, end } = getLayout().items.find((i) => i.id === item.id) ?? item;
    // Handles move in timeline seconds; In/Out are source seconds (× speed). Values snap to frames so the edge
    // follows the pointer smoothly; the store clamps them (0 … source duration, at least MIN_TRIM long).
    const perPx = pps > 0 ? speed / pps : 0;
    setScaleLock(duration);
    beginGesture();
    trackPointer(
      e,
      (ev) => {
        const dt = (ev.clientX - startX) * perPx;
        const { setTrim } = useProject.getState();
        setTrim(item.id, edge === 'in' ? { inPoint: roundFrame(inPoint + dt) } : { outPoint: roundFrame(outPoint + dt) });
        seekToTrimEdge(item.id, edge);
        if (edge === 'in' && !trimSession) {
          // The store ripples later clips at once; on screen the Out end stays put until the pointer is released.
          const now = getLayout().items.find((i) => i.id === item.id);
          setTrimHold(now ? { index: now.index, dt: end - now.end } : null);
        }
      },
      () => {
        setTrimHold(null);
        setScaleLock(null);
        endGesture();
      },
    );
  };

  const onTrimKey = (item: TimelineItem, edge: 'in' | 'out') => (e: KeyboardEvent<HTMLElement>) => {
    const step = e.shiftKey ? 1 : 0.1;
    const base = edge === 'in' ? item.inPoint : item.outPoint;
    let next: number;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = base - step;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = base + step;
    else return;
    e.preventDefault();
    e.stopPropagation();
    useProject.getState().setTrim(item.id, edge === 'in' ? { inPoint: roundTenth(next) } : { outPoint: roundTenth(next) });
    seekToTrimEdge(item.id, edge);
  };

  /* ---------- Overlays: drag to move, edges to set start / end ---------- */
  const onOverlayPointerDown = (o: Overlay, part: 'move' | 'start' | 'end') => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    releaseFocus();
    useProject.getState().selectOverlay(o.id);
    useMedia.getState().selectTransition(null);
    useMedia.getState().selectFx(null);
    const startX = e.clientX;
    const { start, end } = o;
    const len = end - start;
    const limit = Math.max(layout.total, end);
    let moved = false;
    setScaleLock(duration);
    beginGesture();
    trackPointer(
      e,
      (ev) => {
        const dx = ev.clientX - startX;
        if (!moved && Math.abs(dx) < DRAG_THRESHOLD) return;
        moved = true;
        const dt = pps > 0 ? dx / pps : 0;
        const { updateOverlay } = useProject.getState();
        if (part === 'move') {
          const s = roundTenth(clamp(start + dt, 0, Math.max(0, limit - len)));
          updateOverlay(o.id, { start: s, end: roundTenth(s + len) });
        } else if (part === 'start') {
          updateOverlay(o.id, { start: roundTenth(clamp(start + dt, 0, end - MIN_OVERLAY)) });
        } else {
          updateOverlay(o.id, { end: roundTenth(clamp(end + dt, start + MIN_OVERLAY, limit)) });
        }
      },
      () => {
        setScaleLock(null);
        endGesture();
        const cur = useProject.getState().overlays.find((ov) => ov.id === o.id);
        if (cur && moved) player.seek(part === 'end' ? Math.max(cur.start, cur.end - 0.05) : cur.start);
      },
    );
  };

  /* ---------- Effect strips: drag to move inside the clip, edges to change start / length ---------- */
  const onFxPointerDown = (item: TimelineItem, fx: ClipEffect, part: 'move' | 'start' | 'end') => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    releaseFocus();
    player.pause();
    useProject.getState().selectItem(item.id);
    const media = useMedia.getState();
    media.selectTransition(null);
    media.selectFx(fx.id);
    const startX = e.clientX;
    const fxStart = fx.start;
    const fxLen = fx.duration;
    const fxEnd = fxStart + fxLen;
    let moved = false;
    setScaleLock(duration);
    beginGesture();
    trackPointer(
      e,
      (ev) => {
        const dx = ev.clientX - startX;
        if (!moved && Math.abs(dx) < DRAG_THRESHOLD) return;
        moved = true;
        const dt = pps > 0 ? dx / pps : 0;
        const { updateFx } = useProject.getState();
        if (part === 'move') {
          updateFx(item.id, fx.id, { start: roundTenth(clamp(fxStart + dt, 0, Math.max(0, item.length - fxLen))) });
        } else if (part === 'start') {
          const s = roundTenth(clamp(fxStart + dt, 0, fxEnd - MIN_FX));
          updateFx(item.id, fx.id, { start: s, duration: roundTenth(fxEnd - s) });
        } else {
          updateFx(item.id, fx.id, { duration: roundTenth(clamp(fxEnd + dt, fxStart + MIN_FX, item.length) - fxStart) });
        }
        const cur = useProject.getState().sequence.find((i) => i.id === item.id)?.fx.find((f) => f.id === fx.id);
        if (cur) player.seek(item.start + (part === 'end' ? Math.max(cur.start, cur.start + cur.duration - 0.03) : cur.start));
      },
      (ev) => {
        setScaleLock(null);
        endGesture();
        if (!moved) player.seek(clamp(timeAt(ev.clientX), item.start + fxStart, item.start + fxEnd));
      },
    );
  };

  /* ---------- Drop from the Media panel ---------- */
  const isClipDrag = (e: ReactDragEvent) => Array.from(e.dataTransfer.types).includes(CLIP_DRAG_TYPE);
  const onDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
    if (!isClipDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDropBoundary(boundaryAt(layout, timeAt(e.clientX)));
  };
  const onDragLeave = (e: ReactDragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropBoundary(null);
  };
  const onDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    if (!isClipDrag(e)) return;
    e.preventDefault();
    const clipId = e.dataTransfer.getData(CLIP_DRAG_TYPE);
    const boundary = boundaryAt(layout, timeAt(e.clientX));
    setDropBoundary(null);
    if (!useProject.getState().clips.some((c) => c.id === clipId)) return;
    player.pause();
    const id = useProject.getState().insertItem(clipId, boundary);
    const added = getLayout().items.find((i) => i.id === id);
    if (added) player.seek(added.start);
  };

  const totalW = contentW + PAD * 2;
  // During an In-edge drag the playhead sits on the dragged edge, which is drawn shifted by the hold.
  const heldFrom = trimHold ? storeLayout.items[trimHold.index]?.start : undefined;
  const playheadView = tv
    ? tv.toView(currentTime)
    : trimHold && heldFrom !== undefined && currentTime >= heldFrom - 1e-6
      ? currentTime + trimHold.dt
      : currentTime;
  const selected = layout.items.find((i) => i.id === selectedItemId) ?? null;
  // Its stored In / Out (in Trim Mode the drawn copy is the whole source, 0 … duration).
  const selectedStored = selected ? (storeLayout.items.find((i) => i.id === selected.id) ?? selected) : null;
  // The selected copy's kept range on screen (in Trim Mode it sits inside the whole-source bar).
  const keptL = selected ? (tv && tv.itemId === selected.id ? tv.keptStart : selected.start) : 0;
  const keptR = selected ? (tv && tv.itemId === selected.id ? tv.keptEnd : selected.end) : 0;
  const lineX = dropBoundary !== null ? x(boundaryTime(layout, dropBoundary)) : null;

  // Transition regions in project time. Labels sit along the bottom of V1 (clip names are at the top),
  // centred on their region, kept inside the timeline and pushed apart so they never overlap or get cut.
  const crossfades = layout.items.filter((i) => i.overlapIn > 0 && reorder?.id !== i.id);
  const xfLabels: { item: TimelineItem; left: number }[] = [];
  {
    const minC = PAD + XF_LABEL_W / 2;
    const maxC = Math.max(minC, totalW - PAD - XF_LABEL_W / 2);
    const centers = crossfades.map((i) => clamp(x(i.start + i.overlapIn / 2), minC, maxC));
    for (let k = 1; k < centers.length; k++) centers[k] = Math.max(centers[k], centers[k - 1] + XF_LABEL_W + 4);
    for (let k = centers.length - 1; k >= 0; k--) {
      const limit = k === centers.length - 1 ? maxC : centers[k + 1] - XF_LABEL_W - 4;
      centers[k] = Math.min(centers[k], limit);
    }
    crossfades.forEach((item, k) => xfLabels.push({ item, left: centers[k] - XF_LABEL_W / 2 }));
  }

  return (
    <div className="flex shrink-0 border-t border-line bg-panel" style={{ height: V1_TOP + V1_H + A1_H }}>
      <div className="w-[104px] shrink-0 border-r border-line">
        <div style={{ height: RULER_H }} />
        <OverlayTrackHeader enabled={hasItems} />
        <div className="flex items-center gap-2 border-t border-line px-4" style={{ height: FX_H }}>
          <WandSparkles className="size-3.5 text-fg-muted" strokeWidth={1.75} />
          <button
            type="button"
            onClick={() => useMedia.getState().setLeftPanel('effects')}
            className="text-[11px] font-medium text-fg-muted hover:text-fg"
            title="Open the effects library"
          >
            Effects
          </button>
        </div>
        <TrackHeader icon={Eye} name="V1" kind="Video" height={V1_H} />
        <TrackHeader icon={Volume2} name="A1" kind="Audio" height={A1_H} />
      </div>

      <div ref={viewportRef} className="relative min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
        <div
          ref={contentRef}
          data-testid="timeline-content"
          className={`relative h-full select-none ${hasItems ? 'cursor-text' : ''}`}
          style={{ width: totalW || '100%' }}
          onPointerDown={onScrub}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          {/* Ruler */}
          <div className="relative" style={{ height: RULER_H }}>
            <svg className="absolute inset-0" width={totalW} height={RULER_H} aria-hidden>
              <path d={ruler.path} stroke="rgba(255,255,255,0.28)" strokeWidth={1} />
            </svg>
            {ruler.labels.map(({ t, x: lx }) => (
              <span key={t} className="absolute top-2.5 -translate-x-1/2 text-[11px] tabular-nums text-fg-muted" style={{ left: lx }}>
                {formatTime(t)}
              </span>
            ))}
          </div>

          {/* Overlay track: titles, subtitles, logos */}
          <div className={`relative border-t border-line ${tv ? 'pointer-events-none opacity-35' : ''}`} style={{ height: OV_H }} data-testid="overlay-track">
            {hasItems && overlays.length === 0 && (
              <span className="pointer-events-none absolute top-1/2 -translate-y-1/2 text-[11px] text-fg-subtle" style={{ left: PAD + 4 }}>
                Add a title, subtitle or logo with the buttons on the left
              </span>
            )}
            {overlays.map((o) => {
              const Icon = OVERLAY_ICON[o.kind];
              const isSel = o.id === selectedOverlayId;
              const left = x(o.start);
              const width = Math.max(6, (o.end - o.start) * pps);
              const laneH = (OV_H - 8) / lanes.count;
              return (
                <div
                  key={o.id}
                  data-testid="overlay-item"
                  data-kind={o.kind}
                  title={`${overlayName(o)} · ${formatTime(o.start)} → ${formatTime(o.end)} — drag to move, drag the edges to change start or end`}
                  onPointerDown={onOverlayPointerDown(o, 'move')}
                  className={`absolute flex cursor-grab items-center gap-1.5 overflow-hidden rounded-md border px-2 text-[11px] font-medium leading-none ${
                    isSel ? 'z-10 border-accent bg-accent/25 text-fg' : 'border-violet-300/25 bg-violet-400/15 text-fg-muted'
                  }`}
                  style={{ left: left + 1, width: width - 2, top: 4 + (lanes.lane.get(o.id) ?? 0) * laneH, height: laneH - 2 }}
                >
                  {width > 30 && laneH > 14 && <Icon className="size-3.5 shrink-0" />}
                  {width > 60 && <span className="truncate">{overlayName(o)}</span>}
                  {(['start', 'end'] as const).map((part) => (
                    <span
                      key={part}
                      data-testid={`overlay-${part}-handle`}
                      onPointerDown={onOverlayPointerDown(o, part)}
                      className={`absolute inset-y-0 w-2 cursor-ew-resize ${part === 'start' ? 'left-0' : 'right-0'} ${
                        isSel ? 'bg-accent' : 'hover:bg-white/20'
                      }`}
                    />
                  ))}
                </div>
              );
            })}
          </div>

          {/* Effect strips (each belongs to the clip below it) */}
          <div className={`relative border-t border-line ${tv ? 'pointer-events-none opacity-35' : ''}`} style={{ height: FX_H }} data-testid="fx-track">
            {hasItems && fxStrips.length === 0 && (
              <span className="pointer-events-none absolute top-1/2 -translate-y-1/2 text-[11px] text-fg-subtle" style={{ left: PAD + 4 }}>
                Effects from the library appear here, above their clip
              </span>
            )}
            {fxStrips.map(({ item, e }) => {
              const isSel = e.id === selectedFxId && item.id === selectedItemId;
              const left = x(item.start + e.start);
              const width = Math.max(6, e.duration * pps);
              const laneH = (FX_H - 6) / fxLanes.count;
              const name = effectLabel(e);
              const dragging = reorder?.id === item.id;
              return (
                <div
                  key={e.id}
                  data-testid="fx-strip"
                  data-kind={e.kind}
                  data-start={e.start.toFixed(2)}
                  data-duration={e.duration.toFixed(2)}
                  role="button"
                  aria-pressed={isSel}
                  aria-label={`${name} on ${item.clip.name}, ${formatTime(e.start)} to ${formatTime(e.start + e.duration)} in the clip`}
                  title={`${name} · ${formatTime(item.start + e.start)} → ${formatTime(item.start + e.start + e.duration)} — drag to move, drag the edges to change the length`}
                  onPointerDown={onFxPointerDown(item, e, 'move')}
                  className={`absolute flex cursor-grab items-center overflow-hidden rounded-md border px-2 text-[10px] font-semibold leading-none ${
                    isSel ? 'z-10 border-accent bg-accent/30 text-white' : 'border-amber-300/35 bg-amber-300/15 text-amber-100'
                  } ${dragging ? 'opacity-60' : ''}`}
                  style={{
                    left: left + 1,
                    width: width - 2,
                    top: 3 + (fxLanes.lane.get(e.id) ?? 0) * laneH,
                    height: laneH - 2,
                    transform: dragging ? `translateX(${reorder.dx}px)` : undefined,
                  }}
                >
                  {width > 40 && <span className="truncate px-1">{name}</span>}
                  {(['start', 'end'] as const).map((part) => (
                    <span
                      key={part}
                      data-testid={`fx-${part}-handle`}
                      onPointerDown={onFxPointerDown(item, e, part)}
                      className={`absolute inset-y-0 w-1.5 cursor-ew-resize ${part === 'start' ? 'left-0' : 'right-0'} ${
                        isSel ? 'bg-accent' : 'hover:bg-white/25'
                      }`}
                    />
                  ))}
                </div>
              );
            })}
          </div>

          {/* V1 */}
          <div className="relative border-t border-line" style={{ height: V1_H }}>
            {!hasItems && (
              <div
                className={`absolute inset-y-2.5 flex items-center justify-center rounded-md border border-dashed text-[12px] ${
                  dropBoundary !== null ? 'border-accent bg-accent/[0.06] text-blue-300' : 'border-line-strong text-fg-subtle'
                }`}
                style={{ left: PAD, right: PAD }}
              >
                {hasClips ? 'Drag clips from Media here' : ''}
              </div>
            )}
            {layout.items.map((item) => {
              const isSelected = item.id === selectedItemId;
              const isDragging = reorder?.id === item.id;
              const offline = !urls[item.clip.id];
              const left = x(item.start);
              const width = item.length * pps;
              const fx = effectsFilter(item.effects);
              const badges = width > 96;
              return (
                <div
                  key={item.id}
                  data-testid="timeline-item"
                  data-clip-name={item.clip.name}
                  data-item-id={item.id}
                  title={`${item.clip.name} — double-click for actions; drag onto the previous clip for a transition, further to reorder`}
                  onPointerDown={onItemPointerDown(item)}
                  onDoubleClick={onItemDoubleClick(item)}
                  className={`absolute inset-y-2.5 cursor-grab overflow-hidden rounded-md ${
                    isDragging ? 'z-20 opacity-85 shadow-2xl shadow-black/60' : ''
                  }`}
                  style={{
                    left: left + 1,
                    width: Math.max(2, width - 2),
                    transform: isDragging ? `translateX(${reorder.dx}px)` : undefined,
                    backgroundColor: '#18181b',
                    backgroundImage: `url(${item.clip.thumbnail})`,
                    backgroundSize: 'auto 100%',
                    backgroundRepeat: 'repeat-x',
                    filter: offline ? 'grayscale(1) brightness(0.6)' : fx,
                  }}
                >
                  <div
                    className={`pointer-events-none absolute inset-0 rounded-md border-2 ${
                      isSelected
                        ? 'border-accent'
                        : item.clip.id === activeClipId
                          ? 'border-accent/40'
                          : 'border-white/15'
                    } ${isSelected ? '' : 'bg-black/25'}`}
                  />
                  {width > 56 && (
                    <span
                      className={`pointer-events-none absolute left-3 top-1 truncate rounded bg-black/60 px-1.5 py-px text-[11px] font-medium text-fg ${
                        badges ? 'max-w-[calc(100%-5.5rem)]' : 'max-w-[calc(100%-1.5rem)]'
                      }`}
                    >
                      {item.clip.name}
                    </span>
                  )}
                  {badges && (item.speed !== 1 || fx || item.muted) && (
                    <span className="pointer-events-none absolute right-3 top-1 flex items-center gap-1 rounded bg-black/60 px-1.5 py-px text-[10px] font-semibold tabular-nums text-fg">
                      {item.speed !== 1 && (
                        <span data-testid="speed-badge" className="flex items-center gap-0.5">
                          <Gauge className="size-3" />
                          {item.speed}×
                        </span>
                      )}
                      {fx && <WandSparkles className="size-3" aria-label="Effects" />}
                      {item.muted && <VolumeX className="size-3" aria-label="Muted" />}
                    </span>
                  )}
                </div>
              );
            })}
            {crossfades.map((item) => {
              const isSel = item.id === selectedTransitionId && item.id === selectedItemId;
              const name = transitionLabel(item.transitionKind);
              return (
                <div
                  key={`xf-${item.id}`}
                  data-testid="crossfade"
                  data-kind={item.transitionKind}
                  role="button"
                  aria-label={`${name} ${formatTime(item.start)} to ${formatTime(item.start + item.overlapIn)}`}
                  aria-pressed={isSel}
                  title={`${name} — click to inspect, drag to change its length`}
                  onPointerDown={onItemPointerDown(item, true)}
                  className={`absolute inset-y-2.5 z-[5] cursor-grab ${isSel ? 'bg-accent/45' : 'bg-accent/25 hover:bg-accent/35'}`}
                  style={{ left: x(item.start), width: item.overlapIn * pps }}
                >
                  <svg className="pointer-events-none absolute inset-0 size-full" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden>
                    <path d="M0 100 L100 0 M0 0 L100 100" stroke="rgba(147,197,253,0.45)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  </svg>
                </div>
              );
            })}
            {/* Trim Mode: what will be cut off, dimmed and hatched. */}
            {tv &&
              [
                [tv.fullStart, tv.keptStart],
                [tv.keptEnd, tv.fullEnd],
              ].map(([a, b], k) =>
                b - a > 1e-6 ? (
                  <div
                    key={`cut-${k}`}
                    data-testid="trim-cutoff"
                    aria-hidden
                    className="pointer-events-none absolute inset-y-2.5 z-[8] rounded-sm bg-black/55"
                    style={{
                      left: x(a) + 1,
                      width: Math.max(0, (b - a) * pps - 2),
                      backgroundImage: 'repeating-linear-gradient(135deg, rgba(251,191,36,0.22) 0 2px, transparent 2px 9px)',
                    }}
                  />
                ) : null,
              )}
            {/* Edge grips on every copy, above the crossfade bands (a band covers both edges it joins); the selected
                copy's handles sit above these. Only a clip's body slides / reorders. */}
            {!reorder &&
              !tv &&
              layout.items.flatMap((item) =>
                item.length * pps <= 30
                  ? []
                  : (['in', 'out'] as const).map((edge) => (
                      <span
                        key={`grip-${item.id}-${edge}`}
                        data-testid={`item-edge-${edge}`}
                        data-item-id={item.id}
                        title={edge === 'in' ? 'Drag to trim the start' : 'Drag to trim the end'}
                        onPointerDown={onTrimStart(item, edge)}
                        className="absolute inset-y-2.5 z-[7] w-2.5 cursor-ew-resize touch-none rounded-sm hover:bg-white/25"
                        style={{ left: edge === 'in' ? x(item.start) + 1 : x(item.end) - 11 }}
                      />
                    )),
              )}
            {selected &&
              !reorder &&
              (['in', 'out'] as const).map((edge) => {
                const value = edge === 'in' ? selectedStored!.inPoint : selectedStored!.outPoint;
                const hx = edge === 'in' ? x(keptL) + 1 : x(keptR) - 13;
                return (
                  <div
                    key={edge}
                    role="slider"
                    tabIndex={0}
                    aria-label={edge === 'in' ? 'In point' : 'Out point'}
                    aria-valuemin={0}
                    aria-valuemax={roundTenth(selected.clip.duration)}
                    aria-valuenow={roundTenth(value)}
                    aria-valuetext={formatTime(value)}
                    data-testid={`trim-${edge}`}
                    onPointerDown={onTrimStart(selected, edge)}
                    onKeyDown={onTrimKey(selected, edge)}
                    className={`group/bracket absolute inset-y-1.5 z-10 w-3 cursor-ew-resize touch-none outline-none ${
                      trimPulse ? 'animate-pulse' : ''
                    }`}
                    style={{ left: hx }}
                  >
                    {/* Bold amber bracket: a 4 px bar with serifs pointing into the kept range. */}
                    <span
                      aria-hidden
                      className={`absolute inset-y-0 w-1 rounded-full bg-amber-400 shadow-[0_0_0_1px_rgba(0,0,0,0.6)] group-hover/bracket:bg-amber-300 group-focus-visible/bracket:ring-2 group-focus-visible/bracket:ring-white ${
                        edge === 'in' ? 'left-0' : 'right-0'
                      }`}
                    />
                    <span aria-hidden className={`absolute top-0 h-1 w-3 rounded-full bg-amber-400 ${edge === 'in' ? 'left-0' : 'right-0'}`} />
                    <span aria-hidden className={`absolute bottom-0 h-1 w-3 rounded-full bg-amber-400 ${edge === 'in' ? 'left-0' : 'right-0'}`} />
                  </div>
                );
              })}
          </div>

          {/* A1 */}
          <div className="relative border-t border-line" style={{ height: A1_H }}>
            {tv &&
              [
                [tv.fullStart, tv.keptStart],
                [tv.keptEnd, tv.fullEnd],
              ].map(([a, b], k) =>
                b - a > 1e-6 ? (
                  <div
                    key={`cut-${k}`}
                    data-testid="trim-cutoff"
                    aria-hidden
                    className="pointer-events-none absolute inset-y-2.5 z-[8] rounded-sm bg-black/55"
                    style={{
                      left: x(a) + 1,
                      width: Math.max(0, (b - a) * pps - 2),
                      backgroundImage: 'repeating-linear-gradient(135deg, rgba(251,191,36,0.22) 0 2px, transparent 2px 9px)',
                    }}
                  />
                ) : null,
              )}
            {!hasItems && (
              <div className="absolute inset-y-2.5 rounded-md border border-dashed border-line-strong" style={{ left: PAD, right: PAD }} />
            )}
            {layout.items.map((item) => {
              const { clip } = item;
              const wf = clip.waveform;
              const isDragging = reorder?.id === item.id;
              const w = item.length * pps;
              return (
                <div
                  key={item.id}
                  className={`pointer-events-none absolute inset-y-2.5 overflow-hidden rounded-md border ${
                    item.id === selectedItemId ? 'border-wave/60 bg-wave/10' : 'border-white/10 bg-raised/70'
                  } ${isDragging ? 'z-20 opacity-85' : ''} ${item.muted ? 'opacity-40' : ''}`}
                  style={{
                    left: x(item.start) + 1,
                    width: Math.max(2, w - 2),
                    transform: isDragging ? `translateX(${reorder.dx}px)` : undefined,
                  }}
                >
                  {clip.waveformStatus === 'ready' && wf ? (
                    <WaveformPath
                      peaks={wf.peaks}
                      className="absolute inset-y-0 h-full text-wave"
                      style={{ left: (-item.inPoint * pps) / item.speed - 1, width: (wf.duration * pps) / item.speed }}
                    />
                  ) : (
                    w > 90 && (
                      <div className="flex h-full items-center px-3 text-[11px] text-fg-subtle">
                        {clip.waveformStatus === 'none'
                          ? 'No audio track'
                          : urls[clip.id]
                            ? 'Analyzing audio…'
                            : 'Waveform after re-linking'}
                      </div>
                    )
                  )}
                  {/* Fade In / Fade Out ramps */}
                  {(item.fadeIn > 0 || item.fadeOut > 0) && w > 4 && (
                    <svg className="absolute inset-0 size-full" preserveAspectRatio="none" viewBox={`0 0 ${w} 100`} aria-hidden data-testid="fade-ramps">
                      {item.fadeIn > 0 && (
                        <path d={`M0 100 L${item.fadeIn * pps} 0 L0 0 Z`} fill="rgba(9,9,11,0.55)" stroke="rgba(56,189,248,0.8)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                      )}
                      {item.fadeOut > 0 && (
                        <path d={`M${w} 100 L${w - item.fadeOut * pps} 0 L${w} 0 Z`} fill="rgba(9,9,11,0.55)" stroke="rgba(56,189,248,0.8)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                      )}
                    </svg>
                  )}
                </div>
              );
            })}
          </div>

          {/* Transition tint on A1 too (audio mixes with the picture) */}
          {crossfades.map((item) => (
            <div
              key={`axf-${item.id}`}
              className="pointer-events-none absolute z-[5] bg-accent/20"
              style={{ left: x(item.start), width: item.overlapIn * pps, top: V1_TOP + V1_H + 10, height: A1_H - 20 }}
            />
          ))}

          {/* Thin vertical lines at the exact start and end of every transition, across V1 and A1 */}
          {crossfades.flatMap((item) =>
            (['start', 'end'] as const).map((edge) => (
              <div
                key={`xfe-${item.id}-${edge}`}
                data-testid="crossfade-edge"
                data-edge={edge}
                data-time={(edge === 'start' ? item.start : item.start + item.overlapIn).toFixed(3)}
                className="pointer-events-none absolute z-[6] w-px -translate-x-1/2 bg-blue-300"
                style={{
                  left: x(edge === 'start' ? item.start : item.start + item.overlapIn),
                  top: V1_TOP + 10,
                  height: V1_H + A1_H - 20,
                }}
              />
            )),
          )}

          {/* Duration labels (outside the clips so they are never clipped by them) */}
          {xfLabels.map(({ item, left }) => {
            const isSel = item.id === selectedTransitionId && item.id === selectedItemId;
            return (
              <button
                key={`xfl-${item.id}`}
                type="button"
                data-testid="crossfade-label"
                onPointerDown={onItemPointerDown(item, true)}
                className={`absolute z-[25] flex cursor-grab items-center justify-center whitespace-nowrap rounded-md bg-accent text-[10px] font-semibold tabular-nums text-white shadow ${
                  isSel ? 'ring-2 ring-white/80' : ''
                }`}
                style={{ left, width: XF_LABEL_W, height: XF_LABEL_H, top: V1_TOP + V1_H - 10 - XF_LABEL_H - 4 }}
              >
                {item.transitionKind === 'wipe' ? 'Wipe' : transitionLabel(item.transitionKind)} · {item.overlapIn.toFixed(1)} s
              </button>
            );
          })}

          {/* In / Out badges of the selected item (draggable too) */}
          {selected &&
            !reorder &&
            (['in', 'out'] as const).map((edge) => (
              <span
                key={edge}
                onPointerDown={onTrimStart(selected, edge)}
                data-testid={`trim-badge-${edge}`}
                className={`absolute z-20 cursor-ew-resize touch-none rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums shadow ${
                  !tv || trimSession?.edge === edge ? 'bg-amber-400 text-black' : 'border border-amber-400/70 bg-canvas text-amber-300'
                }`}
                style={{
                  left: edge === 'in' ? x(keptL) : x(keptR),
                  top: RULER_H - 11,
                  // Centred on their edges; on a short copy they sit outside the edges so they never overlap.
                  transform: (keptR - keptL) * pps < 64 ? (edge === 'in' ? 'translateX(-100%)' : 'none') : 'translateX(-50%)',
                }}
              >
                {formatTime(edge === 'in' ? selectedStored!.inPoint : selectedStored!.outPoint)}
              </span>
            ))}

          {/* Insertion line for drops and reordering */}
          {lineX !== null && (
            <div
              data-testid="insertion-line"
              className="pointer-events-none absolute z-40 w-0.5 -translate-x-1/2 rounded-full bg-accent shadow-[0_0_0_3px_rgba(59,130,246,0.18)]"
              style={{ left: lineX, top: V1_TOP + 4, bottom: 4 }}
            >
              <span className="absolute -left-[3px] -top-1 size-2 rounded-full bg-accent" />
            </div>
          )}

          {/* Trim Mode: the active cut point, amber so it never reads as the white playhead. */}
          {tv && trimSession && (
            <div
              data-testid="trim-cut-line"
              aria-hidden
              className="pointer-events-none absolute bottom-0 z-[29] w-0.5 -translate-x-1/2 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]"
              style={{ left: x(trimSession.edge === 'in' ? tv.keptStart : tv.keptEnd), top: RULER_H }}
            />
          )}

          {/* Playhead */}
          {hasItems && (
            <div className="pointer-events-none absolute inset-y-0 z-30" style={{ left: x(playheadView) }}>
              <div className="absolute inset-y-0 -translate-x-1/2 border-l border-fg" />
              <span className="pointer-events-auto absolute top-1.5 -translate-x-1/2 cursor-ew-resize rounded-md bg-fg px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-canvas shadow">
                {formatTime(tv ? currentTime : playheadView)}
              </span>
            </div>
          )}
        </div>
      </div>
      {menu && <ClipMenu key={`${menu.itemId}-${menu.x}-${menu.y}`} itemId={menu.itemId} x={menu.x} y={menu.y} onClose={closeMenu} />}
    </div>
  );
}
