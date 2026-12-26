import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Link2, Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import { fxFrame, glPasses } from '../../lib/fx';
import { cssId, FxDefs, FxOverlay, fxPicture, FxTexture } from '../editor/FxLayers';
import { usesTextures, useTexturePack } from '../../lib/texturePack';
import { GlCanvas, useGl } from '../editor/GlCanvas';
import { ratioOf, useFitBox } from '../../lib/hooks';
import { clamp } from '../../lib/time';
import { useMedia } from '../../store/media';
import { effectsFilter } from '../../lib/sequence';
import { colorAt } from '../../lib/colorKeys';
import {
  choiceTransition,
  CUT,
  NEUTRAL_EFFECTS,
  playableChoices,
  sceneDesign,
  useProject,
  type Choice,
  type ChoiceTransition,
  type ClipEffect,
  type Clip,
} from '../../store/project';
import { glass } from './glass';
import { LinearPreview } from './LinearPreview';
import { ChoiceButtons } from '../ChoiceButtons';
import { useUiSound } from '../../lib/uiSound';

/**
 * How a scene plays: the timeline item being played, else the clip's first placement, else the whole clip
 * with default settings. Speed, colour, volume, mute and fades come from that item.
 */
function rangeOf(clip: Clip, index: number | null) {
  const { sequence } = useProject.getState();
  const at = index !== null ? sequence[index] : undefined;
  const item = at && at.clipId === clip.id ? at : sequence.find((i) => i.clipId === clip.id);
  if (!item) {
    const fx: ClipEffect[] = [];
    return { inPoint: 0, outPoint: clip.duration, speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0, effects: NEUTRAL_EFFECTS, fx };
  }
  const { inPoint, outPoint, speed, volume, muted, fadeIn, fadeOut, effects, colorKeys } = item;
  return { inPoint, outPoint, speed: speed || 1, volume, muted, fadeIn, fadeOut, effects, colorKeys, fx: item.fx ?? [] };
}

/** A choice crossfade never lasts longer than the scene it fades into. */
const fadeLength = (r: ReturnType<typeof rangeOf>, duration: number) =>
  Math.max(0.01, Math.min(duration, (r.outPoint - r.inPoint) / r.speed));

/** Item volume × its Fade In / Fade Out at source time `time`. */
function sceneGain(r: ReturnType<typeof rangeOf>, time: number) {
  if (r.muted) return 0;
  const u = (time - r.inPoint) / r.speed;
  const len = (r.outPoint - r.inPoint) / r.speed;
  let g = r.volume;
  if (r.fadeIn > 0) g *= clamp(u / r.fadeIn, 0, 1);
  if (r.fadeOut > 0) g *= clamp((len - u) / r.fadeOut, 0, 1);
  return clamp(g, 0, 1);
}

type Phase = 'loading' | 'playing' | 'choosing' | 'ended' | 'offline';

/**
 * Preview entry point. A project without choices is a plain edit: it plays the timeline exactly
 * like the editor (crossfades included). With branching, scenes play one by one with choice buttons.
 */
export function PreviewOverlay() {
  const branching = useProject((s) => s.clips.some((c) => playableChoices(c, s.clips).length > 0));
  return branching ? <BranchingPreview /> : <LinearPreview />;
}

type Slot = { clipId: string; index: number | null };
type Fade = { from: 0 | 1; to: 0 | 1; duration: number };

