import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  getBezierPath,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  useViewportStore,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Workflow } from 'lucide-react';
import { memo, useEffect, useMemo } from 'react';
import { levelColumns, linkedClips } from '../../lib/sceneOrder';
import { rangeForClip } from '../../lib/sequence';
import { formatTime } from '../../lib/time';
import { openClip, useStory } from '../../store/branch';
import { useMedia } from '../../store/media';
import { clipTag, useProject, type Clip } from '../../store/project';
import { levelTone } from '../../lib/levelColor';
import { LinkBadge } from './LinkBadge';

/**
 * Story Tree in the Editor (toggled from the transport bar): the story as a graph laid out by level — L0 (START) on
 * the left, then one column per level, then the clips START does not reach. Each line is one choice, labelled with its
 * choice number (1, 2, 3… as on the branch cards); lines back to an earlier level are dashed. Clicking a clip opens it
 * in the Editor (levels, breadcrumb, branch list and Inspector follow); a double-click also returns to the monitor.
 * Links are edited with Link to / the branch cards, never by dragging here. Lazy chunk: React Flow loads on first open.
 */

const NODE_W = 224;
const NODE_H = 196;
const COL_GAP = 96;
const ROW_GAP = 32;

type ClipNodeData = { clip: Clip; tag: string; level: number | null; active: boolean; length: number; choices: number };
type HeaderNodeData = { label: string; tone: string };
type FlowNode = Node<ClipNodeData, 'clip'> | Node<HeaderNodeData, 'header'>;
type BranchEdgeData = { number: number; back: boolean; hot: boolean };
type FlowEdge = Edge<BranchEdgeData, 'branch'>;

const ClipCard = memo(function ClipCard({ data }: NodeProps<Node<ClipNodeData, 'clip'>>) {
  const { clip, tag, level, active, length, choices } = data;
  const root = level === 0;
  return (
    <div
      data-testid="flow-clip"
      data-clip={clip.id}
      data-level={level ?? undefined}
      data-active={active || undefined}
      style={{ width: NODE_W }}
      className={`cursor-pointer overflow-hidden rounded-xl border bg-raised shadow-[0_12px_32px_-12px_rgba(0,0,0,0.6)] transition-[border-color,box-shadow,opacity] ${levelTone(level).border} ${
        active ? 'ring-2 ring-white/80 ring-offset-2 ring-offset-[#09090B]' : level === null ? 'opacity-60 hover:opacity-90' : 'hover:brightness-110'
      }`}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} className="!size-2 !min-h-0 !min-w-0 !border-0 !bg-white/30" />
      <div className="relative aspect-video bg-black">
        {clip.thumbnail && <img src={clip.thumbnail} alt="" draggable={false} className="size-full object-cover" />}
        <span
          data-testid="flow-clip-level"
          className={`absolute left-2 top-2 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${levelTone(level).solid}`}
        >
          {root ? 'Start Point (L0)' : level === null ? 'Not linked' : active ? `L${level} · Active` : `L${level}`}
        </span>
        <span data-testid="flow-clip-id" className="absolute right-2 top-2 rounded-md border border-white/15 bg-black/50 px-1.5 py-0.5 text-[10px] tabular-nums text-fg backdrop-blur">
          {tag}
        </span>
        <span className="absolute bottom-1.5 right-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] tabular-nums text-fg">{formatTime(length)}</span>
      </div>
      <div className="px-2.5 py-2">
        <p className="truncate text-[12px] font-semibold text-fg" title={clip.name}>
          {clip.name}
        </p>
        <p className="mt-0.5 text-[11px] text-fg-muted">{choices ? `${choices} ${choices === 1 ? 'choice' : 'choices'}` : 'No choices'}</p>
      </div>
      <Handle type="source" position={Position.Right} isConnectable={false} className="!size-2 !min-h-0 !min-w-0 !border-0 !bg-white/30" />
    </div>
  );
});

function LevelHeader({ data }: NodeProps<Node<HeaderNodeData, 'header'>>) {
  return (
    <p style={{ width: NODE_W }} className={`text-[11px] font-semibold tabular-nums ${data.tone}`}>
      {data.label}
    </p>
  );
}

function BranchEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<FlowEdge>) {
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const stroke = data?.hot ? 'rgba(96,165,250,0.85)' : 'rgba(255,255,255,0.3)';
  return (
    <>
      <BaseEdge id={id} path={path} style={{ stroke, strokeWidth: data?.hot ? 2 : 1.5, strokeDasharray: data?.back ? '5 5' : undefined }} />
      {data && (
        <EdgeLabelRenderer>
          <span
            data-testid="flow-edge-number"
            className="pointer-events-none absolute"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            <LinkBadge number={data.number} size="sm" />
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { clip: ClipCard, header: LevelHeader };
const edgeTypes = { branch: BranchEdge };

/**
 * Fits the whole story into view once the cards are measured, when clips are added or removed, and whenever React
 * Flow's own view size changes (the view opens inside a lazy chunk, and the level bar above it can grow).
 */
function FitOnChange({ count }: { count: number }) {
  const ready = useNodesInitialized();
  const flow = useReactFlow();
  const width = useViewportStore((s) => s.width);
  const height = useViewportStore((s) => s.height);
  useEffect(() => {
    if (!ready || !width || !height) return;
    const raf = requestAnimationFrame(() => void flow.fitView({ padding: 0.12, maxZoom: 1 }));
    return () => cancelAnimationFrame(raf);
  }, [ready, count, width, height, flow]);
  return null;
}

function Canvas() {
  const clips = useProject((s) => s.clips);
  const sequence = useProject((s) => s.sequence);
  const activeId = useProject((s) => s.activeClipId);
  const { levels } = useStory();

  const { nodes, edges } = useMemo(() => {
    const cols = levelColumns(clips, levels);
    const all = [...cols.levels, ...(cols.unreached.length ? [cols.unreached] : [])];
    const nodes: FlowNode[] = [];
    all.forEach((ids, col) => {
      const x = col * (NODE_W + COL_GAP);
      const unreached = col >= cols.levels.length;
      const top = -((ids.length * NODE_H + (ids.length - 1) * ROW_GAP) / 2);
      nodes.push({
        id: `header-${col}`,
        type: 'header',
        position: { x, y: top - 28 },
        data: { label: unreached ? 'Not linked from the Start Point' : col === 0 ? 'Start Point (L0)' : `Level ${col}`, tone: levelTone(unreached ? null : col).text },
        selectable: false,
        draggable: false,
      });
      ids.forEach((id, row) => {
        const clip = clips.find((c) => c.id === id)!;
        const { inPoint, outPoint, speed } = rangeForClip(clip, sequence);
        nodes.push({
          id,
          type: 'clip',
          position: { x, y: top + row * (NODE_H + ROW_GAP) },
          data: {
            clip,
            tag: clipTag(clip, clips),
            level: id in levels.level ? levels.level[id] : null,
            active: id === activeId,
            length: (outPoint - inPoint) / speed,
            choices: linkedClips(clip, clips).length,
          },
          draggable: false,
        });
      });
    });
    const edges: FlowEdge[] = clips.flatMap((clip) =>
      linkedClips(clip, clips).map((l) => {
        const from = levels.level[clip.id];
        const to = levels.level[l.target.id];
        return {
          id: l.choice.id,
          type: 'branch' as const,
          source: clip.id,
          target: l.target.id,
          selectable: false,
          data: { number: l.number, back: from !== undefined && to !== undefined && to <= from, hot: clip.id === activeId },
        };
      }),
    );
    return { nodes, edges };
  }, [clips, sequence, levels, activeId]);

  if (clips.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <Workflow className="size-10 text-fg-muted" strokeWidth={1.25} />
        <p className="text-[15px] font-medium text-fg">Your story flow appears here</p>
        <p className="max-w-sm text-[12px] text-fg-muted">Import clips, then link each one to the clips it leads to.</p>
      </div>
    );
  }

  return (
    <ReactFlow<FlowNode, FlowEdge>
      className="story-flow"
      forceColorMode="dark"
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      deleteKeyCode={null}
      zoomOnDoubleClick={false}
      onNodeClick={(_, node) => node.type === 'clip' && openClip(node.id)}
      onNodeDoubleClick={(_, node) => {
        if (node.type !== 'clip') return;
        openClip(node.id);
        useMedia.getState().setStoryTreeOpen(false);
      }}
      fitView
      fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
      minZoom={0.2}
      maxZoom={1.5}
      proOptions={{ hideAttribution: true }}
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
      <Controls position="bottom-left" showInteractive={false} />
      <FitOnChange count={clips.length} />
    </ReactFlow>
  );
}

export default function StoryTreeView() {
  return (
    <section data-testid="story-tree-view" aria-label="Story Tree" className="relative size-full overflow-hidden rounded-lg border border-line bg-canvas">
      <ReactFlowProvider>
        <Canvas />
      </ReactFlowProvider>
      <p className="pointer-events-none absolute bottom-3 right-3 whitespace-nowrap rounded-full border border-line bg-panel/80 px-3 py-1 text-[11px] text-fg-muted backdrop-blur">
        Click a clip to open it · double-click to show it in the monitor
      </p>
    </section>
  );
}
