import { Check, ChevronDown, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { editorLinkRows } from '../../lib/sceneOrder';
import { LinkBadge } from './LinkBadge';
import { beginGesture, endGesture } from '../../store/history';
import { MAX_CHOICES, selectActiveClip, useProject, type Choice, type Clip } from '../../store/project';
import { ButtonForm, draftOf, type Draft } from '../LinkForm';

/** Fixed position just above an element (the menu opens upward, over the monitor, never under the timeline). */
function above(el: HTMLElement | null, width: number) {
  const r = el?.getBoundingClientRect();
  if (!r) return { left: 8, bottom: 8 };
  return { left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), bottom: window.innerHeight - r.top + 6 };
}

/** Closes a popover on a pointer press outside every given element (and outside `ignore`, e.g. its own toggles). */
export function useOutside(open: boolean, refs: React.RefObject<HTMLElement | null>[], close: () => void, ignore?: string) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ignore && (e.target as Element | null)?.closest?.(ignore)) return;
      if (!refs.some((r) => r.current?.contains(e.target as Node))) close();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [open, refs, close, ignore]);
}

/**
 * Editor transport bar: "Link to" for the selected clip. The clips already linked come first, with the same number
 * badge as their "Leads to" card (1, 2, 3…), checked and disabled so a clip never links twice to the same video; then
 * every other clip (never the clip itself), unnumbered: choosing one adds it as the next link (the menu stays open to
 * add more). Up to MAX_CHOICES links per clip.
 */