function BranchingPreview() {
  const clips = useProject((s) => s.clips);
  const projectDesign = useProject((s) => s.choiceDesign);
  const startClipId = useProject((s) => s.startClipId);
  const sequence = useProject((s) => s.sequence);
  const title = useProject((s) => s.title);
  const aspect = useProject((s) => s.aspectRatio);
  const urls = useMedia((s) => s.urls);
  const close = useCallback(() => useMedia.getState().setPreviewOpen(false), []);

  // Optional Start scene; otherwise the edit plays from the first timeline clip.
  const explicitStart = clips.some((c) => c.id === startClipId) ? startClipId : null;
  const startId = explicitStart ?? sequence[0]?.clipId ?? null;
  const indexOfClip = useCallback((clipId: string) => {
    const i = useProject.getState().sequence.findIndex((item) => item.clipId === clipId);
    return i >= 0 ? i : null;
  }, []);
  const startIndex = explicitStart ? indexOfClip(explicitStart) : sequence.length ? 0 : null;

  /**
   * Two <video> slots alternate between scenes, so the previous scene's last frame can stay on screen
   * while the chosen clip loads (cut) or fades in over it (crossfade).
   */
  const [slots, setSlots] = useState<[Slot | null, Slot | null]>(() => [startId ? { clipId: startId, index: startIndex } : null, null]);
  const [active, setActive] = useState<0 | 1>(0);
  /** Slot still showing the previous scene's last frame (until the next scene is up / faded in). */
  const [held, setHeld] = useState<0 | 1 | null>(null);
  const [fade, setFade] = useState<Fade | null>(null);
  const [run, setRun] = useState(0);
  const uiSound = useUiSound((s) => s.enabled);
  const toggleUiSound = useUiSound((s) => s.toggle);
  const [phase, setPhase] = useState<Phase>('loading');
  const [paused, setPaused] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [chrome, setChrome] = useState(true);
  /** currentTime of each slot, read every frame — effects and the crossfade are functions of the clip's time. */
  const [clock, setClock] = useState<[number, number]>([0, 0]);

  const frameRef = useRef<HTMLDivElement>(null);
  const video0 = useRef<HTMLVideoElement>(null);
  const video1 = useRef<HTMLVideoElement>(null);
  const videos = [video0, video1];
  const progressRef = useRef<HTMLDivElement>(null);
  const box = useFitBox(frameRef, ratioOf(aspect));

  const slot = slots[active];
  const scene = slot ? (clips.find((c) => c.id === slot.clipId) ?? null) : null;
  const url = scene ? urls[scene.id] : undefined;
  const choices = scene ? playableChoices(scene, clips) : [];
  const live = useRef({ active, slots, scene, fade, phase });
  live.current = { active, slots, scene, fade, phase };
  const activeEl = () => videos[live.current.active].current;

  // Load and start the current scene at its In point (in the active slot).
  useEffect(() => {
    const el = videos[active].current;
    const current = live.current.scene;
    if (!el) return;
    if (!current || !url) {
      el.pause();
      setPhase('offline');
      return;
    }
    setPhase('loading');
    setPaused(false);
    setNeedsTap(false);
    if (progressRef.current) progressRef.current.style.transform = 'scaleX(0)';

    const start = () => {
      const r = rangeOf(current, live.current.slots[live.current.active]?.index ?? null);
      el.currentTime = r.inPoint;
      el.playbackRate = r.speed;
      el.volume = live.current.fade ? 0 : sceneGain(r, r.inPoint);
      el.play()
        .then(() => setPhase('playing'))
        .catch(() => {
          setNeedsTap(true);
          setPhase('playing');
          setPaused(true);
        });
    };
    if (el.getAttribute('src') !== url) {
      el.src = url;
      el.addEventListener('loadedmetadata', start, { once: true });
      return () => el.removeEventListener('loadedmetadata', start);
    }
    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, url, active]);

  /** Moves to a scene in the other slot; the current picture stays until the new one is up (or faded in). */
  const goTo = useCallback((id: string, index: number | null, transition: ChoiceTransition = CUT) => {
    const from = live.current.active;
    const to = (1 - from) as 0 | 1;
    setSlots((s) => {
      const next: [Slot | null, Slot | null] = [s[0], s[1]];
      next[to] = { clipId: id, index };
      return next;
    });
    setActive(to);
    setHeld(live.current.scene ? from : null);
    setFade(transition.kind === 'crossfade' && live.current.scene ? { from, to, duration: transition.duration } : null);
    setRun((r) => r + 1);
  }, []);

  /** At a scene's Out point: offer its choices, else continue along the timeline, else end. */
  const finishScene = useCallback(() => {
    const current = live.current.scene;
    if (!current) return;
    const state = useProject.getState();
    if (playableChoices(current, state.clips).length) {
      setPhase('choosing');
      return;
    }
    const at = live.current.slots[live.current.active]?.index ?? indexOfClip(current.id);
    const next = at !== null ? state.sequence[at + 1] : undefined;
    if (next && state.clips.some((c) => c.id === next.clipId)) goTo(next.clipId, at! + 1);
    else setPhase('ended');
  }, [goTo, indexOfClip]);

  // Frame clock: both slots' times (drives effects and the crossfade), and the end of a crossfade.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t0 = video0.current?.currentTime ?? 0;
      const t1 = video1.current?.currentTime ?? 0;
      setClock((c) => (c[0] === t0 && c[1] === t1 ? c : [t0, t1]));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  /** Crossfade progress 0–1 from the incoming clip's own time (0 while it loads). */
  const fadeProgress = (() => {
    if (!fade) return 1;
    const s = slots[fade.to];
    const c = s && clips.find((x) => x.id === s.clipId);
    if (!c || phase === 'loading') return 0;
    const r = rangeOf(c, s.index);
    return clamp((clock[fade.to] - r.inPoint) / r.speed / fadeLength(r, fade.duration), 0, 1);
  })();

  // Release the held frame once the new scene is playing (cut) or fully faded in (crossfade).
  useEffect(() => {
    if (held === null || phase === 'loading') return;
    if (!fade || fadeProgress >= 1) {
      setHeld(null);
      setFade(null);
    }
  }, [held, phase, fade, fadeProgress]);

  // Track progress and stop exactly at the Out point.
  useEffect(() => {
    if (phase !== 'playing' || paused) return;
    let raf = 0;
    const tick = () => {
      const el = activeEl();
      const current = live.current.scene;
      if (!el || !current) return;
      const range = rangeOf(current, live.current.slots[live.current.active]?.index ?? null);
      const len = Math.max(0.001, range.outPoint - range.inPoint);
      const p = clamp((el.currentTime - range.inPoint) / len, 0, 1);
      // Inside a crossfade the incoming sound rises with the picture.
      const f = live.current.fade;
      let mix = 1;
      if (f) mix = clamp((el.currentTime - range.inPoint) / range.speed / fadeLength(range, f.duration), 0, 1);
      el.volume = sceneGain(range, el.currentTime) * mix;
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${p})`;
      if (el.currentTime >= range.outPoint - 0.03 || el.ended) {
        el.pause();
        finishScene();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, paused, finishScene, active]);

  const choose = useCallback(
    (choice: Choice) => {
      if (choice.targetClipId) goTo(choice.targetClipId, indexOfClip(choice.targetClipId), choiceTransition(choice));
    },
    [goTo, indexOfClip],
  );

  const restart = useCallback(() => {
    if (startId) goTo(startId, startIndex);
  }, [goTo, startId, startIndex]);

  const togglePause = useCallback(() => {
    const el = activeEl();
    if (!el || phase !== 'playing') return;
    if (el.paused) {
      void el.play().then(() => {
        setPaused(false);
        setNeedsTap(false);
      });
    } else {
      el.pause();
      setPaused(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Keyboard: Esc closes, Space pauses, 1–4 pick a choice, R restarts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === ' ') {
        e.preventDefault();
        togglePause();
      } else if (phase === 'choosing' && /^[1-9]$/.test(e.key)) {
        const choice = choices[Number(e.key) - 1];
        if (choice) choose(choice);
      } else if ((e.key === 'r' || e.key === 'R') && phase === 'ended') restart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, togglePause, phase, choices, choose, restart]);

  // Auto-hide the top bar while watching.
  useEffect(() => {
    let timer = window.setTimeout(() => setChrome(false), 2500);
    const onMove = () => {
      setChrome(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setChrome(false), 2500);
    };
    window.addEventListener('mousemove', onMove);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.clearTimeout(timer);
    };
  }, []);

  const showChrome = chrome || phase !== 'playing' || paused;

  // Picture of each slot: opacity (held frame / crossfade), and the scene's own animated effects at its clip time.
  const uid = cssId(useId());
  const pictures = ([0, 1] as const).map((k) => {
    const s = slots[k];
    const c = s ? (clips.find((x) => x.id === s.clipId) ?? null) : null;
    const r = c && s ? rangeOf(c, s.index) : null;
    const u = r ? (clock[k] - r.inPoint) / r.speed : 0;
    let opacity = 0;
    if (k === active) opacity = phase === 'loading' || phase === 'offline' ? 0 : fade && fade.to === k ? fadeProgress : 1;
    else if (held === k) opacity = 1;
    const list = r && opacity > 0 ? r.fx : [];
    const width = videos[k].current?.clientWidth || 640;
    return { k, c, r, u, opacity, fx: fxFrame(list, u, width), passes: glPasses(list, u) };
  });
  const gl = useGl(pictures.some((p) => p.passes.length > 0));
  useTexturePack(pictures.some((p) => usesTextures(p.r?.fx)));

  return (
    <motion.div
      className="fixed inset-0 z-50 bg-black"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      role="dialog"
      aria-modal="true"
      aria-label="Story preview"
      style={{ cursor: showChrome ? 'default' : 'none' }}
    >
      <div ref={frameRef} className="absolute inset-0 flex items-center justify-center">
        <div className="relative isolate overflow-hidden bg-black" style={{ width: box.width, height: box.height }}>
          {pictures.map(({ k, c, r, u, opacity, fx, passes }) => {
            const el = videos[k].current;
            const glOn = Boolean(gl && passes.length > 0 && el && el.videoWidth > 0 && gl.getStage());
            const pic = fxPicture(fx, `${uid}-b${k}`, { filter: r ? effectsFilter(colorAt(r, u)) : undefined });
            const z = k === active ? 2 : 1;
            return (
              <Fragment key={k}>
                <FxDefs id={`${uid}-b${k}`} frame={fx} />
                <video
                  ref={videos[k]}
                  playsInline
                  preload="auto"
                  data-testid="branch-video"
                  data-slot={k}
                  data-clip={c?.name ?? ''}
                  data-opacity={opacity.toFixed(3)}
                  data-u={String(u)}
                  data-fx={fx.active.join(' ')}
                  data-gl-on={glOn ? '1' : ''}
                  data-fade={fade && fade.to === k ? String(fade.duration) : ''}
                  className="absolute inset-0 size-full object-contain"
                  style={{ opacity: glOn ? 0 : opacity, zIndex: z, transform: pic.transform, filter: pic.filter }}
                  onClick={togglePause}
                />
                {glOn && gl && el && (
                  <GlCanvas
                    mod={gl}
                    getSource={() => videos[k].current}
                    size={{ w: el.videoWidth, h: el.videoHeight }}
                    passes={passes}
                    className="pointer-events-none absolute inset-0 size-full object-contain"
                    testId="fx-gl"
                    data={{ slot: String(k), u: String(u) }}
                    style={{ opacity, zIndex: z, transform: pic.transform, filter: pic.filter }}
                  />
                )}
                <FxOverlay frame={fx} style={{ opacity, zIndex: z }} />
                <FxTexture frame={fx} style={{ opacity, zIndex: z }} />
              </Fragment>
            );
          })}
          {/* Choices: the same component as the Choice Design panel, inside the video frame */}
          {phase === 'choosing' && scene && (
            <ChoiceButtons
              playKey={`choices-${run}`}
              choices={choices}
              clips={clips}
              design={sceneDesign(scene, projectDesign)}
              width={box.width}
              height={box.height}
              onChoose={choose}
              onTimeout={() => choices[0] && choose(choices[0])}
              sounds={uiSound}
            />
          )}
          <div className="absolute inset-x-0 bottom-0 z-[3] h-[3px] bg-white/10">
            <div ref={progressRef} className="h-full origin-left bg-white/70" style={{ transform: 'scaleX(0)' }} />
          </div>
        </div>
      </div>

      {/* Top bar */}
      <motion.div
        className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-6 pb-10 pt-5"
        animate={{ opacity: showChrome ? 1 : 0 }}
        transition={{ duration: 0.25 }}
      >
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold text-white">{title}</p>
          {scene && <p className="truncate text-[12px] text-white/60">{scene.name}</p>}
        </div>
        <div className="flex items-center gap-2">
          {/* Interface sounds of the choices (tick / confirm), remembered on this device. */}
          <button
            type="button"
            onClick={toggleUiSound}
            aria-pressed={uiSound}
            aria-label={uiSound ? 'Turn choice sounds off' : 'Turn choice sounds on'}
            title={uiSound ? 'Choice sounds on' : 'Choice sounds off'}
            className={`flex size-9 items-center justify-center rounded-xl ${glass}`}
          >
            {uiSound ? <Volume2 className="size-4" /> : <VolumeX className="size-4 text-white/60" />}
          </button>
        <button type="button" onClick={close} className={`flex h-9 items-center gap-2 rounded-xl px-3 text-[13px] font-medium ${glass}`}>
          <X className="size-4" />
          Close
          <kbd className="rounded border border-white/20 px-1 text-[10px] text-white/60">Esc</kbd>
        </button>
        </div>
      </motion.div>

      {/* Paused / tap to play */}
      <AnimatePresence>
        {phase === 'playing' && paused && (
          <motion.button
            type="button"
            key="paused"
            onClick={togglePause}
            className={`absolute left-1/2 top-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full ${glass}`}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            aria-label={needsTap ? 'Start playback' : 'Resume'}
          >
            {needsTap ? <Play className="size-6 translate-x-0.5 fill-current" /> : <Pause className="size-6 fill-current" />}
          </motion.button>
        )}
      </AnimatePresence>

      {/* Terminal scene / offline media */}
      <AnimatePresence>
        {(phase === 'ended' || phase === 'offline') && (
          <motion.div
            key={`end-${run}`}
            className="absolute inset-0 flex items-center justify-center bg-black/50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="flex w-[360px] flex-col items-center gap-2 rounded-3xl border border-white/15 bg-white/[0.07] px-8 py-7 text-center backdrop-blur-2xl"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
            >
              {phase === 'ended' ? (
                <>
                  <p className="text-[18px] font-semibold text-white">The End</p>
                  <p className="text-[13px] text-white/60">You reached the end of the story.</p>
                </>
              ) : (
                <>
                  <Link2 className="size-6 text-amber-300" />
                  <p className="text-[16px] font-semibold text-white">Media offline</p>
                  <p className="text-[13px] text-white/60">
                    {scene ? `“${scene.name}” needs to be located in the Media panel.` : 'This scene no longer exists.'}
                  </p>
                </>
              )}
              <div className="mt-4 flex w-full gap-2">
                <button
                  type="button"
                  onClick={restart}
                  className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-[13px] font-medium ${glass}`}
                >
                  <RotateCcw className="size-4" />
                  Restart
                </button>
                <button
                  type="button"
                  onClick={close}
                  className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-[13px] font-medium ${glass}`}
                >
                  <ArrowLeft className="size-4" />
                  Back to Editor
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
