import { ChevronRight, X } from 'lucide-react';
import { useMemo } from 'react';
import { clipNumbers } from '../../lib/sceneOrder';
import { rangeForClip } from '../../lib/sequence';
import { formatTime } from '../../lib/time';
import { focusClip } from '../../store/player';
import { linkTarget, selectActiveClip, useProject, type Choice, type Clip } from '../../store/project';

export interface LinkedClip {
  choice: Choice;
  target: Clip;
  number: number;
}

/** The selected clip's links that lead to another clip, sorted by that clip's number (2, 3, 4…). */
export function linkedClips(clip: Clip | null, clips: readonly Clip[]): LinkedClip[] {
  if (!clip) return [];
  const numbers = clipNumbers(clips);
  return clip.choices
    .flatMap((choice) => {
      const id = linkTarget(clip, choice, clips);
      const target = id ? clips.find((c) => c.id === id) : undefined;
      return target ? [{ choice, target, number: numbers[target.id] }] : [];
    })
    .sort((a, b) => a.number - b.number);
}

export function useLinkedClips() {
  const clip = useProject(selectActiveClip);
  const clips = useProject((s) => s.clips);
  return useMemo(() => linkedClips(clip, clips), [clip, clips]);
}

/**
 * Beside the monitor (only when the selected clip has links): the clips it leads to, top-aligned and sorted by
 * number — thumbnail with its number badge and duration, the video name below, an unlink × on hover. Clicking a card
 * selects that clip for editing.
 */
export function LinkedStrip() {
  const clip = useProject(selectActiveClip);
  const sequence = useProject((s) => s.sequence);
  const links = useLinkedClips();
  if (!clip || links.length === 0) return null;

  return (
    <section data-testid="link-strip" aria-label={`Clips ${clip.name} leads to`} className="flex h-full w-52 shrink-0 flex-col">
      <p className="flex items-center gap-1 pb-1 pl-2.5 text-[11px] font-medium text-fg-muted">
        Leads to
        <ChevronRight className="size-3.5 text-fg-subtle" strokeWidth={1.75} />
      </p>
      {/* Padding inside the scroll area keeps the corner badge and the × from being clipped. */}
      <ul className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-3 pl-2.5 pr-2 pt-2.5">
        {links.map(({ choice, target, number }) => {
          const { inPoint, outPoint, speed } = rangeForClip(target, sequence);
          const label = choice.label || 'Untitled button';
          return (
            <li key={choice.id} className="group relative shrink-0" data-testid="link-thumb" data-target={target.id} data-number={number}>
              <button
                type="button"
                onClick={() => focusClip(target.id)}
                aria-label={`Edit clip ${number}, ${target.name} (button “${label}”)`}
                title={`${number} · ${target.name} — button “${label}”`}
                className="block w-full rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="relative block aspect-video w-full overflow-hidden rounded-lg bg-black ring-1 ring-line-strong transition-shadow group-hover:ring-white/30">
                  {target.thumbnail && <img src={target.thumbnail} alt="" draggable={false} className="size-full object-cover" />}
                  <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-fg backdrop-blur">
                    {formatTime((outPoint - inPoint) / speed)}
                  </span>
                </span>
                <span data-testid="link-thumb-name" className="mt-1.5 block truncate px-0.5 text-[12px] font-medium text-fg">
                  {target.name}
                </span>
              </button>
              <span
                aria-hidden
                className="pointer-events-none absolute -left-2.5 -top-2.5 flex size-7 items-center justify-center rounded-full border-2 border-black bg-[#1e3a8a] text-[12px] font-bold tabular-nums text-white shadow-[0_2px_8px_rgba(0,0,0,0.5)]"
              >
                {number}
              </span>
              <button
                type="button"
                data-testid="link-thumb-unlink"
                aria-label={`Unlink ${target.name}`}
                title="Unlink"
                onClick={() => useProject.getState().removeChoice(clip.id, choice.id)}
                className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full border border-white/15 bg-[#141417]/90 text-fg-muted opacity-0 backdrop-blur transition-opacity hover:text-fg group-hover:opacity-100 focus-visible:opacity-100"
              >
                <X className="size-3.5" strokeWidth={2} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