export function LinkControl() {
  const clip = useProject(selectActiveClip);
  const clips = useProject((s) => s.clips);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const menuRefs = useMemo(() => [trigger, menu], []);
  const closeMenu = useMemo(() => () => setMenuOpen(false), []);
  useOutside(menuOpen, menuRefs, closeMenu);

  // A different clip closes the menu opened for the previous one.
  const clipId = clip?.id;
  useEffect(() => setMenuOpen(false), [clipId]);

  const full = clip ? clip.choices.length >= MAX_CHOICES : false;
  const rows = useMemo(() => editorLinkRows(clip, clips).map((r) => ({ ...r, linked: r.number !== null })), [clip, clips]);
  const count = rows.filter((r) => r.linked).length;
  const canAdd = (r: (typeof rows)[number]) => !r.linked && !full;

  const add = (id: string) => {
    if (!clip) return;
    const r = rows.find((x) => x.id === id);
    if (!r || !canAdd(r)) return;
    useProject.getState().addChoice(clip.id, id);
  };
  const openMenu = () => {
    const first = rows.findIndex(canAdd);
    setHi(first < 0 ? 0 : first);
    setMenuOpen(true);
  };

  const disabled = !clip || rows.length === 0;
  const menuPos = above(trigger.current, 260);

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={menuOpen}
        data-testid="editor-link-target"
        title={!clip ? 'Select a clip to link it' : rows.length === 0 ? 'Add another video to link' : 'Add links to other clips'}
        onClick={() => (menuOpen ? setMenuOpen(false) : openMenu())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!menuOpen) return openMenu();
            setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length);
          } else if (menuOpen && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            if (rows[hi]) add(rows[hi].id);
          } else if (menuOpen && e.key === 'Escape') {
            e.stopPropagation();
            setMenuOpen(false);
          }
        }}
        className="flex h-7 min-w-0 max-w-[230px] items-center gap-1.5 rounded-md border border-line px-2 text-[12px] transition-colors hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line"
      >
        <Plus className="size-3.5 shrink-0 text-fg-muted" strokeWidth={2} />
        <span className="shrink-0 text-fg-muted">Link to</span>
        <span data-testid="editor-link-value" className={`min-w-0 truncate tabular-nums ${count ? 'font-medium text-fg' : 'text-fg-subtle'}`}>
          {count ? `${count} linked` : clip && rows.length === 0 ? 'No other clips' : 'None'}
        </span>
        <ChevronDown className={`size-3.5 shrink-0 text-fg-muted transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
      </button>

      {menuOpen &&
        createPortal(
          <ul
            ref={menu}
            role="listbox"
            aria-label="Link to"
            aria-multiselectable
            data-testid="editor-link-menu"
            style={{ left: menuPos.left, bottom: menuPos.bottom }}
            className="fixed z-50 max-h-72 w-[260px] overflow-y-auto rounded-xl border border-line-strong bg-elevated p-1 shadow-xl shadow-black/60"
          >
            {rows.map((r, i) => {
              const off = !canAdd(r);
              const firstUnlinked = !r.linked && i > 0 && rows[i - 1].linked;
              return (
                <li
                  style={firstUnlinked ? { marginTop: 4, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 0 } : undefined}
                  key={r.id}
                  role="option"
                  aria-selected={r.linked}
                  aria-disabled={off}
                  data-testid="editor-link-option"
                  data-linked={r.linked || undefined}
                  data-number={r.number ?? undefined}
                  data-target={r.id}
                  title={r.linked ? 'Already linked' : full ? `A clip can have up to ${MAX_CHOICES} links` : `Add a link to ${r.name}`}
                  onPointerEnter={() => setHi(i)}
                  onClick={() => add(r.id)}
                  className={`flex h-8 items-center gap-2 rounded-lg px-2 text-[12px] ${off ? 'cursor-default' : 'cursor-pointer'} ${
                    i === hi && !off ? 'bg-white/[0.06] text-fg' : off ? 'text-fg-subtle' : 'text-fg-muted'
                  }`}
                >
                  {r.number !== null ? (
                    <LinkBadge number={r.number} size="sm" />
                  ) : (
                    <span aria-hidden className="size-5 shrink-0 rounded-full border border-dashed border-white/15" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{r.name}</span>
                  {r.linked ? (
                    <Check className="size-3.5 shrink-0 text-accent" strokeWidth={2} aria-label="Linked" />
                  ) : (
                    !off && <Plus className="size-3.5 shrink-0 text-fg-subtle" strokeWidth={2} aria-hidden />
                  )}
                </li>
              );
            })}
            {full && (
              <li role="presentation" className="mt-1 border-t border-line px-2 pb-1 pt-2 text-[11px] text-fg-subtle">
                {MAX_CHOICES} of {MAX_CHOICES} links. Remove one to add another.
              </li>
            )}
          </ul>,
          document.body,
        )}
    </div>
  );
}

/**
 * Link Settings of one link (button text, look, transition, effect) in a popover placed beside `anchor`, opened
 * from that link's card. Saving is one undo step; removing the link is not undoable (like adding one).
 */
export function LinkSettingsPopover({
  clip,
  link,
  number,
  anchor,
  onClose,
}: {
  clip: Clip;
  link: Choice;
  /** The link's position in the list (1, 2, 3…). */
  number: number;
  anchor: HTMLElement | null;
  onClose: () => void;
}) {
  const clips = useProject((s) => s.clips);
  const target = clips.find((c) => c.id === link.targetClipId);
  const popover = useRef<HTMLDivElement>(null);
  const refs = useMemo(() => [popover], []);
  useOutside(true, refs, onClose, '[data-testid=link-thumb-settings]'); // the cards' gears toggle it themselves
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = (d: Draft) => {
    const label = d.label.trim();
    beginGesture();
    try {
      useProject.getState().updateChoice(clip.id, link.id, {
        label: label || `Button ${clip.choices.indexOf(link) + 1}`,
        buttonStyle: d.style ?? undefined,
        color: d.style ? d.color : undefined,
        effect: d.effect === 'none' ? undefined : d.effect,
        transition: d.transition,
      });
    } finally {
      endGesture();
    }
    onClose();
  };

  // Beside the card, to its left (the list sits at the right edge of the preview), kept inside the window.
  const r = anchor?.getBoundingClientRect();
  const width = 300;
  const left = r ? Math.max(8, r.left - width - 10) : 8;
  const top = r ? Math.max(8, Math.min(r.top - 8, window.innerHeight - 520)) : 8;

  return createPortal(
    <div
      ref={popover}
      data-testid="editor-link-popover"
      style={{ left, top, width }}
      className="fixed z-50 max-h-[calc(100vh-16px)] overflow-y-auto rounded-2xl border border-line-strong bg-raised p-2 shadow-2xl shadow-black/60"
    >
      <p className="px-1.5 pb-2 pt-1 text-[12px] text-fg-muted">
        Link {number} <span className="font-medium tabular-nums text-fg">{target ? `→ ${target.name}` : ''}</span>
      </p>
      <ButtonForm
        key={link.id}
        initial={draftOf(link, clip.id)}
        isNew={false}
        options={[]}
        showTarget={false}
        onSave={save}
        onCancel={onClose}
        onDelete={() => {
          useProject.getState().removeChoice(clip.id, link.id);
          onClose();
        }}
      />
    </div>,
    document.body,
  );
}
