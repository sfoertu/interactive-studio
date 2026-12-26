import { Film, FolderOpen, GitBranch, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Pencil, Play, Settings, Share } from 'lucide-react';
import { useState } from 'react';
import { useMedia } from '../store/media';
import { useProject } from '../store/project';
import { player } from '../store/player';
import { useLibrary } from '../store/library';
import { storyClips, storyRootId } from '../lib/sceneOrder';
import { releasePanel } from './editor/LinkedStrip';
import { Tooltip } from './ui';

/** Header: shows / hides a side panel (Media / Effects on the left, the Inspector on the right) in one click. */
function PanelToggle({ side }: { side: 'left' | 'right' }) {
  const open = useMedia((s) => (side === 'left' ? s.mediaPanelOpen : s.inspectorOpen));
  const name = side === 'left' ? 'Media panel' : 'Inspector';
  const Icon = side === 'left' ? (open ? PanelLeftClose : PanelLeftOpen) : open ? PanelRightClose : PanelRightOpen;
  return (
    <Tooltip label={`${open ? 'Hide' : 'Show'} the ${name}`} align={side === 'left' ? 'start' : 'end'}>
      <button
        type="button"
        data-testid={side === 'left' ? 'toggle-media-panel' : 'toggle-inspector'}
        aria-pressed={open}
        aria-label={`${open ? 'Hide' : 'Show'} the ${name}`}
        onClick={() => (side === 'left' ? useMedia.getState().setMediaPanelOpen(!open) : useMedia.getState().setInspectorOpen(!open))}
        className={`flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-white/[0.07] hover:text-fg ${open ? 'text-fg-muted' : 'bg-accent/15 text-blue-300'}`}
      >
        <Icon className="size-4" strokeWidth={1.75} />
      </button>
    </Tooltip>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path
        d="M6 4.2v15.6a1.4 1.4 0 0 0 2.15 1.18l12.2-7.8a1.4 1.4 0 0 0 0-2.36L8.15 3.02A1.4 1.4 0 0 0 6 4.2z"
        fill="#3B82F6"
      />
    </svg>
  );
}

function ProjectTitle() {
  const title = useProject((s) => s.title);
  const setTitle = useProject((s) => s.setTitle);
  const [draft, setDraft] = useState<string | null>(null);

  if (draft !== null) {
    return (
      <input
        autoFocus
        value={draft}
        aria-label="Project title"
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => {
          setTitle(draft);
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') setDraft(null);
        }}
        className="h-8 w-56 rounded-md border border-accent bg-raised px-2 text-[13px] text-fg outline-none"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setDraft(title)}
      className="group flex h-8 max-w-64 items-center gap-2 rounded-md px-2 text-[13px] font-medium text-fg hover:bg-white/5"
      title="Rename project"
    >
      <span className="truncate">{title}</span>
      <Pencil className="size-3.5 shrink-0 text-fg-subtle group-hover:text-fg-muted" />
    </button>
  );
}

/**
 * Header: Editor | Story Flow. Editor is the clean editing workspace (no levels); Story Flow opens the branching
 * workspace beside the monitor (level pills, Back, Story Tree and every level's clips). Drives `media.storyFlowOpen`.
 */
function ModeSwitch() {
  const flow = useMedia((s) => s.storyFlowOpen || s.storyTreeOpen);
  const hasStory = useProject((s) => storyClips(s.clips).length > 0);
  const toEditor = () => {
    const id = useProject.getState().activeClipId;
    useMedia.getState().setStoryFlowOpen(false);
    if (id) releasePanel(id);
  };
  const toFlow = () => {
    const p = useProject.getState();
    // Story Flow follows the selected clip; with none selected it opens on the Start Point (L0).
    if (!p.activeClipId) {
      const root = storyRootId(p.clips, p.startClipId, p.sequence[0]?.clipId ?? null);
      if (root) p.setActiveClip(root);
    }
    useMedia.getState().setStoryFlowOpen(true);
  };
  const seg = (on: boolean) =>
    `flex h-6 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
      on ? 'bg-white/[0.1] text-fg shadow-[0_1px_2px_rgba(0,0,0,0.4)]' : 'text-fg-muted hover:text-fg disabled:hover:text-fg-muted'
    }`;
  return (
    <div role="group" aria-label="Workspace" data-testid="mode-switch" className="flex h-8 items-center gap-0.5 rounded-lg border border-line bg-white/[0.02] p-0.5">
      <button type="button" data-testid="mode-editor" aria-pressed={!flow} onClick={toEditor} title="Editor: the clean video editing workspace" className={seg(!flow)}>
        <Film className="size-3.5" strokeWidth={1.75} />
        Editor
      </button>
      <button
        type="button"
        data-testid="mode-story-flow"
        aria-pressed={flow}
        disabled={!hasStory}
        onClick={toFlow}
        title={hasStory ? 'Story Flow: the Start Point (L0), every level, its choices and the Story Tree' : 'Import a clip to build the story'}
        className={seg(flow)}
      >
        <GitBranch className={`size-3.5 ${flow ? 'text-blue-300' : ''}`} strokeWidth={1.75} />
        Story Flow
      </button>
    </div>
  );
}

