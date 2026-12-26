import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Download, GitBranch, Link2, Loader2, Share, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTimelineLayout } from '../lib/sequence';
import { formatTime } from '../lib/time';
import { useMedia } from '../store/media';
import { player } from '../store/player';
import { playableChoices, useProject } from '../store/project';

type Status =
  | { kind: 'idle' }
  | { kind: 'running'; phase: 'audio' | 'video' | 'finish' | 'start'; done: number; total: number }
  | { kind: 'done'; url: string; fileName: string; size: number; duration: number }
  | { kind: 'error'; message: string };

const EXPORT_FPS = 30;
const sizeOf = (aspect: string) => (aspect === '9:16' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 });

const safeName = (title: string) => (title.trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ') || 'Interactive Studio export') + '.mp4';

/** Overall 0–1 progress: audio mix 0–8 %, frames 8–97 %, muxing the rest. */
function overall(s: Extract<Status, { kind: 'running' }>) {
  if (s.phase === 'start') return 0;
  if (s.phase === 'audio') return 0.08 * (s.total ? s.done / s.total : 0);
  if (s.phase === 'video') return 0.08 + 0.89 * (s.total ? s.done / s.total : 0);
  return 0.98;
}

/**
 * MP4 export of the plain edit: 1080p30 in the project's aspect ratio, rendered in the browser.
 * The renderer / encoder module loads only when an export starts.
 */
export function ExportDialog() {
  const close = () => useMedia.getState().setExportOpen(false);
  const layout = useTimelineLayout();
  const overlays = useProject((s) => s.overlays);
  const audioClips = useProject((s) => s.audioClips);
  const clips = useProject((s) => s.clips);
  const aspect = useProject((s) => s.aspectRatio);
  const title = useProject((s) => s.title);
  const branching = useProject((s) => s.clips.some((c) => playableChoices(c, s.clips).length > 0));
  const urls = useMedia((s) => s.urls);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const abort = useRef<AbortController | null>(null);
  const { width, height } = sizeOf(aspect);

  // Every clip used on the timeline (V1 and the audio lanes) must be online.
  const missing = useMemo(() => {
    const seen = new Map<string, { name: string; fileName: string }>();
    for (const item of layout.items) if (!urls[item.clip.id]) seen.set(item.clip.id, { name: item.clip.name, fileName: item.clip.fileName });
    for (const a of audioClips) {
      const clip = clips.find((c) => c.id === a.clipId);
      if (clip && !urls[clip.id]) seen.set(clip.id, { name: clip.name, fileName: clip.fileName });
    }
    return [...seen.values()];
  }, [layout, urls, audioClips, clips]);

  useEffect(() => player.pause(), []);
  // Leaving the dialog cancels a running export and frees the finished file.
  const statusRef = useRef(status);
  statusRef.current = status;
  useEffect(
    () => () => {
      abort.current?.abort();
      const s = statusRef.current;
      if (s.kind === 'done') URL.revokeObjectURL(s.url);
    },
    [],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (statusRef.current.kind === 'running') abort.current?.abort();
      else close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const start = async () => {
    if (status.kind === 'done') URL.revokeObjectURL(status.url);
    const ac = new AbortController();
    abort.current = ac;
    setStatus({ kind: 'running', phase: 'start', done: 0, total: 1 });
    try {
      const { exportMp4 } = await import('../lib/export/exporter');
      let last = 0;
      const result = await exportMp4({
        layout,
        overlays,
        audioClips,
        aspect,
        urls: useMedia.getState().urls,
        signal: ac.signal,
        onProgress: (p) => {
          const now = performance.now();
          if (p.phase === 'video' && p.done < p.total && now - last < 80) return;
          last = now;
          setStatus({ kind: 'running', ...p });
        },
      });
      const url = URL.createObjectURL(result.blob);
      const fileName = safeName(title);
      setStatus({ kind: 'done', url, fileName, size: result.blob.size, duration: result.duration });
      const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setStatus({ kind: 'idle' });
      else setStatus({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    } finally {
      abort.current = null;
    }
  };

  const running = status.kind === 'running';
  const empty = layout.items.length === 0;
  const pct = running ? Math.round(overall(status) * 100) : 0;

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !running) close();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        data-testid="export-dialog"
        className="w-[440px] rounded-2xl border border-line-strong bg-panel shadow-2xl shadow-black/60"
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
      >
        <div className="flex items-center gap-2 border-b border-line px-5 py-4">
          <Share className="size-4 text-fg-muted" />
          <h2 id="export-title" className="text-[14px] font-semibold text-fg">
            Export MP4
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={() => (running ? abort.current?.abort() : close())}
            className="ml-auto rounded-md p-1 text-fg-subtle hover:bg-white/[0.06] hover:text-fg"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 px-5 py-4">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
            <dt className="text-fg-muted">Resolution</dt>
            <dd className="text-right tabular-nums text-fg" data-testid="export-resolution">
              {width} × {height} · {aspect}
            </dd>
            <dt className="text-fg-muted">Frame rate</dt>
            <dd className="text-right tabular-nums text-fg">{EXPORT_FPS} fps</dd>
            <dt className="text-fg-muted">Duration</dt>
            <dd className="text-right tabular-nums text-fg" data-testid="export-duration">
              {formatTime(layout.total)}
            </dd>
            <dt className="text-fg-muted">Format</dt>
            <dd className="text-right text-fg">MP4 · H.264 + AAC</dd>
          </dl>

          {branching && (
            <div className="flex gap-2.5 rounded-xl border border-accent/30 bg-accent/[0.08] px-3 py-2.5 text-[12px] text-fg-muted" data-testid="export-branching-note">
              <GitBranch className="mt-0.5 size-4 shrink-0 text-blue-300" />
              <p>
                <span className="font-medium text-fg">This story has choices.</span> The MP4 contains the timeline in order, as a
                plain edit — choices and branches are not included.
              </p>
            </div>
          )}

          {missing.length > 0 && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-400/[0.07] px-3 py-2.5 text-[12px]" data-testid="export-missing">
              <p className="mb-1.5 flex items-center gap-1.5 font-medium text-amber-200">
                <Link2 className="size-3.5" />
                Locate {missing.length === 1 ? 'this file' : 'these files'} in the Media panel to export:
              </p>
              <ul className="flex flex-col gap-0.5 pl-5 text-fg-muted">
                {missing.map((m) => (
                  <li key={m.fileName + m.name} className="list-disc truncate">
                    <span className="text-fg">{m.fileName}</span>
                    {m.name !== m.fileName.replace(/\.[^.]+$/, '') && <span> (“{m.name}”)</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {running && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="flex items-center gap-1.5 text-fg-muted" data-testid="export-phase">
                  <Loader2 className="size-3.5 animate-spin" />
                  {status.phase === 'start' && 'Preparing…'}
                  {status.phase === 'audio' && 'Mixing audio…'}
                  {status.phase === 'video' && `Rendering frame ${status.done} of ${status.total}`}
                  {status.phase === 'finish' && 'Finishing the file…'}
                </span>
                <span className="tabular-nums text-fg">{pct}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Export progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                data-testid="export-progress"
                className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
              >
                <div className="h-full rounded-full bg-accent transition-[width] duration-150" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}

          {status.kind === 'done' && (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.07] px-3 py-2.5 text-[12px]" data-testid="export-done">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-300" />
              <p className="min-w-0 text-fg-muted">
                <span className="block truncate font-medium text-fg">{status.fileName}</span>
                <span className="tabular-nums">
                  {formatTime(status.duration)} · {(status.size / 1024 / 1024).toFixed(1)} MB — downloaded
                </span>
              </p>
            </div>
          )}

          {status.kind === 'error' && (
            <div className="flex gap-2.5 rounded-xl border border-red-400/30 bg-red-400/[0.07] px-3 py-2.5 text-[12px] text-red-200" data-testid="export-error">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <p>{status.message}</p>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
          {running ? (
            <button
              type="button"
              data-testid="export-cancel"
              onClick={() => abort.current?.abort()}
              className="h-9 rounded-lg border border-line-strong px-4 text-[13px] font-medium text-fg hover:bg-white/[0.06]"
            >
              Cancel
            </button>
          ) : (
            <>
              {status.kind === 'done' && (
                <a
                  href={status.url}
                  download={status.fileName}
                  data-testid="export-download"
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-4 text-[13px] font-medium text-fg hover:bg-white/[0.06]"
                >
                  <Download className="size-4" />
                  Download again
                </a>
              )}
              <button
                type="button"
                data-testid="export-start"
                disabled={missing.length > 0 || empty}
                onClick={() => void start()}
                className="h-9 rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {status.kind === 'done' || status.kind === 'error' ? 'Export again' : 'Export MP4'}
              </button>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
