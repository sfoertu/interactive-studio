import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import { DEFAULT_INTENSITY, defaultParams, FX_LIBRARY, fxFrame, glPasses } from '../../lib/fx';
import {
  clockTime,
  computeFrame,
  effectsFilter,
  itemGain,
  localTime,
  sampleTime,
  transitionHandoff,
  transitionStyle,
  useTimelineLayout,
} from '../../lib/sequence';
import { setElementGain } from '../../lib/audioOut';
import { liveSolo, soloGain } from '../../lib/audio';
import { useProject } from '../../store/project';
import { colorAt } from '../../lib/colorKeys';
import { useMedia } from '../../store/media';
import type { Transport } from '../../store/player';
import type { ClipEffect, FxKind } from '../../store/project';
import { cssId, FxDefs, FxLeak, FxOverlay, fxPicture, FxTexture } from './FxLayers';
import { usesTextures, useTexturePack } from '../../lib/texturePack';
import { GlCanvas, useGl } from './GlCanvas';
import { GlTransitionCanvas, useCompositor } from './GlTransitionCanvas';
import { glTransitionFallbackFx, isGlTransition, withFallbackFx } from '../../lib/transitionsGl';

/** True once `el` has metadata for `src` (setting a new src drops readyState to 0). */
const isReady = (el: HTMLVideoElement, src: string) => el.readyState >= 1 && el.getAttribute('src') === src;

/**
 * Plays the timeline through two alternating <video> slots (even items in one, odd in the other).
 * The slot holding the following item preloads it, which keeps cuts gapless; inside a transition
 * both slots play in sync (crossfade, dip to black or slide) and the audio mixes from one to the other.
 * Each item plays at its own speed, with its own colour effects, volume, mute and fades.
 */
