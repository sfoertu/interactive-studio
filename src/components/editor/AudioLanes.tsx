import { AudioLines, Plus, RotateCcw } from 'lucide-react';
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import {
  A1_LANE,
  audioCrossfades,
  audioEnd,
  audioGainAt,
  audioLength,
  fadeEnvelope,
  gainFromY,
  gainLabel,
  laneCount,
  laneLabel,
  maxFade,
  moveAudio,
  powerIn,
  routeLane,
  trimAudio,
  yFromGain,
} from '../../lib/audio';
import { clamp, formatTime, roundFrame } from '../../lib/time';
import { beginGesture, endGesture } from '../../store/history';
import { useMedia } from '../../store/media';
import { player } from '../../store/player';
import { a1Blocked, clipTag, useProject, type AudioClip } from '../../store/project';
import { releaseFocus, trackPointer } from './pointer';

/** Height of one free audio lane (A2, A3…) and of the empty lane under them that takes new audio. */
export const AUD_LANE_H = 48;
export const AUD_NEW_H = 28;
/** Height of the whole free-audio area for `lanes` lanes. */
export const audioAreaHeight = (lanes: number) => lanes * AUD_LANE_H + AUD_NEW_H;
const DRAG_THRESHOLD = 4;
/** Width of the trim grips at both ends of a bar (the volume line stays clear of them). */
const EDGE_W = 10;
/** Inset of a bar inside its lane (top and bottom). */
const BAR_INSET = 5;

/**
 * Waveform of a stretch of source audio, each peak scaled by the clip's gain at that moment (volume, fades,
 * crossfades), so the bar shows what will be heard. Peaks outside the bar are clipped by the bar itself.
 */
export function EnvelopeWaveform({
  peaks,
  wfDuration,
  inPoint,
  speed = 1,
  pps,
  gainAt,
  className = '',
}: {
  peaks: number[];
  wfDuration: number;
  inPoint: number;
  speed?: number;
  pps: number;
  /** Gain at `u` timeline seconds from the bar's start. */
  gainAt: (u: number) => number;
  className?: string;
}) {
  const n = peaks.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n) * wfDuration;
    const g = gainAt((u - inPoint) / speed);
    const h = Math.min(50, Math.max(peaks[i], 0.03) * 44 * g);
    if (h > 0.05) d += `M${i + 0.5} ${50 - h}V${50 + h}`;
  }
  return (
    <svg
      viewBox={`0 0 ${Math.max(1, n)} 100`}
      preserveAspectRatio="none"
      className={`pointer-events-none absolute inset-y-0 h-full ${className}`}
      style={{ left: (-inPoint * pps) / speed - 1, width: (wfDuration * pps) / speed }}
      aria-hidden
    >
      <path d={d} stroke="currentColor" strokeWidth={0.62} fill="none" />
    </svg>
  );
}

/**
 * The volume rubber band and the two fade handles of one audio bar (A1 copies and free audio clips alike):
 * drag the line up / down for 0–200 %, drag a top corner handle sideways for the Fade In / Fade Out length.
 * Each drag is one undo step; a tip shows the value while dragging.
 */
