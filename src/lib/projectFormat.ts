/**
 * Pure helpers for stored projects and project files (no browser APIs — unit-tested in Node).
 *
 * A stored project is the exact string zustand `persist` writes: `{"state": {...}, "version": n}`. It is kept
 * as written, so an older project is migrated by the store's own `migrate` when it is opened, and a project
 * written by a newer build is never rewritten by this one.
 */

/** Schema version of the project store (`persist` version in store/project.ts). */
export const CURRENT_SCHEMA = 10;
/** localStorage key used before Faz 0 · Paket 3 (kept untouched as the legacy copy). */
export const LEGACY_KEY = 'interactive-studio:project';

export const FILE_FORMAT = 'interactive-studio-project';
export const FILE_FORMAT_VERSION = 1;
export const FILE_EXTENSION = '.isproj.json';

export interface StoredPayload {
  state: Record<string, unknown>;
  version: number;
}

export type SchemaStatus = 'current' | 'older' | 'newer' | 'invalid';

export function schemaStatus(version: unknown): SchemaStatus {
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) return 'invalid';
  if (version > CURRENT_SCHEMA) return 'newer';
  return version < CURRENT_SCHEMA ? 'older' : 'current';
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Parses a stored payload string; null when it is not a project payload. */
export function parsePayload(text: string | null | undefined): StoredPayload | null {
  if (!text) return null;
  try {
    const data = JSON.parse(text) as unknown;
    if (!isObject(data) || !isObject(data.state) || typeof data.version !== 'number') return null;
    return { state: data.state, version: data.version };
  } catch {
    return null;
  }
}

export interface ProjectSummary {
  title: string;
  clipIds: string[];
  clipCount: number;
  /** Data URL of the first clip's thumbnail ('' when none). */
  thumbnail: string;
  /** Timeline length in seconds (back-to-back items minus crossfades). */
  duration: number;
  /** File names of the clips (shown before saving a project file). */
  fileNames: string[];
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** What the project list shows, read from a payload's state (tolerant of older schemas). */
export function summarize(state: Record<string, unknown>): ProjectSummary {
  const clips = Array.isArray(state.clips) ? state.clips.filter(isObject) : [];
  const sequence = Array.isArray(state.sequence) ? state.sequence.filter(isObject) : [];
  let duration = 0;
  for (const item of sequence) {
    const len = Math.max(0, num(item.outPoint, 0) - num(item.inPoint, 0)) / (num(item.speed, 1) || 1);
    const tr = isObject(item.transition) ? num(item.transition.duration, 0) : 0;
    duration += Math.max(0, len - tr);
  }
  const first = clips[0];
  return {
    title: typeof state.title === 'string' && state.title.trim() ? state.title : 'Untitled Story',
    clipIds: clips.map((c) => String(c.id)),
    clipCount: clips.length,
    thumbnail: first && typeof first.thumbnail === 'string' ? first.thumbnail : '',
    duration,
    fileNames: clips.map((c) => (typeof c.fileName === 'string' ? c.fileName : String(c.name ?? ''))),
  };
}

/** A payload string with another title (duplicates, recovered projects). */
export function withTitle(payload: StoredPayload, title: string): string {
  return JSON.stringify({ state: { ...payload.state, title }, version: payload.version });
}

/** "Story (copy)", "Story (copy 2)"… — the first name no other project has. */
export function copyTitle(title: string, taken: readonly string[], word = 'copy'): string {
  const base = title.replace(new RegExp(`\\s\\(${word}(?: \\d+)?\\)$`), '');
  const used = new Set(taken);
  for (let n = 1; ; n++) {
    const candidate = `${base} (${word}${n === 1 ? '' : ` ${n}`})`;
    if (!used.has(candidate)) return candidate;
  }
}

/** Ids of the recovery points to delete so that each project keeps its `keep` newest. */
export function snapshotsToPrune(list: readonly { id: number; projectId: string; at: number }[], keep: number): number[] {
  const byProject = new Map<string, { id: number; at: number }[]>();
  for (const s of list) (byProject.get(s.projectId) ?? byProject.set(s.projectId, []).get(s.projectId)!).push(s);
  const out: number[] = [];
  for (const items of byProject.values()) {
    items.sort((a, b) => b.at - a.at || b.id - a.id);
    out.push(...items.slice(keep).map((s) => s.id));
  }
  return out;
}

// ── Project files ─────────────────────────────────────────────────────────────────────────────

export interface ProjectFile {
  format: typeof FILE_FORMAT;
  formatVersion: number;
  schemaVersion: number;
  savedAt: string;
  /** Always false: video files are never put into a project file. */
  mediaIncluded: false;
  /** The videos the project needs (matched by name + size when they are located again). */
  media: { fileName: string; fileSize: number; duration: number }[];
  project: Record<string, unknown>;
}

/** The project file for a project's persisted state (the same fields the browser stores). */
export function buildProjectFile(state: Record<string, unknown>, version: number, savedAt = new Date()): string {
  const clips = Array.isArray(state.clips) ? state.clips.filter(isObject) : [];
  const file: ProjectFile = {
    format: FILE_FORMAT,
    formatVersion: FILE_FORMAT_VERSION,
    schemaVersion: version,
    savedAt: savedAt.toISOString(),
    mediaIncluded: false,
    media: clips.map((c) => ({ fileName: String(c.fileName ?? ''), fileSize: num(c.fileSize, 0), duration: num(c.duration, 0) })),
    project: state,
  };
  return JSON.stringify(file, null, 2);
}

export type ParsedFile =
  | { ok: true; payload: StoredPayload; summary: ProjectSummary }
  | { ok: false; reason: string };

/** Reads a project file; refuses anything it can't open without losing data. */
export function parseProjectFile(text: string): ParsedFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'This file isn’t an Interactive Studio project (it isn’t valid JSON).' };
  }
  if (!isObject(data) || data.format !== FILE_FORMAT) return { ok: false, reason: 'This file isn’t an Interactive Studio project.' };
  if (typeof data.formatVersion !== 'number' || data.formatVersion > FILE_FORMAT_VERSION)
    return { ok: false, reason: 'This project file was made by a newer version of Interactive Studio. Update the app to open it.' };
  const status = schemaStatus(data.schemaVersion);
  if (status === 'newer')
    return { ok: false, reason: `This project was saved by a newer version of Interactive Studio (format v${String(data.schemaVersion)}). Update the app to open it.` };
  if (status === 'invalid') return { ok: false, reason: 'This project file is damaged (its version is missing).' };
  const project = data.project;
  if (!isObject(project) || !Array.isArray(project.clips)) return { ok: false, reason: 'This project file is damaged (it has no clips list).' };
  if (project.sequence !== undefined && !Array.isArray(project.sequence)) return { ok: false, reason: 'This project file is damaged (its timeline is unreadable).' };
  if (project.clips.some((c) => !isObject(c) || typeof c.id !== 'string')) return { ok: false, reason: 'This project file is damaged (a clip has no id).' };
  return { ok: true, payload: { state: project, version: data.schemaVersion as number }, summary: summarize(project) };
}

/** A safe file name for a project title. */
export function projectFileName(title: string): string {
  const base = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled Story';
  return `${base}${FILE_EXTENSION}`;
}
