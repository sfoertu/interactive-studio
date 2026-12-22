import { useStudio } from './context';

/** Which choice the per-choice controls edit (the stage and the choice strip select it too). */
export function ChoicePicker() {
  const { clip, choice, select } = useStudio();
  if (!clip.choices.length) return <p className="text-[12px] text-fg-muted">This scene has no choices yet. Add one below the stage.</p>;
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Choices">
      {clip.choices.map((c, i) => (
        <button
          key={c.id}
          type="button"
          role="tab"
          aria-selected={choice?.id === c.id}
          onClick={() => select(c.id)}
          className={`flex h-7 max-w-[150px] items-center gap-1.5 rounded-md border px-2 text-[11px] ${
            choice?.id === c.id ? 'border-accent bg-accent/15 text-fg' : 'border-line text-fg-muted hover:text-fg'
          }`}
        >
          <span className="tabular-nums text-fg-subtle">{i + 1}</span>
          <span className="truncate">{c.label || 'Untitled'}</span>
        </button>
      ))}
    </div>
  );
}