export function AudioEnvelope({
  w,
  h,
  pps,
  length,
  volume,
  muted,
  fadeIn,
  fadeOut,
  selected,
  disabled = false,
  name,
  testPrefix,
  onVolume,
  onFade,
  onSelect,
}: {
  w: number;
  h: number;
  pps: number;
  length: number;
  volume: number;
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
  selected: boolean;
  disabled?: boolean;
  name: string;
  testPrefix: string;
  onVolume: (gain: number) => void;
  onFade: (which: 'in' | 'out', seconds: number) => void;
  /** Selects the clip when a handle is grabbed. */
  onSelect?: () => void;
}) {
  const [tip, setTip] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // The envelope: flat at the volume, bending to silence over the fades (S-curves).
  const path = useMemo(() => {
    if (w <= 2 || pps <= 0) return '';
    const steps = clamp(Math.ceil(w / 3), 2, 400);
    let p = '';
    for (let i = 0; i <= steps; i++) {
      const px = (w * i) / steps;
      const g = volume * fadeEnvelope(fadeIn, fadeOut, length, px / pps);
      p += `${i ? 'L' : 'M'}${px.toFixed(1)} ${yFromGain(g, h).toFixed(1)}`;
    }
    return p;
  }, [w, h, pps, length, volume, fadeIn, fadeOut]);

  if (w < 4) return null;
  const lineY = yFromGain(volume, h);
  const inX = Math.min(w, fadeIn * pps);
  const outX = Math.max(0, w - fadeOut * pps);
  const handles = !disabled && w >= 28;

  const onLineDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || disabled) return;
    e.stopPropagation();
    e.preventDefault();
    releaseFocus();
    player.pause();
    onSelect?.();
    beginGesture();
    const rect = box.current?.getBoundingClientRect();
    const at = (clientY: number) => gainFromY(clientY - (rect?.top ?? 0), rect?.height ?? h);
    setTip(`Volume ${gainLabel(volume)}`);
    trackPointer(
      e,
      (ev) => {
        const g = at(ev.clientY);
        onVolume(g);
        setTip(`Volume ${gainLabel(g)}`);
      },
      () => {
        setTip(null);
        endGesture();
      },
    );
  };

  const onFadeDown = (which: 'in' | 'out') => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || disabled) return;
    e.stopPropagation();
    e.preventDefault();
    releaseFocus();
    player.pause();
    onSelect?.();
    beginGesture();
    const startX = e.clientX;
    const base = which === 'in' ? fadeIn : fadeOut;
    const limit = maxFade(length, which === 'in' ? fadeOut : fadeIn);
    const label = which === 'in' ? 'Fade In' : 'Fade Out';
    setTip(`${label} ${base.toFixed(1)} s`);
    trackPointer(
      e,
      (ev) => {
        const dt = pps > 0 ? (ev.clientX - startX) / pps : 0;
        const v = clamp(roundFrame(which === 'in' ? base + dt : base - dt), 0, limit);
        onFade(which, v);
        setTip(`${label} ${v.toFixed(1)} s`);
      },
      () => {
        setTip(null);
        endGesture();
      },
    );
  };

  const lineKey = (e: KeyboardEvent<HTMLElement>) => {
    const step = e.shiftKey ? 0.1 : 0.01;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') onVolume(Math.round((volume + step) * 100) / 100);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') onVolume(Math.round((volume - step) * 100) / 100);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const fadeKey = (which: 'in' | 'out') => (e: KeyboardEvent<HTMLElement>) => {
    const step = e.shiftKey ? 1 : 0.1;
    const base = which === 'in' ? fadeIn : fadeOut;
    const limit = maxFade(length, which === 'in' ? fadeOut : fadeIn);
    let v: number;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') v = base + step;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') v = base - step;
    else return;
    e.preventDefault();
    e.stopPropagation();
    onFade(which, clamp(Math.round(v * 10) / 10, 0, limit));
  };

  return (
    <div ref={box} className="pointer-events-none absolute inset-0" data-testid={`${testPrefix}-envelope`}>
      <svg className="absolute inset-0 size-full overflow-visible" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
        {fadeIn > 0 && <rect x={0} y={0} width={inX} height={h} fill="rgba(9,9,11,0.28)" />}
        {fadeOut > 0 && <rect x={outX} y={0} width={w - outX} height={h} fill="rgba(9,9,11,0.28)" />}
        <path
          d={path}
          fill="none"
          stroke={muted ? 'rgba(255,255,255,0.3)' : selected ? 'rgba(253,230,138,0.95)' : 'rgba(255,255,255,0.55)'}
          strokeWidth={selected ? 1.5 : 1}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {!disabled && (
        <div
          role="slider"
          tabIndex={0}
          aria-label={`Volume of ${name}`}
          aria-valuemin={0}
          aria-valuemax={200}
          aria-valuenow={Math.round(volume * 100)}
          aria-valuetext={gainLabel(volume)}
          data-testid={`${testPrefix}-volume-line`}
          title={`Volume ${gainLabel(volume)} — drag up or down (0–200%)`}
          onPointerDown={onLineDown}
          onKeyDown={lineKey}
          className="pointer-events-auto absolute z-[3] cursor-ns-resize touch-none outline-none focus-visible:bg-white/10"
          // Clear of the 10 px edge grips at both ends, so grabbing an edge always trims.
          style={{ left: Math.max(inX, EDGE_W), width: Math.max(6, Math.min(outX, w - EDGE_W) - Math.max(inX, EDGE_W)), top: lineY - 5, height: 10 }}
        />
      )}
      {handles &&
        (['in', 'out'] as const).map((which) => {
          const v = which === 'in' ? fadeIn : fadeOut;
          const hx = which === 'in' ? inX : outX;
          return (
            <span
              key={which}
              role="slider"
              tabIndex={0}
              aria-label={`${which === 'in' ? 'Fade In' : 'Fade Out'} of ${name}`}
              aria-valuemin={0}
              aria-valuemax={Math.round(length * 10) / 10}
              aria-valuenow={Math.round(v * 10) / 10}
              aria-valuetext={`${v.toFixed(1)} s`}
              data-testid={`${testPrefix}-fade-${which}`}
              title={`${which === 'in' ? 'Fade In' : 'Fade Out'} ${v.toFixed(1)} s — drag sideways`}
              onPointerDown={onFadeDown(which)}
              onKeyDown={fadeKey(which)}
              className={`pointer-events-auto absolute top-0.5 z-[4] size-2.5 cursor-ew-resize touch-none rounded-[3px] border border-black/60 outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-white ${
                selected || v > 0 ? 'bg-amber-300 opacity-100' : 'bg-white/80 opacity-0 group-hover/abar:opacity-100'
              }`}
              style={{ left: clamp(hx - 5, 0, Math.max(0, w - 10)) }}
            />
          );
        })}
      {tip && (
        <span
          data-testid={`${testPrefix}-envelope-tip`}
          className="pointer-events-none absolute right-1 top-1 z-[5] whitespace-nowrap rounded bg-black/80 px-1.5 py-px text-[10px] font-semibold tabular-nums text-amber-200"
        >
          {tip}
        </span>
      )}
    </div>
  );
}

