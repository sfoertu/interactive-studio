import { Film, KeyRound, Link2, Loader2, Lock, Trash2, TriangleAlert, Upload, WandSparkles, X } from 'lucide-react';
import { EffectsLibrary } from './EffectsLibrary';
import { useEffect, useRef } from 'react';
import { ACCEPT_ATTR, importFiles, importWithPicker, locateFiles, locateFilesWithPicker, relinkClip, relinkWithPicker } from '../lib/importer';
import { allowAccess, forgetHandle, linkingActive, useLinks } from '../store/links';
import { formatTime } from '../lib/time';
import { useMedia } from '../store/media';
import { focusClip } from '../store/player';
import { CLIP_DRAG_TYPE } from './editor/Timeline';
import { clipTag, isAudioSource, useProject, type Clip } from '../store/project';
import { StartBadge } from './ui';
import { StorageFailBadge } from './SettingsDialog';
import { removeStored, useKeep } from '../store/keep';
import { clipUsedElsewhere, copyReadOnlyProject, retryEditing, useLibrary } from '../store/library';

function Dropzone() {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragActive = useMedia((s) => s.dragActive);
  return (
    <>
      <button
        type="button"
        onClick={() => (linkingActive() ? void importWithPicker() : inputRef.current?.click())}
        className={`flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
          dragActive
            ? 'border-accent bg-accent/10'
            : 'border-white/20 hover:border-white/35 hover:bg-white/[0.03]'
        }`}
      >
        <Upload className="mb-1 size-5 text-fg-muted" strokeWidth={1.75} />
        <span className="text-[13px] font-semibold text-fg">Import Clips</span>
        <span className="text-[11px] text-fg-muted">Drag and drop or click to browse</span>
        <span className="text-[10px] text-fg-subtle">.mp4 · .webm</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) void importFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </>
  );
}

/** The open project can't be saved from this tab (open in another tab, saved by a newer version, or unreadable). */
function ReadOnlyBanner() {
  const reason = useLibrary((s) => (s.readOnly ? s.readOnlyReason : null));
  if (!reason) return null;
  const text =
    reason === 'other-tab'
      ? { title: 'Open in another tab', body: 'This project is being edited in another tab, so changes here aren’t saved. Close the other tab and try again, or keep working on a copy.' }
      : reason === 'newer'
        ? { title: 'Saved by a newer version', body: 'This project was saved by a newer version of Interactive Studio. It is left untouched; update the app to edit it, or open another project.' }
        : { title: 'Couldn’t be loaded', body: 'This project couldn’t be read, so it is left untouched. Restore a recovery point from Projects, or open another project.' };
  const action = 'flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md border border-amber-400/30 text-[12px] font-medium text-amber-200 hover:bg-amber-400/10';
  return (
    <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-3" data-testid="read-only-banner" data-reason={reason}>
      <div className="flex gap-2">
        <Lock className="mt-0.5 size-4 shrink-0 text-amber-300" />
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-amber-200">{text.title} · read-only</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-fg-muted">{text.body}</p>
        </div>
      </div>
      <div className="mt-2.5 flex gap-2">
        {reason === 'other-tab' ? (
          <>
            <button type="button" data-testid="read-only-retry" onClick={() => void retryEditing()} className={action}>
              Try again
            </button>
            <button type="button" data-testid="read-only-copy" onClick={() => void copyReadOnlyProject()} className={action}>
              Make a copy
            </button>
          </>
        ) : (
          <button type="button" onClick={() => useMedia.getState().setProjectsOpen(true)} className={action}>
            Open Projects…
          </button>
        )}
      </div>
    </div>
  );
}

function AccessBanner({ count }: { count: number }) {
  return (
    <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-3" data-testid="access-banner">
      <div className="flex gap-2">
        <KeyRound className="mt-0.5 size-4 shrink-0 text-amber-300" />
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-amber-200">
            {count === 1 ? '1 linked file needs' : `${count} linked files need`} access
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-fg-muted">
            The browser asks again before reopening your original files. Access is read-only.
          </p>
        </div>
      </div>
      <button
        type="button"
        data-testid="allow-access-all"
        onClick={() => void allowAccess()}
        className="mt-2.5 flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-amber-400/30 text-[12px] font-medium text-amber-200 hover:bg-amber-400/10"
      >
        <KeyRound className="size-3.5" />
        Allow access
      </button>
    </div>
  );
}

