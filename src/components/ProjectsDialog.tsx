import { motion } from 'framer-motion';
import { ArrowLeft, FileDown, FolderOpen, History, Info, Plus, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ProjectRecord, SnapshotRecord } from '../lib/projectDb';
import { schemaStatus } from '../lib/projectFormat';
import { formatTime } from '../lib/time';
import {
  deleteProject,
  duplicateProject,
  listLibrary,
  listRecoveryPoints,
  newProject,
  openProject,
  openProjectFromFile,
  projectFileContents,
  projectsOpenElsewhere,
  renameProject,
  restoreRecoveryPoint,
  saveProjectToFile,
  useLibrary,
} from '../store/library';
import { useMedia } from '../store/media';
import { useProject } from '../store/project';
import { RowAction } from './SettingsDialog';

const BADGE = 'rounded-[5px] border px-1.5 py-px text-[10px] font-semibold';
const PRIMARY = 'flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40';
const SECONDARY =
  'flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-4 text-[13px] font-medium text-fg hover:bg-white/[0.06] disabled:opacity-40';

const formatBytes = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function when(at: number) {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  return today ? `today ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

function ProjectRow({ rec, current, elsewhere, onDone }: { rec: ProjectRecord; current: boolean; elsewhere: boolean; onDone: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const newer = schemaStatus(rec.version) === 'newer';
  return (
    <li className="flex gap-3 border-b border-line py-2.5 last:border-b-0" data-testid="project-row" data-title={rec.title} data-current={current || undefined}>
      {rec.thumbnail ? (
        <img src={rec.thumbnail} alt="" className="aspect-video w-16 shrink-0 rounded object-cover" />
      ) : (
        <div className="flex aspect-video w-16 shrink-0 items-center justify-center rounded bg-raised text-fg-subtle">
          <FolderOpen className="size-4" strokeWidth={1.5} />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {draft !== null ? (
          <input
            autoFocus
            value={draft}
            aria-label="Project name"
            data-testid="project-rename-input"
            onChange={(e) => setDraft(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={() => {
              const name = draft;
              setDraft(null);
              if (name.trim() && name !== rec.title) void renameProject(rec.id, name).then(onDone);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                e.stopPropagation();
                setDraft(null);
              }
            }}
            className="h-6 rounded-md border border-accent bg-raised px-1.5 text-[12px] text-fg outline-none"
          />
        ) : (
          <p className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-fg">
            <span className="truncate" title={rec.title}>
              {rec.title}
            </span>
            {current && <span className={`${BADGE} border-accent/40 bg-accent/15 text-blue-200`}>Current</span>}
            {elsewhere && <span className={`${BADGE} border-amber-400/30 bg-amber-400/10 text-amber-200`}>Open in another tab</span>}
            {newer && <span className={`${BADGE} border-amber-400/30 bg-amber-400/10 text-amber-200`}>Newer version</span>}
          </p>
        )}
        <p className="text-[11px] tabular-nums text-fg-subtle">
          {rec.clipCount} {rec.clipCount === 1 ? 'clip' : 'clips'} · {formatTime(rec.duration)} · Edited {when(rec.updatedAt)}
        </p>
        <div className="-ml-1.5 flex flex-wrap items-center">
          {!current && (
            <RowAction label={`Open ${rec.title}`} testId="project-open" onClick={() => void openProject(rec.id).then(() => useMedia.getState().setProjectsOpen(false))}>
              Open
            </RowAction>
          )}
          {!newer && (
            <RowAction label={`Rename ${rec.title}`} testId="project-rename" onClick={() => setDraft(rec.title)}>
              Rename
            </RowAction>
          )}
          <RowAction label={`Duplicate ${rec.title}`} testId="project-duplicate" onClick={() => void duplicateProject(rec.id).then(onDone)}>
            Duplicate
          </RowAction>
          {!current && !elsewhere && (
            <RowAction
              label={`Delete ${rec.title}`}
              testId="project-delete"
              onClick={() => {
                if (window.confirm(`Delete “${rec.title}”? A recovery point is kept, so it can be restored later. Video files are not affected.`))
                  void deleteProject(rec.id).then(onDone);
              }}
            >
              Delete
            </RowAction>
          )}
        </div>
      </div>
    </li>
  );
}

function RecoveryRow({ snap, projectTitle, onDone }: { snap: SnapshotRecord; projectTitle: string | null; onDone: () => void }) {
  return (
    <li className="flex items-center gap-2 border-b border-line py-2 last:border-b-0" data-testid="recovery-row" data-reason={snap.reason}>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12px] text-fg">
          {snap.title} <span className="text-fg-subtle">· {snap.reason}</span>
        </p>
        <p className="text-[11px] tabular-nums text-fg-subtle">
          {when(snap.at)} · {snap.clipIds.length} {snap.clipIds.length === 1 ? 'clip' : 'clips'}
          {projectTitle === null ? ' · project deleted' : ''}
        </p>
      </div>
      <RowAction
        label={`Restore ${snap.title} from ${when(snap.at)}`}
        testId="recovery-restore"
        onClick={() => {
          const into = projectTitle !== null && snap.projectId === useLibrary.getState().currentId && !useLibrary.getState().readOnly;
          const msg = into
            ? `Restore “${snap.title}” to the version from ${when(snap.at)}? The current state is kept as a recovery point first.`
            : `Open the version from ${when(snap.at)} as a new project? Nothing else is changed.`;
          if (window.confirm(msg)) void restoreRecoveryPoint(snap.id!).then(onDone);
        }}
      >
        Restore
      </RowAction>
    </li>
  );
}

/** The confirmation before writing a project file: what is in it, and that video files are not. */
function SaveToFileView({ onBack }: { onBack: () => void }) {
  const info = projectFileContents();
  const [busy, setBusy] = useState(false);
  return (
    <section className="flex min-h-0 flex-col gap-3 px-5 py-4" aria-labelledby="save-file-title" data-testid="save-file-view">
      <div>
        <h3 id="save-file-title" className="text-[13px] font-semibold text-fg">
          Save to file
        </h3>
        <p className="mt-1 text-[11px] leading-relaxed text-fg-muted">
          Writes <span className="text-fg">{info.fileName}</span>: the edit, timeline, choices, choice design, titles and settings
          {info.logos > 0 ? `, and ${info.logos === 1 ? 'its logo' : `its ${info.logos} logos`}` : ''}. Keep it as a backup or open it on another computer.
        </p>
      </div>
      <div className="flex gap-2.5 rounded-xl border border-accent/30 bg-accent/[0.08] px-3 py-2.5 text-[12px] text-fg-muted" data-testid="media-not-included">
        <Info className="mt-0.5 size-4 shrink-0 text-blue-300" />
        <p>
          <span className="font-medium text-fg">Video files are not included.</span> The project file only lists them by name. Keep the videos
          with it; after opening the file, use Locate files in Media to reconnect them.
        </p>
      </div>
      {info.videos.length > 0 ? (
        <ul className="max-h-40 overflow-y-auto rounded-lg border border-line px-3" data-testid="save-file-videos">
          {info.videos.map((v, k) => (
            <li key={k} className="flex items-center gap-2 border-b border-line py-1.5 text-[11px] last:border-b-0">
              <span className="min-w-0 flex-1 truncate text-fg-muted">{v.name}</span>
              <span className="shrink-0 tabular-nums text-fg-subtle">{formatBytes(v.size)} · not in the file</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-line px-3 py-4 text-center text-[12px] text-fg-muted">No clips in this project yet.</p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onBack} className={SECONDARY}>
          <ArrowLeft className="size-3.5" />
          Back
        </button>
        <button
          type="button"
          data-testid="save-file-confirm"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void saveProjectToFile().then((done) => {
              setBusy(false);
              if (done) onBack();
            });
          }}
          className={PRIMARY}
        >
          <FileDown className="size-3.5" />
          Save project file…
        </button>
      </div>
    </section>
  );
}

/** Projects: the project library, recovery points and project files. */
export function ProjectsDialog() {
  const close = () => useMedia.getState().setProjectsOpen(false);
  const { mode, currentId, revision } = useLibrary();
  const title = useProject((s) => s.title);
  const [view, setView] = useState<'list' | 'save'>('list');
  const [projects, setProjects] = useState<ProjectRecord[] | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotRecord[]>([]);
  const [elsewhere, setElsewhere] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [tick, setTick] = useState(0);
  const refresh = () => setTick((n) => n + 1);

  useEffect(() => {
    let live = true;
    void Promise.all([listLibrary(), listRecoveryPoints(), projectsOpenElsewhere()]).then(([p, s, e]) => {
      if (!live) return;
      setProjects(p);
      setSnapshots(s);
      setElsewhere(e);
    });
    return () => {
      live = false;
    };
  }, [revision, tick, title]);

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

  const titles = new Map((projects ?? []).map((p) => [p.id, p.title]));
  const visibleSnaps = showAll ? snapshots : snapshots.slice(0, 6);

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
        aria-labelledby="projects-title"
        data-testid="projects-dialog"
        className="flex max-h-[85vh] w-[560px] flex-col rounded-2xl border border-line-strong bg-panel shadow-2xl shadow-black/60"
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
      >
        <div className="flex items-center gap-2 border-b border-line px-5 py-4">
          <FolderOpen className="size-4 text-fg-muted" />
          <h2 id="projects-title" className="text-[14px] font-semibold text-fg">
            Projects
          </h2>
          <button type="button" aria-label="Close" onClick={close} className="ml-auto rounded-md p-1 text-fg-subtle hover:bg-white/[0.06] hover:text-fg">
            <X className="size-4" />
          </button>
        </div>

        {view === 'save' ? (
          <SaveToFileView onBack={() => setView('list')} />
        ) : (
          <>
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
              <section className="flex flex-col gap-3" aria-labelledby="library-title">
                <div>
                  <h3 id="library-title" className="text-[13px] font-semibold text-fg">
                    Saved in this browser
                  </h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-fg-muted">
                    {mode === 'idb'
                      ? 'Every change is saved automatically. Projects keep their edit and settings; videos stay where they are on your computer.'
                      : 'This browser can’t keep a project library, so only the open project is saved. Use Save to file for backups.'}
                  </p>
                </div>
                {mode === 'idb' &&
                  (projects === null ? null : projects.length === 0 ? (
                    <p className="rounded-lg border border-line px-3 py-4 text-center text-[12px] text-fg-muted">No saved projects yet.</p>
                  ) : (
                    <ul className="rounded-lg border border-line px-3" data-testid="project-rows">
                      {projects.map((p) => (
                        <ProjectRow key={p.id} rec={p} current={p.id === currentId} elsewhere={elsewhere.has(p.id)} onDone={refresh} />
                      ))}
                    </ul>
                  ))}
              </section>

              {mode === 'idb' && (
                <section className="flex flex-col gap-3" aria-labelledby="recovery-title">
                  <div>
                    <h3 id="recovery-title" className="flex items-center gap-1.5 text-[13px] font-semibold text-fg">
                      <History className="size-3.5 text-fg-muted" />
                      Recovery points
                    </h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-fg-muted">
                      Saved when a project opens, every few minutes while you edit, and before a restore or delete. The newest 20 of each project are kept.
                    </p>
                  </div>
                  {snapshots.length === 0 ? (
                    <p className="rounded-lg border border-line px-3 py-4 text-center text-[12px] text-fg-muted">No recovery points yet.</p>
                  ) : (
                    <>
                      <ul className="rounded-lg border border-line px-3" data-testid="recovery-rows">
                        {visibleSnaps.map((s) => (
                          <RecoveryRow key={s.id} snap={s} projectTitle={titles.get(s.projectId) ?? null} onDone={refresh} />
                        ))}
                      </ul>
                      {snapshots.length > visibleSnaps.length && (
                        <div className="-mt-1">
                          <RowAction label="Show all recovery points" onClick={() => setShowAll(true)}>
                            Show all {snapshots.length}
                          </RowAction>
                        </div>
                      )}
                    </>
                  )}
                </section>
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-line px-5 py-4">
              {mode === 'idb' && (
                <button type="button" data-testid="open-from-file" onClick={() => void openProjectFromFile().then(refresh)} className={SECONDARY}>
                  <Upload className="size-3.5" />
                  Open from file…
                </button>
              )}
              <button type="button" data-testid="save-to-file" onClick={() => setView('save')} className={SECONDARY}>
                <FileDown className="size-3.5" />
                Save to file…
              </button>
              {mode === 'idb' && (
                <button type="button" data-testid="new-project" onClick={() => void newProject().then(close)} className={`${PRIMARY} ml-auto`}>
                  <Plus className="size-3.5" />
                  New project
                </button>
              )}
            </div>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}
