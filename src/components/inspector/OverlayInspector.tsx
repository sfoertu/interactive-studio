import { Captions, Clock, Image as ImageIcon, Move, Palette, Sparkles, Trash2, Type } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { getLayout } from '../../lib/sequence';
import { clamp, roundTenth } from '../../lib/time';
import { beginGesture, endGesture } from '../../store/history';
import { player } from '../../store/player';
import { ANIM_DURATION_MAX, ANIM_DURATION_MIN, TEXT_ANIM_KINDS, TEXT_ANIMS, isKnownTextAnim } from '../../lib/overlayText';
import { useProject, type Overlay, type TextAnimKind } from '../../store/project';
import { Section, Slider } from './controls';
import { TimeInput } from './TimeInput';

const KIND = {
  title: { label: 'Title', icon: Type },
  subtitle: { label: 'Subtitle', icon: Captions },
  logo: { label: 'Logo', icon: ImageIcon },
} as const;

const SWATCHES = ['#ffffff', '#fafafa', '#facc15', '#38bdf8', '#f87171', '#000000'];

const TEXT_POSITIONS = [
  { label: 'Top', x: 50, y: 14 },
  { label: 'Middle', x: 50, y: 50 },
  { label: 'Bottom', x: 50, y: 86 },
];
const LOGO_POSITIONS = [
  { label: 'Top left', x: 14, y: 12 },
  { label: 'Top right', x: 86, y: 12 },
  { label: 'Bottom left', x: 14, y: 88 },
  { label: 'Bottom right', x: 86, y: 88 },
];

/** Typing into a field (or picking a colour) is one undo step from focus to blur. */
function useFocusGesture() {
  const active = useRef(false);
  useEffect(
    () => () => {
      if (active.current) endGesture();
    },
    [],
  );
  return {
    onFocus: () => {
      if (active.current) return;
      active.current = true;
      beginGesture();
    },
    onBlur: () => {
      if (!active.current) return;
      active.current = false;
      endGesture();
    },
  };
}

const ANIM_OPTIONS: { value: TextAnimKind | null; label: string }[] = [
  { value: null, label: 'None' },
  ...TEXT_ANIM_KINDS.map((k) => ({ value: k, label: TEXT_ANIMS[k].label })),
];