function RelinkBanner({ count }: { count: number }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.06] p-3" data-testid="relink-banner">
      <div className="flex gap-2">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-300" />
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-amber-200">
            {count === 1 ? '1 clip can’t be found' : `${count} clips can’t be found`}
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-fg-muted">
            Their files were moved, renamed or aren’t available. Pick them once from their new location — your edit stays as it is.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => (linkingActive() ? void locateFilesWithPicker() : inputRef.current?.click())}
        className="mt-2.5 flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-amber-400/30 text-[12px] font-medium text-amber-200 hover:bg-amber-400/10"
      >
        <Link2 className="size-3.5" />
        Locate files
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) void locateFiles([...e.target.files].map((file) => ({ file })));
          e.target.value = '';
        }}
      />
    </div>
  );
}

function NoticeBar() {
  const notice = useMedia((s) => s.notice);
  const clear = useMedia((s) => s.clearNotice);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(clear, 6000);
    return () => window.clearTimeout(timer);
  }, [notice, clear]);
  if (!notice) return null;
  const tone =
    notice.tone === 'info'
      ? 'border-line bg-raised text-fg-muted'
      : notice.tone === 'warning'
        ? 'border-amber-400/25 bg-amber-400/[0.06] text-amber-200'
        : 'border-red-400/25 bg-red-400/[0.06] text-red-200';
  return (
    <div role="status" className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${tone}`}>
      <span className="min-w-0 flex-1">{notice.text}</span>
      <button type="button" onClick={clear} aria-label="Dismiss" className="text-fg-subtle hover:text-fg">
        <X className="size-3.5" />
      </button>
    </div>
  );
}

function ClipItem({
  clip,
  active,
  isStart,
  offline,
  onTimeline,
}: {
  clip: Clip;
  active: boolean;
  isStart: boolean;
  offline: boolean;
  onTimeline: boolean;
}) {
  const removeClip = useProject((s) => s.removeClip);
  const tag = useProject((s) => clipTag(clip, s.clips));
  const removeUrl = useMedia((s) => s.removeUrl);
  const relinkRef = useRef<HTMLInputElement>(null);
  const notSaved = useKeep((s) => s.entries[clip.id]?.status === 'failed');
  const link = useLinks((s) => s.status[clip.id]);
  const stem = clip.fileName.replace(/\.[^.]+$/, '');

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(CLIP_DRAG_TYPE, clip.id);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      title="Drag onto the timeline to add it"
      data-testid="media-clip"
      className={`group relative flex gap-3 rounded-xl border p-2 transition-colors ${
        active ? 'border-accent bg-accent/[0.07]' : 'border-transparent hover:bg-white/[0.04]'
      }`}
    >
      <button
        type="button"
        onClick={() => focusClip(clip.id)}
        className="absolute inset-0 rounded-xl"
        aria-label={`Select ${clip.name}`}
        aria-pressed={active}
      />
      <div className="pointer-events-none relative aspect-video w-[92px] shrink-0 overflow-hidden rounded-md bg-black">
        <img src={clip.thumbnail || undefined} alt="" className={`size-full object-cover ${offline ? 'opacity-40 grayscale' : ''}`} />
        {/* The clip's permanent #ID, the same one the timeline, monitor, branch panel and Story Tree show. */}
        <span data-testid="media-clip-id" className="absolute left-1 top-1 rounded bg-black/75 px-1 py-px text-[10px] font-semibold leading-4 tabular-nums text-fg ring-1 ring-white/15">
          {tag}
        </span>
      </div>
      <div className="pointer-events-none flex min-w-0 flex-1 flex-col justify-center gap-0.5 pr-5">
        <p className="truncate text-[13px] font-medium text-fg" title={clip.fileName}>
          {clip.name}
        </p>
        {stem !== clip.name && <p className="truncate text-[10px] text-fg-subtle">{clip.fileName}</p>}
        <p className="text-[12px] tabular-nums text-fg-muted">
          {formatTime(clip.duration)}
          {!onTimeline && <span className="ml-1.5 text-[10px] text-fg-subtle">· not on timeline</span>}
        </p>
        {(isStart || offline || notSaved) && (
          <div className="mt-0.5 flex items-center gap-1">
            {isStart && <StartBadge />}
            {!offline && <StorageFailBadge clip={clip} />}
            {offline && link === 'permission' && (
              <button
                type="button"
                data-testid="allow-access"
                aria-label={`Allow access to ${clip.fileName}`}
                onClick={() => void allowAccess([clip.id])}
                title="Let the browser reopen the original file (read-only)"
                className="pointer-events-auto relative z-10 ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-amber-400/30 px-1.5 py-px text-[10px] font-medium text-amber-200 hover:bg-amber-400/10"
              >
                <KeyRound className="size-3" />
                Allow access
              </button>
            )}
            {offline && link !== 'permission' && (
              <button
                type="button"
                data-testid="locate-file"
                aria-label={`Locate ${clip.fileName}`}
                title={link === 'missing' ? 'The file was moved, renamed or deleted — pick it from its new location' : 'Pick the original file'}
                onClick={() => (linkingActive() ? void relinkWithPicker(clip.id) : relinkRef.current?.click())}
                className="pointer-events-auto relative z-10 ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-amber-400/30 px-1.5 py-px text-[10px] font-medium text-amber-200 hover:bg-amber-400/10"
              >
                <Link2 className="size-3" />
                Locate file
              </button>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          if (window.confirm(`Remove "${clip.name}" from the project? Choices that lead to it will be cleared.`)) {
            removeClip(clip.id);
            // Duplicated projects share clip ids: keep the media while another project (or recovery point) uses it.
            void clipUsedElsewhere(clip.id).then((shared) => {
              if (shared) return;
              removeUrl(clip.id);
              void removeStored(clip.id, { quiet: true });
              void forgetHandle(clip.id);
            });
          }
        }}
        aria-label={`Remove ${clip.name}`}
        className="absolute right-2 top-2 rounded-md p-1 text-fg-subtle opacity-0 transition-opacity hover:bg-white/10 hover:text-fg focus-visible:opacity-100 group-hover:opacity-100"
      >
        <Trash2 className="size-3.5" />
      </button>
      {offline && (
        <>
          <input
            ref={relinkRef}
            type="file"
            accept={ACCEPT_ATTR}
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void relinkClip(clip.id, file);
              e.target.value = '';
            }}
          />
        </>
      )}
    </div>
  );
}

export function MediaBin() {
  const clips = useProject((s) => s.clips);
  const videoClips = clips.filter((c) => !isAudioSource(c));
  const activeClipId = useProject((s) => s.activeClipId);
  const startClipId = useProject((s) => s.startClipId);
  const urls = useMedia((s) => s.urls);
  const importing = useMedia((s) => s.importing);
  const sequence = useProject((s) => s.sequence);
  const keepRestoring = useKeep((s) => s.restoring);
  const linkRestoring = useLinks((s) => s.restoring);
  const restoring = keepRestoring || linkRestoring;
  const linkStatus = useLinks((s) => s.status);
  const offline = restoring ? [] : clips.filter((c) => !urls[c.id]);
  const accessCount = offline.filter((c) => linkStatus[c.id] === 'permission').length;
  const offlineCount = offline.length - accessCount;
  const panel = useMedia((s) => s.leftPanel);
  const setPanel = useMedia((s) => s.setLeftPanel);
  const tab = (key: 'media' | 'effects', Icon: typeof Film, label: string, count?: number) => (
    <button
      type="button"
      role="tab"
      aria-selected={panel === key}
      onClick={() => setPanel(key)}
      className={`relative flex h-full items-center gap-2 px-1 text-[13px] font-semibold transition-colors ${
        panel === key ? 'text-fg' : 'text-fg-muted hover:text-fg'
      }`}
    >
      <Icon className="size-4" strokeWidth={1.75} />
      {label}
      {count ? <span className="text-[11px] font-normal tabular-nums text-fg-subtle">{count}</span> : null}
      {panel === key && <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-accent" />}
    </button>
  );

  return (
    <aside data-testid="media-panel" className="flex w-[232px] shrink-0 flex-col border-r border-line bg-panel">
      <div role="tablist" aria-label="Library" className="flex h-12 shrink-0 items-center gap-5 border-b border-line px-4">
        {tab('media', Film, 'Media', videoClips.length)}
        {tab('effects', WandSparkles, 'Effects')}
      </div>
      {panel === 'effects' ? (
        <EffectsLibrary />
      ) : (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        <Dropzone />
        <NoticeBar />
        <ReadOnlyBanner />
        {accessCount > 0 && <AccessBanner count={accessCount} />}
        {offlineCount > 0 && <RelinkBanner count={offlineCount} />}
        <div className="flex flex-col gap-1">
          {videoClips.map((clip) => (
            <ClipItem
              key={clip.id}
              clip={clip}
              active={clip.id === activeClipId}
              isStart={clip.id === startClipId}
              offline={!urls[clip.id] && !restoring}
              onTimeline={sequence.some((i) => i.clipId === clip.id)}
            />
          ))}
          {Array.from({ length: importing }, (_, i) => (
            <div key={`importing-${i}`} className="flex items-center gap-3 rounded-xl p-2">
              <div className="flex aspect-video w-[92px] items-center justify-center rounded-md bg-raised">
                <Loader2 className="size-4 animate-spin text-fg-subtle" />
              </div>
              <span className="text-[12px] text-fg-muted">Importing…</span>
            </div>
          ))}
        </div>
        {restoring && clips.length > 0 && (
          <p className="flex items-center gap-1.5 px-1 text-[11px] text-fg-muted" data-testid="keep-restoring">
            <Loader2 className="size-3.5 animate-spin" />
            Restoring media from this device…
          </p>
        )}
      </div>
      )}
    </aside>
  );
}
