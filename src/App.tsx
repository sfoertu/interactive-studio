import { AnimatePresence, motion } from 'framer-motion';
import { Upload } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
import { ExportDialog } from './components/ExportDialog';
import { ProjectsDialog } from './components/ProjectsDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { ChoiceDesignPanel } from './components/ChoiceDesignPanel';
import { EditorView, markIn, markOut } from './components/editor/EditorView';
const PreviewOverlay = lazy(() => import('./components/preview/PreviewOverlay').then((m) => ({ default: m.PreviewOverlay })));
import { Header } from './components/Header';
import { Inspector } from './components/inspector/Inspector';
import { MediaBin } from './components/MediaBin';
import { deleteSelection, redoEdit, splitAtPlayhead, undoEdit } from './lib/commands';
import { importFiles } from './lib/importer';
import { handlesFromDrop, linkingActive } from './store/links';
import { useMedia } from './store/media';
import { getLayout } from './lib/sequence';
import { player, usePlayer } from './store/player';
import { useProject } from './store/project';
import { applyTrim, cancelTrim, focusTrimEdge, setTrimEdge, useTrim as useTrimStore } from './store/trim';

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

/** Lets files be dropped anywhere in the window (and stops the browser from opening them). */
function useWindowFileDrop() {
  useEffect(() => {
    let depth = 0;
    const { setDragActive } = useMedia.getState();
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragActive(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragActive(false);
    };
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragActive(false);
      if (useMedia.getState().previewOpen) return;
      if (!e.dataTransfer?.files.length) return;
      // Link original files: read the dropped files' handles (must start inside the event).
      const linked = linkingActive() ? handlesFromDrop(e.dataTransfer) : null;
      if (linked) {
        const files = e.dataTransfer.files;
        void linked
          .then((picked) =>
            importFiles(
              picked.map((p) => p.file),
              { handles: new Map(picked.flatMap((p) => (p.handle ? [[p.file, p.handle] as const] : []))) },
            ),
          )
          .catch(() => importFiles(files));
      } else void importFiles(e.dataTransfer.files);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);
}

const isTextField = (el: HTMLElement | null) =>
  Boolean(el?.closest('input:not([type="range"]):not([type="checkbox"]):not([type="color"]), textarea, select, [contenteditable="true"]'));

/**
 * Editor shortcuts: Space play/pause, I/O open Trim Mode on the start / end, S or Ctrl/⌘+B split, Home/End jump, ←/→ step 0.1 s (Shift: 1 s),
 * Delete removes the selection, Ctrl/⌘+Z undo, Ctrl/⌘+Shift+Z (or Ctrl+Y) redo.
 * While typing in a field every key keeps its normal text-editing meaning.
 */
function useEditorShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const m = useMedia.getState();
      if (m.previewOpen || m.exportOpen || m.settingsOpen || m.projectsOpen || m.choiceDesignClipId) return;
      const target = e.target as HTMLElement | null;
      // Trim Mode: Esc cancels, Enter applies, I / O pick the edge, ← / → move it (Shift: 1 s), Space plays;
      // other edits (undo, split, delete…) wait until the trim is applied or cancelled.
      const trim = useTrimStore.getState().session;
      if (trim) {
        if (isTextField(target)) return;
        if (e.metaKey || e.ctrlKey || e.altKey) {
          if (['z', 'y'].includes(e.key.toLowerCase())) e.preventDefault();
          return;
        }
        const item = getLayout().items.find((i) => i.id === trim.itemId);
        const value = item ? (trim.edge === 'in' ? item.inPoint : item.outPoint) : 0;
        if (e.key === 'Escape') cancelTrim();
        else if (e.key === 'Enter') {
          if (target?.closest('button')) return;
          applyTrim();
        } else if (e.key === ' ') {
          if (target?.closest('button')) return;
          player.toggle();
        } else if (e.key === 'i' || e.key === 'I') focusTrimEdge('in');
        else if (e.key === 'o' || e.key === 'O') focusTrimEdge('out');
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const step = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 0.1);
          setTrimEdge(trim.edge, Math.round((value + step) * 10) / 10);
        } else return;
        e.preventDefault();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !isTextField(target)) {
        const k = e.key.toLowerCase();
        // Ctrl / ⌘ + B: razor — split at the playhead (the selected audio clip, else the copy), like S.
        if (k === 'b' && !e.shiftKey && useProject.getState().tab === 'editor') {
          e.preventDefault();
          splitAtPlayhead();
          return;
        }
        if (k === 'z' || k === 'y') {
          e.preventDefault();
          if (k === 'y' || e.shiftKey) redoEdit();
          else undoEdit();
        }
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (useProject.getState().tab !== 'editor') return;
      if (isTextField(target) || target?.closest('[role="slider"], input[type="range"]')) return;
      if (e.key === ' ' && target?.closest('button')) return;
      const layout = getLayout();
      if (layout.items.length === 0) return;
      const t = usePlayer.getState().currentTime;
      const step = e.shiftKey ? 1 : 0.1;
      switch (e.key) {
        case ' ':
          player.toggle();
          break;
        case 'i':
        case 'I':
          markIn();
          break;
        case 'o':
        case 'O':
          markOut();
          break;
        case 'Home':
          player.seek(0);
          break;
        case 'End':
          player.seek(layout.total);
          break;
        case 's':
        case 'S':
          splitAtPlayhead();
          break;
        case 'Delete':
        case 'Backspace':
          if (!deleteSelection()) return;
          break;
        case 'ArrowLeft':
          player.pause();
          player.seek(t - step);
          break;
        case 'ArrowRight':
          player.pause();
          player.seek(t + step);
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function DropOverlay() {
  const active = useMedia((s) => s.dragActive);
  return (
    <AnimatePresence>
      {active && (
        <motion.div
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-canvas/70 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-accent bg-panel/90 px-10 py-8">
            <Upload className="size-6 text-accent" />
            <p className="text-[15px] font-semibold text-fg">Drop to import</p>
            <p className="text-[12px] text-fg-muted">.mp4 and .webm files</p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function App() {
  const previewOpen = useMedia((s) => s.previewOpen);
  const exportOpen = useMedia((s) => s.exportOpen);
  const settingsOpen = useMedia((s) => s.settingsOpen);
  const projectsOpen = useMedia((s) => s.projectsOpen);
  const designClipId = useMedia((s) => s.choiceDesignClipId);
  const mediaOpen = useMedia((s) => s.mediaPanelOpen);
  const inspectorOpen = useMedia((s) => s.inspectorOpen);
  useWindowFileDrop();
  useEditorShortcuts();

  return (
    <div className="flex h-full min-w-[1100px] flex-col bg-canvas text-fg">
      <Header />
      <div className="flex min-h-0 flex-1">
        {mediaOpen && <MediaBin />}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-canvas">
          <EditorView />
        </main>
        {inspectorOpen && <Inspector />}
      </div>
      <DropOverlay />
      <AnimatePresence>{exportOpen && <ExportDialog key="export" />}</AnimatePresence>
      <AnimatePresence>{settingsOpen && <SettingsDialog key="settings" />}</AnimatePresence>
      <AnimatePresence>{projectsOpen && <ProjectsDialog key="projects" />}</AnimatePresence>
      <AnimatePresence>{designClipId && <ChoiceDesignPanel key="choice-design" clipId={designClipId} />}</AnimatePresence>
      <AnimatePresence>
        {previewOpen && (
          <Suspense key="preview" fallback={<div className="fixed inset-0 z-50 bg-black" />}>
            <PreviewOverlay />
          </Suspense>
        )}
      </AnimatePresence>
    </div>
  );
}
