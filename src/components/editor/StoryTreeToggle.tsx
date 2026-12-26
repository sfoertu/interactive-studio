import { Workflow } from 'lucide-react';
import { useMedia } from '../../store/media';
import { useProject } from '../../store/project';
import { Tooltip } from '../ui';

/**
 * Shows / hides the Story Tree (every video as a graph by level) over the monitor area; highlighted while open. Sits in
 * the level bar next to Story Flow, and only while Story Flow (or the tree) is open.
 */
export function StoryTreeToggle() {
  const open = useMedia((s) => s.storyTreeOpen);
  const hasClips = useProject((s) => s.clips.length > 0);
  return (
    <Tooltip label={open ? 'Back to the monitor' : 'Show every video as a tree by level'} side="bottom">
      <button
        type="button"
        data-testid="story-tree-toggle"
        aria-pressed={open}
        disabled={!hasClips}
        onClick={() => useMedia.getState().setStoryTreeOpen(!open)}
        className={`flex h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border px-2 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          open ? 'border-accent bg-accent/15 text-fg' : 'border-line text-fg-muted hover:border-line-strong hover:bg-white/[0.04] hover:text-fg'
        }`}
      >
        <Workflow className={`size-3.5 ${open ? 'text-blue-300' : ''}`} strokeWidth={1.75} />
        <span>Story Tree</span>
      </button>
    </Tooltip>
  );
}