export function SequenceVideo({
  transport,
  className = '',
  previewFx = null,
  previewAsset = null,
  bypassFx = null,
}: {
  transport: Transport;
  className?: string;
  /** Library hover: loops this effect over the current frame without touching the edit. */
  previewFx?: FxKind | null;
  /** With previewFx 'texture': the pack asset previewed. */
  previewAsset?: string | null;
  /** Inspector Before / After: this effect is left out while held (the edit is untouched). */
  bypassFx?: string | null;
}) {
  const uid = cssId(useId());
  const useTransport = transport.store;
  const layout = useTimelineLayout();
  const currentTime = useTransport((s) => s.currentTime);
  const playing = useTransport((s) => s.playing);
  const seekId = useTransport((s) => s.seekId);
  const urls = useMedia((s) => s.urls);

  const slot0 = useRef<HTMLVideoElement>(null);
  const slot1 = useRef<HTMLVideoElement>(null);
  const slots = [slot0, slot1];
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  /** Set when the loop has moved the playhead past an Out point and the slots have not re-synced yet. */
  const awaitingSync = useRef(false);
  /**
   * After a transition handed over to the incoming item: the playhead holds at least at the outgoing item's end until
   * that item's own video passes it (see transitionHandoff), so it never steps back into the transition.
   */
  const clockFloor = useRef<{ id: string; t: number } | null>(null);

  useEffect(() => {
    transport.els = [slot0.current, slot1.current].filter((el): el is HTMLVideoElement => Boolean(el));
    return () => {
      transport.pause();
      transport.els = [];
    };
  }, [transport]);

  /**
   * Positions both slots for the playhead and matches the transport's play state. `keep`: an item whose video is
   * already playing in step (the incoming side of a finished transition) — its time is left alone, never seeked.
   */
  const sync = useCallback((keep?: string) => {
    const s = useTransport.getState();
    const frame = computeFrame(layoutRef.current, s.currentTime);
    const mediaUrls = useMedia.getState().urls;
    let curPending = false;
    [slot0.current, slot1.current].forEach((el, k) => {
      const item = frame.slots[k];
      if (!el) return;
      if (!item) {
        el.pause();
        return;
      }
      const src = mediaUrls[item.clip.id];
      const isCur = item.id === frame.cur?.id;
      if (!src) {
        el.pause();
        if (isCur && s.playing) transport.pause();
        return;
      }
      if (!isReady(el, src)) {
        if (isCur) curPending = true;
        return;
      }
      if (el.playbackRate !== item.speed) el.playbackRate = item.speed;
      const active = isCur || s.currentTime >= item.start;
      // Paused: the same source frame the export draws (sampleTime, +1 ms past the boundary), with a tolerance
      // below one source frame so a scrub never leaves the neighbouring frame on screen. Playing: the video is the clock.
      const local = !active ? item.inPoint : s.playing ? localTime(item, s.currentTime) : sampleTime(item, s.currentTime);
      const inStep = item.id === keep && s.playing && !el.paused;
      if (!inStep && Math.abs(el.currentTime - local) > (s.playing ? 0.12 : 0.004)) el.currentTime = local;
      const shouldPlay = s.playing && active && s.currentTime < item.end;
      if (shouldPlay) {
        if (el.paused) void el.play().catch(() => transport.pause());
      } else if (!el.paused) {
        el.pause();
      }
    });
    if (!curPending) awaitingSync.current = false;
  }, [transport, useTransport]);

  useEffect(() => {
    clockFloor.current = null;
    sync();
  }, [sync, seekId, playing, layout, urls]);

  // Playback loop: the current item's video is the clock.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (awaitingSync.current) return;
      const L = layoutRef.current;
      const s = useTransport.getState();
      const { cur, next } = computeFrame(L, s.currentTime);
      if (!cur) return;
      const mediaUrls = useMedia.getState().urls;
      const el = slots[cur.index % 2].current;
      const src = mediaUrls[cur.clip.id];
      if (!el || !src || !isReady(el, src) || el.seeking) return;

      const local = el.currentTime;
      if (local >= cur.outPoint - 0.02 * cur.speed || el.ended) {
        if (!next) {
          cancelAnimationFrame(raf);
          el.pause();
          useTransport.setState({ currentTime: L.total, playing: false });
          return;
        }
        // End of a transition: the incoming item is already playing beside this one. Hand the clock to its video
        // without a seek (unless it drifted far) and without stepping back into the transition.
        const nel = next.overlapIn > 0 ? slots[next.index % 2].current : null;
        if (nel && !nel.paused && !nel.seeking && isReady(nel, mediaUrls[next.clip.id] ?? '')) {
          const h = transitionHandoff(next, nel.currentTime, cur.end);
          if (h.seek !== null) nel.currentTime = h.seek;
          el.pause();
          clockFloor.current = { id: next.id, t: h.floor };
          useTransport.setState({ currentTime: h.time });
          // Re-seats the freed slot with the item after it (preload), leaving the incoming video untouched.
          sync(next.id);
          return;
        }
        el.pause();
        awaitingSync.current = true;
        useTransport.setState((st) => ({ currentTime: cur.end, seekId: st.seekId + 1 }));
        return;
      }
      const floor = clockFloor.current?.id === cur.id ? clockFloor.current.t : null;
      const t = clockTime(cur, local, floor);
      if (floor !== null && t > floor) clockFloor.current = null;
      useTransport.setState({ currentTime: t });

      // Inside a crossfade the incoming item plays alongside, kept in step with the clock.
      if (next && t >= next.start) {
        const nel = slots[next.index % 2].current;
        const nsrc = mediaUrls[next.clip.id];
        if (nel && nsrc && isReady(nel, nsrc)) {
          const want = localTime(next, t);
          if (nel.playbackRate !== next.speed) nel.playbackRate = next.speed;
          if (nel.paused) {
            nel.currentTime = want;
            void nel.play().catch(() => undefined);
          } else if (Math.abs(nel.currentTime - want) > 0.15 * next.speed) {
            nel.currentTime = want;
          }
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, useTransport]);

  const frame = computeFrame(layout, currentTime);
  /** Re-render once a slot has a picture (the shader canvas needs the video's size). */
  const [, setLoadedTick] = useState(0);

  // Library preview clock (only while hovering a card and not playing).
  const [previewT, setPreviewT] = useState(0);
  const previewing = Boolean(previewFx) && !playing;
  useEffect(() => {
    if (!previewing || !previewFx) return;
    const loop = FX_LIBRARY[previewFx].duration + 0.35;
    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      setPreviewT(((performance.now() - t0) / 1000) % loop);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [previewing, previewFx]);

  // Audio: item volume (0–200 %) × its own fades × the equal-power transition mix (lib/sequence itemGain, as the export);
  // silent while a free audio clip is soloed.
  const solo = useMedia((s) => s.soloAudioIds);
  const freeClips = useProject((s) => s.audioClips);
  const a1Solo = soloGain(liveSolo(solo, freeClips), null);
  useEffect(() => {
    [slot0.current, slot1.current].forEach((el, k) => {
      const item = frame.slots[k];
      if (!el || !item) return;
      setElementGain(el, a1Solo * itemGain(layout, item, currentTime));
    });
  });

  // Effect list of each slot at this moment (with the library preview added to the current slot).
  const lists = frame.slots.map((item) => {
    if (!item) return [] as ClipEffect[];
    const u = currentTime - item.start;
    const all: ClipEffect[] = item.fx ?? [];
    const list = bypassFx ? all.filter((e) => e.id !== bypassFx) : all;
    if (previewing && previewFx && item.id === frame.cur?.id) {
      const d = FX_LIBRARY[previewFx].duration;
      return [
        ...list,
        { id: 'preview', kind: previewFx, start: u - previewT, duration: d, intensity: DEFAULT_INTENSITY, params: defaultParams(previewFx), asset: previewAsset ?? undefined },
      ];
    }
    return list;
  });
  const passesBySlot = frame.slots.map((item, k) => (item ? glPasses(lists[k], currentTime - item.start) : []));
  // Texture effects need the pack manifest; subscribing re-renders the paused frame once it has loaded.
  useTexturePack(previewFx === 'texture' || layout.items.some((i) => usesTextures(i.fx)));
  // A shader transition anywhere on the timeline loads the stage and the compositor ahead of time.
  const hasGlTransition = layout.items.some((i) => i.overlapIn > 0 && isGlTransition(i.transitionKind));
  // The WebGL stage is fetched the first time a shader effect is on screen (or previewed).
  const gl = useGl(passesBySlot.some((p) => p.length > 0) || Boolean(previewFx && FX_LIBRARY[previewFx].gl) || hasGlTransition);
  const compositor = useCompositor(hasGlTransition);

  // Shader transition (K-5): both sides drawn into one canvas over the slots; else the CSS stand-in below.
  const curEl = frame.cur ? slots[frame.cur.index % 2].current : null;
  const nextEl = frame.next ? slots[frame.next.index % 2].current : null;
  const glKind = frame.fade > 0 && isGlTransition(frame.kind) ? frame.kind : null;
  const glTransition =
    glKind && gl?.getStage() && compositor && frame.cur && frame.next && curEl?.videoWidth && nextEl?.videoWidth
      ? { kind: glKind, gl, compositor, cur: frame.cur, next: frame.next, curEl, nextEl }
      : null;
  const fallbackFx = glTransition ? null : glTransitionFallbackFx(frame.kind, frame.fade, frame.settings);

  return (
    <>
      {frame.slots.map((item, k) => {
        const isCur = item !== null && item.id === frame.cur?.id;
        const src = item ? urls[item.clip.id] : undefined;
        // Under a shader transition the slots keep playing (and sounding) but the canvas shows the picture.
        const look: { opacity: number; transform?: string; mask?: string } = glTransition ? { opacity: 0 } : transitionStyle(frame.kind, frame.fade, isCur ? 'out' : 'in', frame.settings);
        // Animated effects are a function of the item's own time (u), so Play / scrub / Preview agree.
        const u = item ? currentTime - item.start : 0;
        const list = lists[k];
        const passes = passesBySlot[k];
        const el = slots[k].current;
        const glOn = Boolean(!glTransition && gl && passes.length > 0 && el && el.videoWidth > 0 && gl.getStage());
        const mask = look.mask ? { maskImage: look.mask, WebkitMaskImage: look.mask } : {};
        const width = slots[k].current?.clientWidth || 640;
        const height = slots[k].current?.clientHeight || (width * 9) / 16;
        const base = item ? fxFrame(list, u, width) : fxFrame([], 0, width);
        const fxf = fallbackFx ? withFallbackFx(base, fallbackFx, width, height) : base;
        const fxId = `${uid}-s${k}`;
        const pic = fxPicture(fxf, fxId, { transform: look.transform, filter: item ? effectsFilter(colorAt(item, u)) : undefined }, !glOn);
        return (
          <Fragment key={k}>
          <FxDefs id={fxId} frame={fxf} />
          <video
            ref={slots[k]}
            src={src}
            data-slot={k}
            data-item={item?.id ?? ''}
            playsInline
            preload="auto"
            onLoadedMetadata={() => sync()}
            onLoadedData={() => setLoadedTick((n) => n + 1)}
            className={`absolute inset-0 size-full object-contain ${className}`}
            data-opacity={look.opacity.toFixed(3)}
            data-fx={fxf.active.join(' ')}
            data-u={String(u)}
            data-w={width}
            data-transition={frame.fade > 0 ? frame.kind : ''}
            data-fade={String(frame.fade)}
            data-mask={look.mask ?? ''}
            data-gl-on={glOn ? '1' : ''}
            style={{
              // With a shader effect the canvas shows the picture; the video keeps playing (and sounding) underneath.
              opacity: glOn ? 0 : look.opacity,
              transform: pic.transform,
              zIndex: isCur ? 1 : 2,
              filter: pic.filter,
              ...mask,
            }}
          />
          {glOn && gl && el && (
            <GlCanvas
              mod={gl}
              getSource={() => slots[k].current}
              size={{ w: el.videoWidth, h: el.videoHeight }}
              passes={passes}
              className={`pointer-events-none absolute inset-0 size-full object-contain ${className}`}
              testId="fx-gl"
              data={{ slot: String(k), u: String(u) }}
              style={{ opacity: look.opacity, transform: pic.transform, zIndex: isCur ? 1 : 2, filter: pic.filter, ...mask }}
            />
          )}
          <FxOverlay
            frame={fxf}
            testId={`fx-layer-${k}`}
            style={{ opacity: look.opacity, transform: look.transform, zIndex: isCur ? 1 : 2, ...mask }}
          />
          <FxLeak
            frame={fxf}
            testId={`fx-leak-${k}`}
            style={{ opacity: look.opacity, transform: look.transform, zIndex: isCur ? 1 : 2, ...mask }}
          />
          <FxTexture
            frame={fxf}
            testId={`fx-texture-${k}`}
            style={{ opacity: look.opacity, transform: look.transform, zIndex: isCur ? 1 : 2, ...mask }}
          />
          </Fragment>
        );
      })}
      {glTransition && (
        <GlTransitionCanvas
          gl={glTransition.gl}
          mod={glTransition.compositor}
          kind={glTransition.kind}
          progress={frame.fade}
          settings={frame.settings}
          time={currentTime}
          sides={[
            { item: glTransition.cur, el: glTransition.curEl, effects: lists[glTransition.cur.index % 2] },
            { item: glTransition.next, el: glTransition.nextEl, effects: lists[glTransition.next.index % 2] },
          ]}
          className={className}
        />
      )}
    </>
  );
}
