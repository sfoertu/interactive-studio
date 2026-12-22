import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

type Side = 'top' | 'bottom';
type Align = 'start' | 'center' | 'end';

const sideClass: Record<Side, string> = { top: 'bottom-full mb-2', bottom: 'top-full mt-2' };
const alignClass: Record<Align, string> = {
  start: 'left-0',
  center: 'left-1/2 -translate-x-1/2',
  end: 'right-0',
};

/** Lightweight hover tooltip. Wraps disabled controls too (hover lands on the wrapper). */
export function Tooltip({
  label,
  children,
  side = 'bottom',
  align = 'center',
  className = '',
}: {
  label: ReactNode;
  children: ReactNode;
  side?: Side;
  align?: Align;
  className?: string;
}) {
  return (
    <span className={`group/tip relative inline-flex ${className}`}>
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-md border border-line bg-elevated px-2 py-1 text-[11px] font-medium text-fg-muted opacity-0 shadow-lg shadow-black/40 transition-opacity duration-150 group-hover/tip:opacity-100 group-hover/tip:delay-300 ${sideClass[side]} ${alignClass[align]}`}
      >
        {label}
      </span>
    </span>
  );
}

export function PhaseBadge({ phase }: { phase: 2 | 3 }) {
  return (
    <span className="rounded-[5px] border border-line bg-white/[0.03] px-1.5 py-px text-[10px] font-medium tracking-wide text-fg-subtle">
      Phase {phase}
    </span>
  );
}

export function PanelHeader({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-line px-4">
      <Icon className="size-4 text-fg-muted" strokeWidth={1.75} />
      <h2 className="text-[13px] font-semibold text-fg">{title}</h2>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-accent' : 'bg-white/15'
      }`}
    >
      <span
        className={`inline-block size-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function StartBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-[5px] border border-accent/60 bg-accent/15 px-1.5 py-px text-[10px] font-semibold text-blue-300 ${className}`}
    >
      Start
    </span>
  );
}

export function OfflineBadge() {
  return (
    <span className="inline-flex items-center rounded-[5px] border border-amber-400/30 bg-amber-400/10 px-1.5 py-px text-[10px] font-semibold text-amber-300">
      Offline
    </span>
  );
}
