import { useState } from 'react';
import { STAMP_NAMES, STAMPS, type StampName } from '../../lib/choiceDesign';
import { useProject, type Choice, type Clip } from '../../store/project';
import { frameUrl } from '../choiceFlagships';

/** Stamps tab: gives the selected choice a ready-made image button (or takes it away). */
export function StampPicker({ clip, choice }: { clip: Clip; choice: Choice | null }) {
  const updateChoice = useProject((s) => s.updateChoice);
  const [broken, setBroken] = useState<Partial<Record<StampName, true>>>({});
  const current = choice?.stamp;
  const pick = (stamp: StampName | undefined) => {
    if (choice) updateChoice(clip.id, choice.id, { stamp });
  };
  const tile = (active: boolean) =>
    `flex flex-col gap-1.5 rounded-lg border p-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-40 ${
      active ? 'border-accent bg-accent/[0.08]' : 'border-line hover:border-line-strong'
    }`;
  return (
    <div>
      <p className="mb-2.5 text-[11px] leading-relaxed text-fg-muted">
        {choice
          ? `A stamp replaces the text of “${choice.label || 'Untitled'}” with a ready-made image. Other choices keep their own look.`
          : 'Add a choice to this scene to give it a stamp.'}
      </p>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Stamp for the selected choice">
        <button
          type="button"
          role="radio"
          aria-checked={!current}
          disabled={!choice}
          data-testid="stamp-none"
          onClick={() => pick(undefined)}
          className={tile(!current)}
        >
          <span className="flex aspect-video items-center justify-center rounded-md bg-white/[0.03] text-[11px] text-fg-muted">Text button</span>
          <span className="truncate px-0.5 text-[11px] font-medium text-fg">No stamp</span>
        </button>
        {STAMP_NAMES.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={current === n}
            disabled={!choice || !!broken[n]}
            title={broken[n] ? 'Image not found' : undefined}
            data-testid={`stamp-${n}`}
            onClick={() => pick(n)}
            className={tile(current === n)}
          >
            <span className="flex aspect-video items-center justify-center overflow-hidden rounded-md bg-[radial-gradient(circle,rgba(255,255,255,0.07),rgba(255,255,255,0.02))]">
              {broken[n] ? (
                <span className="text-[10px] text-fg-subtle">Unavailable</span>
              ) : (
                <img
                  src={frameUrl(STAMPS[n].file)}
                  alt=""
                  loading="lazy"
                  draggable={false}
                  className="size-full object-contain"
                  onError={() => setBroken((b) => ({ ...b, [n]: true }))}
                />
              )}
            </span>
            <span className="truncate px-0.5 text-[11px] font-medium text-fg">{STAMPS[n].label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
