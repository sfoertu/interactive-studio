import { Check, Copy, Move, Pencil, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { editRuns, type ChoiceDesign } from '../../lib/choiceDesign';
import { ratioOf, useFitBox } from '../../lib/hooks';
import { beginGesture, endGesture } from '../../store/history';
import { choiceTitleRuns, MAX_CHOICES, useProject, type Choice } from '../../store/project';
import { ChoiceButtons } from '../ChoiceButtons';
import { useStudio } from './context';
import { measure, movedOffset, round3, type Boxes } from './geometry';

/** A rectangle in px relative to the stage frame. */
interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const rel = (r: DOMRect, frame: DOMRect): Rect => ({ left: r.left - frame.left, top: r.top - frame.top, width: r.width, height: r.height });
const DRAG_START = 4;

/** Duplicates a choice: same text, formatting, target, transition and stamp (not undoable, like adding one). */
export function duplicateChoice(clipId: string, choice: Choice) {
  const { addChoice, updateChoice } = useProject.getState();
  addChoice(clipId, choice.targetClipId, choice.label);
  const clip = useProject.getState().clips.find((c) => c.id === clipId);
  const copy = clip?.choices[clip.choices.length - 1];
  if (!copy || copy.id === choice.id) return null;
  updateChoice(clipId, copy.id, { title: choice.title, subtitle: choice.subtitle, stamp: choice.stamp, transition: choice.transition });
  return copy.id;
}

/**
 * The stage: the scene's last frame with its real choice buttons (the same ChoiceButtons as Preview), and the
 * direct-manipulation layer on top — click a button to select it, drag the choices to move them, drag a corner to
 * resize them, double-click a button to edit its title, and a floating toolbar for the selected choice.
 */
export function StudioStage({ shown, aspect }: { shown: ChoiceDesign; aspect: '16:9' | '9:16' }) {
  const { clip, clips, design, update, choice, select, frame, replayKey } = useStudio();
  const removeChoice = useProject((s) => s.removeChoice);
  const setChoiceTitle = useProject((s) => s.setChoiceTitle);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const box = useFitBox(stageRef, ratioOf(aspect));
  const [group, setGroup] = useState<Rect | null>(null);
  const [selRect, setSelRect] = useState<Rect | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dragging, setDragging] = useState<'move' | 'resize' | null>(null);
  const suppressClick = useRef(false);

  // Where the group and the selected button are, for the selection box, handles and toolbar.
  const sync = useCallback(() => {
    const el = frameRef.current;
    if (!el) return;
    const m = measure();
    setGroup(m ? rel(m.group, m.frame) : null);
    const btn = choice ? el.querySelector<HTMLElement>(`[data-testid="choice-button"][data-choice-id="${CSS.escape(choice.id)}"]`) : null;
    setSelRect(btn && m ? rel(btn.getBoundingClientRect(), m.frame) : null);
  }, [choice]);

  useLayoutEffect(() => {
    sync();
    // Entrance animations and late fonts change sizes after the first paint.
    const ids = [120, 400, 900, 1600].map((t) => window.setTimeout(sync, t));
    return () => ids.forEach(clearTimeout);
  }, [sync, shown, box.width, box.height, clip.choices, replayKey]);

  useEffect(() => {
    const el = frameRef.current?.querySelector('[data-testid="choice-group"]');
    if (!el) return;
    const ro = new ResizeObserver(() => sync());
    ro.observe(el);
    return () => ro.disconnect();
  }, [sync, box.width, clip.choices.length]);

  useEffect(() => setConfirmDelete(false), [choice?.id]);

  // ── Move: drag the buttons (or the grip). A press that does not move is a click (selects the button). ──
  const startMove = (e: ReactPointerEvent, fromGrip: boolean) => {
    if (e.button !== 0 || editing) return;
    const start = measure();
    if (!start) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const from = { x: design.offsetX, y: design.offsetY };
    let active = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      if (!active) {
        if (Math.hypot(dx, dy) < DRAG_START) return;
        active = true;
        beginGesture();
        setDragging('move');
      }
      const o = movedOffset(start, from, dx, dy);
      update({ offsetX: round3(o.offsetX), offsetY: round3(o.offsetY) });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (active) {
        endGesture();
        setDragging(null);
        // The release ends a drag, not a click on the button under it.
        if (!fromGrip) suppressClick.current = true;
        requestAnimationFrame(() => (suppressClick.current = false));
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // ── Resize: a corner scales the buttons about the group's centre. ──
  const startResize = (e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const start: Boxes | null = measure();
    if (!start) return;
    const cx = start.group.left + start.group.width / 2;
    const cy = start.group.top + start.group.height / 2;
    const d0 = Math.max(8, Math.hypot(e.clientX - cx, e.clientY - cy));
    const s0 = design.scale;
    beginGesture();
    setDragging('resize');
    const move = (ev: PointerEvent) => {
      const s = Math.min(1.6, Math.max(0.6, (s0 * Math.hypot(ev.clientX - cx, ev.clientY - cy)) / d0));
      update({ scale: Math.round(s * 100) / 100 });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      endGesture();
      setDragging(null);
      // A bigger group may now cross the frame edge: nudge it back inside.
      requestAnimationFrame(() => {
        const m = measure();
        if (!m) return;
        const o = movedOffset(m, { x: latestDesign().offsetX, y: latestDesign().offsetY }, 0, 0);
        if (o.offsetX !== latestDesign().offsetX || o.offsetY !== latestDesign().offsetY) update({ offsetX: round3(o.offsetX), offsetY: round3(o.offsetY) });
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  // The live design after a gesture (the closure's `design` is from when it started).
  const latest = useRef(design);
  latest.current = design;
  const latestDesign = () => latest.current;

  const choiceAt = (target: EventTarget | null) => (target as HTMLElement | null)?.closest<HTMLElement>('[data-testid="choice-button"]')?.dataset.choiceId;
  const editingChoice = editing ? clip.choices.find((c) => c.id === editing) : undefined;
  const editRect = editing
    ? (() => {
        const m = measure();
        const btn = frameRef.current?.querySelector<HTMLElement>(`[data-testid="choice-button"][data-choice-id="${CSS.escape(editing)}"]`);
        return m && btn ? rel(btn.getBoundingClientRect(), m.frame) : null;
      })()
    : null;

  const anchor = selRect ?? group;
  const groupTop = group?.top ?? anchor?.top ?? 0;
  const toolbarAbove = groupTop - 6 - 24 - 38 >= 4;
  const handles = group && !editing && clip.choices.length > 0;

  return (
    <div ref={stageRef} className="relative flex min-h-0 flex-1 items-center justify-center" data-testid="studio-stage">
      <div
        ref={frameRef}
        className="relative isolate overflow-hidden bg-black ring-1 ring-line"
        style={{ width: box.width, height: box.height, cursor: dragging === 'move' ? 'grabbing' : undefined }}
        data-testid="design-frame"
        onPointerDownCapture={(e) => {
          if ((e.target as HTMLElement).closest('[data-stage-ui]')) return;
          if ((e.target as HTMLElement).closest('[data-testid="choice-group"], [data-testid="choice-kicker"]')) startMove(e, false);
        }}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            e.stopPropagation();
            e.preventDefault();
            suppressClick.current = false;
          }
        }}
        onDoubleClick={(e) => {
          const id = choiceAt(e.target);
          if (!id) return;
          select(id);
          beginGesture();
          setEditing(id);
        }}
      >
        {(frame || clip.thumbnail) && (
          <img src={frame ?? clip.thumbnail} alt="" draggable={false} className="absolute inset-0 size-full object-contain" data-testid="design-last-frame" data-real={frame ? '1' : ''} />
        )}
        {box.width > 0 && clip.choices.length > 0 && (
          <ChoiceButtons
            playKey={`${replayKey}-${shown.timerSeconds}-${shown.font}-${shown.animation}-${shown.textAnimation}-${shown.animationSpeed}-${shown.stagger}-${shown.preset}-${aspect}`}
            choices={clip.choices}
            clips={clips}
            design={shown}
            width={box.width}
            height={box.height}
            selectedId={choice?.id}
            onChoose={(c) => select(c.id)}
          />
        )}

        {handles && (
          <div
            data-testid="stage-selection"
            className={`pointer-events-none absolute z-[6] rounded-[3px] border border-dashed transition-colors ${dragging ? 'border-accent' : 'border-accent/70'}`}
            style={{ left: group.left - 6, top: group.top - 6, width: group.width + 12, height: group.height + 12 }}
          >
            <button
              type="button"
              data-stage-ui
              aria-label="Move the choices (drag)"
              title="Drag to move the choices"
              data-testid="stage-move"
              onPointerDown={(e) => {
                e.preventDefault();
                startMove(e, true);
              }}
              className="pointer-events-auto absolute -top-[22px] left-0 flex h-[18px] cursor-grab items-center gap-1 rounded-t-[4px] bg-accent px-1.5 text-[10px] font-medium text-white active:cursor-grabbing"
            >
              <Move className="size-3" />
              Choices
            </button>
            {(['nw', 'ne', 'sw', 'se'] as const).map((c) => (
              <span
                key={c}
                data-stage-ui
                role="presentation"
                data-testid={`stage-resize-${c}`}
                title="Drag to resize the buttons"
                onPointerDown={startResize}
                className="pointer-events-auto absolute size-2.5 rounded-[2px] border border-accent bg-white shadow"
                style={{
                  left: c.endsWith('w') ? -5 : undefined,
                  right: c.endsWith('e') ? -5 : undefined,
                  top: c.startsWith('n') ? -5 : undefined,
                  bottom: c.startsWith('s') ? -5 : undefined,
                  cursor: c === 'nw' || c === 'se' ? 'nwse-resize' : 'nesw-resize',
                }}
              />
            ))}
            {dragging && (
              <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/75 px-1.5 py-0.5 text-[10px] tabular-nums text-white">
                {dragging === 'resize'
                  ? `${Math.round(design.scale * 100)}%`
                  : `X ${Math.round(design.offsetX * 100)}% · Y ${Math.round(design.offsetY * 100)}%`}
              </span>
            )}
          </div>
        )}

        {anchor && choice && !editing && !dragging && (
          <div
            data-stage-ui
            role="toolbar"
            aria-label={`Choice ${clip.choices.indexOf(choice) + 1} actions`}
            data-testid="stage-toolbar"
            className="absolute z-[7] flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-line-strong bg-elevated/95 p-0.5 shadow-xl shadow-black/50 backdrop-blur"
            style={{
              left: Math.min(Math.max(anchor.left + anchor.width / 2, 90), box.width - 90),
              // Above the selection box and its grip when there is room, else under the box.
              top: toolbarAbove ? groupTop - 6 - 24 - 38 : Math.min(box.height - 36, (group ? group.top + group.height + 6 : anchor.top + anchor.height) + 8),
            }}
          >
            <span className="max-w-[110px] truncate px-1.5 text-[11px] font-medium text-fg-muted">
              {clip.choices.indexOf(choice) + 1} · {choice.label || 'Untitled'}
            </span>
            <button
              type="button"
              aria-label="Edit text"
              title="Edit text (double-click a button)"
              data-testid="stage-edit"
              onClick={() => {
                beginGesture();
                setEditing(choice.id);
              }}
              className="flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-white/[0.08] hover:text-fg"
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label="Duplicate choice"
              title={clip.choices.length >= MAX_CHOICES ? `At most ${MAX_CHOICES} choices per scene` : 'Duplicate choice'}
              data-testid="stage-duplicate"
              disabled={clip.choices.length >= MAX_CHOICES}
              onClick={() => {
                const id = duplicateChoice(clip.id, choice);
                if (id) select(id);
              }}
              className="flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-white/[0.08] hover:text-fg disabled:opacity-40"
            >
              <Copy className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={confirmDelete ? 'Confirm delete' : 'Delete choice'}
              title={confirmDelete ? 'Click again to delete (cannot be undone)' : 'Delete choice'}
              data-testid="stage-delete"
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true);
                const next = clip.choices.find((c) => c.id !== choice.id);
                removeChoice(clip.id, choice.id);
                select(next?.id ?? null);
              }}
              className={`flex h-7 items-center justify-center gap-1 rounded-md px-1.5 ${
                confirmDelete ? 'bg-red-500/20 text-[11px] font-medium text-red-300' : 'w-7 text-fg-muted hover:bg-white/[0.08] hover:text-red-300'
              }`}
            >
              {confirmDelete ? <Check className="size-3.5" /> : <Trash2 className="size-3.5" />}
              {confirmDelete && 'Delete?'}
            </button>
          </div>
        )}

        {editingChoice && editRect && (
          <input
            autoFocus
            data-stage-ui
            data-inline-edit
            aria-label="Choice title"
            data-testid="stage-inline-edit"
            value={editingChoice.label}
            maxLength={80}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setChoiceTitle(clip.id, editingChoice.id, editRuns(choiceTitleRuns(editingChoice), e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            onBlur={() => {
              setEditing(null);
              endGesture();
            }}
            className="absolute z-[8] rounded-md border-2 border-accent bg-black/85 px-2 text-center text-[14px] font-medium text-white shadow-xl outline-none"
            style={{ left: editRect.left, top: editRect.top + editRect.height / 2 - 18, width: Math.max(160, editRect.width), height: 36 }}
          />
        )}
      </div>
    </div>
  );
}
