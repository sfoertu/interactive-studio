import { BaseEdge, EdgeLabelRenderer, useInternalNode, type Edge, type EdgeProps, type InternalNode } from '@xyflow/react';
import { Scissors } from 'lucide-react';
import { memo } from 'react';
import { routeLink, type Box } from '../../lib/flowRoute';
import { useProject } from '../../store/project';
import { NODE_WIDTH } from './ClipNode';

export type ChoiceEdgeData = {
  /** Hovered, or touching the selected scene: drawn a little stronger. */
  emphasis: boolean;
};

export type ChoiceFlowEdge = Edge<ChoiceEdgeData, 'choice'>;

const boxOf = (n: InternalNode | undefined): Box | null =>
  n ? { x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w: n.measured.width ?? NODE_WIDTH, h: n.measured.height ?? 0 } : null;

/**
 * A link between two scenes (`lib/flowRoute.ts`): forward links curve to the target's entry dot, back links arch
 * between the facing edges below the forward ones, so a 1 ↔ 2 pair never crosses or runs behind a card. Quiet
 * slate-silver, bright when hovered or selected; a Cut pill on the curve removes the link (so do Delete / Backspace
 * on a selected line and a double-click, handled by the canvas).
 */
function ChoiceEdgeView({ id, source, target, sourceX, sourceY, targetX, targetY, selected, data }: EdgeProps<ChoiceFlowEdge>) {
  const src = boxOf(useInternalNode(source));
  const tgt = boxOf(useInternalNode(target));
  if (!src || !tgt) return null;
  const route = routeLink(src, tgt, { x: sourceX, y: sourceY }, { x: targetX, y: targetY });
  const hot = data?.emphasis && !selected;
  const stroke = selected ? 'rgba(255,255,255,0.9)' : hot ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.28)';
  return (
    <>
      <BaseEdge
        id={id}
        path={route.path}
        interactionWidth={20}
        style={{ stroke, strokeWidth: selected ? 2.25 : hot ? 1.75 : 1.5, transition: 'stroke 150ms, stroke-width 150ms' }}
      />
      {route.kind === 'back' && (
        // A back arch ends on the target's right edge, where there is no entry dot: it draws its own.
        <circle cx={route.end.x} cy={route.end.y} r={3.5} fill="#09090B" stroke={stroke} strokeWidth={1.5} pointerEvents="none" />
      )}
      <EdgeLabelRenderer>
        <button
          type="button"
          data-testid="flow-edge-cut"
          data-selected={selected ? 'true' : undefined}
          aria-label="Cut this link"
          title="Remove this link (or select the line and press Delete, or double-click it)"
          onClick={(e) => {
            e.stopPropagation();
            // The edge id is the choice id: Cut removes the link from the source scene.
            useProject.getState().removeChoice(source, id);
          }}
          className={`nodrag nopan pointer-events-auto absolute flex h-7 items-center gap-1.5 rounded-full border pl-2 pr-2.5 text-[12px] font-medium text-fg shadow-[0_6px_16px_-6px_rgba(0,0,0,0.7)] backdrop-blur-md transition-colors ${
            selected ? 'border-white/40 bg-[#1f1f25]/95' : 'border-white/10 bg-[#141417]/80 hover:border-white/20 hover:bg-[#1c1c21]/90'
          }`}
          style={{ transform: `translate(-50%, -50%) translate(${route.label.x}px, ${route.label.y}px)` }}
        >
          <Scissors className="size-3.5 text-rose-400" strokeWidth={1.75} />
          Cut
        </button>
      </EdgeLabelRenderer>
    </>
  );
}

export const ChoiceEdge = memo(ChoiceEdgeView);
