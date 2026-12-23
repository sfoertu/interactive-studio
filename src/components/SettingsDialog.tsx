import { motion } from 'framer-motion';
import { HardDrive, KeyRound, Link2, Loader2, RotateCw, Search, Settings, TriangleAlert, X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { locateFilesWithPicker, relinkWithPicker } from '../lib/importer';
import { mediaDbAvailable } from '../lib/mediaDb';
import { keepLinkedClips, removeAllStored, removeStored, useKeep } from '../store/keep';
import { allowAccess, forgetAllHandles, forgetHandle, linkingActive, linkSupported, useLinks } from '../store/links';
import { useMedia } from '../store/media';
import { useProject, type Clip } from '../store/project';

const formatBytes = (n: number) =>
  n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

/** Shown on a Media card only when a fallback copy could not be saved (the clip will need Locate file after a reload). */
export function StorageFailBadge({ clip }: { clip: Clip }) {
  const entry = useKeep((s) => s.entries[clip.id]);
  if (entry?.status !== 'failed') return null;
  return (
    <span
      className="inline-flex items-center rounded-[5px] border border-red-400/30 bg-red-400/10 px-1.5 py-px text-[10px] font-semibold text-red-300"
      title={`Not saved for next time — ${entry.reason}. After a reload, use Locate file to reconnect it.`}
      data-testid="keep-badge"
      data-status="failed"
    >
      Not saved
    </span>
  );
}

export function RowAction({ label, children, onClick, testId }: { label: string; children: ReactNode; onClick: () => void; testId?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      data-testid={testId}
      onClick={onClick}
      className="shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium text-fg-muted hover:bg-white/[0.08] hover:text-fg"
    >
      {children}
    </button>
  );
}

function Line({ icon, text, tone = 'muted', children }: { icon: ReactNode; text: string; tone?: 'muted' | 'warn' | 'error'; children?: ReactNode }) {
  const color = tone === 'warn' ? 'text-amber-200' : tone === 'error' ? 'text-red-200' : 'text-fg-muted';
  return (
    <div className={`flex items-center gap-1.5 text-[11px] ${color}`}>
      {icon}
      <span className="min-w-0 flex-1 truncate">{text}</span>
      {children}
    </div>
  );
}

/** How one clip comes back after a reload: its remembered link and / or its copy, with their actions. */
function MediaRow({ clip }: { clip: Clip }) {
  const link = useLinks((s) => s.status[clip.id]);
  const copy = useKeep((s) => s.entries[clip.id]);
  const online = useMedia((s) => !!s.urls[clip.id]);
  const icon = (I: typeof Link2) => <I className="size-3 shrink-0" strokeWidth={1.75} />;
  return (
    <li className="flex gap-3 border-b border-line py-2.5 last:border-b-0" data-testid="media-row" data-clip={clip.fileName}>
      <img src={clip.thumbnail || undefined} alt="" className={`aspect-video w-16 shrink-0 rounded object-cover ${online ? '' : 'opacity-40 grayscale'}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate text-[12px] font-medium text-fg" title={clip.fileName}>
          {clip.name} <span className="font-normal text-fg-subtle">· {clip.fileName}</span>
        </p>
        {link === 'linked' && (
          <Line icon={icon(Link2)} text="Original file · reconnects automatically">
            <RowAction label={`Forget link to ${clip.name}`} onClick={() => void forgetHandle(clip.id)}>Forget link</RowAction>
          </Line>
        )}
        {link === 'permission' && (
          <Line icon={icon(KeyRound)} text="Original file · the browser asks for access" tone="warn">
            <RowAction label={`Allow access to ${clip.name}`} onClick={() => void allowAccess([clip.id])}>Allow access</RowAction>
            <RowAction label={`Forget link to ${clip.name}`} onClick={() => void forgetHandle(clip.id)}>Forget link</RowAction>
          </Line>
        )}
        {link === 'missing' && (
          <Line icon={icon(Search)} text="Original file · can’t be found (moved or renamed)" tone="warn">
            <RowAction label={`Locate ${clip.name}`} onClick={() => void relinkWithPicker(clip.id)}>Locate file</RowAction>
            <RowAction label={`Forget link to ${clip.name}`} onClick={() => void forgetHandle(clip.id)}>Forget link</RowAction>
          </Line>
        )}
        {copy?.status === 'stored' && (
          <Line icon={icon(HardDrive)} text={`Copy in this browser · ${formatBytes(copy.size)}`}>
            <RowAction label={`Remove copy of ${clip.name}`} testId="remove-copy" onClick={() => void removeStored(clip.id)}>Remove copy</RowAction>
          </Line>
        )}
        {copy?.status === 'saving' && <Line icon={<Loader2 className="size-3 shrink-0 animate-spin" />} text={`Saving a copy · ${formatBytes(copy.size)}`} />}
        {copy?.status === 'failed' && (
          <Line icon={icon(TriangleAlert)} text={`Copy not saved — ${copy.reason}`} tone="error">
            {online && <RowAction label={`Try saving ${clip.name} again`} onClick={() => void keepLinkedClips()}>Try again</RowAction>}
          </Line>
        )}
        {!link && !copy && (
          <Line icon={icon(TriangleAlert)} text={online ? 'This session only — Locate file after a reload' : 'Not available — Locate file to reconnect'} tone={online ? 'muted' : 'warn'} />
        )}
      </div>
    </li>
  );
}

/** Settings → Manage stored media: remembered links and kept copies, per clip and in bulk. */
export function SettingsDialog() {
  const close = () => useMedia.getState().setSettingsOpen(false);
  const clips = useProject((s) => s.clips);
  const status = useLinks((s) => s.status);
  const entries = useKeep((s) => s.entries);
  const links = clips.filter((c) => status[c.id]).length;
  const copies = clips.filter((c) => entries[c.id]?.status === 'stored');
  const bytes = copies.reduce((n, c) => n + entries[c.id].size, 0);
  const missing = clips.some((c) => status[c.id] === 'missing');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        data-testid="settings-dialog"
        className="flex max-h-[80vh] w-[520px] flex-col rounded-2xl border border-line-strong bg-panel shadow-2xl shadow-black/60"
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
      >
        <div className="flex items-center gap-2 border-b border-line px-5 py-4">
          <Settings className="size-4 text-fg-muted" />
          <h2 id="settings-title" className="text-[14px] font-semibold text-fg">
            Settings
          </h2>
          <button type="button" aria-label="Close" onClick={close} className="ml-auto rounded-md p-1 text-fg-subtle hover:bg-white/[0.06] hover:text-fg">
            <X className="size-4" />
          </button>
        </div>

        <section className="flex min-h-0 flex-col gap-3 px-5 py-4" aria-labelledby="stored-media-title">
          <div>
            <h3 id="stored-media-title" className="text-[13px] font-semibold text-fg">
              Manage stored media
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-fg-muted">
              {linkSupported()
                ? 'Videos reconnect automatically when the project opens: Interactive Studio remembers a read-only link to each original file. When a link can’t be kept, it saves a copy in this browser if there is room. Nothing is uploaded.'
                : 'Videos reconnect automatically when the project opens: this browser can’t remember links to files, so Interactive Studio saves a copy of each video in the browser when there is room. Nothing is uploaded.'}
            </p>
          </div>
          {clips.length === 0 ? (
            <p className="rounded-lg border border-line px-3 py-4 text-center text-[12px] text-fg-muted">No clips in this project yet.</p>
          ) : (
            <ul className="min-h-0 overflow-y-auto rounded-lg border border-line px-3" data-testid="media-rows">
              {clips.map((c) => (
                <MediaRow key={c.id} clip={c} />
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-fg-muted" data-testid="stored-summary">
            <span className="min-w-0 flex-1 tabular-nums">
              {links} {links === 1 ? 'link' : 'links'} · {copies.length} {copies.length === 1 ? 'copy' : 'copies'}
              {copies.length > 0 ? ` (${formatBytes(bytes)})` : ''}
            </span>
            {missing && linkingActive() && (
              <RowAction label="Locate missing files" onClick={() => void locateFilesWithPicker()}>
                <span className="inline-flex items-center gap-1">
                  <RotateCw className="size-3" />
                  Locate files…
                </span>
              </RowAction>
            )}
            {copies.length > 0 && (
              <RowAction
                label="Remove all copies"
                testId="remove-all-copies"
                onClick={() => {
                  if (window.confirm('Remove all copies stored in this browser, for every project? Your clips, edits and original files are not affected.')) void removeAllStored();
                }}
              >
                Remove all copies
              </RowAction>
            )}
            {links > 0 && (
              <RowAction
                label="Forget all links"
                testId="forget-all-links"
                onClick={() => {
                  if (window.confirm('Forget all file links, for every project? Your clips, edits and the files themselves are not affected.')) void forgetAllHandles();
                }}
              >
                Forget all links
              </RowAction>
            )}
          </div>
          {!mediaDbAvailable() && <p className="text-[11px] text-amber-200">This browser can’t store links or copies — files need Locate file after each reload.</p>}
        </section>
      </motion.div>
    </motion.div>
  );
}
