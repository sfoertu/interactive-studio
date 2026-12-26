import { Layers, Link2, Plus, Settings2, Trash2, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { levelTone, UNLINKED_TONE } from '../../lib/levelColor';
import { footerHostId, levelColumns, levelLinks, linkedClips, storyClips, type LinkedClip } from '../../lib/sceneOrder';
import { rangeForClip } from '../../lib/sequence';
import { formatTime } from '../../lib/time';
import { addLevelFrom, drillTo, openClip, removeLevel, useBranchTrail, useStory } from '../../store/branch';
import { clipTag, MAX_CHOICES, selectActiveClip, useProject, type Clip } from '../../store/project';
import { useMedia } from '../../store/media';
import { LinkBadge } from './LinkBadge';
import { importAndLink, LinkMenu, LinkSettingsPopover, unusedTargets, useOutside } from './LinkControl';

export function useLinkedClips() {
  const clip = useProject(selectActiveClip);
  const clips = useProject((s) => s.clips);
  return useMemo(() => linkedClips(clip, clips), [clip, clips]);
}


/**
 * Whether the Story Flow panel shows beside the monitor: while it is open (or while Add Level is filling a clip). The
 * monitor is centred and full width without it.
 */
export function useBranchPanelVisible() {
  const clip = useProject(selectActiveClip);
  const open = useMedia((s) => s.storyFlowOpen);
  const panelFor = useBranchTrail((s) => s.panelFor);
  return !!clip && (open || panelFor !== null);
}

/**
 * Beside the monitor: every level of the story stacked in one scrolling list — Start Point (L0), Level 1, Level 2… —
 * each under its own solid colour-coded header (pinned while its cards scroll by), then the clips the Start Point does
 * not reach. A card shows the clip's thumbnail, name, duration and fixed #ID; below L0 also its choice number (its
 * position among the choices of the clip it is reached from, the order of the buttons in Preview) and, on hover, Link
 * Settings and unlink. Clicking a card opens that clip. Level headers below L0 carry Remove level. The section at the
 * top of the scroll lights up its pill in the level bar. The footer adds to the selected clip: Add Video (another
 * choice, through the clip picker or a new import) and Add Level (open one of its choices and fill the level after it).
 */
export function LinkedStrip() {
  const clip = useProject(selectActiveClip);
  const links = useLinkedClips();
  const visible = useBranchPanelVisible();
  if (!clip || !visible) return null;
  return <StoryPanel clip={clip} links={links} />;
}

/**
 * Add Level from one of this level's clips: open it one level deeper, then let its next level be filled — through the
 * clip picker, or straight to importing a video when no unused clip is left (started inside the click, so the browser
 * allows the file dialog). A clip that already has every choice it can have just opens.
 */
function continueFrom(targetId: string, clips: readonly Clip[]) {
  const target = clips.find((c) => c.id === targetId);
  if (!target) return;
  if (target.choices.length >= MAX_CHOICES) return drillTo(targetId);
  if (unusedTargets(target, clips) > 0) return addLevelFrom(targetId);
  drillTo(targetId);
  useBranchTrail.setState({ panelFor: targetId });
  void importAndLink(targetId).finally(() => releasePanel(targetId));
}

/** Stops holding a link-less panel open for `clipId` (Add Level finished or was cancelled). */
export const releasePanel = (clipId: string) => {
  if (useBranchTrail.getState().panelFor === clipId) useBranchTrail.setState({ panelFor: null });
};

const levelName = (i: number) => (i === 0 ? 'Start Point (L0)' : `Level ${i}`);

/** A card's link: the choice of the clip it is reached from (its BFS parent) that leads to it. */
interface CardLink {
  from: Clip;
  link: LinkedClip;
}

function StoryPanel({ clip, links: selectedLinks }: { clip: Clip; links: LinkedClip[] }) {
  const clips = useProject((s) => s.clips);
  const { levels } = useStory();
  // What the footer adds to: the selected clip when it is on the story path; a Not linked clip that is only being looked
  // at never becomes the target — the Start Point (L0) is (its next level is Level 1), so Add Level is never dead.
  const reached = clip.id in levels.level;
  const hostId = footerHostId(levels, clip.id);
  const host = (hostId === clip.id ? clip : clips.find((c) => c.id === hostId)) ?? clip;
  const links = useMemo(() => (host === clip ? selectedLinks : linkedClips(host, clips)), [host, clip, selectedLinks, clips]);
  const hostLevel = host.id in levels.level ? levels.level[host.id] : null;
  const rootFull = !!levels.rootId && (clips.find((c) => c.id === levels.rootId)?.choices.length ?? 0) >= MAX_CHOICES;
  const pickerFor = useBranchTrail((s) => s.pickerFor);
  const scrollTo = useBranchTrail((s) => s.scrollTo);
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [levelMenu, setLevelMenu] = useState(false);
  const [confirm, setConfirm] = useState<number | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const levelRef = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const sections = useRef(new Map<number, HTMLElement>());
  const cards = useRef(new Map<string, HTMLLIElement>());
  const closeSettings = useCallback(() => setSettingsFor(null), []);
  const closeAdd = useCallback(() => {
    setAdding(false);
    releasePanel(host.id);
  }, [host.id]);
  const closeLevel = useCallback(() => setLevelMenu(false), []);
  const next = hostLevel !== null ? hostLevel + 1 : null;
  const full = host.choices.length >= MAX_CHOICES;
  const unused = unusedTargets(host, clips);
  // No choice yet: the next level has no clip to continue from, so Add Level adds its first clip instead of dead-ending.
  const first = links.length === 0 && next !== null;
  const columns = useMemo(() => levelColumns(clips, levels), [clips, levels]);
  const byId = useMemo(() => new Map(clips.map((c) => [c.id, c])), [clips]);

  // Each reached clip below L0: the choice that reaches it from its parent (number = position among the parent's choices).
  const cardLinks = useMemo(() => {
    const out = new Map<string, CardLink>();
    for (const id of Object.keys(levels.parent)) {
      const from = byId.get(levels.parent[id] ?? '');
      const link = from && linkedClips(from, clips).find((l) => l.target.id === id);
      if (from && link) out.set(id, { from, link });
    }
    return out;
  }, [levels, byId, clips]);
  const open = settingsFor ? cardLinks.get(settingsFor) : undefined;

  // A new footer target (another clip selected, or the looked-at clip just got linked): its picker starts closed.
  useEffect(() => setAdding(false), [host.id]);

  // Add Level opened this clip: open its picker as soon as the panel is here.
  useEffect(() => {
    if (pickerFor !== host.id) return;
    useBranchTrail.setState({ pickerFor: null });
    if (!full) setAdding(true);
  }, [pickerFor, host.id, full]);

  // A second click on Remove level confirms; the question goes away on its own after a few seconds.
  useEffect(() => {
    if (confirm === null) return;
    const t = window.setTimeout(() => setConfirm(null), 4000);
    return () => window.clearTimeout(t);
  }, [confirm]);

  // Which level section is at the top of the scroll: its pill in the level bar lights up.
  const syncInView = useCallback(() => {
    const el = list.current;
    if (!el) return;
    const sorted = [...sections.current].sort((a, b) => a[0] - b[0]);
    let top: number | null = sorted[0]?.[0] ?? null;
    // Scrolled to the end: the last level is the one being looked at, even if its header cannot reach the top.
    if (el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2) top = sorted[sorted.length - 1]?.[0] ?? top;
    else {
      const line = el.scrollTop + Math.min(el.clientHeight * 0.35, 120);
      for (const [level, section] of sorted) if (section.offsetTop <= line) top = level;
    }
    if (useBranchTrail.getState().inView !== top) useBranchTrail.setState({ inView: top });
  }, []);
  useLayoutEffect(syncInView, [syncInView, columns]);
  useEffect(() => () => useBranchTrail.setState({ inView: null }), []);

  // A level pill was clicked: bring its section to the top.
  useEffect(() => {
    if (!scrollTo) return;
    const section = sections.current.get(scrollTo.level);
    if (section && list.current) list.current.scrollTo({ top: section.offsetTop, behavior: 'smooth' });
  }, [scrollTo]);

  // The selected clip's card stays in view as the selection moves (drill down, Back, Story Tree, Media).
  useEffect(() => {
    const card = cards.current.get(clip.id);
    if (card && !scrollTo) card.scrollIntoView({ block: 'nearest' });
  }, [clip.id, scrollTo]);

  const addVideo = () => {
    // Nothing left to link: go straight to importing a new video (and link it).
    if (unused === 0 && !full) void importAndLink(host.id);
    else setAdding((a) => !a);
  };
  // Clips not in the story yet: only linking one of these makes a new level (a clip already on a level just loops back).
  const fresh = storyClips(clips).filter((c) => c.id !== host.id && !(c.id in levels.level)).length;
  const addFirstLevelClip = () => {
    // No clip left outside the story: the new level's first clip has to be a new video — go straight to importing it.
    if (fresh === 0 && !full) void importAndLink(host.id);
    else setAdding((a) => !a);
  };
  const addLevel = () => {
    if (links.length === 1) continueFrom(links[0].target.id, clips);
    else setLevelMenu((o) => !o);
  };

  const card = (id: string, level: number | null) => {
    const target = byId.get(id);
    if (!target) return null;
    const { inPoint, outPoint, speed } = rangeForClip(target, useProject.getState().sequence);
    const via = cardLinks.get(id);
    const active = id === clip.id;
    const where = level === null ? 'not linked' : levelName(level);
    const tone = levelTone(level);
    return (
      <li
        key={id}
        ref={(el) => {
          if (el) cards.current.set(id, el);
          else cards.current.delete(id);
        }}
        className="group relative shrink-0"
        data-testid="link-thumb"
        data-target={id}
        data-level={level ?? undefined}
        data-number={via?.link.number}
        data-active={active || undefined}
      >
        <button
          type="button"
          onClick={() => openClip(id)}
          aria-current={active ? 'true' : undefined}
          aria-label={`${target.name} ${clipTag(target, clips)}, ${where}${via ? `, choice ${via.link.number} from ${clipTag(via.from, clips)}` : ''}. Click to open it.`}
          title={via ? `${target.name}, button “${via.link.choice.label || 'Untitled button'}” from ${via.from.name}` : target.name}
          className={`flex h-11 w-full cursor-pointer items-center gap-2 rounded-lg border border-l-2 px-2 py-1 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${
            level === null && id !== host.id ? 'pr-9' : ''
          } ${active ? tone.cardActive : tone.card}`}
        >
          {/* Framed by a crisp ring in the level colour; a light wash of it on hover. */}
          <span className={`relative block h-6 w-10 shrink-0 overflow-hidden rounded-sm bg-black ring-1 ${tone.thumbRing}`}>
            {target.thumbnail && <img src={target.thumbnail} alt="" draggable={false} className="size-full object-cover" />}
            <span aria-hidden className={`absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100 ${tone.wash}`} />
          </span>
          <span className="min-w-0 flex-1">
            <span data-testid="link-thumb-name" className="block truncate pr-1 text-[11px] font-medium leading-4 text-fg">
              {target.name}
            </span>
            <span className="flex items-center justify-between gap-1.5 text-[10px] leading-[14px] tabular-nums text-fg-muted">
              <span className="truncate">
                {formatTime((outPoint - inPoint) / speed)}
                {via && <span className="text-fg-subtle"> · from {clipTag(via.from, clips)}</span>}
              </span>
              <span data-testid="link-thumb-id" className="shrink-0 rounded border border-line-strong px-1 text-[10px] font-medium leading-[14px] text-fg">
                {clipTag(target, clips)}
              </span>
            </span>
          </span>
        </button>
        {level === null && id !== host.id && (
          <div className="absolute right-2 top-1/2 -translate-y-1/2">
            <button
              type="button"
              data-testid="link-thumb-link"
              disabled={full || host.choices.some((ch) => ch.targetClipId === id)}
              aria-label={`Link ${target.name} as a choice of ${host.name}`}
              title={full ? `${clipTag(host, clips)} already has ${MAX_CHOICES} choices` : `Link to it from ${clipTag(host, clips)} (adds a choice)`}
              onClick={() => useProject.getState().addChoice(host.id, id)}
              className="flex size-6 cursor-pointer items-center justify-center rounded-md border border-white/25 bg-[#141417]/90 text-fg transition-colors hover:border-accent hover:bg-accent/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="size-3.5" strokeWidth={2} />
            </button>
          </div>
        )}
        {via && (
          <>
            <span aria-hidden data-testid="link-thumb-number" className="pointer-events-none absolute -left-1.5 -top-1.5 scale-90">
              <LinkBadge number={via.link.number} size="sm" />
            </span>
            {/* On hover, at the card's right end over the #ID (inside the card, never clipped by the panel edge). */}
            <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 gap-1">
              <button
                type="button"
                data-testid="link-thumb-settings"
                aria-label={`Link Settings for ${target.name}`}
                aria-expanded={settingsFor === id}
                title="Link Settings"
                onClick={() => setSettingsFor((s) => (s === id ? null : id))}
                className={`flex size-6 items-center justify-center rounded-md border border-white/20 bg-[#141417] text-fg-muted backdrop-blur transition-opacity hover:bg-white/10 hover:text-fg group-hover:opacity-100 focus-visible:opacity-100 ${
                  settingsFor === id ? 'text-fg opacity-100' : 'opacity-0'
                }`}
              >
                <Settings2 className="size-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                data-testid="link-thumb-unlink"
                aria-label={`Unlink ${target.name} from ${via.from.name}`}
                title={`Unlink from ${clipTag(via.from, clips)}`}
                onClick={() => useProject.getState().removeChoice(via.from.id, via.link.choice.id)}
                className="flex size-6 items-center justify-center rounded-md border border-white/20 bg-[#141417] text-fg-muted opacity-0 backdrop-blur transition-opacity hover:bg-white/10 hover:text-fg group-hover:opacity-100 focus-visible:opacity-100"
              >
                <X className="size-3.5" strokeWidth={2} />
              </button>
            </div>
          </>
        )}
      </li>
    );
  };

  const header = (level: number | null, count: number) => {
    const tone = level === null ? UNLINKED_TONE : levelTone(level);
    const removable = level !== null && level > 0;
    const asking = removable && confirm === level;
    const unlinks = removable ? levelLinks(level, clips, levels).length : 0;
    return (
      <div className="sticky top-0 z-10 -ml-3 -mr-2 flex h-7 items-center gap-1.5 bg-canvas pl-3 pr-2">
        <h3 data-testid="level-section-title" className={`flex h-[18px] items-center rounded border px-1.5 text-[10px] font-semibold leading-none tabular-nums ${tone.solid}`}>
          {level === null ? 'Not linked' : levelName(level)}
        </h3>
        <span className="text-[10px] tabular-nums text-fg-subtle">
          {count} {count === 1 ? 'video' : 'videos'}
        </span>
        {removable && (
          <button
            type="button"
            data-testid="level-remove"
            data-confirm={asking || undefined}
            onClick={() => {
              if (!asking) return setConfirm(level);
              setConfirm(null);
              removeLevel(level);
            }}
            title={`Remove ${levelName(level)}: unlinks its ${count === 1 ? 'video' : `${count} videos`} from ${levelName(level - 1)}${
              level < levels.maxLevel ? ' (the levels below go too)' : ''
            }. The clips stay in Media and on the timeline.`}
            aria-label={asking ? `Confirm: remove ${levelName(level)} (${unlinks} ${unlinks === 1 ? 'link' : 'links'})` : `Remove ${levelName(level)}`}
            className={`ml-auto flex h-5 cursor-pointer items-center gap-1 rounded px-1.5 text-[10px] font-medium transition-colors ${
              asking ? 'bg-rose-600 text-white hover:bg-rose-500' : 'text-fg-subtle hover:bg-white/[0.06] hover:text-fg'
            }`}
          >
            <Trash2 className="size-3.5" strokeWidth={1.75} />
            {asking ? 'Remove level?' : <span className="sr-only">Remove level</span>}
          </button>
        )}
      </div>
    );
  };

  const section = (level: number | null, ids: string[], key: string, first: boolean) => (
    <section
      key={key}
      ref={(el) => {
        if (level === null) return;
        if (el) sections.current.set(level, el);
        else sections.current.delete(level);
      }}
      data-testid="level-section"
      data-level={level ?? 'unlinked'}
      aria-label={level === null ? 'Not linked from the Start Point' : levelName(level)}
      className={first ? '' : 'border-t border-white/5 pt-2'}
    >
      {header(level, ids.length)}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-1.5 pt-1" aria-label={`${level === null ? 'Not linked' : levelName(level)} videos`}>{ids.map((id) => card(id, level))}</ul>
    </section>
  );

  return (
    <section
      data-testid="link-strip"
      aria-label="Story levels"
      className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
    >
      {/* Every level scrolls above the fixed Add Video / Add Level footer (the Story Flow header lives in the level bar);
          padding inside the scroll area keeps the corner badges from being clipped. */}
      <div ref={list} data-testid="link-strip-list" onScroll={syncInView} className="branch-scroll relative min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden pb-2 pl-3 pr-2">
        {columns.levels.map((ids, i) => section(i, ids, `l${i}`, i === 0))}
        {columns.unreached.length > 0 && section(null, columns.unreached, 'unlinked', columns.levels.length === 0)}
      </div>
      <div className="flex h-8 shrink-0 items-center border-t border-white/10 pl-3 pr-1">
        <div className="flex min-w-0 flex-1 items-center gap-2">
        <p data-testid="link-add-for" data-host={host.id} title={host.name} className="flex min-w-0 flex-1 gap-1 whitespace-nowrap text-[10.5px] tabular-nums text-fg-muted">
          <span className="shrink-0">Adds to {clipTag(host, clips)}</span>
          <span className="min-w-0 truncate text-fg">{host.name}</span>
          {next !== null && <span className="shrink-0 text-fg-subtle">→ Level {next}</span>}
        </p>
        {/* The selected clip is Not linked: one click makes it a Level 1 clip (a choice of the Start Point). */}
        {!reached && host !== clip && (
          <span className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="link-to-l0"
              disabled={rootFull}
              title={rootFull ? `Start Point (L0) already has ${MAX_CHOICES} choices: remove one first` : `Link ${clipTag(clip, clips)} ${clip.name} to the Start Point as a Level 1 clip`}
              onClick={() => useProject.getState().addChoice(host.id, clip.id)}
              className={`flex h-6 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border px-2 text-[10.5px] font-medium transition-[filter,colors] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 ${levelTone(1).soft}`}
            >
              <Link2 className="size-3.5" strokeWidth={2} />
              Link {clipTag(clip, clips)} to L0 as Level 1
            </button>
            {rootFull && (
              <span data-testid="link-to-l0-hint" className="whitespace-nowrap text-[10px] text-fg-subtle">
                L0 has {MAX_CHOICES} choices
              </span>
            )}
          </span>
        )}
        <div className="flex shrink-0 gap-2">
          <button
            ref={addRef}
            type="button"
            data-testid="link-add-video"
            aria-haspopup={unused === 0 && !full ? 'dialog' : 'listbox'}
            aria-expanded={unused === 0 && !full ? undefined : adding}
            title={full ? `${MAX_CHOICES} of ${MAX_CHOICES} choices: remove one to add another` : unused === 0 ? 'Every other clip is linked: import a new video and link it' : `Add another choice to ${clipTag(host, clips)}`}
            onClick={addVideo}
            className="flex h-6 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md border px-2 border-dashed border-line-strong text-[10.5px] font-medium text-fg transition-colors hover:border-white/30 hover:bg-white/[0.03] disabled:cursor-not-allowed disabled:text-fg-subtle disabled:hover:border-line-strong disabled:hover:bg-transparent"
          >
            <Plus className="size-3.5" strokeWidth={2} />
            Add Video
          </button>
          <button
            ref={levelRef}
            type="button"
            data-testid="link-add-level"
            data-first={first || undefined}
            aria-haspopup={first ? (fresh === 0 ? 'dialog' : 'listbox') : links.length > 1 ? 'listbox' : undefined}
            aria-expanded={first ? (fresh === 0 ? undefined : adding) : links.length > 1 ? levelMenu : undefined}
            title={
              next === null
                ? 'Select a clip in L0 or L1 first'
                : first
                  ? fresh === 0
                    ? `Every clip is already in the story: import a video as the first Level ${next} clip`
                    : `No Level ${next} clip yet: pick the first one (the next level continues from it)`
                  : `Continue from an L${next} clip and add L${next + 1}`
            }
            onClick={first ? addFirstLevelClip : addLevel}
            className={`flex h-6 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md border px-2 text-[10.5px] font-medium transition-[filter,colors] hover:brightness-110 disabled:cursor-not-allowed disabled:border-line disabled:bg-transparent disabled:text-fg-subtle disabled:hover:brightness-100 ${levelTone(next !== null ? (first ? next : next + 1) : null).soft}`}
          >
            {first ? <Plus className="size-3.5" strokeWidth={2} /> : <Layers className="size-3.5" strokeWidth={1.75} />}
            {next === null ? 'Add Level' : first ? `Add Level ${next} clip` : `Add Level (L${next + 1})`}
          </button>
        </div>
        </div>
        {full ? (
          <p data-testid="link-add-hint" className="sr-only">
            {MAX_CHOICES} of {MAX_CHOICES} choices. Remove one to add another.
          </p>
        ) : (
          unused === 0 && (
            <p data-testid="link-add-hint" className="sr-only">
              <Upload className="size-3 shrink-0" strokeWidth={2} />
              Every other clip is linked: Add Video imports a new one.
            </p>
          )
        )}
      </div>
      {adding && <LinkMenu clip={host} anchor={addRef} onClose={closeAdd} />}
      {levelMenu && <LevelMenu links={links} next={next ?? 1} anchor={levelRef} onClose={closeLevel} />}
      {open && settingsFor && (
        <LinkSettingsPopover
          key={open.link.choice.id}
          clip={open.from}
          link={open.link.choice}
          number={open.link.number}
          anchor={cards.current.get(settingsFor) ?? null}
          onClose={closeSettings}
        />
      )}
    </section>
  );
}

/** Add Level with several branches: which L{next} clip the next level continues from. */
function LevelMenu({ links, next, anchor, onClose }: { links: LinkedClip[]; next: number; anchor: React.RefObject<HTMLElement | null>; onClose: () => void }) {
  const clips = useProject((s) => s.clips);
  const menu = useRef<HTMLUListElement>(null);
  const refs = useMemo(() => [anchor, menu], [anchor]);
  const [hi, setHi] = useState(0);
  useOutside(true, refs, onClose);
  useEffect(() => menu.current?.focus({ preventScroll: true }), []);
  const r = anchor.current?.getBoundingClientRect();
  const width = 280;
  const pick = (l: LinkedClip | undefined) => {
    if (!l) return;
    onClose();
    continueFrom(l.target.id, clips);
  };
  return createPortal(
    <ul
      ref={menu}
      role="listbox"
      tabIndex={-1}
      aria-label={`Continue the story from an L${next} clip`}
      data-testid="level-menu"
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          pick(links[hi]);
        } else if (e.key === 'Escape' || e.key === 'Tab') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
          anchor.current?.focus();
        }
      }}
      style={{ left: r ? Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)) : 8, bottom: r ? window.innerHeight - r.top + 6 : 8, width }}
      className="fixed z-50 rounded-xl border border-line-strong bg-elevated p-1 shadow-xl shadow-black/60 outline-none"
    >
      <li role="presentation" className="px-2 pb-1 pt-1.5 text-[11px] text-fg-muted">
        Continue from which L{next} clip? Its L{next + 1} choices come next.
      </li>
      {links.map((l, i) => (
        <li
          key={l.choice.id}
          role="option"
          aria-selected={i === hi}
          data-testid="level-menu-option"
          data-target={l.target.id}
          onPointerEnter={() => setHi(i)}
          onClick={() => pick(l)}
          className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-[12px] ${i === hi ? 'bg-white/[0.06] text-fg' : 'text-fg-muted'}`}
        >
          <LinkBadge number={l.number} size="sm" />
          <span className="min-w-0 flex-1 truncate">{l.target.name}</span>
          <span className="shrink-0 text-[11px] tabular-nums text-fg-subtle">{clipTag(l.target, clips)}</span>
        </li>
      ))}
    </ul>,
    document.body,
  );
}
