import { Check, Crop, Crosshair } from 'lucide-react';
import { useEffect } from 'react';
import { useTimelineLayout } from '../../lib/sequence';
import { formatTime } from '../../lib/time';
import { usePlayer } from '../../store/player';
import { MIN_TRIM } from '../../store/project';
import { applyTrim, cancelTrim, dropTrim, focusTrimEdge, setTrimEdge, trimPlayheadTime, useTrim, type TrimEdge } from '../../store/trim';
import { TimeInput } from '../inspector/TimeInput';
import { Tooltip } from '../ui';

/**
 * Trim Mode's bar (in place of the timeline toolbar): exact Start / End of the kept range — typed, stepped ±0.1 s
 * or taken from the playhead — then Apply Trim or Cancel. The timeline shows the same range as amber brackets.
 */
export function TrimBar() {
  const session = useTrim((s) => s.session);
  const layout = useTimelineLayout();
  usePlayer((s) => s.currentTime); // "Use playhead" follows the playhead
  const item = session ? layout.items.find((i) => i.id === session.itemId) : undefined;

  // The copy was removed (or another project opened): leave Trim Mode without touching anything.
  useEffect(() => {
    if (session && !item) dropTrim();
  }, [session, item]);
  if (!session || !item) return null;

  const playhead = trimPlayheadTime();
  const field = (edge: TrimEdge) => {
    const value = edge === 'in' ? item.inPoint : item.outPoint;
    const usable =
      playhead !== null && (edge === 'in' ? playhead <= item.outPoint - MIN_TRIM : playhead >= item.inPoint + MIN_TRIM) && Math.abs(playhead - value) > 1e-3;
    const active = session.edge === edge;
    const name = edge === 'in' ? 'Start' : 'End';
    return (
      <div className="flex items-center gap-1.5" onFocusCapture={() => focusTrimEdge(edge)} data-testid={`trim-field-${edge}`}>
        <span className={`flex items-center gap-1.5 text-[12px] font-medium ${active ? 'text-fg' : 'text-fg-muted'}`}>
          <span className={`size-2 rounded-full ${active ? 'bg-amber-400' : 'border border-amber-400/60'}`} aria-hidden />
          {name}
        </span>
        <div className="w-[6.5rem]">
          <TimeInput label={`Trim ${name.toLowerCase()}`} value={value} onCommit={(t) => setTrimEdge(edge, t)} />
        </div>
        <Tooltip label={usable ? `Set ${name} to the playhead (${formatTime(playhead!)})` : 'Move the playhead onto this clip first'}>
          <button
            type="button"
            aria-label={`Set ${name} to the playhead`}
            disabled={!usable}
            onClick={() => playhead !== null && setTrimEdge(edge, playhead)}
            className="rounded-md p-1.5 text-fg-muted hover:bg-white/[0.06] hover:text-fg disabled:text-fg-subtle disabled:hover:bg-transparent"
          >
            <Crosshair className="size-4" />
          </button>
        </Tooltip>
      </div>
    );
  };

  return (
    <div data-testid="trim-bar" className="@container flex h-12 min-w-0 shrink-0 items-center gap-4 border-t border-line bg-amber-400/[0.04] px-3">
      <span className="flex min-w-0 items-center gap-2 text-[12px] font-semibold text-fg">
        <Crop className="size-4 shrink-0 text-amber-400" />
        <span className="shrink-0">Trim</span>
        <span className="hidden max-w-40 truncate font-normal text-fg-muted @[44rem]:inline">{item.clip.name}</span>
      </span>
      {field('in')}
      {field('out')}
      <span className="hidden whitespace-nowrap text-[12px] text-fg-muted @[58rem]:inline" data-testid="trim-keeps">
        Keeps <span className="tabular-nums text-fg">{formatTime(item.outPoint - item.inPoint)}</span> of{' '}
        <span className="tabular-nums">{formatTime(item.clip.duration)}</span>
      </span>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <Tooltip label="Back out without changes (Esc)">
          <button
            type="button"
            data-testid="trim-cancel"
            onClick={cancelTrim}
            className="h-8 whitespace-nowrap rounded-lg px-3 text-[12px] font-medium text-fg-muted hover:bg-white/[0.06] hover:text-fg"
          >
            Cancel
          </button>
        </Tooltip>
        <Tooltip label="Keep this range (Enter)">
          <button
            type="button"
            data-testid="trim-apply"
            onClick={applyTrim}
            className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3 text-[12px] font-semibold text-white hover:bg-blue-500"
          >
            <Check className="size-3.5" />
            Apply Trim
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
