import { linkTarget, type Choice, type Clip } from '../store/project';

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
  return clips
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
    ...links.map((l) => ({ id: l.target.id, name: l.target.name, number: l.number })),
    ...clips.filter((c) => c.id !== clip.id && !linked.has(c.id)).map((c) => ({ id: c.id, name: c.name, number: null })),
  ];
}