/** Entrance / exit text animation (optional `overlay.animation`; drawn the same in the export). */
function AnimationSection({ overlay, set }: { overlay: Overlay; set: (patch: Partial<Omit<Overlay, 'id'>>) => void }) {
  const anim = overlay.animation;
  const inK = isKnownTextAnim(anim?.in) ? anim.in : null;
  const outK = isKnownTextAnim(anim?.out) ? anim.out : null;
  const unknown = (anim?.in !== undefined && !inK) || (anim?.out !== undefined && !outK);
  const unit = TEXT_ANIMS[inK ?? outK ?? 'maskReveal'];
  const duration = anim?.duration ?? unit.duration;
  const patch = (p: Partial<NonNullable<Overlay['animation']>>) => {
    // Read the stored value, not the rendered one, so quick successive clicks build on each other.
    const current = useProject.getState().overlays.find((o) => o.id === overlay.id)?.animation;
    const next = { ...current, ...p };
    for (const key of ['in', 'out', 'duration'] as const) if (next[key] === undefined) delete next[key];
    set({ animation: next.in || next.out ? next : undefined });
  };
  const row = (label: string, value: TextAnimKind | null, key: 'in' | 'out') => (
    <div>
      <p className="mb-1.5 text-[11px] font-medium text-fg-muted">{label}</p>
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={`${label} animation`}>
        {ANIM_OPTIONS.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.label}
              type="button"
              aria-pressed={active}
              data-testid={`overlay-anim-${key}-${opt.value ?? 'none'}`}
              title={opt.value ? TEXT_ANIMS[opt.value].note : 'No animation'}
              onClick={() => patch({ [key]: opt.value ?? undefined })}
              className={`h-8 rounded-lg border text-[12px] font-medium transition-colors ${
                active ? 'border-accent bg-accent/15 text-fg' : 'border-line text-fg-muted hover:border-line-strong hover:text-fg'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
  return (
    <Section icon={Sparkles} title="Animation">
      <div className="flex flex-col gap-3">
        {row('Entrance', inK, 'in')}
        {row('Exit', outK, 'out')}
        <Slider
          label={unit.unit === 'line' ? 'Time per line' : 'Time per word'}
          value={duration}
          min={ANIM_DURATION_MIN}
          max={ANIM_DURATION_MAX}
          step={0.05}
          display={`${duration.toFixed(2)} s`}
          disabled={!inK && !outK}
          onChange={(d) => patch({ duration: d })}
        />
      </div>
      {unknown && (
        <p className="mt-2 text-[11px] text-fg-subtle" data-testid="overlay-anim-unavailable">
          Unavailable animation: made with a newer version, shown without it.
        </p>
      )}
    </Section>
  );
}

/** Inspector for a title, subtitle or logo on the overlay track. */
export function OverlayInspector({ id }: { id: string }) {
  const overlay = useProject((s) => s.overlays.find((o) => o.id === id) ?? null);
  const update = useProject((s) => s.updateOverlay);
  const remove = useProject((s) => s.removeOverlay);
  const textGesture = useFocusGesture();
  const colorGesture = useFocusGesture();
  if (!overlay) return null;
  const { label, icon: Icon } = KIND[overlay.kind];
  const isText = overlay.kind !== 'logo';
  const set = (patch: Partial<Omit<Overlay, 'id'>>) => update(overlay.id, patch);

  const commitStart = (t: number) => {
    const limit = Math.max(getLayout().total, overlay.end);
    const start = roundTenth(clamp(t, 0, Math.min(overlay.end, limit) - 0.2));
    set({ start });
    player.pause();
    player.seek(start);
  };
  const commitEnd = (t: number) => {
    const limit = Math.max(getLayout().total, overlay.end);
    set({ end: roundTenth(clamp(t, overlay.start + 0.2, limit)) });
  };
  const positions = isText ? TEXT_POSITIONS : LOGO_POSITIONS;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto" data-testid="overlay-inspector">
      <Section>
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-violet-400/15 text-violet-200 ring-1 ring-violet-300/25">
            {overlay.kind === 'logo' && overlay.image ? (
              <img src={overlay.image} alt="" className="max-h-8 max-w-8 object-contain" />
            ) : (
              <Icon className="size-4" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold text-fg">{label}</p>
            <p className="text-[12px] text-fg-muted">Shown over the video during its time range</p>
          </div>
          <button
            type="button"
            aria-label={`Delete ${label.toLowerCase()}`}
            onClick={() => remove(overlay.id)}
            className="rounded-md p-1.5 text-fg-subtle hover:bg-white/10 hover:text-red-300"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </Section>

      <Section icon={Clock} title="Timing">
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-muted">Start</span>
            <TimeInput label="Overlay start" value={overlay.start} onCommit={commitStart} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-muted">End</span>
            <TimeInput label="Overlay end" value={overlay.end} onCommit={commitEnd} />
          </label>
        </div>
        <p className="mt-2 text-[11px] text-fg-subtle">Or drag it on the timeline; drag its edges to change start or end.</p>
      </Section>

      {isText && (
        <Section icon={Type} title="Text">
          <textarea
            value={overlay.text}
            aria-label={`${label} text`}
            rows={overlay.kind === 'title' ? 2 : 3}
            maxLength={240}
            {...textGesture}
            onChange={(e) => set({ text: e.target.value })}
            className="w-full resize-none rounded-lg border border-line-strong bg-raised px-2.5 py-2 text-[13px] text-fg outline-none focus:border-accent"
          />
          <div className="mt-4">
            <Slider
              label="Size"
              value={overlay.size}
              min={2}
              max={20}
              step={0.5}
              display={`${overlay.size.toFixed(1)} %`}
              onChange={(size) => set({ size })}
            />
          </div>
        </Section>
      )}

      {isText && <AnimationSection overlay={overlay} set={set} />}

      {isText && (
        <Section icon={Palette} title="Color">
          <div className="flex items-center gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                aria-pressed={overlay.color.toLowerCase() === c}
                onClick={() => set({ color: c })}
                className={`size-6 rounded-full ring-1 ring-white/20 ${overlay.color.toLowerCase() === c ? 'outline outline-2 outline-offset-2 outline-accent' : ''}`}
                style={{ backgroundColor: c }}
              />
            ))}
            <input
              type="color"
              aria-label="Custom color"
              value={overlay.color}
              {...colorGesture}
              onChange={(e) => set({ color: e.target.value })}
              className="ml-auto h-7 w-9 cursor-pointer rounded border border-line bg-transparent"
            />
          </div>
        </Section>
      )}

      {!isText && (
        <Section icon={ImageIcon} title="Size">
          <Slider
            label="Width"
            value={overlay.size}
            min={4}
            max={60}
            step={1}
            display={`${Math.round(overlay.size)} % of the frame`}
            onChange={(size) => set({ size })}
          />
        </Section>
      )}

      <Section icon={Move} title="Position">
        <div className={`mb-4 grid gap-1.5 ${isText ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {positions.map((p) => {
            const active = Math.abs(overlay.x - p.x) < 0.5 && Math.abs(overlay.y - p.y) < 0.5;
            return (
              <button
                key={p.label}
                type="button"
                aria-pressed={active}
                onClick={() => set({ x: p.x, y: p.y })}
                className={`h-8 rounded-lg border text-[12px] font-medium transition-colors ${
                  active ? 'border-accent bg-accent/15 text-fg' : 'border-line text-fg-muted hover:border-line-strong hover:text-fg'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-4">
          <Slider label="Horizontal" value={overlay.x} min={0} max={100} step={1} display={`${Math.round(overlay.x)} %`} onChange={(x) => set({ x })} />
          <Slider label="Vertical" value={overlay.y} min={0} max={100} step={1} display={`${Math.round(overlay.y)} %`} onChange={(y) => set({ y })} />
        </div>
        <p className="mt-2 text-[11px] text-fg-subtle">Measured from the video frame, so 16:9 and 9:16 keep the same placement.</p>
      </Section>
    </div>
  );
}
