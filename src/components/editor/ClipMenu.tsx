import { Crop, Gauge, ImageDown, Palette, Scissors, Trash2, WandSparkles, type LucideIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { deleteSelection, downloadLastFrame, splitAtPlayhead } from '../../lib/commands';
import { getLayout, splitCheck } from '../../lib/sequence';
import { useMedia } from '../../store/media';
import { usePlayer } from '../../store/player';
import { SPEEDS, useProject } from '../../store/project';
import { openTrim } from '../../store/trim';

const MENU_W = 216;

function MenuItem({
  icon: Icon,
  label,
  hint,
  onSelect,
  disabled,
  danger,
  note,
  testId,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** Short status shown on the right even when the item is enabled (e.g. "Offline"). */
  note?: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      title={hint}
      onClick={onSelect}
      data-testid={testId}
      className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] outline-none transition-colors focus-visible:bg-white/[0.08] enabled:hover:bg-white/[0.08] disabled:text-fg-subtle ${
        danger ? 'text-red-300' : 'text-fg'
      }`}
    >
      <Icon className="size-4 shrink-0" strokeWidth={1.75} />
      <span className="flex-1">{label}</span>
      {hint && disabled && <span className="max-w-[96px] truncate text-[10px] text-fg-subtle">{hint}</span>}
      {note && !disabled && <span className="max-w-[96px] truncate text-[10px] text-amber-300/90">{note}</span>}
    </button>
  );
}

/**
 * Context menu of a timeline copy (opened by double-click, next to the pointer):
 * Delete, Trim, Split, Effects, Color, Download Last Frame and Speed. Esc or a click outside closes it.
 */
export function ClipMenu({ itemId, x, y, onClose }: { itemId: string; x: number; y: number; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const item = useProject((s) => s.sequence.find((i) => i.id === itemId) ?? null);
  const time = usePlayer((s) => s.currentTime);
  const layoutItem = getLayout().items.find((i) => i.id === itemId) ?? null;
  const split = splitCheck(getLayout(), layoutItem, time);
  const offline = useMedia((s) => !!layoutItem && !s.urls[layoutItem.clip.id]);

  // Keep the menu on screen (it usually opens above the timeline).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = el.offsetHeight;
    const left = Math.min(x + 4, window.innerWidth - MENU_W - 8);
    const top = y + 4 + h > window.innerHeight - 8 ? Math.max(8, y - h - 4) : y + 4;
    setPos({ left, top });
    el.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [x, y]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
        const i = items.indexOf(document.activeElement as HTMLButtonElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
        e.preventDefault();
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  if (!item) return null;
  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Clip actions"
      data-testid="clip-menu"
      className="fixed z-[60] rounded-xl border border-line bg-elevated p-1 shadow-2xl shadow-black/60"
      style={{ ...pos, width: MENU_W }}
    >
      <MenuItem
        icon={Trash2}
        label="Delete"
        danger
        onSelect={run(() => {
          useMedia.getState().selectTransition(null);
          useProject.getState().selectItem(itemId);
          deleteSelection();
        })}
      />
      <MenuItem icon={Crop} label="Trim" onSelect={run(() => openTrim('in', itemId))} />
      <MenuItem
        icon={Scissors}
        label="Split"
        disabled={!split.ok}
        hint={split.ok ? 'At the playhead' : split.reason}
        onSelect={run(() => splitAtPlayhead(itemId))}
      />
      <MenuItem icon={WandSparkles} label="Effects" hint="Open the effects library" onSelect={run(() => useMedia.getState().setLeftPanel('effects'))} />
      <MenuItem icon={Palette} label="Color" onSelect={run(() => useMedia.getState().focusInspector('color'))} />
      <MenuItem
        icon={ImageDown}
        label="Download Last Frame"
        testId="clip-menu-last-frame"
        note={offline ? 'Offline' : undefined}
        hint={
          offline && layoutItem
            ? `Locate “${layoutItem.clip.fileName}” in the Media panel first`
            : 'PNG of the frame just before Out, at source resolution'
        }
        onSelect={run(() => void downloadLastFrame(itemId))}
      />
      <div className="mx-1 my-1 h-px bg-line" />
      <div className="flex items-center gap-2 px-2.5 pb-1 pt-0.5">
        <Gauge className="size-4 shrink-0 text-fg" strokeWidth={1.75} />
        <span className="flex-1 text-[13px] text-fg">Speed</span>
        <div className="flex rounded-md border border-line p-0.5" role="group" aria-label="Speed">
          {SPEEDS.map((sp) => (
            <button
              key={sp}
              type="button"
              role="menuitemradio"
              aria-checked={item.speed === sp}
              onClick={run(() => useProject.getState().setItemSettings(itemId, { speed: sp }))}
              className={`h-6 rounded px-1.5 text-[11px] font-medium tabular-nums ${
                item.speed === sp ? 'bg-accent text-white' : 'text-fg-muted hover:bg-white/[0.08] hover:text-fg'
              }`}
            >
              {sp}×
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
