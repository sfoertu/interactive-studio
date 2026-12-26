import { ChevronDown, type LucideIcon } from 'lucide-react';
import type { CSSProperties, ReactNode, Ref } from 'react';
import { gestureUntilPointerUp } from '../../store/history';

export function Section({
  icon: Icon,
  title,
  aside,
  children,
  collapsible,
  open = true,
  onToggle,
  summary,
  highlight,
  sectionRef,
  testId,
  action,
}: {
  icon?: LucideIcon;
  title?: string;
  aside?: ReactNode;
  children: ReactNode;
  collapsible?: boolean;
  open?: boolean;
  onToggle?: () => void;
  summary?: ReactNode;
  highlight?: boolean;
  sectionRef?: Ref<HTMLElement>;
  testId?: string;
  /** Collapsible only: a control beside the header toggle (outside its button, so it never toggles the section). */
  action?: ReactNode;
}) {
  const heading = title && (
    <>
      {Icon && <Icon className="size-4 text-fg-muted" strokeWidth={1.75} />}
      <h3 className="text-[13px] font-semibold text-fg">{title}</h3>
    </>
  );
  return (
    <section
      ref={sectionRef}
      data-testid={testId}
      className={`border-b border-line px-4 py-4 transition-colors duration-500 ${highlight ? 'bg-accent/[0.08]' : ''}`}
    >
      {title &&
        (collapsible ? (
          <div className={`-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-2 ${open ? 'mb-3' : ''}`}>
            <button
              type="button"
              aria-expanded={open}
              onClick={onToggle}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left"
            >
              {heading}
              <span className="ml-auto truncate text-[12px] tabular-nums text-fg-muted">{summary}</span>
              <ChevronDown className={`size-4 shrink-0 text-fg-subtle transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {action}
          </div>
        ) : (
          <div className="mb-3 flex items-center gap-2">
            {heading}
            {aside && <div className="ml-auto">{aside}</div>}
          </div>
        ))}
      {(!collapsible || open) && children}
    </section>
  );
}

/** Range slider: one drag is one undo step. */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <div className={disabled ? 'opacity-50' : ''}>
      <div className="mb-2 flex items-center justify-between text-[12px]">
        <span className="text-fg-muted">{label}</span>
        <span className="tabular-nums text-fg">{display}</span>
      </div>
      <input
        type="range"
        className="range w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={display}
        onPointerDown={() => gestureUntilPointerUp()}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--pct': `${pct}%` } as CSSProperties}
      />
    </div>
  );
}

export function ReadOnlyField({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="mb-1 text-[11px] text-fg-muted">{label}</p>
      <div
        data-testid={testId}
        className="flex h-9 items-center rounded-lg border border-line bg-raised/60 px-2.5 text-[13px] tabular-nums text-fg"
      >
        {value}
      </div>
    </div>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  render,
  testIdPrefix,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  render: (value: T) => ReactNode;
  testIdPrefix?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg border border-line bg-raised/60 p-0.5">
      {options.map((opt) => (
        <button
          key={String(opt)}
          type="button"
          role="radio"
          aria-checked={opt === value}
          data-testid={testIdPrefix ? `${testIdPrefix}-${opt}` : undefined}
          onClick={() => onChange(opt)}
          className={`h-8 flex-1 rounded-md px-2 text-[12px] font-medium tabular-nums transition-colors ${
            opt === value ? 'bg-accent text-white' : 'text-fg-muted hover:bg-white/[0.06] hover:text-fg'
          }`}
        >
          {render(opt)}
        </button>
      ))}
    </div>
  );
}

