import { AlignCenter, AlignLeft, AlignRight, ChevronDown } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  safeColor,
  TEXT_EFFECT_RECIPES,
  type ChoiceAlign,
  type ChoiceAnimationSpeed,
  type ChoiceTextEffect,
  type ChoiceTextStyle,
  type ChoiceWeight,
} from '../../lib/choiceDesign';
import { beginGesture, endGesture } from '../../store/history';
import { Segmented, Slider } from '../inspector/controls';

export const WEIGHTS: { value: ChoiceWeight; label: string }[] = [
  { value: 400, label: 'Regular' },
  { value: 500, label: 'Medium' },
  { value: 600, label: 'Semibold' },
  { value: 700, label: 'Bold' },
];
export const SWATCHES = ['#ffffff', '#14213d', '#facc15', '#60a5fa', '#f87171', '#34d399'];
export const HIGHLIGHTS = ['#facc15', '#60a5fa', '#f87171', '#34d399', '#ffffff', '#14213d'];

/** Typing / picking a colour is one undo step from focus to blur. */
export function useFocusGesture() {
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

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] text-fg-muted">{label}</span>
      {children}
    </div>
  );
}

/** Swatches plus a free colour picker. */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const gesture = useFocusGesture();
  return (
    <Field label={label}>
      <div className="flex items-center gap-1.5" role="group" aria-label={label}>
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`${label} ${c}`}
            aria-pressed={value.toLowerCase() === c}
            onClick={() => onChange(c)}
            className={`size-6 rounded-md border ${value.toLowerCase() === c ? 'border-accent ring-2 ring-accent/40' : 'border-white/15'}`}
            style={{ background: c }}
          />
        ))}
        <label className="relative ml-auto flex h-7 items-center gap-1.5 rounded-md border border-line-strong px-1.5 text-[11px] tabular-nums text-fg-muted">
          <span className="size-4 rounded border border-white/20" style={{ background: value }} />
          {value.toUpperCase()}
          <input
            type="color"
            aria-label={`${label} custom color`}
            value={safeColor(value, '#ffffff')}
            {...gesture}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>
    </Field>
  );
}

export function TextStyleControls({ label, value, onChange }: { label: string; value: ChoiceTextStyle; onChange: (v: ChoiceTextStyle) => void }) {
  return (
    <div className="flex flex-col gap-3" data-testid={`text-style-${label.toLowerCase()}`}>
      <Slider label={`${label} size`} value={value.size} min={8} max={40} step={1} display={`${value.size}px`} onChange={(size) => onChange({ ...value, size })} />
      <div className="flex gap-2">
        <Field label={`${label} weight`}>
          <div className="relative">
            <select
              aria-label={`${label} weight`}
              value={value.weight}
              onChange={(e) => onChange({ ...value, weight: Number(e.target.value) as ChoiceWeight })}
              className="h-8 w-[118px] appearance-none rounded-md border border-line-strong bg-panel pl-2 pr-7 text-[12px] text-fg outline-none focus:border-accent"
            >
              {WEIGHTS.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-muted" />
          </div>
        </Field>
        <div className="flex-1">
          <Field label={`${label} alignment`}>
            <Segmented<ChoiceAlign>
              label={`${label} alignment`}
              options={['left', 'center', 'right']}
              value={value.align}
              onChange={(align) => onChange({ ...value, align })}
              render={(a) => {
                const I = a === 'left' ? AlignLeft : a === 'center' ? AlignCenter : AlignRight;
                return (
                  <span className="flex justify-center" title={`Align ${a}`}>
                    <I className="size-3.5" aria-label={`Align ${a}`} />
                  </span>
                );
              }}
            />
          </Field>
        </div>
      </div>
    </div>
  );
}

/** One line under each card of the Text effect list. */
export const TEXT_EFFECT_NOTES: Partial<Record<ChoiceTextEffect, string>> = {
  clean: 'Plain fill with a soft shadow',
  cinemaGold: 'Gold gradient with a warm glow',
  neonGlow: 'White core, accent glow',
  hardOutline: 'Black outline and hard shadow',
  highlightWord: 'Key words on pills',
  chromatic: 'Red and cyan edges',
  goldExtrude: 'Gold gradient over a crimson 3D edge',
  neonTube: 'Lime tube with an accent glow',
};

export const metallicCss = (fx: ChoiceTextEffect) => `linear-gradient(180deg, ${TEXT_EFFECT_RECIPES[fx]?.fill?.stops.join(', ') ?? '#ffffff, #ffffff'})`;

export type FillScope = 'word' | 'title' | 'subtitle';
export const SCOPE_LABELS: Record<FillScope, string> = { word: 'Selected word', title: 'Title', subtitle: 'Subtitle' };
/** Kicker: a short label above the choices (one undo step per edit). */
export function KickerField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const gesture = useFocusGesture();
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[12px] text-fg-muted">Kicker (optional)</span>
      <input
        value={value}
        aria-label="Kicker"
        data-testid="design-kicker"
        placeholder="e.g. Your call"
        maxLength={60}
        {...gesture}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-lg border border-line-strong bg-panel px-2.5 text-[13px] text-fg outline-none placeholder:text-fg-subtle focus:border-accent"
      />
    </label>
  );
}

export const SPEEDS: ChoiceAnimationSpeed[] = ['slow', 'normal', 'fast'];

