/** The link form shared by the Editor's Link to control (and the retired Story Flow cards): target, button text, look, transition, effect. */
import { Check, ChevronDown, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  BUTTON_EFFECT_LABELS,
  BUTTON_EFFECTS,
  BUTTON_STYLE_LABELS,
  BUTTON_STYLES,
  BUTTON_SWATCHES,
  DEFAULT_BUTTON_COLOR,
  isButtonEffect,
  isButtonStyle,
  isHexColor,
  normalizeHex,
  type ButtonEffect,
  type ButtonStyle,
} from '../lib/buttonLook';
import { clamp } from '../lib/time';
import {
  CHOICE_FADE_MAX,
  CHOICE_FADE_MIN,
  choiceTransition,
  type Choice,
  type ChoiceTransition,
} from '../store/project';

/** What the edit form holds until Save. `style: null` = the scene's Choice Design draws the button. */
export interface Draft {
  label: string;
  style: ButtonStyle | null;
  color: string;
  effect: ButtonEffect;
  transition: ChoiceTransition;
  /** The scene this link leads to (never the scene itself). */
  target: string | null;
}

export const NEW_DRAFT: Draft = { target: null, label: '', style: 'solid', color: DEFAULT_BUTTON_COLOR, effect: 'none', transition: { kind: 'cut', duration: 0.5 } };

export const draftOf = (choice: Choice, sceneId: string): Draft => ({
  target: choice.targetClipId && choice.targetClipId !== sceneId ? choice.targetClipId : null,
  label: choice.label,
  style: isButtonStyle(choice.buttonStyle) ? choice.buttonStyle : null,
  color: isHexColor(choice.color) ? choice.color : DEFAULT_BUTTON_COLOR,
  effect: isButtonEffect(choice.effect) ? choice.effect : 'none',
  transition: { ...choiceTransition(choice), duration: choiceTransition(choice).duration || 0.5 },
});

/** Slim segmented control used by the form (Style, Transition). */
function Segments<T extends string>({
  label,
  options,
  value,
  render,
  onChange,
  testId,
}: {
  label: string;
  options: readonly T[];
  value: T | null;
  render: (v: T) => string;
  onChange: (v: T) => void;
  testId: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex h-8 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-black/20 p-0.5">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          data-testid={`${testId}-${o}`}
          onClick={() => onChange(o)}
          className={`min-w-0 flex-1 truncate rounded-md px-1 text-[12px] font-medium transition-colors ${
            value === o ? 'bg-accent text-white' : 'text-fg-muted hover:text-fg'
          }`}
        >
          {render(o)}
        </button>
      ))}
    </div>
  );
}

/** Colour pill (swatch + hex) with a small swatch / hex popover. */
function ColorPill({ color, onChange }: { color: string; onChange: (hex: string) => void }) {
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState(color);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => setHex(color), [color]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [open]);
  const commit = () => {
    const v = normalizeHex(hex);
    if (v) onChange(v);
    else setHex(color);
  };
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label={`Button colour ${color}`}
        aria-expanded={open}
        data-testid="button-color"
        onClick={() => setOpen((o) => !o)}
        className="flex h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-black/20 pl-1 pr-1.5 text-[11px] font-medium tabular-nums text-fg hover:border-white/20"
      >
        <span className="size-3.5 rounded-full ring-1 ring-white/20" style={{ background: color }} />
        {color.toUpperCase()}
      </button>
      {open && (
        <div
          className="absolute right-0 top-9 z-20 w-[184px] rounded-xl border border-line-strong bg-elevated p-2 shadow-xl shadow-black/50"
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        >
          <div className="grid grid-cols-4 gap-1.5">
            {BUTTON_SWATCHES.map((s) => (
              <button
                key={s}
                type="button"
                aria-label={s}
                onClick={() => {
                  onChange(s);
                  setOpen(false);
                }}
                className={`h-7 rounded-md ring-1 transition-transform hover:scale-105 ${s === color ? 'ring-2 ring-white' : 'ring-white/15'}`}
                style={{ background: s }}
              />
            ))}
          </div>
          <input
            value={hex}
            aria-label="Hex colour"
            spellCheck={false}
            onChange={(e) => setHex(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
            className="mt-2 h-7 w-full rounded-md border border-line-strong bg-panel px-2 text-[12px] tabular-nums text-fg outline-none focus:border-accent"
          />
        </div>
      )}
    </div>
  );
}