/** Left-column headers of the free audio lanes and the empty lane under them. */
export function AudioLaneHeaders({ lanes }: { lanes: number }) {
  return (
    <>
      {Array.from({ length: lanes }, (_, k) => (
        <div key={k} className="flex items-center gap-3 border-t border-line px-4" style={{ height: AUD_LANE_H }} data-testid="audio-lane-header">
          <AudioLines className="size-4 text-fg-muted" strokeWidth={1.75} />
          <div className="leading-tight">
            <p className="text-[13px] font-semibold text-fg">A{k + 2}</p>
            <p className="text-[11px] text-fg-muted">Audio</p>
          </div>
        </div>
      ))}
      <div className="flex items-center gap-2 border-t border-line px-4 text-fg-subtle" style={{ height: AUD_NEW_H }}>
        <Plus className="size-3.5" strokeWidth={1.75} />
        <span className="text-[11px]">A{lanes + 2}</span>
      </div>
    </>
  );
}

// Selecting a timeline copy, an overlay or another clip anywhere ends the audio-clip selection.
useProject.subscribe((s, p) => {
  if (!useMedia.getState().selectedAudioId) return;
  if ((s.selectedItemId && s.selectedItemId !== p.selectedItemId) || (s.selectedOverlayId && s.selectedOverlayId !== p.selectedOverlayId) || s.activeClipId !== p.activeClipId)
    useMedia.getState().selectAudio(null);
});

/** Selects a free audio clip (and nothing else on the timeline). */
export function selectAudioClip(id: string | null) {
  const project = useProject.getState();
  if (id) {
    project.selectItem(null);
    project.selectOverlay(null);
  }
  const media = useMedia.getState();
  media.selectTransition(null);
  media.selectFx(null);
  media.selectAudio(id);
  if (id) media.setInspectorOpen(true);
}

/**
 * The free audio lanes (A2, A3…) and the empty lane under them: each clip can be dragged sideways (start) and to
 * another lane, trimmed at both edges, and given volume / fades on the bar itself. Overlapping clips play together;
 * where two share a lane they crossfade (equal power), and a clip that would hide another goes to the next lane.
 * Clips on A1 (lane -1: detached sound, in place of its copy's linked sound) are drawn here too, over the A1 row above
 * (`a1H` tall); they may sit only where no copy's sound is still linked. A detached clip shows Restore on hover.
 */
