import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

/**
 * A titled group inside an inspector panel. `collapsible` blocks hold advanced settings and start closed unless
 * `defaultOpen`; the open state lasts while the panel is shown.
 */
export function Block({
  title,
  children,
  collapsible,
  defaultOpen = false,
  aside,
  testId,
}: {
  title: string;
  children: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  aside?: ReactNode;
  testId?: string;
}) {
  const [open, setOpen] = useState(!collapsible || defaultOpen);
  return (
    <section className="border-b border-line px-4 py-4 last:border-b-0" data-testid={testId}>
      {collapsible ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-2 text-left text-[13px] font-semibold text-fg"
        >
          <span className="flex-1">{title}</span>
          <ChevronDown className={`size-4 text-fg-subtle transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      ) : (
        <div className="flex items-center gap-2">
          <h3 className="flex-1 text-[13px] font-semibold text-fg">{title}</h3>
          {aside}
        </div>
      )}
      {open && <div className="mt-3 flex flex-col gap-3">{children}</div>}
    </section>
  );
}

/** A label with a short note on the left and a control on the right (toggles). */
export function Row({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col">
        <span className="text-[12px] text-fg">{label}</span>
        {note && <span className="text-[10px] text-fg-subtle">{note}</span>}
      </div>
      {children}
    </div>
  );
}
