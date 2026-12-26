import {
  ArrowLeftToLine,
  ArrowRightToLine,
  ChevronDown,
  ChevronUp,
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
import { lazy, Suspense, useRef } from 'react';
import { ratioOf, useElementSize } from '../../lib/hooks';
import type { CSSProperties, ReactNode } from 'react';
import { redoEdit, splitAtPlayhead, undoEdit } from '../../lib/commands';
import { getLayout, itemAt, splitCheck, useTimelineLayout } from '../../lib/sequence';
import { audioSplitCheck } from '../../lib/audio';
import { formatTime } from '../../lib/time';
import { player, usePlayer } from '../../store/player';
import { useHistory } from '../../store/history';
import { useMedia } from '../../store/media';
import { MAX_ZOOM, useProject, type AspectRatio } from '../../store/project';
import { Tooltip } from '../ui';
import { LinkedStrip, useBranchPanelVisible } from './LinkedStrip';
import { LevelBar } from './LevelBar';
import { Monitor } from './Monitor';
import { AudioPanel } from './AudioPanel';
import { Timeline } from './Timeline';
import { TrimBar } from './TrimBar';
import { openTrim, useTrim } from '../../store/trim';

/** Trim Start / Trim End: open Trim Mode on that edge (never a cut at the playhead on one click). */
export const markIn = () => openTrim('in');
export const markOut = () => openTrim('out');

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

      <div className="flex min-w-0 items-center justify-end gap-3">
      <p className="shrink-0 text-[13px] tabular-nums">
        <span data-testid="current-time" className={hasItems ? 'font-semibold text-fg' : 'text-fg-subtle'}>
          {formatTime(hasItems ? currentTime : 0)}
        </span>
        <span className="text-fg-subtle"> / </span>
        <span data-testid="total-time" className="text-fg-muted">{formatTime(layout.total)}</span>
      </p>
      </div>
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
  const audioId = useMedia((s) => s.selectedAudioId);
  const audioSel = useProject((s) => s.audioClips.find((a) => a.id === audioId) ?? null);
  // With an audio clip selected, Split cuts that clip.
  const split = audioSel ? audioSplitCheck(audioSel, time) : splitCheck(layout, target, time);
  const leftPanel = useMedia((s) => s.leftPanel);
  const openSection = (section: 'audio') => {
    if (!sel && target) useProject.getState().selectItem(target.id);
    useMedia.getState().focusInspector(section);
  };
  const zoom = useProject((s) => s.timelineZoom);
  // Zoom and Fit re-fit the timeline span to the sequence; trims and other cuts never do (the clip shrinks in place).
  const setZoom = (z: number) => {
    useProject.getState().setTimelineZoom(z);
    useMedia.getState().setTimelineSpan(null);
  };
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
        onClick={() => splitAtPlayhead(audioSel ? null : target?.id)}
        disabled={!enabled || !split.ok}
        tooltip={enabled ? split.reason : 'Add clips to the timeline first'}
      />
      <ToolButton icon={ArrowLeftToLine} label="Trim Start" onClick={markIn} disabled={!enabled} tooltip="Set where the clip starts (I)" />
      <ToolButton icon={ArrowRightToLine} label="Trim End" onClick={markOut} disabled={!enabled} tooltip="Set where the clip ends (O)" />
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

/** Story Tree, loaded the first time it is opened (React Flow is a separate chunk). */
const StoryTreeView = lazy(() => import('./StoryTreeView'));

/**
 * With Story Flow open the monitor is a compact side preview: about a third of the centre (MONITOR_SHARE), between
 * MONITOR_MIN and MONITOR_MAX px wide and never taller than the area, and the Story Flow list takes the rest.
 */
const MONITOR_SHARE = 0.3;
const MONITOR_MIN = 200;
const MONITOR_MAX = 280;

/**
 * Timeline track area height (px): its natural height (ruler, overlay, effects, V1, A1) and the collapsed height, which
 * still shows V1 in full (only A1 scrolls into view). Story Flow opens with the timeline collapsed so the monitor and
 * the level list get the room. The monitor row keeps `min(340px, 38vh)`; when the window is shorter the timeline
 * gives way first, down to the collapsed height.
 */
/** Natural height: ruler, overlay, effects, V1, A1 and the empty audio lane that takes new audio clips. */
const TL_FULL = 288;
const TL_MIN = 200;
const TL_FLOW = TL_MIN;

/**
 * Between the monitor row and the timeline: drag to resize the timeline, double-click / Enter or the chevron to
 * collapse or expand it, arrow keys to nudge. The size is kept for the session.
 */
function TimelineSplitter({ height, target }: { height: number; target: React.RefObject<HTMLDivElement | null> }) {
  const drag = useRef<{ y: number; h: number } | null>(null);
  const set = (h: number) => useMedia.getState().setTimelineHeight(Math.round(Math.max(TL_MIN, Math.min(TL_FULL, h))));
  const actual = () => target.current?.getBoundingClientRect().height ?? height;
  const collapsed = height <= TL_MIN + 4;
  const toggle = () => set(actual() > TL_MIN + 8 ? TL_MIN : TL_FULL);
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize the timeline"
      aria-valuemin={TL_MIN}
      aria-valuemax={TL_FULL}
      aria-valuenow={Math.round(height)}
      tabIndex={0}
      data-testid="timeline-splitter"
      title="Drag to resize the timeline · double-click to collapse or expand"
      onPointerDown={(e) => {
        if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, h: actual() };
      }}
      onPointerMove={(e) => {
        if (drag.current) set(drag.current.h - (e.clientY - drag.current.y));
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={(e) => {
        if (!(e.target as HTMLElement).closest('button')) toggle();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          set(actual() + (e.key === 'ArrowUp' ? 16 : -16));
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      }}
      className="group relative flex h-3 shrink-0 cursor-row-resize touch-none items-center justify-center border-t border-line outline-none focus-visible:bg-accent/10"
    >
      <span aria-hidden className="h-1 w-10 rounded-full bg-white/15 transition-colors group-hover:bg-accent group-focus-visible:bg-accent" />
      <button
        type="button"
        data-testid="timeline-collapse"
        onClick={toggle}
        aria-label={collapsed ? 'Expand the timeline' : 'Collapse the timeline'}
        title={collapsed ? 'Expand the timeline' : 'Collapse the timeline'}
        className="absolute right-3 top-1/2 flex h-5 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md border border-line bg-panel text-fg-muted transition-colors hover:border-line-strong hover:text-fg"
      >
        {collapsed ? <ChevronUp className="size-3.5" strokeWidth={2} /> : <ChevronDown className="size-3.5" strokeWidth={2} />}
      </button>
    </div>
  );
}

export function EditorView() {
  const enabled = useTimelineLayout().items.length > 0;

  const hasLinks = useBranchPanelVisible();
  const trimming = useTrim((s) => s.session !== null);
  const flowOpen = useMedia((s) => s.storyTreeOpen);
  const audioOpen = useMedia((s) => s.audioPanelOpen);
  const aspect = useProject((s) => s.aspectRatio);
  const area = useRef<HTMLDivElement>(null);
  const size = useElementSize(area);
  // With the branch panel: a compact side preview (a third of the width, capped, and no taller than the area allows);
  // the Story Flow list fills the rest.
  let monitorW: number | undefined;
  if (hasLinks && size.width && size.height) {
    const share = Math.min(MONITOR_MAX, Math.max(MONITOR_MIN, size.width * MONITOR_SHARE));
    monitorW = Math.max(0, Math.min(share, size.height * ratioOf(aspect)));
  }
  const chosenTl = useMedia((s) => s.timelineHeight);
  const tlHeight = chosenTl ?? (hasLinks ? TL_FLOW : TL_FULL);
  const tlBox = useRef<HTMLDivElement>(null);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
      <LevelBar />
      {/* The monitor, and beside it (while Story Flow is open) every level of the story. */}
      <div ref={area} className="relative flex min-h-[min(340px,38vh)] min-w-0 flex-1 gap-3 px-3 pt-2">
        <div className={monitorW === undefined ? 'min-w-0 flex-1' : 'min-w-0 shrink-0'} style={monitorW === undefined ? undefined : { width: monitorW }}>
          <Monitor align={hasLinks ? 'start' : 'center'} />
        </div>
        <LinkedStrip />
        {audioOpen && !hasLinks && <AudioPanel />}
        {/* Story Tree covers the monitor and the branch list; the monitor stays mounted so playback carries on. */}
        {flowOpen && (
          <div className="absolute inset-0 z-10 bg-canvas px-3 pt-2">
            <Suspense fallback={<div className="size-full rounded-lg border border-line" />}>
              <StoryTreeView />
            </Suspense>
          </div>
        )}
      </div>
      <TransportBar enabled={enabled} />
      <TimelineSplitter height={tlHeight} target={tlBox} />
      {trimming ? <TrimBar /> : <Toolbar enabled={enabled} />}
      {/* Gives way first when the window is short (down to TL_MIN); below its natural height the tracks scroll. */}
      <div ref={tlBox} data-testid="timeline-box" className="branch-scroll min-h-[200px] shrink overflow-y-auto overflow-x-hidden" style={{ height: tlHeight, scrollbarGutter: 'auto' }}>
        <Timeline />
      </div>
    </div>
  );
}