export function FreeAudioLanes({
  lanesRef,
  x,
  pps,
  timeAt,
  lockScale,
  dimmed,
  drop,
  a1H,
}: {
  /** Height of the A1 row just above the lanes (clips on A1 are drawn over it). */
  a1H: number;
  lanesRef: RefObject<HTMLDivElement | null>;
  x: (t: number) => number;
  pps: number;
  timeAt: (clientX: number) => number;
  /** Freezes / releases the timeline scale while dragging. */
  lockScale: (lock: boolean) => void;
  dimmed: boolean;
  /** A Media clip being dragged over the lanes: where it would land. */
  drop: { time: number; lane: number } | null;
}) {
  const audioClips = useProject((s) => s.audioClips);
  const clips = useProject((s) => s.clips);
  const urls = useMedia((s) => s.urls);
  const selectedAudioId = useMedia((s) => s.selectedAudioId);
  const lanes = laneCount(audioClips);
  const crossfades = useMemo(() => audioCrossfades(audioClips), [audioClips]);
  const barH = AUD_LANE_H - BAR_INSET * 2;
  const sequence = useProject((s) => s.sequence);
  const laneTop = (lane: number) => (lane < 0 ? -a1H + 10 : lane * AUD_LANE_H + BAR_INSET);
  const laneH = (lane: number) => (lane < 0 ? a1H - 20 : barH);
  /** A1 spans still taken by linked sound (a clip may go onto A1 only outside them). */
  const blocked = () => {
    const s = useProject.getState();
    return a1Blocked(s.sequence, s.audioClips);
  };

  const laneAt = (clientY: number) => {
    const top = lanesRef.current?.getBoundingClientRect().top ?? 0;
    const y = clientY - top;
    if (y < 0) return y >= -a1H ? A1_LANE : 0;
    return clamp(Math.floor(y / AUD_LANE_H), 0, laneCount(useProject.getState().audioClips));
  };
  const current = (id: string) => useProject.getState().audioClips.find((a) => a.id === id);

  /* Body: click selects and seeks; drag moves the clip in time and between lanes. */
  const onBodyDown = (a: AudioClip) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    releaseFocus();
    selectAudioClip(a.id);
    const startX = e.clientX;
    let moved = false;
    beginGesture();
    trackPointer(
      e,
      (ev) => {
        const dx = ev.clientX - startX;
        if (!moved && Math.abs(dx) < DRAG_THRESHOLD && laneAt(ev.clientY) === a.lane) return;
        if (!moved) {
          moved = true;
          player.pause();
          lockScale(true);
        }
        const cand = { ...a, start: moveAudio(a, pps > 0 ? dx / pps : 0) };
        const lane = routeLane(useProject.getState().audioClips, cand, laneAt(ev.clientY), blocked());
        useProject.getState().updateAudioClip(a.id, { start: cand.start, lane });
      },
      (ev) => {
        if (moved) {
          useProject.getState().compactAudioLanes();
          lockScale(false);
          const now = current(a.id);
          if (now) player.seek(now.start);
        } else {
          player.pause();
          player.seek(timeAt(ev.clientX));
        }
        endGesture();
      },
    );
  };

  /* Edges: trim In (the start moves with it) or Out; frames, at least 0.2 s, inside the source. */
  const onEdgeDown = (a: AudioClip, edge: 'in' | 'out') => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    releaseFocus();
    player.pause();
    selectAudioClip(a.id);
    const source = clips.find((c) => c.id === a.clipId)?.duration ?? a.outPoint;
    const startX = e.clientX;
    lockScale(true);
    beginGesture();
    trackPointer(
      e,
      (ev) => {
        const next = { ...a, ...trimAudio(a, edge, pps > 0 ? (ev.clientX - startX) / pps : 0, source) };
        // A longer clip that would now hide another (or make three overlap) moves to the next lane that fits.
        const lane = routeLane(useProject.getState().audioClips, next, a.lane, blocked());
        useProject.getState().updateAudioClip(a.id, { start: next.start, inPoint: next.inPoint, outPoint: next.outPoint, lane });
        const now = current(a.id);
        if (now) player.seek(edge === 'in' ? now.start : Math.max(now.start, audioEnd(now) - 0.03));
      },
      () => {
        useProject.getState().compactAudioLanes();
        lockScale(false);
        endGesture();
      },
    );
  };

  const edgeKey = (a: AudioClip, edge: 'in' | 'out') => (e: KeyboardEvent<HTMLElement>) => {
    const step = e.shiftKey ? 1 : 0.1;
    let dt: number;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') dt = -step;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') dt = step;
    else return;
    e.preventDefault();
    e.stopPropagation();
    const source = clips.find((c) => c.id === a.clipId)?.duration ?? a.outPoint;
    const next = { ...a, ...trimAudio(a, edge, dt, source) };
    const lane = routeLane(audioClips, next, a.lane, blocked());
    useProject.getState().updateAudioClip(a.id, { start: next.start, inPoint: next.inPoint, outPoint: next.outPoint, lane });
  };

  // Later clips are drawn above earlier ones on a lane; the selected clip above all.
  const ordered = [...audioClips].sort((p, q) => (p.id === selectedAudioId ? 1 : q.id === selectedAudioId ? -1 : p.start - q.start));

  return (
    <div
      ref={lanesRef}
      data-testid="audio-lanes"
      className={`relative ${dimmed ? 'pointer-events-none opacity-35' : ''}`}
      style={{ height: audioAreaHeight(lanes) }}
    >
      {Array.from({ length: lanes }, (_, k) => (
        <div key={k} className="absolute inset-x-0 border-t border-line" style={{ top: k * AUD_LANE_H, height: AUD_LANE_H }} />
      ))}
      {/* The empty lane under the others: drop a Media clip here to add its sound. */}
      <div
        className="absolute inset-x-0 border-t border-line"
        style={{ top: lanes * AUD_LANE_H, height: AUD_NEW_H }}
        data-testid="audio-new-lane"
      >
        {!drop && (
          <span className="pointer-events-none absolute top-1/2 -translate-y-1/2 text-[11px] text-fg-subtle" style={{ left: x(0) + 4 }}>
            {audioClips.length === 0
              ? 'Drag a clip from Media here to add its audio on its own track (music, voice-over, sound effects)'
              : 'Drop a clip here for another audio track'}
          </span>
        )}
      </div>

      {ordered.map((a) => {
        const clip = clips.find((c) => c.id === a.clipId);
        if (!clip) return null;
        const len = audioLength(a);
        const left = x(a.start);
        const w = Math.max(2, len * pps);
        const isSel = a.id === selectedAudioId;
        const wf = clip.waveform;
        const offline = !urls[clip.id];
        const name = `${clipTag(clip, clips)} ${clip.name}`;
        // A detached clip whose copy is still on the timeline offers Restore.
        const source = a.detachedFrom && sequence.some((i) => i.id === a.detachedFrom) ? clip : null;
        return (
          <div
            key={a.id}
            data-testid="audio-clip"
            data-audio-id={a.id}
            data-lane={a.lane}
            data-start={a.start.toFixed(3)}
            data-in={a.inPoint.toFixed(3)}
            data-out={a.outPoint.toFixed(3)}
            data-volume={a.volume.toFixed(2)}
            role="button"
            aria-pressed={isSel}
            aria-label={`Audio ${name}, ${laneLabel(a.lane)}, ${formatTime(a.start)} to ${formatTime(audioEnd(a))}`}
            title={`${name} · ${laneLabel(a.lane)} · ${formatTime(a.start)} → ${formatTime(audioEnd(a))} — drag to move (also to another lane), drag the edges to trim`}
            onPointerDown={onBodyDown(a)}
            className={`group/abar absolute cursor-grab overflow-hidden rounded-md border ${
              isSel ? 'z-10 border-accent bg-teal-400/20' : 'border-teal-300/25 bg-teal-400/10 hover:border-teal-300/45'
            } ${a.muted ? 'opacity-45' : ''}`}
            style={{ left: left + 1, width: Math.max(2, w - 2), top: laneTop(a.lane), height: laneH(a.lane) }}
          >
            {wf && clip.waveformStatus === 'ready' ? (
              <EnvelopeWaveform
                peaks={wf.peaks}
                wfDuration={wf.duration}
                inPoint={a.inPoint}
                pps={pps}
                gainAt={(u) => audioGainAt({ ...a, muted: false }, a.start + u, audioClips)}
                className="text-teal-300/80"
              />
            ) : (
              w > 90 && (
                <span className="pointer-events-none absolute inset-0 flex items-center px-3 text-[11px] text-fg-subtle">
                  {clip.waveformStatus === 'none' ? 'No audio track' : offline ? 'Waveform after re-linking' : 'Analyzing audio…'}
                </span>
              )
            )}
            {w > 70 && (
              <span className="pointer-events-none absolute bottom-0.5 left-2 max-w-[calc(100%-1rem)] truncate rounded bg-black/55 px-1 text-[10px] font-medium leading-4 text-fg">
                <span className="mr-1 tabular-nums text-fg-muted">{clipTag(clip, clips)}</span>
                {clip.name}
              </span>
            )}
            {source && w > 60 && (
              <button
                type="button"
                data-testid="audio-restore-inline"
                title={`Restore: give this sound back to ${source.name}'s copy (one undo step)`}
                aria-label={`Restore the sound of ${source.name}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  useProject.getState().restoreItemAudio(a.detachedFrom!);
                  useMedia.getState().selectAudio(null);
                }}
                className="absolute right-3 top-1 z-[6] hidden h-5 cursor-pointer items-center gap-1 rounded bg-black/70 px-1.5 text-[10px] font-medium text-fg ring-1 ring-white/15 hover:bg-black/85 group-hover/abar:flex"
              >
                <RotateCcw className="size-3" strokeWidth={2} />
                Restore
              </button>
            )}
            <AudioEnvelope
              w={Math.max(2, w - 2)}
              h={laneH(a.lane)}
              pps={pps}
              length={len}
              volume={a.volume}
              muted={a.muted}
              fadeIn={a.fadeIn}
              fadeOut={a.fadeOut}
              selected={isSel}
              name={clip.name}
              testPrefix="audio"
              onSelect={() => selectAudioClip(a.id)}
              onVolume={(volume) => useProject.getState().updateAudioClip(a.id, { volume })}
              onFade={(which, v) => useProject.getState().updateAudioClip(a.id, which === 'in' ? { fadeIn: v } : { fadeOut: v })}
            />
            {w > 24 &&
              (['in', 'out'] as const).map((edge) => (
                <span
                  key={edge}
                  role="slider"
                  tabIndex={0}
                  aria-label={edge === 'in' ? `Start of ${clip.name}` : `End of ${clip.name}`}
                  aria-valuemin={0}
                  aria-valuemax={Math.round(clip.duration * 10) / 10}
                  aria-valuenow={Math.round((edge === 'in' ? a.inPoint : a.outPoint) * 10) / 10}
                  aria-valuetext={formatTime(edge === 'in' ? a.inPoint : a.outPoint)}
                  data-testid={`audio-edge-${edge}`}
                  title={edge === 'in' ? 'Drag to trim the start' : 'Drag to trim the end'}
                  onPointerDown={onEdgeDown(a, edge)}
                  onKeyDown={edgeKey(a, edge)}
                  className={`absolute bottom-0 top-3 z-[5] w-2.5 cursor-ew-resize touch-none outline-none focus-visible:bg-white/30 ${edge === 'in' ? 'left-0' : 'right-0'} ${
                    isSel ? 'bg-amber-400/80' : 'hover:bg-white/25'
                  }`}
                />
              ))}
          </div>
        );
      })}

      {/* Same-lane overlaps: an equal-power crossfade band (sin / cos curves) with its length. */}
      {crossfades.map((xf) => {
        const left = x(xf.start);
        const w = Math.max(2, (xf.end - xf.start) * pps);
        const curve = (fn: (p: number) => number) =>
          Array.from({ length: 21 }, (_, i) => `${i ? 'L' : 'M'}${i * 5} ${(100 - fn(i / 20) * 100).toFixed(1)}`).join('');
        return (
          <div
            key={`axf-${xf.toId}`}
            data-testid="audio-crossfade"
            data-start={xf.start.toFixed(3)}
            data-end={xf.end.toFixed(3)}
            title={`Crossfade (equal power) · ${(xf.end - xf.start).toFixed(1)} s`}
            className="pointer-events-none absolute z-[11] rounded-sm border-x border-blue-300/80 bg-accent/25"
            style={{ left, width: w, top: laneTop(xf.lane), height: laneH(xf.lane) }}
          >
            <svg className="absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <path d={curve(powerIn)} stroke="rgba(191,219,254,0.85)" strokeWidth={1} fill="none" vectorEffect="non-scaling-stroke" />
              <path d={curve((p) => powerIn(1 - p))} stroke="rgba(191,219,254,0.85)" strokeWidth={1} fill="none" vectorEffect="non-scaling-stroke" />
            </svg>
            {w > 84 && (
              <span className="absolute left-1/2 top-0.5 -translate-x-1/2 whitespace-nowrap rounded bg-accent px-1 text-[10px] font-semibold leading-4 tabular-nums text-white">
                Crossfade · {(xf.end - xf.start).toFixed(1)} s
              </span>
            )}
          </div>
        );
      })}

      {/* Drop target for a Media clip dragged over the lanes. */}
      {drop && (
        <div
          data-testid="audio-drop-line"
          className="pointer-events-none absolute z-40 w-0.5 -translate-x-1/2 rounded-full bg-teal-300 shadow-[0_0_0_3px_rgba(45,212,191,0.2)]"
          style={{ left: x(drop.time), top: Math.min(drop.lane, lanes) * AUD_LANE_H + 3, height: (drop.lane >= lanes ? AUD_NEW_H : AUD_LANE_H) - 6 }}
        />
      )}
    </div>
  );
}
