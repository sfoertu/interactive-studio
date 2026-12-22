import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { formatTime, parseTime } from '../../lib/time';

/** Timecode field (mm:ss.t). Commits on Enter / blur; arrow keys and steppers nudge by 0.1 s (Shift: 1 s). */
export function TimeInput({
  value,
  onCommit,
  label,
}: {
  value: number;
  onCommit: (seconds: number) => void;
  label: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);

  const commit = () => {
    if (draft === null) return;
    const parsed = parseTime(draft);
    if (parsed === null) {
      setInvalid(true);
      return;
    }
    onCommit(parsed);
    setDraft(null);
    setInvalid(false);
  };

  const nudge = (delta: number) => {
    setDraft(null);
    setInvalid(false);
    onCommit(Math.round((value + delta) * 10) / 10);
  };

  return (
    <div
      className={`flex h-9 items-center rounded-lg border bg-raised pl-2.5 transition-colors focus-within:border-accent ${
        invalid ? 'border-red-400/70' : 'border-line-strong'
      }`}
    >
      <input
        aria-label={label}
        aria-invalid={invalid}
        value={draft ?? formatTime(value)}
        onChange={(e) => {
          setDraft(e.target.value);
          setInvalid(false);
        }}
        onFocus={(e) => e.target.select()}
        onBlur={() => {
          commit();
          setDraft(null);
          setInvalid(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          else if (e.key === 'Escape') {
            setDraft(null);
            setInvalid(false);
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            nudge((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 1 : 0.1));
          }
        }}
        className="w-full min-w-0 bg-transparent text-[13px] tabular-nums text-fg outline-none"
      />
      <div className="flex flex-col pr-1">
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Increase ${label}`}
          onClick={() => nudge(0.1)}
          className="rounded p-px text-fg-subtle hover:text-fg"
        >
          <ChevronUp className="size-3" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Decrease ${label}`}
          onClick={() => nudge(-0.1)}
          className="rounded p-px text-fg-subtle hover:text-fg"
        >
          <ChevronDown className="size-3" />
        </button>
      </div>
    </div>
  );
}
