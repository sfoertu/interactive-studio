import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Maximize,
  Minus,
  Pause,
  Play,
  Plus,
  Redo2,
  Scissors,
  SkipBack,
  SkipForward,
  Undo2,
  Volume2,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { redoEdit, splitAtPlayhead, undoEdit } from '../../lib/commands';
import { getLayout, itemAt, splitCheck, useTimelineLayout } from '../../lib/sequence';
import { formatTime, roundTenth } from '../../lib/time';
import { playheadSource, player, seekToTrimEdge, usePlayer } from '../../store/player';
import { useHistory } from '../../store/history';
import { useMedia } from '../../store/media';
import { MAX_ZOOM, useProject, type AspectRatio } from '../../store/project';
import { Tooltip } from '../ui';
import { LinkControl } from './LinkControl';
import { LinkedStrip, useLinkedClips } from './LinkedStrip';
import { Monitor } from './Monitor';
import { Timeline } from './Timeline';

/** Sets the In or Out point of the clip under the playhead to the playhead's source frame. */
function mark(edge: 'in' | 'out') {
  const src = playheadSource();
  if (!src) return;
  const store = useProject.getState();
  player.pause();
  store.selectItem(src.item.id);
  store.setTrim(src.item.id, edge === 'in' ? { inPoint: roundTenth(src.time) } : { outPoint: roundTenth(src.time) });
  seekToTrimEdge(src.item.id, edge);
}
export const markIn = () => mark('in');
export const markOut = () => mark('out');

/** Jumps to the start of the current clip, or the previous one when already at its start. */
export function previousClip() {
  const layout = getLayout();
  const t = usePlayer.getState().currentTime;
  const item = itemAt(layout, t);
  if (!item) return;
  const prev = layout.items[item.index - 1];
  player.seek(t - item.start > 0.25 || !prev ? item.start : prev.start);
}

export function nextClip() {
  const layout = getLayout();
  const item = itemAt(layout, usePlayer.getState().currentTime);
  if (!item) return;
  player.seek(layout.items[item.index + 1]?.start ?? layout.total);
}

function TransportBar({ enabled }: { enabled: boolean }) {
  const layout = useTimelineLayout();
  const hasItems = layout.items.length > 0;
  const aspect = useProject((s) => s.aspectRatio);
  const setAspect = useProject((s) => s.setAspectRatio);
  const playing = usePlayer((s) => s.playing);
  const currentTime = usePlayer((s) => s.currentTime);

  const roundBtn =
    'flex size-9 items-center justify-center rounded-full text-fg transition-colors hover:bg-white/10 disabled:text-fg-subtle disabled:hover:bg-transparent';

  return (
    <div className="grid h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4">
      <div className="flex min-w-0 items-center gap-1.5">
      <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Aspect ratio">
        {(['16:9', '9:16'] as AspectRatio[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setAspect(r)}
            aria-pressed={aspect === r}
            className={`h-7 rounded-md border px-2.5 text-[12px] font-medium tabular-nums transition-colors ${
              aspect === r
                ? 'border-accent bg-accent/15 text-fg'
                : 'border-line text-fg-muted hover:border-line-strong hover:text-fg'
            }`}
          >
            {r}
          </button>
        ))}
      </div>
        <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-line" />
        {/* Which clip the selected clip leads to (interactive stories), and that link's button settings. */}
        <LinkControl />
      </div>

      <div className="flex items-center gap-2">
        <Tooltip label="Previous clip" side="top">
          <button type="button" className={roundBtn} disabled={!enabled} onClick={previousClip} aria-label="Previous clip">
            <SkipBack className="size-4 fill-current" />
          </button>
        </Tooltip>
        <Tooltip label={playing ? 'Pause (Space)' : 'Play (Space)'} side="top">
          <button
            type="button"
            className={`${roundBtn} size-10`}
            disabled={!enabled}
            onClick={() => player.toggle()}
            aria-label={playing ? 'Pause' : 'Play'}
          >
            {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 translate-x-px fill-current" />}
          </button>
        </Tooltip>
        <Tooltip label="Next clip" side="top">
          <button type="button" className={roundBtn} disabled={!enabled} onClick={nextClip} aria-label="Next clip">
            <SkipForward className="size-4 fill-current" />
          </button>
        </Tooltip>
      </div>

      <p className="justify-self-end text-[13px] tabular-nums">
        <span data-testid="current-time" className={hasItems ? 'font-semibold text-fg' : 'text-fg-subtle'}>
          {formatTime(hasItems ? currentTime : 0)}
        </span>
        <span className="text-fg-subtle"> / </span>
        <span data-testid="total-time" className="text-fg-muted">{formatTime(layout.total)}</span>
      </p>
    </div>
  );
}

function ToolButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  tooltip,
  active,
}: {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  tooltip: ReactNode;
  active?: boolean;
}) {
  return (
    <Tooltip label={tooltip} side="top">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={active}
        aria-label={label}
        className={`flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[13px] @[50rem]:px-2.5 transition-colors ${active ? 'bg-accent/15 text-blue-200' : 'text-fg'} hover:bg-white/[0.06] disabled:text-fg-subtle disabled:hover:bg-transparent`}
      >
        <Icon className="size-4" strokeWidth={1.75} />
        {/* Labels give way to icons (names stay in the tooltip) when the centre column is narrow. */}
        <span className="hidden @[50rem]:inline">{label}</span>
      </button>
    </Tooltip>
  );
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const mod = isMac ? '⌘' : 'Ctrl+';

function IconButton({ icon: Icon, label, onClick, disabled }: { icon: LucideIcon; label: string; onClick: () => void; disabled: boolean }) {
  return (
    <Tooltip label={label} side="top">
      <button
        type="button"
        aria-label={label.replace(/ \(.*\)$/, '')}
        onClick={onClick}
        disabled={disabled}
        className="flex size-8 items-center justify-center rounded-md text-fg transition-colors hover:bg-white/[0.06] disabled:text-fg-subtle disabled:hover:bg-transparent"
      >
        <Icon className="size-4" strokeWidth={1.75} />
      </button>
    </Tooltip>
  );
}

function Toolbar({ enabled }: { enabled: boolean }) {
  const playing = usePlayer((s) => s.playing);
  const time = usePlayer((s) => s.currentTime);
  const layout = useTimelineLayout();
  const selectedItemId = useProject((s) => s.selectedItemId);
  const { canUndo, canRedo } = useHistory();
  // Split targets the selected copy when the playhead is over it, else the copy under the playhead.
  const sel = layout.items.find((i) => i.id === selectedItemId) ?? null;
  const target = sel && time >= sel.start && time <= sel.end ? sel : itemAt(layout, time);
  const split = splitCheck(layout, target, time);
  const leftPanel = useMedia((s) => s.leftPanel);
  const openSection = (section: 'audio') => {
    if (!sel && target) useProject.getState().selectItem(target.id);
    useMedia.getState().focusInspector(section);
  };
  const zoom = useProject((s) => s.timelineZoom);
  const setZoom = useProject((s) => s.setTimelineZoom);
  const pct = ((zoom - 1) / (MAX_ZOOM - 1)) * 100;

  return (
    <div className="@container flex h-12 min-w-0 shrink-0 items-center gap-1 border-t border-line px-3">
      <ToolButton
        icon={playing ? Pause : Play}
        label={playing ? 'Pause' : 'Play'}
        onClick={() => player.toggle()}
        disabled={!enabled}
        tooltip="Play the timeline (Space)"
      />
      <ToolButton
        icon={Scissors}
        label="Split"
        onClick={() => splitAtPlayhead(target?.id)}
        disabled={!enabled || !split.ok}
        tooltip={enabled ? split.reason : 'Add clips to the timeline first'}
      />
      <ToolButton icon={ArrowLeftToLine} label="Trim Start" onClick={markIn} disabled={!enabled} tooltip="Trim the clip's start to the playhead (I)" />
      <ToolButton icon={ArrowRightToLine} label="Trim End" onClick={markOut} disabled={!enabled} tooltip="Trim the clip's end to the playhead (O)" />
      <ToolButton
        icon={WandSparkles}
        label="Effects"
        active={leftPanel === 'effects'}
        onClick={() => useMedia.getState().setLeftPanel(leftPanel === 'effects' ? 'media' : 'effects')}
        tooltip={leftPanel === 'effects' ? 'Back to Media' : 'Open the effects library'}
      />
      <ToolButton icon={Volume2} label="Audio" onClick={() => openSection('audio')} disabled={!enabled} tooltip="Volume, mute and fades of the selected clip" />
      <span className="mx-1 h-5 w-px bg-line" aria-hidden />
      <IconButton icon={Undo2} label={`Undo (${mod}Z)`} onClick={undoEdit} disabled={!canUndo} />
      <IconButton icon={Redo2} label={`Redo (${mod}${isMac ? '⇧Z' : 'Shift+Z'})`} onClick={redoEdit} disabled={!canRedo} />

      <div className="ml-auto flex min-w-0 items-center gap-2">
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => setZoom(zoom / 1.5)}
          disabled={zoom <= 1}
          className="rounded-md p-1.5 text-fg-muted hover:bg-white/[0.06] hover:text-fg disabled:text-fg-subtle disabled:hover:bg-transparent"
        >
          <Minus className="size-4" />
        </button>
        <input
          type="range"
          className="range w-16 min-w-0 @[50rem]:w-28"
          min={1}
          max={MAX_ZOOM}
          step={0.1}
          value={zoom}
          aria-label="Timeline zoom"
          onChange={(e) => setZoom(Number(e.target.value))}
          style={{ '--pct': `${pct}%` } as CSSProperties}
        />
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => setZoom(zoom * 1.5)}
          disabled={zoom >= MAX_ZOOM}
          className="rounded-md p-1.5 text-fg-muted hover:bg-white/[0.06] hover:text-fg disabled:text-fg-subtle disabled:hover:bg-transparent"
        >
          <Plus className="size-4" />
        </button>
        <span className="mx-1 h-5 w-px bg-line" aria-hidden />
        <ToolButton icon={Maximize} label="Fit" onClick={() => setZoom(1)} tooltip="Fit the whole timeline" />
      </div>
    </div>
  );
}

export function EditorView() {
  const enabled = useTimelineLayout().items.length > 0;

  const hasLinks = useLinkedClips().length > 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* The monitor, and beside it (only when the selected clip has links) the clips it leads to. */}
      <div className="flex min-h-0 flex-1 gap-4 px-5 pt-4">
        <div className="min-w-0 flex-1">
          <Monitor align={hasLinks ? 'start' : 'center'} />
        </div>
        <LinkedStrip />
      </div>
      <TransportBar enabled={enabled} />
      <Toolbar enabled={enabled} />
      <Timeline />
    </div>
  );
}