const timeOf = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Autosave state of the open project: Saved / Saving… / Not saved / Read-only. */
function SaveStatus() {
  const { ready, mode, readOnly, saveStatus, lastSavedAt, saveError } = useLibrary();
  if (!ready) return null;
  let text: string;
  let tip: string;
  let tone = 'text-fg-subtle';
  if (readOnly) {
    text = 'Read-only';
    tip = 'Changes in this tab aren’t saved';
    tone = 'text-amber-200';
  } else if (saveStatus === 'error') {
    text = 'Not saved';
    tip = `Couldn’t save: ${saveError ?? 'unknown error'}. Your next change tries again — or use Projects → Save to file.`;
    tone = 'text-red-300';
  } else if (saveStatus === 'saving') {
    text = 'Saving…';
    tip = 'Saving to this browser';
  } else {
    text = 'Saved';
    tip = lastSavedAt
      ? `Saved in this browser at ${timeOf(lastSavedAt)}${mode === 'local' ? '' : ' · recovery points in Projects'}`
      : 'Changes are saved automatically in this browser';
  }
  return (
    <Tooltip label={tip}>
      <span className={`whitespace-nowrap text-[11px] tabular-nums ${tone}`} data-testid="save-status" data-status={readOnly ? 'read-only' : saveStatus} aria-live="polite">
        {text}
      </span>
    </Tooltip>
  );
}

export function Header() {
  const clips = useProject((s) => s.clips);
  const startClipId = useProject((s) => s.startClipId);
  const sequence = useProject((s) => s.sequence);
  const urls = useMedia((s) => s.urls);
  const setPreviewOpen = useMedia((s) => s.setPreviewOpen);
  const setExportOpen = useMedia((s) => s.setExportOpen);

  // Preview starts at the optional Start scene, otherwise at the first timeline clip.
  const startClip =
    clips.find((c) => c.id === startClipId) ?? clips.find((c) => c.id === sequence[0]?.clipId);
  let previewBlocked: string | null = null;
  if (clips.length === 0) previewBlocked = 'Import a clip to preview';
  else if (!startClip) previewBlocked = 'Add clips to the timeline to preview';
  else if (!urls[startClip.id]) previewBlocked = `Locate "${startClip.fileName}" to preview`;

  return (
    <header className="relative flex h-12 shrink-0 items-center border-b border-line bg-panel px-4">
      <div className="flex min-w-0 items-center gap-3">
        <PanelToggle side="left" />
        <div className="flex items-center gap-2">
          <Logo />
          <span className="text-[14px] font-semibold tracking-tight text-fg">Interactive Studio</span>
        </div>
        <span className="h-5 w-px bg-line-strong" aria-hidden />
        <Tooltip label="Projects · open, save to file, recover">
          <button
            type="button"
            aria-label="Projects"
            data-testid="projects-button"
            onClick={() => useMedia.getState().setProjectsOpen(true)}
            className="flex size-8 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-white/[0.07] hover:text-fg"
          >
            <FolderOpen className="size-4" strokeWidth={1.75} />
          </button>
        </Tooltip>
        <ProjectTitle />
        <SaveStatus />
      </div>

      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <ModeSwitch />
      </div>

      <div className="ml-auto flex items-center gap-2">
        <PanelToggle side="right" />
        <Tooltip label={previewBlocked ?? startClipId ? 'Play the story from the Start scene' : 'Play the timeline full screen'} align="end">
          <button
            type="button"
            disabled={previewBlocked !== null}
            onClick={() => {
              player.pause();
              setPreviewOpen(true);
            }}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-accent px-3 text-[13px] font-medium text-fg transition-colors hover:bg-accent/15 disabled:border-line disabled:text-fg-subtle disabled:hover:bg-transparent"
          >
            <Play className="size-3.5 fill-current" />
            Preview
          </button>
        </Tooltip>
        <Tooltip label={sequence.length ? 'Export the timeline as an MP4 (1080p, 30 fps)' : 'Add clips to the timeline to export'} align="end">
          <button
            type="button"
            disabled={sequence.length === 0}
            onClick={() => {
              player.pause();
              setExportOpen(true);
            }}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-white/[0.03] px-3 text-[13px] font-medium text-fg transition-colors hover:bg-white/[0.07] disabled:border-line disabled:text-fg-subtle disabled:hover:bg-white/[0.03]"
          >
            <Share className="size-3.5" />
            Export
          </button>
        </Tooltip>
        <Tooltip label="Settings · Manage stored media" align="end">
          <button
            type="button"
            aria-label="Settings"
            data-testid="settings-button"
            onClick={() => useMedia.getState().setSettingsOpen(true)}
            className="flex size-8 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-white/[0.07] hover:text-fg"
          >
            <Settings className="size-4" strokeWidth={1.75} />
          </button>
        </Tooltip>
      </div>
    </header>
  );
}
