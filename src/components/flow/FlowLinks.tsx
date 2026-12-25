import { Reorder, useDragControls } from 'framer-motion';
import { GripVertical, Link2, Plus, Settings } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useMedia } from '../../store/media';
import { beginGesture, endGesture } from '../../store/history';
import { MAX_CHOICES, useProject, type Choice, type Clip } from '../../store/project';
import { ButtonForm, draftOf, NEW_DRAFT, type Draft, type LinkOption } from '../LinkForm';
import { transitionPill } from './ClipNode';

/**
 * One link as a single row: link icon + "Linked to N" (or "Not linked"), its transition and Link Settings.
 * The grip (hover) reorders the scene's buttons in Preview; the handle on the card's edge drags the link.
 */
function LinkRow({
  choice,
  number,
  targetName,
  handle,
  onEdit,
}: {
  choice: Choice;
  number: number | undefined;
  targetName: string | undefined;
  handle?: ReactNode;
  onEdit: () => void;
}) {
  const controls = useDragControls();
  const label = choice.label || 'Untitled button';
  return (
    <Reorder.Item value={choice} dragListener={false} dragControls={controls} className="group relative" data-testid="choice-row" data-choice-id={choice.id}>
      {handle}
      <div className="relative flex h-9 items-center gap-1.5">
        <button
          type="button"
          aria-label="Drag to reorder"
          onPointerDown={(e) => controls.start(e)}
          className="absolute -left-3 top-0 flex h-full w-3 cursor-grab touch-none items-center justify-center text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing"
        >
          <GripVertical className="size-3" />
        </button>
        <span
          data-testid="link-row-target"
          className="mr-1 flex min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap text-[12px] text-fg-muted"
          title={targetName ? `“${label}” goes to ${targetName}` : `“${label}” — choose its scene in Link Settings`}
        >
          <Link2 className="size-3.5 shrink-0 text-fg-subtle" strokeWidth={1.75} />
          {number !== undefined ? (
            <>
              Linked to
              <span className="min-w-5 rounded-md bg-white/[0.08] px-1.5 py-px text-center text-[11px] font-semibold tabular-nums text-fg">{number}</span>
            </>
          ) : (
            'Not linked'
          )}
        </span>
        <span className="shrink-0 rounded-full border border-line px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-fg-muted">
          {transitionPill(choice)}
        </span>
        <button
          type="button"
          data-testid="link-settings"
          aria-label={`Link Settings for “${label}”`}
          onClick={onEdit}
          className="flex h-7 shrink-0 items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-1.5 text-[11px] font-medium text-fg transition-colors hover:border-white/15 hover:bg-white/[0.07]"
        >
          <Settings className="size-3 text-fg-muted" strokeWidth={1.75} />
          Link Settings
        </button>
      </div>
    </Reorder.Item>
  );
}

/**
 * The links of one scene on its Story Flow card: one row per link, one edit form at a time, and + Add link
 * (full width when the scene has none). A link's target is chosen in the form's "Link to" menu.
 */
export function LinkRows({
  clip,
  numbers,
  targetNames,
  options,
  renderHandle,
}: {
  clip: Clip;
  numbers: Record<string, number>;
  targetNames: Record<string, string>;
  /** Every other scene ("Link to"), from `linkOptions`. */
  options: LinkOption[];
  /** The invisible anchor the row's line starts from. */
  renderHandle: (choice: Choice) => ReactNode;
}) {
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const reorderChoices = useProject((s) => s.reorderChoices);
  // The layout leaves room under a card whose form is open.
  useEffect(() => {
    useMedia.getState().setFlowFormOpen(clip.id, editing !== null);
    return () => useMedia.getState().setFlowFormOpen(clip.id, false);
  }, [clip.id, editing]);
  // A link removed elsewhere (Cut on its line, undo) closes its form.
  useEffect(() => {
    if (editing && editing !== 'new' && !clip.choices.some((c) => c.id === editing)) setEditing(null);
  }, [clip.choices, editing]);

  const save = (id: string | 'new', d: Draft) => {
    const store = useProject.getState();
    const label = d.label.trim();
    const look = { buttonStyle: d.style ?? undefined, color: d.style ? d.color : undefined, effect: d.effect === 'none' ? undefined : d.effect };
    beginGesture();
    try {
      if (id === 'new') {
        store.addChoice(clip.id, d.target, label || undefined);
        const added = useProject.getState().clips.find((c) => c.id === clip.id)?.choices.at(-1);
        if (added) store.updateChoice(clip.id, added.id, { ...look, transition: d.transition });
      } else {
        store.updateChoice(clip.id, id, {
          label: label || `Button ${clip.choices.findIndex((c) => c.id === id) + 1}`,
          ...look,
          transition: d.transition,
          targetClipId: d.target,
        });
      }
    } finally {
      endGesture();
    }
    setEditing(null);
  };

  // Only links that lead somewhere are rows. A button without a scene (e.g. added in the Choice Design Studio) is
  // not shown here; reordering keeps it after the links.
  const linked = clip.choices.filter((c) => c.targetClipId && c.targetClipId !== clip.id && numbers[c.targetClipId] !== undefined);
  const hidden = clip.choices.filter((c) => !linked.includes(c));
  const empty = linked.length === 0;
  return (
    <div className="flex flex-col gap-1">
      {!empty && (
        <Reorder.Group axis="y" values={linked} onReorder={(next) => reorderChoices(clip.id, [...next, ...hidden])} className="flex flex-col gap-1">
          {linked.map((choice) =>
            editing === choice.id ? (
              <Reorder.Item key={choice.id} value={choice} dragListener={false} className="relative" data-testid="choice-row" data-choice-id={choice.id}>
                {renderHandle(choice)}
                <ButtonForm
                  initial={draftOf(choice, clip.id)}
                  isNew={false}
                  options={options}
                  onSave={(d) => save(choice.id, d)}
                  onCancel={() => setEditing(null)}
                  onDelete={() => {
                    useProject.getState().removeChoice(clip.id, choice.id);
                    setEditing(null);
                  }}
                />
              </Reorder.Item>
            ) : (
              <LinkRow
                key={choice.id}
                choice={choice}
                number={numbers[choice.targetClipId!]}
                targetName={targetNames[choice.targetClipId!]}
                handle={renderHandle(choice)}
                onEdit={() => setEditing(choice.id)}
              />
            ),
          )}
        </Reorder.Group>
      )}

      {editing === 'new' ? (
        <div className="relative">
          <ButtonForm initial={NEW_DRAFT} isNew options={options} onSave={(d) => save('new', d)} onCancel={() => setEditing(null)} />
        </div>
      ) : empty ? (
        <div className="relative">
          <button
            type="button"
            data-testid="button-add"
            onClick={() => setEditing('new')}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] text-[13px] font-medium text-fg transition-colors hover:border-white/20 hover:bg-white/[0.06]"
          >
            <Plus className="size-4" strokeWidth={1.75} />
            Add link
          </button>
        </div>
      ) : (
        editing === null &&
        clip.choices.length < MAX_CHOICES && (
          // A quieter way to add another link once the scene has one.
          <button
            type="button"
            data-testid="button-add-more"
            onClick={() => setEditing('new')}
            className="flex h-7 items-center gap-1.5 self-start rounded-md px-1 text-[12px] font-medium text-fg-muted transition-colors hover:text-fg"
          >
            <Plus className="size-3.5" strokeWidth={1.75} />
            Add link
          </button>
        )
      )}
    </div>
  );
}
