import { useEffect, useState } from 'react';
import { clamp } from '../lib/time';
import {
  CHOICE_FADE_MAX,
  CHOICE_FADE_MIN,
  choiceTransition,
  useProject,
  type Choice,
  type ChoiceTransitionKind,
} from '../store/project';

const KINDS: { kind: ChoiceTransitionKind; label: string; title: string }[] = [
  { kind: 'cut', label: 'Cut', title: 'Cut: jump straight to the chosen clip' },
  { kind: 'crossfade', label: 'Fade', title: 'Crossfade: the chosen clip fades in over the last frame' },
];

/**
 * Preview transition of one choice: Cut or Crossfade with its length.
 * `compact` is the Story Flow node version (interactive inside the graph: `nodrag nopan`).
 */
export function ChoiceTransitionControl({ clipId, choice, compact = false }: { clipId: string; choice: Choice; compact?: boolean }) {
  const updateChoice = useProject((s) => s.updateChoice);
  const tr = choiceTransition(choice);
  const [draft, setDraft] = useState(tr.duration.toFixed(1));
  useEffect(() => setDraft(tr.duration.toFixed(1)), [tr.duration]);

  const commit = (text: string) => {
    const v = Number(text.replace(',', '.'));
    if (!Number.isFinite(v)) return setDraft(tr.duration.toFixed(1));
    const d = Math.round(clamp(v, CHOICE_FADE_MIN, CHOICE_FADE_MAX) * 10) / 10;
    updateChoice(clipId, choice.id, { transition: { ...tr, duration: d } });
    setDraft(d.toFixed(1));
  };

  const h = compact ? 'h-6' : 'h-8';
  return (
    <div className={`nodrag nopan flex shrink-0 items-center gap-1 ${compact ? '' : 'w-full'}`} data-testid="choice-transition">
      <div
        role="radiogroup"
        aria-label={`Transition for ${choice.label || 'button'}`}
        className={`flex rounded-md border border-line bg-panel/80 p-0.5 ${compact ? '' : 'flex-1'}`}
      >
        {KINDS.map(({ kind, label, title }) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={tr.kind === kind}
            title={title}
            data-testid={`choice-transition-${kind}`}
            onClick={() => updateChoice(clipId, choice.id, { transition: { ...tr, kind } })}
            className={`${compact ? 'h-5 px-1.5 text-[10px]' : 'h-7 flex-1 px-2 text-[12px]'} rounded font-medium transition-colors ${
              tr.kind === kind ? 'bg-accent text-white' : 'text-fg-muted hover:text-fg'
            }`}
          >
            {compact ? label : kind === 'cut' ? 'Cut' : 'Crossfade'}
          </button>
        ))}
      </div>
      {tr.kind === 'crossfade' && (
        <label className={`flex ${h} items-center rounded-md border border-line-strong bg-panel pr-1.5 focus-within:border-accent`}>
          <input
            type="number"
            inputMode="decimal"
            min={CHOICE_FADE_MIN}
            max={CHOICE_FADE_MAX}
            step={0.1}
            value={draft}
            aria-label="Crossfade duration in seconds"
            data-testid="choice-transition-duration"
            onChange={(e) => {
              setDraft(e.target.value);
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v >= CHOICE_FADE_MIN && v <= CHOICE_FADE_MAX) {
                updateChoice(clipId, choice.id, { transition: { ...tr, duration: Math.round(v * 10) / 10 } });
              }
            }}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              e.stopPropagation();
            }}
            className={`${compact ? 'w-9 text-[11px]' : 'w-12 text-[13px]'} bg-transparent pl-1.5 tabular-nums text-fg outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none`}
          />
          <span className={`${compact ? 'text-[10px]' : 'text-[12px]'} text-fg-subtle`}>s</span>
        </label>
      )}
    </div>
  );
}
