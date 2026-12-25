import {
  Background,
  BackgroundVariant,
  Controls,
  EdgeChangeset,
  MiniMap,
  NodeChangeset,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type OnEdgesChange,
  type OnNodesChange,
  useNodesInitialized,
  useReactFlow,
  useNodesStore,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Map as MapIcon, Workflow } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { flowColumns, flowLinks, sceneNumbers } from '../../lib/sceneOrder';
import { rangeForClip } from '../../lib/sequence';
import { useMedia } from '../../store/media';
import { focusClip } from '../../store/player';
import { useProject, type Clip } from '../../store/project';
import { ChoiceEdge, type ChoiceFlowEdge } from './ChoiceEdge';
import { ClipNode, estimateNodeHeight, TARGET_HANDLE, type ClipFlowNode } from './ClipNode';

const nodeTypes = { clip: ClipNode };
const edgeTypes = { choice: ChoiceEdge };
const COLUMN_GAP = 420;
const ROW_GAP = 48;

/**
 * Places clips in columns by distance from the Start scene (`flowColumns`, the order scene numbers follow), each
 * column stacked by the cards' estimated heights so an open link form pushes its neighbours down instead of covering them.
 */
function autoLayout(clips: Clip[], startClipId: string | null, forms: Record<string, boolean>) {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const positions: Record<string, { x: number; y: number }> = {};
  flowColumns(clips, startClipId).forEach((ids, d) => {
    const heights = ids.map((id) => estimateNodeHeight(byId.get(id)!, Boolean(forms[id])));
    const total = heights.reduce((a, h) => a + h, 0) + ROW_GAP * (ids.length - 1);
    let y = -total / 2;
    ids.forEach((id, i) => {
      positions[id] = { x: d * COLUMN_GAP, y };
      y += heights[i] + ROW_GAP;
    });
  });
  return positions;
}

