import { Check, Plus, Upload } from 'lucide-react';
import { importWithPicker } from '../../lib/importer';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { editorLinkRows, storyClips } from '../../lib/sceneOrder';
import { LinkBadge } from './LinkBadge';
import { beginGesture, endGesture } from '../../store/history';
import { useStory } from '../../store/branch';
import { MAX_CHOICES, useProject, type Choice, type Clip } from '../../store/project';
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

/** Imports videos with the file picker and links each new clip from `clipId` (as far as its free choices go). */
export async function importAndLink(clipId: string) {
  const before = new Set(useProject.getState().clips.map((c) => c.id));
  await importWithPicker();
  for (const c of useProject.getState().clips) if (!before.has(c.id)) useProject.getState().addChoice(clipId, c.id);
}

/** How many clips the clip could still be linked to (not itself, not already linked). */
export function unusedTargets(clip: Clip, clips: readonly Clip[]) {
  const linked = new Set(clip.choices.map((c) => c.targetClipId));
  return storyClips(clips).filter((c) => c.id !== clip.id && !linked.has(c.id)).length;
}

/**
 * The link picker (opened by Story Flow under the monitor and by Add Branch in the branch list): the clips already
 * linked first, with the same choice-number badge as their branch card (1, 2, 3…), checked and disabled so a clip
 * never links twice to the same video; then every other clip (never the clip itself), unnumbered. Every row shows
 * the clip's fixed #ID. Choosing one adds it as the next choice and the menu stays open; up to MAX_CHOICES.
 */
export function LinkMenu({ clip, anchor, onClose }: { clip: Clip; anchor: React.RefObject<HTMLElement | null>; onClose: () => void }) {
  const clips = useProject((s) => s.clips);
  const { levels } = useStory();
  // Linked rows first; then the clips not in the story yet (linking one makes the next level); then clips already on a
  // level, marked "loops back" (linking one adds no level, it leads back to it).
  const rows = useMemo(() => {
    const all = editorLinkRows(clip, clips).map((r) => ({ ...r, linked: r.number !== null, level: r.id in levels.level ? levels.level[r.id] : null }));
    const rank = (r: (typeof all)[number]) => (r.linked ? 0 : r.level === null ? 1 : 2);
    return all.map((r, i) => [r, i] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([r]) => r);
  }, [clip, clips, levels]);
  const nextLevel = clip.id in levels.level ? levels.level[clip.id] + 1 : null;
  const full = clip.choices.length >= MAX_CHOICES;
  const canAdd = (r: (typeof rows)[number]) => !r.linked && !full;
  const [hi, setHi] = useState(() => Math.max(0, rows.findIndex(canAdd)));
  const menu = useRef<HTMLUListElement>(null);
  const refs = useMemo(() => [anchor, menu], [anchor]);
  useOutside(true, refs, onClose);
  useEffect(() => menu.current?.focus({ preventScroll: true }), []);
  const pos = above(anchor.current, 280);
  const close = () => {
    onClose();
    anchor.current?.focus();
  };
  const add = (r: (typeof rows)[number] | undefined) => {
    if (r && canAdd(r)) useProject.getState().addChoice(clip.id, r.id);
  };

  return createPortal(
    <ul
      ref={menu}
      role="listbox"
      tabIndex={-1}
      aria-label={`Link ${clip.name} to`}
      aria-multiselectable
      aria-activedescendant={rows[hi] ? `link-opt-${rows[hi].id}` : undefined}
      data-testid="editor-link-menu"
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (rows.length) setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          add(rows[hi]);
        } else if (e.key === 'Escape' || e.key === 'Tab') {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
      style={{ left: pos.left, bottom: pos.bottom }}
      className="fixed z-50 max-h-72 w-[280px] overflow-y-auto rounded-xl border border-line-strong bg-elevated p-1 shadow-xl shadow-black/60 outline-none"
    >
      {rows.map((r, i) => {
        const off = !canAdd(r);
        const firstUnlinked = !r.linked && i > 0 && rows[i - 1].linked;
        const loops = !r.linked && r.level !== null;
        const groupStart = !r.linked && (i === 0 || rows[i - 1].linked || (loops && rows[i - 1].level === null));
        return (
          <Fragment key={r.id}>
          {groupStart && (
            <li role="presentation" data-testid={loops ? 'link-group-loop' : 'link-group-new'} className={`px-2 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle ${i > 0 ? 'mt-1 border-t border-line' : ''}`}>
              {loops ? 'Already in the story · links back' : nextLevel !== null ? `New Level ${nextLevel} clip` : 'Not linked yet'}
            </li>
          )}
          <li
            id={`link-opt-${r.id}`}
            role="option"
            aria-selected={r.linked}
            aria-disabled={off}
            data-testid="editor-link-option"
            data-linked={r.linked || undefined}
            data-number={r.number ?? undefined}
            data-target={r.id}
            title={
              r.linked
                ? `Choice ${r.number}, already linked`
                : full
                  ? `A clip can have up to ${MAX_CHOICES} choices`
                  : loops
                    ? `${r.name} is already in Level ${r.level}: linking it leads back there (no new level)`
                    : `Add ${r.name} as a choice${nextLevel !== null ? ` (Level ${nextLevel})` : ''}`
            }
            onPointerEnter={() => setHi(i)}
            onClick={() => add(r)}
            data-loops={loops || undefined}
            className={`flex h-8 items-center gap-2 rounded-lg px-2 text-[12px] ${firstUnlinked && !groupStart ? 'mt-1 border-t border-line' : ''} ${off ? 'cursor-default' : 'cursor-pointer'} ${
              i === hi && !off ? 'bg-white/[0.06] text-fg' : off ? 'text-fg-subtle' : 'text-fg-muted'
            }`}
          >
            {r.number !== null ? <LinkBadge number={r.number} size="sm" /> : <span aria-hidden className="size-5 shrink-0 rounded-full border border-dashed border-white/15" />}
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
            {loops && (
              <span className="shrink-0 text-[10px] text-fg-subtle" data-testid="editor-link-option-loop">
                L{r.level} · loops back
              </span>
            )}
            <span data-testid="editor-link-option-id" className="shrink-0 text-[11px] tabular-nums text-fg-subtle">
              {r.tag}
            </span>
            {r.linked ? (
              <Check className="size-3.5 shrink-0 text-accent" strokeWidth={2} aria-label="Linked" />
            ) : (
              <Plus className={`size-3.5 shrink-0 text-fg-subtle ${off ? 'invisible' : ''}`} strokeWidth={2} aria-hidden />
            )}
          </li>
          </Fragment>
        );
      })}
      {full ? (
        <li role="presentation" className="mt-1 border-t border-line px-2 pb-1 pt-2 text-[11px] text-fg-subtle">
          {MAX_CHOICES} of {MAX_CHOICES} choices. Remove one to add another.
        </li>
      ) : (
        <li role="presentation" className="mt-1 border-t border-line pt-1">
          <button
            type="button"
            data-testid="editor-link-import"
            onClick={() => {
              close();
              void importAndLink(clip.id);
            }}
            className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[12px] text-fg-muted hover:bg-white/[0.06] hover:text-fg"
          >
            <Upload className="size-3.5 shrink-0" strokeWidth={1.75} />
            Import a video and link it…
          </button>
        </li>
      )}
    </ul>,
    document.body,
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
