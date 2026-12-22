import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { CornerDownRight, Plus } from 'lucide-react';
import { memo } from 'react';
import { formatTime } from '../../lib/time';
import { MAX_CHOICES, type Clip } from '../../store/project';
import { ChoiceTransitionControl } from '../ChoiceTransitionControl';
import { OfflineBadge, StartBadge } from '../ui';

export type ClipNodeData = {
  clip: Clip;
  isStart: boolean;
  isActive: boolean;
  offline: boolean;
  /** Playing length: the clip's first timeline placement, else its full duration. */
  length: number;
  targetNames: Record<string, string>;
};

export type ClipFlowNode = Node<ClipNodeData, 'clip'>;

export const NEW_CHOICE_HANDLE = 'new-choice';
export const TARGET_HANDLE = 'in';

function ClipNodeView({ data }: NodeProps<ClipFlowNode>) {
  const { clip, isStart, isActive, offline, length, targetNames } = data;
  const canAdd = clip.choices.length < MAX_CHOICES;

  return (
    <div
      className={`w-[280px] rounded-xl border bg-raised shadow-xl shadow-black/40 transition-colors ${
        isActive ? 'border-accent ring-2 ring-accent/30' : 'border-line-strong hover:border-white/25'
      }`}
    >
      <Handle type="target" position={Position.Left} id={TARGET_HANDLE} style={{ top: 70 }} />

      <div className="relative aspect-video overflow-hidden rounded-t-[11px] bg-black">
        <img
          src={clip.thumbnail || undefined}
          alt=""
          draggable={false}
          className={`size-full object-cover ${offline ? 'opacity-40 grayscale' : ''}`}
        />
      </div>

      <div className="px-3 py-2.5">
        <p className="truncate text-[14px] font-semibold text-fg">{clip.name}</p>
        <div className="mt-1 flex items-center gap-1.5">
          <span className="text-[12px] tabular-nums text-fg-muted">{formatTime(length)}</span>
          {isStart && <StartBadge />}
          {offline && <OfflineBadge />}
        </div>
      </div>

      <div className="border-t border-line py-1">
        {clip.choices.map((choice) => {
          const target = choice.targetClipId ? targetNames[choice.targetClipId] : undefined;
          return (
            <div key={choice.id} className="relative flex h-8 items-center gap-1.5 pl-3 pr-5" data-testid="flow-choice" data-choice-id={choice.id}>
              <CornerDownRight className="size-3.5 shrink-0 text-fg-subtle" />
              <span className="min-w-0 flex-1 truncate text-[12px] text-fg" title={target ? `Goes to ${target}` : 'No target'}>
                {choice.label || 'Untitled choice'}
              </span>
              {!target && <span className="shrink-0 text-[10px] text-amber-300/80">unlinked</span>}
              <ChoiceTransitionControl clipId={clip.id} choice={choice} compact />
              <Handle type="source" position={Position.Right} id={choice.id} />
            </div>
          );
        })}
        {canAdd && (
          <div className="relative flex h-8 items-center gap-1.5 pl-3 pr-5 text-fg-subtle">
            <Plus className="size-3.5 shrink-0" />
            <span className="text-[11px]">Drag to add a choice</span>
            <Handle
              type="source"
              position={Position.Right}
              id={NEW_CHOICE_HANDLE}
              style={{ borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.35)' }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export const ClipNode = memo(ClipNodeView);