/** Brings the node asked for by "Open in Story Flow" (and the scenes it links to) into view once the cards are measured. */
function FocusRequests() {
  const focus = useMedia((s) => s.flowFocus);
  const ready = useNodesInitialized();
  const flow = useReactFlow();
  useEffect(() => {
    if (!focus || !ready) return;
    // Two frames: the open Settings section has to be laid out before the view is fitted to it.
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        // The scene and the scenes its choices lead to, so the open card and its links are all in view.
        const clip = useProject.getState().clips.find((c) => c.id === focus.clipId);
        const ids = new Set([focus.clipId, ...(clip?.choices.map((c) => c.targetClipId).filter((t): t is string => !!t) ?? [])]);
        void flow.fitView({ nodes: [...ids].map((id) => ({ id })), padding: 0.12, maxZoom: 1, duration: 300 });
        useMedia.getState().requestFlowFocus(null);
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [focus, ready, flow]);
  return null;
}

/** The provider lets the canvas read React Flow's measurements (which link anchors are placed) outside <ReactFlow>. */
export function StoryFlow() {
  return (
    <ReactFlowProvider>
      <StoryFlowCanvas />
    </ReactFlowProvider>
  );
}

function StoryFlowCanvas() {
  const clips = useProject((s) => s.clips);
  const startClipId = useProject((s) => s.startClipId);
  const activeClipId = useProject((s) => s.activeClipId);
  const sequence = useProject((s) => s.sequence);
  const firstTimelineClip = sequence[0]?.clipId ?? null;
  const urls = useMedia((s) => s.urls);
  const forms = useMedia((s) => s.flowFormOpen);
  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);

  const derivedNodes = useMemo<ClipFlowNode[]>(() => {
    const root = startClipId ?? firstTimelineClip;
    const auto = autoLayout(clips, root, forms);
    const numbers = sceneNumbers(clips, root);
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
        sceneNo: numbers[clip.id],
        numbers,
        targetNames,
      },
    }));
  }, [clips, sequence, startClipId, firstTimelineClip, activeClipId, urls, forms]);

  // Source anchors React Flow has measured. A link saved from a form is drawn once its row's anchor is measured
  // (a frame later), instead of React Flow failing to place it for that frame.
  const anchors = useNodesStore((s) => {
    const ids: string[] = [];
    for (const [, n] of s.nodeLookup) for (const h of n.internals.handleBounds?.source ?? []) if (h.id) ids.push(h.id);
    return ids.sort().join('|');
  });

  // Lines are drawn only from the saved links (set in a card's link form); a scene never links to itself.
  const derivedEdges = useMemo<ChoiceFlowEdge[]>(() => {
    const measured = new Set(anchors.split('|'));
    return flowLinks(clips)
      .filter((l) => measured.has(l.id))
      .map((l) => ({
        id: l.id,
        source: l.source,
        sourceHandle: l.id,
        target: l.target,
        targetHandle: TARGET_HANDLE,
        type: 'choice' as const,
        data: { emphasis: l.id === hoveredEdge || l.source === activeClipId || l.target === activeClipId },
      }));
  }, [clips, hoveredEdge, activeClipId, anchors]);

  // Local copies let React Flow hold drag / measurement / edge-selection state;
  // the project store stays the source of truth and is re-applied on every change.
  const [nodes, setNodes] = useState<ClipFlowNode[]>(derivedNodes);
  const [edges, setEdges] = useState<ChoiceFlowEdge[]>(derivedEdges);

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

  const onEdgesChange: OnEdgesChange<ChoiceFlowEdge> = useCallback((changes) => {
    const kept = changes.toArray().filter((c) => c.type !== 'remove');
    if (kept.length) setEdges((eds) => new EdgeChangeset<ChoiceFlowEdge>(kept).applyTo(eds));
  }, []);

  const onEdgesDelete = useCallback((deleted: Edge[]) => {
    const store = useProject.getState();
    for (const e of deleted) {
      // Deleting a line (Delete key) removes the link, like its Cut pill: no empty row is left behind.
      if (e.sourceHandle) store.removeChoice(e.source, e.sourceHandle);
    }
  }, []);

  if (clips.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-canvas text-center">
        <Workflow className="size-10 text-fg-muted" strokeWidth={1.25} />
        <p className="text-[16px] font-medium text-fg">Your story flow appears here</p>
        <p className="max-w-sm text-[12px] text-fg-muted">
          Import clips, then link each scene to the ones it leads to.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full">
      <ReactFlow<ClipFlowNode, ChoiceFlowEdge>
        className="story-flow"
        forceColorMode="dark"
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        // Keeps edges (and their pills) in one layer: a selected card would otherwise lift its edges over the labels.
        elevateNodesOnSelect={false}
        // A selected line stays under the Cut pills (React Flow would otherwise lift it over them).
        elevateEdgesOnSelect={false}
        onEdgeMouseEnter={(_, e) => setHoveredEdge(e.id)}
        onEdgeMouseLeave={() => setHoveredEdge(null)}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onEdgesDelete={onEdgesDelete}
        // Click a line to select it; Delete / Backspace or a double-click removes the link (like its Cut pill).
        deleteKeyCode={['Delete', 'Backspace']}
        onEdgeDoubleClick={(e, edge) => {
          e.stopPropagation();
          useProject.getState().removeChoice(edge.source, edge.id);
        }}
        // A double-click is for removing a line, so it never also zooms the canvas.
        zoomOnDoubleClick={false}
        onBeforeDelete={async ({ edges: toDelete }) => ({ nodes: [], edges: toDelete })}
        // Links are chosen in a card's "Link to" menu, never dragged on the canvas.
        nodesConnectable={false}
        onNodeClick={(_, node) => focusClip(node.id)}
        onNodeDragStop={(_, __, dragged) => {
          const { setClipPosition } = useProject.getState();
          for (const n of dragged) setClipPosition(n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) });
        }}
        fitView
        fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
        <Controls position="bottom-left" showInteractive={false} />
        {/* The map sits above its own toggle, clear of the zoom controls; closed by default so it never covers cards. */}
        {mapOpen && <MiniMap position="bottom-right" pannable zoomable nodeBorderRadius={8} style={{ marginBottom: 56 }} />}
        <FocusRequests />
      </ReactFlow>
      <button
        type="button"
        aria-pressed={mapOpen}
        data-testid="flow-map-toggle"
        onClick={() => setMapOpen((o) => !o)}
        className={`absolute bottom-[15px] right-[15px] z-[5] flex h-8 items-center gap-1.5 rounded-[10px] border border-line px-2.5 text-[12px] font-medium transition-colors ${
          mapOpen ? 'bg-elevated text-fg' : 'bg-raised text-fg-muted hover:text-fg'
        }`}
      >
        <MapIcon className="size-3.5" strokeWidth={1.75} />
        {mapOpen ? 'Hide map' : 'Map'}
      </button>
      <p className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full border border-line bg-panel/80 px-3 py-1 text-[11px] text-fg-muted backdrop-blur">
        Use + Add link or Link Settings on a card to choose the scene it leads to
      </p>
    </div>
  );
}
