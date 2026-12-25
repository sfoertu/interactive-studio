import { Check, ChevronDown, Settings2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clipNumbers, linkOptions } from '../../lib/sceneOrder';
import { beginGesture, endGesture } from '../../store/history';
import { selectActiveClip, useProject, type Choice, type Clip } from '../../store/project';
import { ButtonForm, draftOf, type Draft, type LinkOption } from '../LinkForm';
import { Tooltip } from '../ui';

/** The selected clip's link that the Editor shows and edits: its first one that leads to another clip. */
export function primaryLink(clip: Clip, clips: readonly Clip[]): Choice | undefined {
  return clip.choices.find((c) => c.targetClipId && c.targetClipId !== clip.id && clips.some((x) => x.id === c.targetClipId));
}

/** Fixed position just above an element (popovers open upward, over the monitor, never under the timeline). */
function above(el: HTMLElement | null, width: number) {
  const r = el?.getBoundingClientRect();
  if (!r) return { left: 8, bottom: 8 };
  return { left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), bottom: window.innerHeight - r.top + 6 };
}

/** Closes a popover on a pointer press outside every given element. */
function useOutside(open: boolean, refs: React.RefObject<HTMLElement | null>[], close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!refs.some((r) => r.current?.contains(e.target as Node))) close();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [open, refs, close]);
}

const NONE = '';

/**
 * Editor transport bar: "Link to" for the selected clip — None or another clip by number and name (never the clip
 * itself) — and, when linked, Link Settings (button text, look, transition, effect) in a popover.
 */
