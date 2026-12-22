import { ChevronDown, RemoveFormatting } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { METALLIC_EFFECTS, PRESET_DESIGNS, safeColor, TEXT_EFFECT_LABELS, type ChoiceDesign } from '../../lib/choiceDesign';
import { Segmented } from '../inspector/controls';
import { HIGHLIGHTS, metallicCss, SCOPE_LABELS, SWATCHES, useFocusGesture, type FillScope } from './shared';

/**
 * Color / Fill menu of the title toolbar: one place for the selected words' colour, the title colour and the
 * subtitle colour, Reset, and the metallic fills (Title scope: they are title text effects, so a word keeps its own
 * colour and nothing new is stored). Opens on the toolbar; Esc or a click outside closes it.
 */
export function ColorFillMenu({
  design,
  onDesign,
  canColorWord,
  onWordColor,
  onClearWord,
  keep,
}: {
  design: ChoiceDesign;
  onDesign: (patch: Partial<ChoiceDesign>) => void;
  canColorWord: boolean;
  onWordColor: (hex: string) => void;
  onClearWord: () => void;
  keep: (e: React.MouseEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<FillScope>('title');
  const ref = useRef<HTMLDivElement>(null);
  const gesture = useFocusGesture();
  const metallic = METALLIC_EFFECTS.includes(design.textEffect) ? design.textEffect : null;
  const preset = PRESET_DESIGNS[design.preset];

  useEffect(() => {
    if (!open) return;
    const el = ref.current;
    const onDown = (e: PointerEvent) => {
      if (!el?.contains(e.target as Node)) setOpen(false);
    };
    // The panel's own Esc handler hands Esc to an open menu first (see ChoiceDesignPanel).
    const onClose = () => setOpen(false);
    window.addEventListener('pointerdown', onDown, true);
    el?.addEventListener('close-menu', onClose);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      el?.removeEventListener('close-menu', onClose);
    };
  }, [open]);

  const current = scope === 'subtitle' ? design.subtitle.color : design.title.color;
  const setSolid = (hex: string) => {
    if (scope === 'word') onWordColor(hex);
    // A solid title colour replaces a metallic fill (one undo step: one design update).
    else if (scope === 'title') onDesign({ title: { ...design.title, color: hex }, ...(metallic ? { textEffect: 'clean' as const } : {}) });
    else onDesign({ subtitle: { ...design.subtitle, color: hex } });
  };
  const reset = () => {
    if (scope === 'word') onClearWord();
    else if (scope === 'title') onDesign({ title: { ...design.title, color: preset.title.color }, ...(metallic ? { textEffect: 'clean' as const } : {}) });
    else onDesign({ subtitle: { ...design.subtitle, color: preset.subtitle.color } });
  };
  const swatches = scope === 'word' ? HIGHLIGHTS : SWATCHES;
  const solidOff = scope === 'word' && !canColorWord;

  return (
    <div ref={ref} className="relative" data-color-fill={open ? 'open' : undefined}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid="color-fill-trigger"
        onMouseDown={keep}
        onClick={() => {
          if (!open) setScope(canColorWord ? 'word' : 'title');
          setOpen((o) => !o);
        }}
        className={`flex h-7 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium ${open ? 'border-accent bg-accent/20 text-fg' : 'border-line-strong text-fg-muted hover:text-fg'}`}
      >
        <span
          className="size-3.5 rounded-[4px] border border-white/20"
          style={{ background: metallic ? metallicCss(metallic) : design.title.color }}
          aria-hidden
        />
        Color / Fill
        <ChevronDown className="size-3.5" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Color and fill"
          data-testid="color-fill-menu"
          className="absolute right-0 top-full z-20 mt-1 flex w-[320px] flex-col gap-3 rounded-xl border border-line bg-elevated p-3 shadow-2xl shadow-black/60"
        >
          <div onMouseDown={keep}>
            <Segmented<FillScope>
              label="Color scope"
              options={['word', 'title', 'subtitle']}
              value={scope}
              onChange={setScope}
              render={(v) => <span className="text-[11px]">{SCOPE_LABELS[v]}</span>}
              testIdPrefix="fill-scope"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] text-fg-muted">Solid color</span>
            <div className="flex items-center gap-1.5" role="group" aria-label={`${SCOPE_LABELS[scope]} color`}>
              {swatches.map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={solidOff}
                  aria-label={`${SCOPE_LABELS[scope]} color ${c}`}
                  aria-pressed={scope !== 'word' && !(scope === 'title' && metallic) && current.toLowerCase() === c}
                  onMouseDown={keep}
                  onClick={() => setSolid(c)}
                  className={`size-6 rounded-md border disabled:opacity-40 ${
                    scope !== 'word' && !(scope === 'title' && metallic) && current.toLowerCase() === c ? 'border-accent ring-2 ring-accent/40' : 'border-white/15'
                  }`}
                  style={{ background: c }}
                />
              ))}
              <label className={`relative ml-auto flex h-7 items-center gap-1.5 rounded-md border border-line-strong px-1.5 text-[11px] tabular-nums text-fg-muted ${solidOff ? 'opacity-40' : ''}`}>
                <span className="size-4 rounded border border-white/20" style={{ background: scope === 'word' ? '#ffffff' : current }} />
                {scope === 'word' ? 'Custom' : current.toUpperCase()}
                <input
                  type="color"
                  disabled={solidOff}
                  aria-label={`${SCOPE_LABELS[scope]} custom color`}
                  value={safeColor(scope === 'word' ? '#ffffff' : current, '#ffffff')}
                  {...gesture}
                  onChange={(e) => setSolid(e.target.value)}
                  className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default"
                />
              </label>
            </div>
            {solidOff && <p className="text-[10px] text-fg-subtle">Select a word in the title first.</p>}
          </div>

          <button
            type="button"
            data-testid="color-fill-reset"
            disabled={solidOff}
            onMouseDown={keep}
            onClick={reset}
            className="flex h-7 items-center gap-1.5 self-start rounded-md border border-line-strong px-2 text-[11px] text-fg-muted hover:text-fg disabled:opacity-40"
          >
            <RemoveFormatting className="size-3.5" />
            {scope === 'word' ? 'Clear word formatting' : `Reset to the style's ${scope} color`}
          </button>

          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] text-fg-muted">Metallic fill</span>
            <div className="flex flex-col gap-1" role="radiogroup" aria-label="Metallic fill">
              {METALLIC_EFFECTS.map((fx) => (
                <button
                  key={fx}
                  type="button"
                  role="radio"
                  aria-checked={metallic === fx}
                  disabled={scope !== 'title'}
                  data-testid={`metallic-${fx}`}
                  onMouseDown={keep}
                  onClick={() => onDesign({ textEffect: metallic === fx ? 'clean' : fx })}
                  className={`flex items-center gap-2 rounded-lg border p-1.5 text-left transition-colors disabled:opacity-40 ${
                    metallic === fx ? 'border-accent bg-accent/[0.08]' : 'border-line hover:border-line-strong'
                  }`}
                >
                  <span className="h-5 w-9 shrink-0 rounded-[5px] border border-white/15" style={{ background: metallicCss(fx) }} aria-hidden />
                  <span className="text-[12px] font-medium text-fg">{TEXT_EFFECT_LABELS[fx]}</span>
                </button>
              ))}
            </div>
            <p className="text-[10px] leading-relaxed text-fg-subtle">
              {scope === 'title'
                ? 'Covers the whole title. Colored words keep their color. Click again to remove.'
                : 'Metallic fills cover the whole title. Switch to Title to use them.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
