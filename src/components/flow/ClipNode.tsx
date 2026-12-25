import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from '@xyflow/react';
import { memo, useEffect } from 'react';
import { linkOptions, linkSummary } from '../../lib/sceneOrder';
import { formatTime } from '../../lib/time';
import { choiceTransition, MAX_CHOICES, useProject, type Choice, type Clip } from '../../store/project';
import { OfflineBadge } from '../ui';
import { LinkRows } from './FlowLinks';

export type ClipNodeData = {
  clip: Clip;
  isStart: boolean;
  isActive: boolean;
  offline: boolean;
  /** Playing length: the clip's first timeline placement, else its full duration. */
  length: number;
  /** This scene's number and every scene's number (Story Flow reading order, `lib/sceneOrder.ts`). */
  sceneNo: number;
  numbers: Record<string, number>;
  targetNames: Record<string, string>;
};

export type ClipFlowNode = Node<ClipNodeData, 'clip'>;

export const TARGET_HANDLE = 'in';
export const NODE_WIDTH = 300;

/** What a link row's badge says about its Preview transition. */
export function transitionPill(choice: Choice) {
  const tr = choiceTransition(choice);
  return tr.kind === 'crossfade' ? `Fade ${tr.duration.toFixed(1)}s` : 'Cut';
}

/** Rough card height, used to stack nodes in the automatic layout without overlaps. */
export function estimateNodeHeight(clip: Clip, formOpen = false) {
  const base = 169 + 64; // thumbnail, title block
  const more = clip.choices.length && clip.choices.length < MAX_CHOICES ? 32 : 0; // the quiet + Add link line
  const rows = clip.choices.length ? clip.choices.length * 40 + 20 + more : 60; // link rows, or + Add link
  return base + rows + (formOpen ? 380 : 0);
}

/** Puts a handle on the node's right border from inside a padded row (12 px padding + 1 px border). */
const EDGE_OFFSET = { right: -13 };

function ClipNodeView({ id, data }: NodeProps<ClipFlowNode>) {
  const { clip, isStart, isActive, offline, length, sceneNo, numbers, targetNames } = data;
  const clips = useProject((s) => s.clips);
  const updateNodeInternals = useUpdateNodeInternals();
  const order = clip.choices.map((c) => c.id).join(',');

  // Handles move when links are added, reordered or a form opens: re-measure them so edges follow.
  useEffect(() => {
    const raf = requestAnimationFrame(() => updateNodeInternals(id));
    return () => cancelAnimationFrame(raf);
  }, [id, order, updateNodeInternals]);

  return (
    <div
      data-testid={`flow-node-${clip.id}`}
      style={{ width: NODE_WIDTH }}
      className={`relative rounded-xl border bg-raised shadow-[0_12px_32px_-12px_rgba(0,0,0,0.6)] transition-[border-color,box-shadow] ${
        isActive ? 'border-accent shadow-[0_0_0_3px_rgba(59,130,246,0.18),0_12px_32px_-12px_rgba(0,0,0,0.6)]' : 'border-line-strong hover:border-white/20'
      }`}
    >
      {/* Links are chosen in the form, never dragged: handles only anchor the lines drawn from saved links. */}
      <Handle type="target" position={Position.Left} id={TARGET_HANDLE} isConnectable={false} isConnectableStart={false} isConnectableEnd={false} style={{ top: 84 }} />

      {/* Scene number, overlapping the card's top-left corner. */}
      <span
        data-testid="flow-scene-number"
        aria-label={`Scene ${sceneNo}`}
        className="absolute -left-3.5 -top-3.5 z-10 flex size-8 items-center justify-center rounded-full border-2 border-black bg-[#1e3a8a] text-[14px] font-bold tabular-nums text-white shadow-[0_4px_12px_rgba(0,0,0,0.5)]"
      >
        {sceneNo}
      </span>

      <div className="relative aspect-video overflow-hidden rounded-t-[11px] bg-black">
        <img
          src={clip.thumbnail || undefined}
          alt=""
          draggable={false}
          className={`size-full object-cover ${offline ? 'opacity-40 grayscale' : ''}`}
        />
        <div className="absolute left-7 top-2.5 flex gap-1">
          {isStart && (
            <span
              data-testid="flow-start-pill"
              className="flex h-[22px] items-center gap-1.5 rounded-md border border-white/15 bg-black/35 px-2 text-[10px] font-semibold tracking-[0.06em] text-fg backdrop-blur-md"
            >
              <span aria-hidden className="size-1.5 rounded-full bg-emerald-400" />
              START
            </span>
          )}
          {offline && <OfflineBadge />}
        </div>
        <span className="absolute bottom-2 right-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-fg backdrop-blur">
          {formatTime(length)}
        </span>
      </div>

      <div className="px-3 pb-2.5 pt-2.5">
        <p className="truncate text-[14px] font-semibold leading-5 text-fg" title={clip.name}>
          {clip.name}
        </p>
        <p data-testid="flow-link-summary" className="mt-0.5 truncate text-[12px] text-fg-muted">
          {linkSummary(clip, numbers)}
        </p>
      </div>

      {/* nodrag / nopan / nowheel: typing, selecting and reordering inside the card never move the canvas. */}
      <div data-testid="flow-links" className="nodrag nopan nowheel relative cursor-default border-t border-line px-3 py-2.5">
        <LinkRows
          clip={clip}
          numbers={numbers}
          targetNames={targetNames}
          options={linkOptions(clip, clips, numbers)}
          renderHandle={(choice) => (
            <Handle type="source" position={Position.Right} id={choice.id} isConnectable={false} isConnectableStart={false} isConnectableEnd={false} className="flow-handle-anchor" style={EDGE_OFFSET} />
          )}
        />
      </div>
    </div>
  );
}

export const ClipNode = memo(ClipNodeView);