export function LinkControl() {
  const clip = useProject(selectActiveClip);
  const clips = useProject((s) => s.clips);
  const numbers = useMemo(() => clipNumbers(clips), [clips]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const gear = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const menuRefs = useMemo(() => [trigger, menu], []);
  const formRefs = useMemo(() => [gear, popover], []);
  const closeMenu = useMemo(() => () => setMenuOpen(false), []);
  const closeForm = useMemo(() => () => setFormOpen(false), []);
  useOutside(menuOpen, menuRefs, closeMenu);
  useOutside(formOpen, formRefs, closeForm);

  // A different clip closes whatever was open for the previous one.
  const clipId = clip?.id;
  useEffect(() => {
    setMenuOpen(false);
    setFormOpen(false);
  }, [clipId]);

  const link = clip ? primaryLink(clip, clips) : undefined;
  const others = clip ? clip.choices.filter((c) => c !== link && c.targetClipId && c.targetClipId !== clip.id).length : 0;
  const options: LinkOption[] = clip ? linkOptions(clip, clips, numbers) : [];
  // The menu's rows: None first, then every other clip.
  const rows: { id: string; number?: number; name: string }[] = [
    { id: NONE, name: 'None (Not linked)' },
    ...options.map((o) => ({ id: o.id, number: o.number, name: o.label.replace(/^\d+ · /, '') })),
  ];
  const value = link?.targetClipId ?? NONE;
  const target = link ? clips.find((c) => c.id === link.targetClipId) : undefined;

  const choose = (id: string) => {
    setMenuOpen(false);
    if (!clip) return;
    const store = useProject.getState();
    if (id === NONE) {
      // Not linked: the link is removed (no empty button is kept).
      if (link) store.removeChoice(clip.id, link.id);
      setFormOpen(false);
    } else if (link) {
      store.updateChoice(clip.id, link.id, { targetClipId: id });
    } else {
      store.addChoice(clip.id, id);
    }
  };

  const save = (d: Draft) => {
    if (!clip || !link) return;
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
    setFormOpen(false);
  };

  const disabled = !clip || options.length === 0;
  const menuPos = above(trigger.current, 260);
  const formPos = above(gear.current, 300);

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={menuOpen}
        data-testid="editor-link-target"
        title={!clip ? 'Select a clip to link it' : options.length === 0 ? 'Add another video to link' : undefined}
        onClick={() => {
          setHi(Math.max(0, rows.findIndex((r) => r.id === value)));
          setMenuOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!menuOpen) {
              setHi(Math.max(0, rows.findIndex((r) => r.id === value)));
              return setMenuOpen(true);
            }
            setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length);
          } else if (menuOpen && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            choose(rows[hi].id);
          } else if (menuOpen && e.key === 'Escape') {
            e.stopPropagation();
            setMenuOpen(false);
          }
        }}
        className="flex h-7 min-w-0 max-w-[230px] items-center gap-1.5 rounded-md border border-line px-2 text-[12px] transition-colors hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line"
      >
        <span className="shrink-0 text-fg-muted">Link to</span>
        {target ? (
          <>
            <span className="shrink-0 rounded bg-white/[0.08] px-1 text-[11px] font-semibold tabular-nums text-fg">{numbers[target.id]}</span>
            <span data-testid="editor-link-value" className="min-w-0 truncate font-medium text-fg">
              {target.name}
            </span>
          </>
        ) : (
          <span data-testid="editor-link-value" className="min-w-0 truncate text-fg-subtle">
            {clip && options.length === 0 ? 'No other clips' : 'None'}
          </span>
        )}
        {others > 0 && (
          <span className="shrink-0 rounded-full border border-line px-1 text-[10px] tabular-nums text-fg-muted" title={`${others} more link${others === 1 ? '' : 's'} on this clip`}>
            +{others}
          </span>
        )}
        <ChevronDown className={`size-3.5 shrink-0 text-fg-muted transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
      </button>

      {link && (
        <Tooltip label="Link Settings" side="top">
          <button
            ref={gear}
            type="button"
            aria-label="Link Settings"
            aria-expanded={formOpen}
            data-testid="editor-link-settings"
            onClick={() => setFormOpen((o) => !o)}
            className={`flex size-7 shrink-0 items-center justify-center rounded-md border transition-colors ${
              formOpen ? 'border-accent bg-accent/15 text-fg' : 'border-line text-fg-muted hover:border-line-strong hover:text-fg'
            }`}
          >
            <Settings2 className="size-3.5" strokeWidth={1.75} />
          </button>
        </Tooltip>
      )}

      {menuOpen &&
        createPortal(
          <ul
            ref={menu}
            role="listbox"
            aria-label="Link to"
            data-testid="editor-link-menu"
            style={{ left: menuPos.left, bottom: menuPos.bottom }}
            className="fixed z-50 max-h-72 w-[260px] overflow-y-auto rounded-xl border border-line-strong bg-elevated p-1 shadow-xl shadow-black/60"
          >
            {rows.map((r, i) => (
              <li
                key={r.id || 'none'}
                role="option"
                aria-selected={r.id === value}
                data-testid="editor-link-option"
                onPointerEnter={() => setHi(i)}
                onClick={() => choose(r.id)}
                className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-[12px] ${i === hi ? 'bg-white/[0.06] text-fg' : 'text-fg-muted'} ${
                  r.id === NONE ? 'mb-1 border-b border-line pb-px' : ''
                }`}
              >
                {r.number !== undefined && (
                  <span className="min-w-5 rounded-md bg-white/[0.08] px-1.5 py-px text-center text-[11px] font-semibold tabular-nums text-fg">{r.number}</span>
                )}
                <span className={`min-w-0 flex-1 truncate ${r.id === NONE ? 'text-fg-muted' : ''}`}>{r.name}</span>
                {r.id === value && <Check className="size-3.5 shrink-0 text-accent" strokeWidth={2} />}
              </li>
            ))}
          </ul>,
          document.body,
        )}

      {formOpen &&
        link &&
        clip &&
        createPortal(
          <div
            ref={popover}
            data-testid="editor-link-popover"
            style={{ left: formPos.left, bottom: formPos.bottom }}
            className="fixed z-50 max-h-[calc(100vh-16px)] w-[300px] overflow-y-auto rounded-2xl border border-line-strong bg-raised p-2 shadow-2xl shadow-black/60"
          >
            <p className="px-1.5 pb-2 pt-1 text-[12px] text-fg-muted">
              Link to <span className="font-medium tabular-nums text-fg">{target ? `${numbers[target.id]} · ${target.name}` : ''}</span>
            </p>
            <ButtonForm
              key={link.id}
              initial={draftOf(link, clip.id)}
              isNew={false}
              options={options}
              showTarget={false}
              onSave={save}
              onCancel={() => setFormOpen(false)}
              onDelete={() => {
                useProject.getState().removeChoice(clip.id, link.id);
                setFormOpen(false);
              }}
            />
          </div>,
          document.body,
        )}
    </div>
  );
}
