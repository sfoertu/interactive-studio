import { useMemo } from 'react';
import { create } from 'zustand';
import { branchPath, drillTrail, levelColumns, levelLinks, storyLevels, storyRootId, type StoryLevels } from '../lib/sceneOrder';
import { focusClip } from './player';
import { linkTarget, useProject, type Clip, type ProjectState } from './project';

/**
 * Level-based branching in the Editor (session only, never stored): the trail of clips the user drilled down from
 * L0 (root first). Levels themselves are derived from the links on every change (`storyLevels`).
 */
export const useBranchTrail = create<{
  trail: string[];
  /** Clip whose picker opens once its branch panel shows (Add Level). */
  pickerFor: string | null;
  /** Clip whose branch panel stays open without links while Add Level fills it (picker or import still open). */
  panelFor: string | null;
  /** The level section at the top of the branch panel's scroll (highlights its pill in the level bar). */
  inView: number | null;
  /** Asks the branch panel to scroll a level section into view (nonce re-triggers it). */
  scrollTo: { level: number; nonce: number } | null;
}>(() => ({ trail: [], pickerFor: null, panelFor: null, inView: null, scrollTo: null }));

export interface Story {
  levels: StoryLevels;
  /** Root → active clip, as the breadcrumb shows it ([] when the active clip is not reached from L0). */
  path: string[];
  /** The active clip's level, or null when L0 does not reach it. */
  activeLevel: number | null;
  root: Clip | null;
}

function story(clips: Clip[], startClipId: string | null, firstClipId: string | null, activeId: string | null, trail: string[]): Story {
  const levels = storyLevels(clips, storyRootId(clips, startClipId, firstClipId));
  const path = branchPath(levels, clips, trail, activeId);
  return {
    levels,
    path,
    activeLevel: activeId && activeId in levels.level ? levels.level[activeId] : null,
    root: clips.find((c) => c.id === levels.rootId) ?? null,
  };
}

const firstTimelineClip = (s: ProjectState) => s.sequence[0]?.clipId ?? null;

/** Levels, breadcrumb path and the active clip's level, recomputed when links, the start scene or the selection change. */
export function useStory(): Story {
  const clips = useProject((s) => s.clips);
  const startClipId = useProject((s) => s.startClipId);
  const firstClipId = useProject(firstTimelineClip);
  const activeId = useProject((s) => s.activeClipId);
  const trail = useBranchTrail((s) => s.trail);
  return useMemo(() => story(clips, startClipId, firstClipId, activeId, trail), [clips, startClipId, firstClipId, activeId, trail]);
}

export function getStory(): Story {
  const s = useProject.getState();
  return story(s.clips, s.startClipId, firstTimelineClip(s), s.activeClipId, useBranchTrail.getState().trail);
}

/** Opens a clip the active one leads to: one level deeper on the trail (or back to it when it is already on the path). */
export function drillTo(targetId: string) {
  useBranchTrail.setState({ trail: drillTrail(getStory().path, targetId) });
  focusClip(targetId);
}

/** Jumps to a clip on the breadcrumb path (index 0 = START). */
export function goToPathIndex(index: number) {
  const { path } = getStory();
  if (index < 0 || index >= path.length) return;
  useBranchTrail.setState({ trail: path.slice(0, index + 1) });
  focusClip(path[index]);
}

/** One step up the path (the clip this one was opened from); from an unreached clip, back to START. */
export function stepBack() {
  const { path, levels } = getStory();
  if (path.length > 1) goToPathIndex(path.length - 2);
  else if (path.length === 0 && levels.rootId) {
    useBranchTrail.setState({ trail: [levels.rootId] });
    focusClip(levels.rootId);
  }
}

/**
 * Opens any clip (Story Flow node): one level deeper when the selected clip leads to it, otherwise along the shortest
 * path from START.
 */
export function openClip(id: string) {
  const { clips, activeClipId } = useProject.getState();
  const from = clips.find((c) => c.id === activeClipId);
  if (from && from.choices.some((ch) => linkTarget(from, ch, clips) === id)) return drillTo(id);
  useBranchTrail.setState({ trail: [] });
  focusClip(id);
}

/**
 * Add Level: opens a clip of the current level (one the selected clip leads to) as the new selected clip, one level
 * deeper, and asks its branch panel to open the clip picker so the next level can be filled straight away.
 */
export function addLevelFrom(targetId: string) {
  drillTo(targetId);
  useBranchTrail.setState({ pickerFor: targetId, panelFor: targetId });
}

/** Scrolls the branch panel to a level's section. */
export function scrollToLevel(level: number) {
  useBranchTrail.setState({ scrollTo: { level, nonce: Date.now() } });
}

/**
 * A level pill: opens that level — the clip of it on the current path, else its first clip (along the shortest path) —
 * and scrolls the branch panel to its section.
 */
export function openLevel(level: number) {
  const { levels, path } = getStory();
  const at = path.findIndex((id) => levels.level[id] === level);
  if (at >= 0) goToPathIndex(at);
  else if (level === 0 && levels.rootId) {
    useBranchTrail.setState({ trail: [levels.rootId] });
    focusClip(levels.rootId);
  } else {
    const first = levelColumns(useProject.getState().clips, levels).levels[level]?.[0];
    if (first) openClip(first);
  }
  scrollToLevel(level);
}

/**
 * Remove level: unlinks every choice that leads from level − 1 into `level`. The clips stay in Media and on the timeline;
 * levels below it are no longer reached (their own links are kept, so linking a clip again brings them back). Like any
 * link removal it is not undoable.
 */
export function removeLevel(level: number) {
  const { clips, removeChoice } = useProject.getState();
  for (const { clipId, choiceId } of levelLinks(level, clips, getStory().levels)) removeChoice(clipId, choiceId);
}
