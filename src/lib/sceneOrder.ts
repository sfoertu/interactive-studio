import { clipTag, isAudioSource, linkTarget, type Choice, type Clip } from '../store/project';

/** The clips that take part in the story: every video clip (imported audio files never do). */
export function storyClips(clips: readonly Clip[]): Clip[] {
  return clips.filter((c) => !isAudioSource(c));
}

/**
 * The story's reading order: breadth-first from the start scene (each scene's links in their order), then the
 * scenes the start does not reach, in the project's clip order. `depth` is each reached scene's distance.
 */
function storyOrder(clips: readonly Clip[], startClipId: string | null) {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const depth = new Map<string, number>();
  const reached: string[] = [];
  if (startClipId && byId.has(startClipId)) {
    depth.set(startClipId, 0);
    reached.push(startClipId);
  }
  for (let i = 0; i < reached.length; i++) {
    const id = reached[i];
    for (const choice of byId.get(id)?.choices ?? []) {
      const t = choice.targetClipId;
      if (t && byId.has(t) && !depth.has(t)) {
        depth.set(t, depth.get(id)! + 1);
        reached.push(t);
      }
    }
  }
  const unreached = clips.map((c) => c.id).filter((id) => !depth.has(id));
  return { reached, unreached, depth };
}

/**
 * Story Flow's columns: each scene's distance from the start scene, in story order. Scenes the start does not
 * reach sit under it in column 0.
 */
export function flowColumns(clips: readonly Clip[], startClipId: string | null): string[][] {
  const { reached, unreached, depth } = storyOrder(clips, startClipId);
  const columns: string[][] = [];
  for (const id of reached) (columns[depth.get(id)!] ??= []).push(id);
  if (unreached.length) columns[0] = [...(columns[0] ?? []), ...unreached];
  return columns;
}

/** Scene numbers 1, 2, 3… in story order: the start scene, then the scenes it leads to, then the rest. */
export function sceneNumbers(clips: readonly Clip[], startClipId: string | null): Record<string, number> {
  const { reached, unreached } = storyOrder(clips, startClipId);
  return Object.fromEntries([...reached, ...unreached].map((id, i) => [id, i + 1]));
}

/** Stable clip numbers 1, 2, 3… in the project's clip order (the Media list), used by the Editor's Link to menu. */
export function clipNumbers(clips: readonly Clip[]): Record<string, number> {
  return Object.fromEntries(clips.map((c, i) => [c.id, i + 1]));
}

