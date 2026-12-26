import { ChevronRight, Settings2, X } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { linkedClips, type LinkedClip } from '../../lib/sceneOrder';
import { rangeForClip } from '../../lib/sequence';
import { formatTime } from '../../lib/time';
import { focusClip } from '../../store/player';
import { useElementSize } from '../../lib/hooks';
import { selectActiveClip, useProject, type Clip } from '../../store/project';
import { LinkBadge } from './LinkBadge';
import { LinkSettingsPopover } from './LinkControl';

export function useLinkedClips() {
  const clip = useProject(selectActiveClip);
  const clips = useProject((s) => s.clips);
  return useMemo(() => linkedClips(clip, clips), [clip, clips]);
}

/**
 * Beside the monitor (only when the selected clip has links): the clips it leads to, top-aligned in link order and
 * numbered 1, 2, 3… by position (the order of the buttons in Preview; renumbered when one is removed). Each card:
 * thumbnail with its number badge and duration, the video name below, and on hover Link Settings and an unlink ×.
 * Clicking a card selects that clip for editing.
 */
export function LinkedStrip() {
  const clip = useProject(selectActiveClip);
  const links = useLinkedClips();
  if (!clip || links.length === 0) return null;
  return <LinkedList clip={clip} links={links} />;
}

/** Height of one large card (aspect-video thumbnail of the w-52 column + name + gap), for choosing the layout. */
const LARGE_CARD_H = 142;

function LinkedList({ clip, links }: { clip: Clip; links: LinkedClip[] }) {
  const sequence = useProject((s) => s.sequence);
  const listRef = useRef<HTMLUListElement>(null);
  const { height } = useElementSize(listRef);
  // Large cards while they all fit; otherwise compact rows (small thumbnail, name and duration beside it).
  const compact = height > 0 && links.length * LARGE_CARD_H + 22 > height;
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const cards = useRef(new Map<string, HTMLLIElement>());
  const closeSettings = useCallback(() => setSettingsFor(null), []);
  const open = links.find((l) => l.choice.id === settingsFor);

  return (
    <section data-testid="link-strip" aria-label={`Clips ${clip.name} leads to`} className="flex h-full w-52 shrink-0 flex-col">
      <p className="flex items-center gap-1 pb-1 pl-2.5 text-[11px] font-medium text-fg-muted">
        Leads to
        <ChevronRight className="size-3.5 text-fg-subtle" strokeWidth={1.75} />
      </p>
      {/* Padding inside the scroll area keeps the corner badge and the × from being clipped. */}
      <ul ref={listRef} data-compact={compact || undefined} className={`flex min-h-0 flex-1 flex-col overflow-y-auto pb-3 pl-2.5 pr-2 pt-2.5 ${compact ? 'gap-2.5' : 'gap-3'}`}>
        {links.map(({ choice, target, number }) => {
          const { inPoint, outPoint, speed } = rangeForClip(target, sequence);
          const label = choice.label || 'Untitled button';
          return (
            <li
              key={choice.id}
              ref={(el) => {
                if (el) cards.current.set(choice.id, el);
                else cards.current.delete(choice.id);
              }}
              className="group relative shrink-0"
              data-testid="link-thumb"
              data-target={target.id}
              data-number={number}
            >
              <button
                type="button"
                onClick={() => focusClip(target.id)}
                aria-label={`Link ${number}: edit ${target.name} (button “${label}”)`}
                title={`${target.name}, button “${label}”`}
                className={`w-full rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  compact ? 'flex items-center gap-2.5 rounded-lg p-1 hover:bg-white/[0.04]' : 'block'
                }`}
              >
                <span
                  className={`relative block aspect-video shrink-0 overflow-hidden rounded-lg bg-black ring-1 ring-line-strong transition-shadow group-hover:ring-white/30 ${
                    compact ? 'w-24 rounded-md' : 'w-full'
                  }`}
                >
                  {target.thumbnail && <img src={target.thumbnail} alt="" draggable={false} className="size-full object-cover" />}
                  {!compact && (
                    <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-fg backdrop-blur">
                      {formatTime((outPoint - inPoint) / speed)}
                    </span>
                  )}
                </span>
                {compact ? (
                  <span className="min-w-0 flex-1 pr-1">
                    <span data-testid="link-thumb-name" className="block truncate text-[12px] font-medium text-fg">
                      {target.name}
                    </span>
                    <span className="block text-[11px] tabular-nums text-fg-muted">{formatTime((outPoint - inPoint) / speed)}</span>
                  </span>
                ) : (
                  <span data-testid="link-thumb-name" className="mt-1.5 block truncate px-0.5 text-[12px] font-medium text-fg">
                    {target.name}
                  </span>
                )}
              </button>
              <span aria-hidden data-testid="link-thumb-number" className={`pointer-events-none absolute ${compact ? '-left-1 -top-1' : '-left-2.5 -top-2.5'}`}>
                <LinkBadge number={number} size={compact ? 'md' : 'lg'} />
              </span>
              <button
                type="button"
                data-testid="link-thumb-settings"
                aria-label={`Link Settings for ${target.name}`}
                aria-expanded={settingsFor === choice.id}
                title="Link Settings"
                onClick={() => setSettingsFor((id) => (id === choice.id ? null : choice.id))}
                className={`absolute -top-1.5 right-6 flex size-6 items-center justify-center rounded-full border border-white/15 bg-[#141417]/90 text-fg-muted backdrop-blur transition-opacity hover:text-fg group-hover:opacity-100 focus-visible:opacity-100 ${
                  settingsFor === choice.id ? 'text-fg opacity-100' : 'opacity-0'
                }`}
              >
                <Settings2 className="size-3.5" strokeWidth={1.75} />
              </button>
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
      {open && (
        <LinkSettingsPopover
          key={open.choice.id}
          clip={clip}
          link={open.choice}
          number={open.number}
          anchor={cards.current.get(open.choice.id) ?? null}
          onClose={closeSettings}
        />
      )}
    </section>
  );
}
