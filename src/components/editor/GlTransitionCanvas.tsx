import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fxFrame, glPasses, glScale } from '../../lib/fx';
import type { TimelineItem, TransitionSettings } from '../../lib/sequence';
import type { GlTransitionKind } from '../../lib/transitionsGl';
import type { ClipEffect } from '../../store/project';

type CompositorModule = typeof import('../../lib/render/compositor');
type Compositor = InstanceType<CompositorModule['Compositor']>;
type StageModule = typeof import('../../lib/gl/stage');

let compositorModule: CompositorModule | null = null;
let compositorLoading: Promise<CompositorModule> | null = null;
/** The frame compositor (shared with the export) is loaded the first time a shader transition is shown. */
export function loadCompositor(): Promise<CompositorModule> {
  compositorLoading ??= import('../../lib/render/compositor').then((m) => (compositorModule = m));
  return compositorLoading;
}
export function useCompositor(need: boolean): CompositorModule | null {
  const [mod, setMod] = useState<CompositorModule | null>(compositorModule);
  useEffect(() => {
    if (!need || mod) return;
    let alive = true;
    void loadCompositor().then((m) => alive && setMod(m));
    return () => {
      alive = false;
    };
  }, [need, mod]);
  return mod;
}

export interface TransitionSide {
  item: TimelineItem;
  el: HTMLVideoElement;
  effects: readonly ClipEffect[];
}

/**
 * A shader transition (K-5) in the monitor: both sides painted by the export's Compositor (picture, colour,
 * animated and shader effects) and combined by the same two-texture GLSL pass, then shown over the two slots.
 * Redraws on every render (the playhead moves every frame while playing) and when either video gets a new frame.
 */
export function GlTransitionCanvas({
  gl,
  mod,
  kind,
  progress,
  settings,
  time,
  sides,
  className,
}: {
  gl: StageModule;
  mod: CompositorModule;
  kind: GlTransitionKind;
  progress: number;
  settings: TransitionSettings;
  time: number;
  sides: readonly [TransitionSide, TransitionSide];
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const comp = useRef<Compositor | null>(null);
  const box = sides[0].el;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const cssW = box.clientWidth || 640;
  const cssH = box.clientHeight || 360;
  // Device pixels, long side capped at GL_MAX_SIDE (a 9:16 phone at DPR 3 renders 720 × 1280, not 1170 × 2080).
  const k = glScale(cssW * dpr, cssH * dpr);
  const W = Math.max(2, Math.round(cssW * dpr * k));
  const H = Math.max(2, Math.round((W * cssH) / cssW));

  const draw = () => {
    const out = ref.current;
    if (!out) return;
    if (sides.some((s) => s.el.readyState < 2 || !s.el.videoWidth)) return;
    if (!comp.current || comp.current.W !== W || comp.current.H !== H) {
      comp.current = new mod.Compositor(W, H, gl);
      void comp.current.prepare([]);
    }
    const c = comp.current;
    const paint = sides.map((s) => {
      const u = time - s.item.start;
      return { item: s.item, el: s.el, fx: fxFrame(s.effects, u, W), passes: glPasses(s.effects, u), u };
    });
    c.clear();
    if (!c.drawGlTransition(kind, progress, settings, [paint[0], paint[1]])) return;
    const g = out.getContext('2d');
    g?.drawImage(c.out.c, 0, 0);
  };
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useLayoutEffect(draw);

  useEffect(() => {
    const redraw = () => drawRef.current();
    const els = sides.map((s) => s.el);
    for (const el of els) {
      el.addEventListener('seeked', redraw);
      el.addEventListener('loadeddata', redraw);
    }
    return () => {
      for (const el of els) {
        el.removeEventListener('seeked', redraw);
        el.removeEventListener('loadeddata', redraw);
      }
    };
  }, [sides[0].el, sides[1].el]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <canvas
      ref={ref}
      width={W}
      height={H}
      data-testid="gl-transition"
      data-kind={kind}
      data-fade={String(progress)}
      className={`pointer-events-none absolute inset-0 size-full ${className ?? ''}`}
      style={{ zIndex: 3 }}
    />
  );
}