/** The scene numbers a clip's links lead to, ascending, each once (links to missing clips or to itself are left out). */
export function linkedNumbers(clip: Clip, numbers: Record<string, number>): number[] {
  const set = new Set<number>();
  for (const c of clip.choices) {
    const n = c.targetClipId && c.targetClipId !== clip.id ? numbers[c.targetClipId] : undefined;
    if (n !== undefined) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}

/** "Linked to 2", "Linked to 2, 3" or "Not linked". */
export function linkSummary(clip: Clip, numbers: Record<string, number>): string {
  const targets = linkedNumbers(clip, numbers);
  return targets.length ? `Linked to ${targets.join(', ')}` : 'Not linked';
}

export interface FlowLink {
  /** The choice id (also the edge id and the source handle id). */
  id: string;
  source: string;
  target: string;
}

/** The lines Story Flow draws: every choice with an existing target other than its own scene. */
export function flowLinks(clips: readonly Clip[]): FlowLink[] {
  const ids = new Set(clips.map((c) => c.id));
  return clips.flatMap((clip) =>
    clip.choices
      .filter((ch) => ch.targetClipId && ch.targetClipId !== clip.id && ids.has(ch.targetClipId))
      .map((ch) => ({ id: ch.id, source: clip.id, target: ch.targetClipId! })),
  );
}

/** What a link form's "Link to" menu offers: every other scene, by number, as "N · name". */
export function linkOptions(clip: Clip, clips: readonly Clip[], numbers: Record<string, number>) {
  return storyClips(clips)
    .filter((c) => c.id !== clip.id)
    .map((c) => ({ id: c.id, number: numbers[c.id], label: `${numbers[c.id]} · ${c.name}` }))
    .sort((a, b) => a.number - b.number);
}

export interface LinkedClip {
  choice: Choice;
  target: Clip;
  /** Position in the clip's list of links (1, 2, 3…): also the order of its buttons in Preview. */
  number: number;
}

/** A clip's links that lead to another clip, in link order and numbered 1, 2, 3… (renumbered when one is removed). */
export function linkedClips(clip: Clip | null, clips: readonly Clip[]): LinkedClip[] {
  if (!clip) return [];
  return clip.choices
    .flatMap((choice) => {
      const id = linkTarget(clip, choice, clips);
      const target = id ? clips.find((c) => c.id === id) : undefined;
      return target ? [{ choice, target }] : [];
    })
    .map((l, i) => ({ ...l, number: i + 1 }));
}

export interface EditorLinkRow {
  id: string;
  name: string;
  /** The link's number in "Leads to" (1, 2, 3…), or null when this clip is not linked yet. */
  number: number | null;
  /** The clip's fixed number, "#04". */
  tag: string;
}

/**
 * The Editor's Link to menu: the clips already linked first, in link order with the same numbers as the "Leads to"
 * cards, then every other clip (never the clip itself) in Media order, unnumbered until it is linked.
 */
export function editorLinkRows(clip: Clip | null, clips: readonly Clip[]): EditorLinkRow[] {
  if (!clip) return [];
  const links = linkedClips(clip, clips);
  const linked = new Set(links.map((l) => l.target.id));
  return [
    ...links.map((l) => ({ id: l.target.id, name: l.target.name, number: l.number, tag: clipTag(l.target, clips) })),
    ...storyClips(clips).filter((c) => c.id !== clip.id && !linked.has(c.id)).map((c) => ({ id: c.id, name: c.name, number: null, tag: clipTag(c, clips) })),
  ];
}

export interface StoryLevels {
  /** L0: the start scene, else the first timeline clip, else the first clip (null without clips). */
  rootId: string | null;
  /** Each reachable clip's level: its shortest link distance from the root (L0 = the root). */
  level: Record<string, number>;
  /** The clip each reachable clip is first reached from on a shortest path (null for the root). */
  parent: Record<string, string | null>;
  /** The deepest level (0 with only the root; -1 without clips). */
  maxLevel: number;
  /** How many clips the root reaches, the root included. */
  reached: number;
}

/** The story's root (L0): the start scene, else the clip of the first timeline item, else the first clip. */
export function storyRootId(clips: readonly Clip[], startClipId: string | null, firstTimelineClipId: string | null): string | null {
  clips = storyClips(clips);
  const has = (id: string | null) => !!id && clips.some((c) => c.id === id);
  if (has(startClipId)) return startClipId;
  if (has(firstTimelineClipId)) return firstTimelineClipId;
  return clips[0]?.id ?? null;
}

/**
 * Levels by breadth-first search from the root along the links (in choice order). Each clip is visited once, so
 * cycles (a clip leading back to an earlier one) end the search instead of looping. Unreached clips have no level.
 */
export function storyLevels(clips: readonly Clip[], rootId: string | null): StoryLevels {
  const byId = new Map(storyClips(clips).map((c) => [c.id, c]));
  const level: Record<string, number> = {};
  const parent: Record<string, string | null> = {};
  if (!rootId || !byId.has(rootId)) return { rootId: null, level, parent, maxLevel: -1, reached: 0 };
  level[rootId] = 0;
  parent[rootId] = null;
  const queue = [rootId];
  let maxLevel = 0;
  for (let i = 0; i < queue.length; i++) {
    const clip = byId.get(queue[i])!;
    for (const choice of clip.choices) {
      const to = linkTarget(clip, choice, clips);
      if (!to || to in level || !byId.has(to)) continue;
      level[to] = level[clip.id] + 1;
      parent[to] = clip.id;
      maxLevel = Math.max(maxLevel, level[to]);
      queue.push(to);
    }
  }
  return { rootId, level, parent, maxLevel, reached: queue.length };
}

/** The shortest path root → clip (clip ids), or [] when the clip is not reached from the root. */
export function levelPath(levels: StoryLevels, id: string | null): string[] {
  if (!id || !(id in levels.level)) return [];
  const path: string[] = [];
  for (let at: string | null = id; at !== null; at = levels.parent[at] ?? null) path.unshift(at);
  return path;
}

/**
 * The path shown in the breadcrumb for the active clip: the trail the user drilled down (root first) while it still
 * starts at the root, ends at the active clip, follows existing links and visits no clip twice; otherwise the
 * shortest path from the root.
 */
export function branchPath(levels: StoryLevels, clips: readonly Clip[], trail: readonly string[], activeId: string | null): string[] {
  const valid =
    trail.length > 0 &&
    trail[0] === levels.rootId &&
    trail[trail.length - 1] === activeId &&
    new Set(trail).size === trail.length &&
    trail.every((id, i) => {
      if (i === 0) return true;
      const from = clips.find((c) => c.id === trail[i - 1]);
      return !!from && from.choices.some((ch) => linkTarget(from, ch, clips) === id);
    });
  return valid ? [...trail] : levelPath(levels, activeId);
}

/** The trail after drilling from the current path into `targetId`: back to it if it is already on the path, else one level deeper. */
export function drillTrail(path: readonly string[], targetId: string): string[] {
  const at = path.indexOf(targetId);
  return at >= 0 ? path.slice(0, at + 1) : [...path, targetId];
}

/**
 * Story Flow columns: one per level (L0, L1, L2…), each in the order the search reached its clips, then one column of
 * the clips L0 does not reach (in Media order; empty when every clip is reached).
 */
export function levelColumns(clips: readonly Clip[], levels: StoryLevels): { levels: string[][]; unreached: string[] } {
  const cols: string[][] = Array.from({ length: levels.maxLevel + 1 }, () => []);
  for (const id of Object.keys(levels.level)) cols[levels.level[id]].push(id);
  return { levels: cols, unreached: storyClips(clips).filter((c) => !(c.id in levels.level)).map((c) => c.id) };
}

/**
 * The choices that bring clips into `level` (from clips one level up). Removing them removes the level — and every level
 * below it, which is only reached through it. Level 0 (the Start Point) cannot be removed.
 */
export function levelLinks(level: number, clips: readonly Clip[], levels: StoryLevels): { clipId: string; choiceId: string }[] {
  if (level < 1) return [];
  const out: { clipId: string; choiceId: string }[] = [];
  for (const c of clips) {
    if (levels.level[c.id] !== level - 1) continue;
    for (const ch of c.choices) {
      const to = linkTarget(c, ch, clips);
      if (to && levels.level[to] === level) out.push({ clipId: c.id, choiceId: ch.id });
    }
  }
  return out;
}

/**
 * The clip Story Flow's footer (Add Video / Add Level) adds to: the selected clip when it is on the story path, else the
 * Start Point (L0) — a Not linked clip that is only being looked at never becomes the target, so Add Level always works.
 */
export function footerHostId(levels: StoryLevels, selectedId: string | null): string | null {
  return selectedId && selectedId in levels.level ? selectedId : levels.rootId;
}
