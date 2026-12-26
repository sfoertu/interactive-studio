import { ArrowLeft } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { openLevel, stepBack, useBranchTrail, useStory } from '../../store/branch';
import { levelTone } from '../../lib/levelColor';
import { storyClips } from '../../lib/sceneOrder';
import { clipTag, selectActiveClip, useProject } from '../../store/project';
import { StoryTreeToggle } from './StoryTreeToggle';
import { AudioToggle } from './AudioPanel';
import { useMedia } from '../../store/media';

/**
 * Above the monitor. In the Editor (the header's Editor | Story Flow switch) it is one quiet row: the selected clip's
 * #ID and name, and the Audio toggle — no levels. In Story Flow it is one single row of the branching controls: the
 * level pills (Start Point (L0) in amber, each level in its own colour, the open one solid with a gliding marker; clicking
 * any pill opens that level and scrolls the branch panel to it; the level at the top of that panel's scroll is ringed),
 * a short summary, then Back (one level up the path the user drilled down), Audio and Story Tree on the right. Levels
 * are link distances from L0 (`storyLevels`), recomputed whenever links or the start scene change.
 */
export function LevelBar() {
  const clips = useProject((s) => s.clips);
  const clip = useProject(selectActiveClip);
  const { levels, path, activeLevel, root } = useStory();
  const inView = useBranchTrail((s) => s.inView);
  const reduce = useReducedMotion();
  const flowOpen = useMedia((s) => s.storyFlowOpen);
  const treeOpen = useMedia((s) => s.storyTreeOpen);
  const flow = flowOpen || treeOpen;

  if (!flow)
    return (
      <nav aria-label="Selected clip" data-testid="level-bar" className="mt-1.5 flex h-8 min-w-0 shrink-0 items-center gap-2 px-3">
        {clip && (
          <p data-testid="editor-clip-name" title={clip.name} className="flex min-w-0 items-center gap-2 text-[12px] tabular-nums">
            <span className="shrink-0 rounded-md border border-line bg-white/[0.04] px-1.5 py-0.5 text-[11px] font-semibold text-fg-muted">{clipTag(clip, clips)}</span>
            <span className="min-w-0 truncate font-medium text-fg">{clip.name}</span>
          </p>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <AudioToggle />
        </div>
      </nav>
    );
  if (!root) return null;

  const byId = (id: string) => clips.find((c) => c.id === id)!;
  const rootLabel = `Start Point (L0 · ${clipTag(root, clips)})`;
  const unreached = storyClips(clips).length - levels.reached;
  const parentId = path.length > 1 ? path[path.length - 2] : null;
  const backLabel =
    path.length === 0
      ? `Back to ${rootLabel}`
      : parentId === levels.rootId
        ? `Back to ${rootLabel}`
        : parentId
          ? `Back to Level ${levels.level[parentId]} (${clipTag(byId(parentId), clips)})`
          : null;
  const shortBack =
    parentId === null && path.length > 0
      ? null
      : parentId === null || parentId === levels.rootId
        ? `Back to L0 (${clipTag(root, clips)})`
        : `Back to L${levels.level[parentId]} (${clipTag(byId(parentId), clips)})`;
  const pills = Array.from({ length: Math.max(levels.maxLevel, activeLevel ?? 0) + 1 }, (_, i) => i);

  const pillList = (
    <ol className={`-m-1 flex min-w-0 items-center overflow-x-auto p-1`} aria-label="Levels">
          {pills.map((i) => {
            const active = i === activeLevel;
            // The level whose section is at the top of the branch panel's scroll.
            const seen = i === inView && !active;
            // The open level is solid in its own colour; the others are a quiet outline of theirs.
            const tone = active ? levelTone(i).solid : levelTone(i).soft;
            const name = i === 0 ? 'the Start Point (L0)' : `Level ${i}`;
            return (
              <li key={i} className="flex shrink-0 items-center">
                {i > 0 && <span aria-hidden className="h-px w-4 bg-line-strong" />}
                <button
                  type="button"
                  data-testid="level-pill"
                  data-level={i}
                  data-active={active || undefined}
                  data-in-view={seen || undefined}
                  aria-current={active ? 'step' : undefined}
                  onClick={() => openLevel(i)}
                  title={active ? `${i === 0 ? 'Start Point (L0)' : `Level ${i}`} is open` : `Open ${name}`}
                  className={`relative flex cursor-pointer items-center rounded-lg border font-semibold h-6 px-2 text-[11px] tabular-nums transition-[transform,box-shadow,filter] duration-150 hover:-translate-y-px hover:shadow-[0_0_0_3px_rgba(255,255,255,0.07),0_6px_14px_-6px_rgba(0,0,0,0.8)] hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:translate-y-0 ${tone} ${
                    seen ? 'ring-1 ring-white/35' : ''
                  }`}
                >
                  {i === 0 ? (active ? 'Start Point (L0) · Active' : 'Start Point (L0)') : active ? `L${i}: Active` : `L${i}`}
                  {/* The open level's marker glides to the newly opened pill. */}
                  {active && (
                    <motion.span
                      layoutId="level-active"
                      aria-hidden
                      transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 38 }}
                      className={`absolute inset-x-2 -bottom-[4px] h-[2px] rounded-full ${levelTone(i).bar}`}
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ol>
  );
  const backButton = (label: string) => (
    <button
      type="button"
      data-testid="level-back"
      onClick={stepBack}
      title={backLabel ?? undefined}
      className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-line text-fg transition-colors h-6 px-2 text-[11px] hover:border-line-strong hover:bg-white/[0.04]`}
    >
      <ArrowLeft className="size-3.5" strokeWidth={2} />
      {label}
    </button>
  );

  return (
      <nav aria-label="Story levels" data-testid="level-bar" data-flow className="flex h-8 min-w-0 shrink-0 items-center gap-2 overflow-hidden px-3 mt-1.5">
        {pillList}
        <p data-testid="level-totals" className="min-w-0 truncate whitespace-nowrap text-[11px] tabular-nums text-fg-subtle">
          {levels.reached} {levels.reached === 1 ? 'clip' : 'clips'}
          {unreached > 0 && ` · ${unreached} not linked`}
        </p>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {clip && shortBack && backLabel && backButton(shortBack)}
          <AudioToggle />
          <StoryTreeToggle />
        </div>
      </nav>
    );

}
