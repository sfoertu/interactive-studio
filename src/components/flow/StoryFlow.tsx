import {
  Background,
  BackgroundVariant,
  Controls,
  EdgeChangeset,
  MarkerType,
  MiniMap,
  NodeChangeset,
  ReactFlow,
  type Connection,
  type Edge,
  type IsValidConnection,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Workflow } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { rangeForClip } from '../../lib/sequence';
import { useMedia } from '../../store/media';
import { focusClip } from '../../store/player';
import { useProject, type Clip } from '../../store/project';
import { ClipNode, NEW_CHOICE_HANDLE, TARGET_HANDLE, type ClipFlowNode } from './ClipNode';

const nodeTypes = { clip: ClipNode };
const COLUMN_GAP = 380;
const ROW_GAP = 330;

/** Places clips in columns by distance from the Start scene (breadth-first). */
function autoLayout(clips: Clip[], startClipId: string | null) {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const depth = new Map<string, number>();
  const queue: string[] = [];
  if (startClipId && byId.has(startClipId)) {
    depth.set(startClipId, 0);
    queue.push(startClipId);
  }
  while (queue.length) {
    const id = queue.shift()!;
    const d = depth.get(id)!;
    for (const choice of byId.get(id)?.choices ?? []) {
      const t = choice.targetClipId;
      if (t && byId.has(t) && !depth.has(t)) {
        depth.set(t, d + 1);
        queue.push(t);
      }
    }
  }
  const columns = new Map<number, string[]>();
  for (const clip of clips) {
    const d = depth.get(clip.id) ?? 0;
    columns.set(d, [...(columns.get(d) ?? []), clip.id]);
  }
  const positions: Record<string, { x: number; y: number }> = {};
  for (const [d, ids] of columns) {
    ids.forEach((id, i) => {
      positions[id] = { x: d * COLUMN_GAP, y: (i - (ids.length - 1) / 2) * ROW_GAP };
    });
  }
  return positions;
}

export function StoryFlow() {
  const clips = useProject((s) => s.clips);
  const startClipId = useProject((s) => s.startClipId);
  const activeClipId = useProject((s) => s.activeClipId);
  const sequence = useProject((s) => s.sequence);
  const firstTimelineClip = sequence[0]?.clipId ?? null;
  const urls = useMedia((s) => s.urls);

  const derivedNodes = useMemo<ClipFlowNode[]>(() => {
    const auto = autoLayout(clips, startClipId ?? firstTimelineClip);
    const targetNames = Object.fromEntries(clips.map((c) => [c.id, c.name]));
    return clips.map((clip) => ({
      id: clip.id,
      type: 'clip',
      position: clip.position ?? auto[clip.id],
      selected: clip.id === activeClipId,
      data: {
        clip,
        isStart: clip.id === startClipId,
        isActive: clip.id === activeClipId,
        offline: !urls[clip.id],
        length: (({ inPoint, outPoint, speed }) => (outPoint - inPoint) / speed)(rangeForClip(clip, sequence)),
        targetNames,
      },
    }));
  }, [clips, sequence, startClipId, firstTimelineClip, activeClipId, urls]);

  const derivedEdges = useMemo<Edge[]>(() => {
    const ids = new Set(clips.map((c) => c.id));
    return clips.flatMap((clip) =>
      clip.choices
        .filter((ch) => ch.targetClipId && ids.has(ch.targetClipId))
        .map((ch) => ({
          id: ch.id,
          source: clip.id,
          sourceHandle: ch.id,
          target: ch.targetClipId!,
          targetHandle: TARGET_HANDLE,
          type: 'default',
          markerEnd: { type: MarkerType.ArrowClosed, color: '#3B82F6', width: 18, height: 18 },
        })),
    );
  }, [clips]);

  // Local copies let React Flow hold drag / measurement / edge-selection state;
  // the project store stays the source of truth and is re-applied on every change.
  const [nodes, setNodes] = useState<ClipFlowNode[]>(derivedNodes);
  const [edges, setEdges] = useState<Edge[]>(derivedEdges);

  useEffect(() => {
    setNodes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]));
      return derivedNodes.map((n) => {
        const p = byId.get(n.id);
        return p ? { ...p, ...n, position: p.dragging ? p.position : n.position } : n;
      });
    });
  }, [derivedNodes]);

  useEffect(() => {
    setEdges((prev) => {
      const selected = new Set(prev.filter((e) => e.selected).map((e) => e.id));
      return derivedEdges.map((e) => ({ ...e, selected: selected.has(e.id) }));
    });
  }, [derivedEdges]);

  const onNodesChange: OnNodesChange<ClipFlowNode> = useCallback((changes) => {
    // Selection mirrors activeClipId and nodes are never deleted from the canvas.
    const kept = changes.toArray().filter((c) => c.type !== 'select' && c.type !== 'remove');
    if (kept.length) setNodes((nds) => new NodeChangeset<ClipFlowNode>(kept).applyTo(nds));
  }, []);

  const onEdgesChange: OnEdgesChange = useCallback((changes) => {
    const kept = changes.toArray().filter((c) => c.type !== 'remove');
    if (kept.length) setEdges((eds) => new EdgeChangeset(kept).applyTo(eds));
  }, []);

  const onConnect = useCallback((conn: Connection) => {
    const { source, sourceHandle, target } = conn;
    if (!source || !target || !sourceHandle) return;
    const store = useProject.getState();
    if (sourceHandle === NEW_CHOICE_HANDLE) {
      const targetName = store.clips.find((c) => c.id === target)?.name;
      store.addChoice(source, target, targetName);
    } else {
      store.updateChoice(source, sourceHandle, { targetClipId: target });
    }
    store.setActiveClip(source);
  }, []);

  const isValidConnection: IsValidConnection = useCallback(
    (conn) => Boolean(conn.source && conn.target && conn.targetHandle === TARGET_HANDLE),
    [],
  );

  const onEdgesDelete = useCallback((deleted: Edge[]) => {
    const store = useProject.getState();
    for (const e of deleted) {
      if (e.sourceHandle) store.updateChoice(e.source, e.sourceHandle, { targetClipId: null });
    }
  }, []);

  if (clips.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-canvas text-center">
        <Workflow className="size-10 text-fg-muted" strokeWidth={1.25} />
        <p className="text-[16px] font-medium text-fg">Your story flow appears here</p>
        <p className="max-w-sm text-[12px] text-fg-muted">
          Import clips, then connect each choice to the scene it leads to.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full">
      <ReactFlow<ClipFlowNode, Edge>
        className="story-flow"
        forceColorMode="dark"
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onEdgesDelete={onEdgesDelete}
        onBeforeDelete={async ({ edges: toDelete }) => ({ nodes: [], edges: toDelete })}
        isValidConnection={isValidConnection}
        onNodeClick={(_, node) => focusClip(node.id)}
        onNodeDragStop={(_, __, dragged) => {
          const { setClipPosition } = useProject.getState();
          for (const n of dragged) setClipPosition(n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) });
        }}
        connectionLineStyle={{ stroke: '#3B82F6', strokeWidth: 2 }}
        fitView
        fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
        <Controls position="bottom-left" showInteractive={false} />
        <MiniMap position="bottom-right" pannable zoomable nodeBorderRadius={8} />
      </ReactFlow>
      <p className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-line bg-panel/80 px-3 py-1 text-[11px] text-fg-muted backdrop-blur">
        Drag from a choice to a scene to link it · select a link and press Delete to remove it
      </p>
    </div>
  );
}