/** Crossfade length box ("0.5" + s). */
function DurationBox({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(value.toFixed(1));
  useEffect(() => setText(value.toFixed(1)), [value]);
  const commit = () => {
    const v = Number(text.replace(',', '.'));
    if (!Number.isFinite(v)) return setText(value.toFixed(1));
    const d = Math.round(clamp(v, CHOICE_FADE_MIN, CHOICE_FADE_MAX) * 10) / 10;
    onChange(d);
    setText(d.toFixed(1));
  };
  return (
    <label className="flex h-8 w-[76px] shrink-0 items-center rounded-lg border border-white/[0.08] bg-black/20 pl-2.5 pr-2 focus-within:border-accent">
      <input
        value={text}
        inputMode="decimal"
        aria-label="Fade duration in seconds"
        data-testid="button-fade-duration"
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        className="w-full min-w-0 bg-transparent text-[12px] tabular-nums text-fg outline-none"
      />
      <span className="text-[12px] text-fg-subtle">s</span>
    </label>
  );
}

export interface LinkOption {
  id: string;
  number: number;
  label: string;
}

/**
 * "Link to": the scene a link leads to, chosen from every other scene by number and name. The scene itself is
 * never offered. A small listbox (not a native select) so it matches the card and can be driven by keyboard.
 */
export function LinkTargetMenu({ value, options, onChange }: { value: string | null; options: LinkOption[]; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.id === value);
  const none = options.length === 0;
  useEffect(() => {
    if (!open) return;
    setHi(Math.max(0, options.findIndex((o) => o.id === value)));
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [open, options, value]);
  const pick = (o: LinkOption | undefined) => {
    if (o) onChange(o.id);
    setOpen(false);
  };
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={none}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Link to"
        data-testid="link-target"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (none) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) return setOpen(true);
            setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
          } else if (open && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            pick(options[hi]);
          } else if (open && e.key === 'Escape') {
            // Closes the menu only, not the whole form.
            e.stopPropagation();
            setOpen(false);
          }
        }}
        className="flex h-9 w-full items-center gap-2 rounded-lg border border-white/[0.08] bg-black/20 pl-2.5 pr-2 text-left text-[13px] outline-none transition-colors hover:border-white/20 focus-visible:border-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-white/[0.08]"
      >
        {current ? (
          <>
            <span className="min-w-5 rounded-md bg-white/[0.08] px-1.5 py-px text-center text-[11px] font-semibold tabular-nums text-fg">{current.number}</span>
            <span className="min-w-0 flex-1 truncate text-fg">{current.label.replace(/^\d+ · /, '')}</span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-fg-subtle">{none ? 'No other scenes yet' : 'Choose a scene…'}</span>
        )}
        <ChevronDown className={`size-3.5 shrink-0 text-fg-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {none && <p className="mt-1.5 text-[11px] text-fg-subtle">Add another video to link</p>}
      {open && (
        <ul
          role="listbox"
          aria-label="Scenes"
          data-testid="link-target-menu"
          className="absolute inset-x-0 top-10 z-30 max-h-56 overflow-y-auto rounded-xl border border-line-strong bg-elevated p-1 shadow-xl shadow-black/60"
        >
          {options.map((o, i) => (
            <li
              key={o.id}
              role="option"
              aria-selected={o.id === value}
              data-testid="link-target-option"
              onPointerEnter={() => setHi(i)}
              onClick={() => pick(o)}
              className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-[12px] ${i === hi ? 'bg-white/[0.06] text-fg' : 'text-fg-muted'}`}
            >
              <span className="min-w-5 rounded-md bg-white/[0.08] px-1.5 py-px text-center text-[11px] font-semibold tabular-nums text-fg">{o.number}</span>
              <span className="min-w-0 flex-1 truncate">{o.label.replace(/^\d+ · /, '')}</span>
              {o.id === value && <Check className="size-3.5 shrink-0 text-accent" strokeWidth={2} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const fieldLabel = 'text-[11px] font-medium text-fg-muted';

/** The soft inner card that edits one button; nothing is written until Save. */
export function ButtonForm({
  initial,
  isNew,
  options,
  showTarget = true,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: Draft;
  isNew: boolean;
  options: LinkOption[];
  /** Off where the target is chosen next to the form (the Editor's Link to dropdown). */
  showTarget?: boolean;
  onSave: (d: Draft) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [d, setD] = useState(initial);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  return (
    <div
      data-testid="button-form"
      className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      {showTarget && (
        <>
          <p className={`${fieldLabel} mb-1.5`}>Link to</p>
          <LinkTargetMenu value={d.target} options={options} onChange={(target) => set({ target })} />
        </>
      )}

      <div className={`mb-1.5 flex items-center justify-between ${showTarget ? 'mt-3' : ''}`}>
        <span className={fieldLabel}>Button Text</span>
        {onDelete && (
          <button
            type="button"
            aria-label={`Delete button ${initial.label}`}
            data-testid="button-delete"
            onClick={onDelete}
            className="-mr-1 rounded-md p-1 text-fg-subtle transition-colors hover:bg-white/[0.06] hover:text-red-300"
          >
            <Trash2 className="size-3.5" strokeWidth={1.75} />
          </button>
        )}
      </div>
      <input
        value={d.label}
        autoFocus
        maxLength={60}
        placeholder="Go to cockpit…"
        aria-label="Button text"
        data-testid="button-text"
        onChange={(e) => set({ label: e.target.value })}
        onKeyDown={(e) => e.key === 'Enter' && d.target && onSave(d)}
        className="h-9 w-full rounded-lg border border-white/[0.08] bg-black/20 px-2.5 text-[13px] text-fg outline-none placeholder:text-fg-subtle focus:border-accent focus:ring-2 focus:ring-accent/25"
      />

      <p className={`${fieldLabel} mb-1.5 mt-3`}>Style</p>
      <div className="flex items-center gap-2">
        <Segments
          label="Button style"
          options={BUTTON_STYLES}
          value={d.style}
          render={(s) => BUTTON_STYLE_LABELS[s]}
          // Clicking the chosen style again hands the button back to the scene's Choice Design.
          onChange={(s) => set({ style: d.style === s && !isNew ? null : s })}
          testId="button-style"
        />
        <ColorPill color={d.color} onChange={(color) => set({ color, style: d.style ?? 'solid' })} />
      </div>
      {d.style === null && <p className="mt-1.5 text-[11px] text-fg-subtle">Uses the scene’s button design</p>}

      <p className={`${fieldLabel} mb-1.5 mt-3`}>Transition &amp; Effect</p>
      <div className="flex items-center gap-2">
        <Segments
          label="Transition"
          options={['cut', 'crossfade'] as const}
          value={d.transition.kind}
          render={(k) => (k === 'cut' ? 'Cut' : 'Fade')}
          onChange={(kind) => set({ transition: { ...d.transition, kind } })}
          testId="button-transition"
        />
        {d.transition.kind === 'crossfade' && (
          <DurationBox value={d.transition.duration} onChange={(duration) => set({ transition: { ...d.transition, duration } })} />
        )}
      </div>
      <div className="relative mt-2">
        <select
          value={d.effect}
          aria-label="Button effect"
          data-testid="button-effect"
          onChange={(e) => set({ effect: e.target.value as ButtonEffect })}
          className="h-8 w-full appearance-none rounded-lg border border-white/[0.08] bg-black/20 pl-2.5 pr-8 text-[12px] text-fg outline-none focus:border-accent"
        >
          {BUTTON_EFFECTS.map((fx) => (
            <option key={fx} value={fx}>
              {fx === 'none' ? 'No effect' : BUTTON_EFFECT_LABELS[fx]}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-muted" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          data-testid="button-cancel"
          onClick={onCancel}
          className="h-9 rounded-lg bg-white/[0.06] text-[13px] font-medium text-fg-muted transition-colors hover:bg-white/[0.1] hover:text-fg"
        >
          Cancel
        </button>
        <button
          type="button"
          data-testid="button-save"
          // A link needs a scene to lead to.
          disabled={!d.target}
          title={d.target ? undefined : 'Choose a scene in Link to first'}
          onClick={() => d.target && onSave(d)}
          className="h-9 rounded-lg bg-accent text-[13px] font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-white/[0.06] disabled:text-fg-subtle"
        >
          Save Button
        </button>
      </div>
    </div>
  );
}

