import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { glScale, type GlPass } from '../../lib/fx';

type StageModule = typeof import('../../lib/gl/stage');

let loaded: StageModule | null = null;
let loading: Promise<StageModule> | null = null;

/** Loads the WebGL stage (shaders + renderer) the first time a shader effect is needed. */
export function loadGl(): Promise<StageModule> {
  loading ??= import('../../lib/gl/stage').then((m) => (loaded = m));
  return loading;
}

/** The WebGL module once `need` has been true at least once (null until it has loaded). */
export function useGl(need: boolean): StageModule | null {
  const [mod, setMod] = useState<StageModule | null>(loaded);
  useEffect(() => {
    if (!need || mod) return;
    let alive = true;
    void loadGl().then((m) => alive && setMod(m));
    return () => {
      alive = false;
    };
  }, [need, mod]);
  return mod;
}

/**
 * A 2D canvas showing `getSource()` through shader `passes`. Redraws on every render (the playhead moves
 * every frame while playing) and when the source reports a new picture (`seeked`, `loadeddata`).
 */
export function GlCanvas({
  mod,
  getSource,
  size,
  passes,
  className,
  style,
  testId,
  data,
}: {
  mod: StageModule;
  getSource: () => (TexImageSource & EventTarget) | null;
  /** Intrinsic size of the source. */
  size: { w: number; h: number };
  passes: readonly GlPass[];
  className?: string;
  style?: CSSProperties;
  testId?: string;
  data?: Record<string, string>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const passesRef = useRef(passes);
  passesRef.current = passes;
  // Long side capped at GL_MAX_SIDE, as the exporter does (smaller sources render at their own size).
  const scale = glScale(size.w, size.h);
  const w = Math.max(1, Math.round(size.w * scale));
  const h = Math.max(1, Math.round(size.h * scale));

  const draw = () => {
    const out = ref.current;
    const src = getSource();
    const stage = mod.getStage();
    if (!out || !src || !stage) return;
    if (src instanceof HTMLVideoElement && src.readyState < 2) return;
    stage.render(src, passesRef.current, out);
  };

  useLayoutEffect(draw);

  useEffect(() => {
    const src = getSource();
    if (!src) return;
    const redraw = () => draw();
    src.addEventListener('seeked', redraw);
    src.addEventListener('loadeddata', redraw);
    src.addEventListener('load', redraw);
    return () => {
      src.removeEventListener('seeked', redraw);
      src.removeEventListener('loadeddata', redraw);
      src.removeEventListener('load', redraw);
    };
  });

  return (
    <canvas
      ref={ref}
      width={w}
      height={h}
      className={className}
      style={style}
      data-testid={testId}
      data-gl={passes.map((p) => p.kind).join(' ')}
      data-gl-available={mod.getStage() ? '1' : '0'}
      {...Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]))}
    />
  );
}
