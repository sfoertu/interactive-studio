import { motion } from 'framer-motion';
import { Play, Plus, Timer } from 'lucide-react';
import { TEXT_ANIMATION_LABELS, type ChoiceDesign } from '../../lib/choiceDesign';
import { MAX_CHOICES, useProject } from '../../store/project';
import { useStudio } from './context';

const SPEED = { slow: 1.5, normal: 1, fast: 0.65 } as const;

/** About how long the choices take to come in (entrance + stagger + text), for the progress line. */
export function entranceSeconds(d: ChoiceDesign, n: number) {
  const sp = SPEED[d.animationSpeed] ?? 1;
  const entrance = d.animation === 'instant' ? 0 : 0.55 * sp;
  const text = d.textAnimation === 'instant' ? 0 : 0.8 * sp;
  return Math.max(0.3, entrance + Math.max(0, n - 1) * d.stagger + text);
}

/**
 * The strip under the stage: replay with a progress line for the entrance, the scene's choices (select, add), and the
 * timing at a glance. Not a timeline: the scene's clip timing stays in the Editor.
 */
export function StudioBar({ shown }: { shown: ChoiceDesign }) {
  const { clip, choice, select, replay, replayKey, offline, frame } = useStudio();
  const addChoice = useProject((s) => s.addChoice);
  const n = clip.choices.length;
  const secs = entranceSeconds(shown, n);
  const full = n >= MAX_CHOICES;
  return (
    <div className="flex shrink-0 flex-col gap-2 border-t border-line px-4 py-2.5" data-testid="studio-bar">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Replay animation"
          title="Replay the entrance and text animations"
          data-testid="studio-replay"
          onClick={replay}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.06] px-2.5 text-[12px] font-medium text-fg hover:bg-white/[0.1]"
        >
          <Play className="size-3.5" fill="currentColor" />
          Replay
        </button>
        <div className="relative h-1 min-w-[80px] flex-1 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden>
          <motion.span
            key={replayKey}
            className="absolute inset-y-0 left-0 rounded-full bg-accent"
            initial={{ width: '0%' }}
            animate={{ width: '100%' }}
            transition={{ duration: secs, ease: 'linear' }}
          />
        </div>
        <span className="shrink-0 text-[11px] tabular-nums text-fg-muted" data-testid="studio-timing">
          {secs.toFixed(1)} s · {TEXT_ANIMATION_LABELS[shown.textAnimation]}
          {shown.stagger > 0 && n > 1 ? ` · ${Math.round(shown.stagger * 1000)} ms stagger` : ''}
        </span>
        {shown.timerSeconds > 0 && (
          <span className="flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-fg-muted" title="Decision timer">
            <Timer className="size-3.5" />
            {shown.timerSeconds} s
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <span className="mr-1 shrink-0 text-[11px] text-fg-subtle">Choices</span>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto" role="tablist" aria-label="Choices in this scene">
          {clip.choices.map((c, i) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={choice?.id === c.id}
              data-testid={`studio-choice-${i + 1}`}
              onClick={() => select(c.id)}
              className={`flex h-7 max-w-[180px] shrink-0 items-center gap-1.5 rounded-md border px-2 text-[11px] ${
                choice?.id === c.id ? 'border-accent bg-accent/15 text-fg' : 'border-line text-fg-muted hover:text-fg'
              }`}
            >
              <span className="tabular-nums text-fg-subtle">{i + 1}</span>
              <span className="truncate">{c.label || 'Untitled'}</span>
            </button>
          ))}
          <button
            type="button"
            data-testid="studio-add-choice"
            disabled={full}
            title={full ? `At most ${MAX_CHOICES} choices per scene` : 'Add a choice to this scene'}
            onClick={() => {
              addChoice(clip.id);
              const added = useProject.getState().clips.find((c) => c.id === clip.id)?.choices.at(-1);
              if (added) select(added.id);
            }}
            className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-dashed border-line-strong px-2 text-[11px] text-fg-muted hover:text-fg disabled:opacity-40"
          >
            <Plus className="size-3.5" />
            Add Choice
          </button>
        </div>
        <span className="shrink-0 text-[10px] text-fg-subtle">
          {offline ? 'Media offline — showing the thumbnail.' : frame ? 'Last frame of this scene.' : ''} Double-click a button to edit it.
        </span>
      </div>
    </div>
  );
}
