import { Reorder, useDragControls } from 'framer-motion';
import { ArrowRight, ChevronDown, GripVertical, Palette, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { beginGesture, endGesture } from '../../store/history';
import { useMedia } from '../../store/media';
import { MAX_CHOICES, useProject, type Choice, type Clip } from '../../store/project';
import { ChoiceTransitionControl } from '../ChoiceTransitionControl';
import { Tooltip } from '../ui';

/** Typing a label is one undo step from focus to blur (closed safely if the row unmounts). */
function useFocusGesture() {
  const active = useRef(false);
  useEffect(
    () => () => {
      if (active.current) endGesture();
    },
    [],
  );
  return {
    onFocus: () => {
      if (active.current) return;
      active.current = true;
      beginGesture();
    },
    onBlur: () => {
      if (!active.current) return;
      active.current = false;
      endGesture();
    },
  };
}

function ChoiceRow({ choice, clip, clips }: { choice: Choice; clip: Clip; clips: Clip[] }) {
  const controls = useDragControls();
  const labelGesture = useFocusGesture();
  const updateChoice = useProject((s) => s.updateChoice);
  const removeChoice = useProject((s) => s.removeChoice);
  const targetMissing = !choice.targetClipId || !clips.some((c) => c.id === choice.targetClipId);

  return (
    <Reorder.Item
      value={choice}
      dragListener={false}
      dragControls={controls}
      className="rounded-xl border border-line bg-raised p-2"
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label="Drag to reorder"
          onPointerDown={(e) => controls.start(e)}
          className="cursor-grab touch-none rounded p-0.5 text-fg-subtle hover:text-fg-muted active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </button>
        <input
          value={choice.label}
          placeholder="Choice label"
          aria-label="Choice label"
          maxLength={60}
          {...labelGesture}
          onChange={(e) => updateChoice(clip.id, choice.id, { label: e.target.value })}
          className="h-8 min-w-0 flex-1 rounded-md border border-line-strong bg-panel px-2 text-[13px] text-fg outline-none placeholder:text-fg-subtle focus:border-accent"
        />
        <button
          type="button"
          aria-label={`Delete choice ${choice.label}`}
          onClick={() => removeChoice(clip.id, choice.id)}
          className="rounded-md p-1.5 text-fg-subtle hover:bg-white/[0.06] hover:text-fg"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 pl-[26px] pr-[34px]">
        <ArrowRight className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
        <div className="relative min-w-0 flex-1">
          <select
            aria-label="Target clip"
            value={targetMissing ? '' : (choice.targetClipId ?? '')}
            onChange={(e) => updateChoice(clip.id, choice.id, { targetClipId: e.target.value || null })}
            className={`h-8 w-full appearance-none truncate rounded-md border bg-panel pl-2 pr-7 text-[13px] outline-none focus:border-accent ${
              targetMissing ? 'border-amber-400/40 text-fg-subtle' : 'border-line-strong text-fg'
            }`}
          >
            <option value="" disabled>
              Choose target clip…
            </option>
            {clips.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id === clip.id ? `${c.name} (this scene)` : c.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-muted" />
        </div>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 pl-[26px] pr-[34px]">
        <span className="w-[14px] shrink-0 text-[10px] text-fg-subtle" aria-hidden>
          ⤳
        </span>
        <ChoiceTransitionControl clipId={clip.id} choice={choice} />
      </div>
      {targetMissing && (
        <p className="mt-1.5 pl-[26px] text-[11px] text-amber-300/90">No target yet — hidden in Preview.</p>
      )}
    </Reorder.Item>
  );
}

export function ChoicesEditor({ clip }: { clip: Clip }) {
  const clips = useProject((s) => s.clips);
  const addChoice = useProject((s) => s.addChoice);
  const reorderChoices = useProject((s) => s.reorderChoices);
  const full = clip.choices.length >= MAX_CHOICES;

  return (
    <div className="flex flex-col gap-2">
      {clip.choices.length === 0 && (
        <p className="rounded-lg border border-dashed border-line-strong px-3 py-2.5 text-[12px] text-fg-muted">
          No choices — Preview continues with the next clip on the timeline.
        </p>
      )}
      <Reorder.Group
        axis="y"
        values={clip.choices}
        onReorder={(next) => reorderChoices(clip.id, next)}
        className="flex flex-col gap-2"
      >
        {clip.choices.map((choice) => (
          <ChoiceRow key={choice.id} choice={choice} clip={clip} clips={clips} />
        ))}
      </Reorder.Group>
      <Tooltip label={full ? `Up to ${MAX_CHOICES} choices per scene` : 'Add a choice shown when this scene ends'} side="top" className="w-full">
        <button
          type="button"
          disabled={full}
          onClick={() => addChoice(clip.id)}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-accent text-[13px] font-medium text-blue-300 transition-colors hover:bg-accent/10 disabled:border-line disabled:text-fg-subtle disabled:hover:bg-transparent"
        >
          <Plus className="size-4" />
          Add Choice
        </button>
      </Tooltip>
      <Tooltip label={clip.choices.length ? 'Style the buttons viewers see at the end of this scene' : 'Add a choice to design its buttons'} side="top" className="w-full">
        <button
          type="button"
          data-testid="design-choices"
          disabled={clip.choices.length === 0}
          onClick={() => useMedia.getState().setChoiceDesignClip(clip.id)}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-line-strong text-[13px] font-medium text-fg transition-colors hover:bg-white/[0.05] disabled:text-fg-subtle disabled:hover:bg-transparent"
        >
          <Palette className="size-4" />
          Design Choices
        </button>
      </Tooltip>
    </div>
  );
}
