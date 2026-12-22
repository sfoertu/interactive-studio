import { motion } from 'framer-motion';
import { Palette, Redo2, Undo2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { applyPreset, type ChoiceDesign, type ChoicePreset } from '../lib/choiceDesign';
import { beginGesture, endGesture, redo, undo, useHistory } from '../store/history';
import { useMedia } from '../store/media';
import { sceneDesign, useProject, type Clip } from '../store/project';
import { AnimationPanel } from './choiceStudio/AnimationPanel';
import { BehaviorPanel } from './choiceStudio/BehaviorPanel';
import { StudioContext, type Studio, type StudioTab } from './choiceStudio/context';
import { DesignPanel } from './choiceStudio/DesignPanel';
import { LayoutPanel } from './choiceStudio/LayoutPanel';
import { markUsed } from './choiceStudio/library';
import { ScenePanel } from './choiceStudio/ScenePanel';
import { StudioBar } from './choiceStudio/StudioBar';
import { STUDIO_TABS, StudioNav } from './choiceStudio/StudioNav';
import { StudioStage } from './choiceStudio/StudioStage';
import { StylePanel } from './choiceStudio/StylePanel';
import { TextPanel } from './choiceStudio/TextPanel';
import { useLastFrame } from './choiceStudio/thumbs';
import { Segmented } from './inspector/controls';

const PANELS: Record<StudioTab, () => React.JSX.Element> = {
  design: DesignPanel,
  text: TextPanel,
  style: StylePanel,
  layout: LayoutPanel,
  animation: AnimationPanel,
  behavior: BehaviorPanel,
  scene: ScenePanel,
};

/** The tab shown when the studio opens (kept for the session, so reopening lands where the user left). */
let lastTab: StudioTab = 'design';

/**
 * Choice Design Studio: the scene's real choice buttons over its trimmed last frame, edited live.
 * Left: the categories. Centre: the stage (select, drag, resize, double-click to edit) and the choice strip.
 * Right: only the active category's controls. The stage draws the same ChoiceButtons as Preview.
 */
export function ChoiceDesignPanel({ clipId }: { clipId: string }) {
  const close = () => useMedia.getState().setChoiceDesignClip(null);
  const clip = useProject((s) => s.clips.find((c) => c.id === clipId) ?? null);
  const clips = useProject((s) => s.clips);
  const projectDesign = useProject((s) => s.choiceDesign);
  const aspect = useProject((s) => s.aspectRatio);
  const setAspect = useProject((s) => s.setAspectRatio);
  const setChoiceDesign = useProject((s) => s.setChoiceDesign);
  const updateChoice = useProject((s) => s.updateChoice);
  const canUndo = useHistory((s) => s.canUndo);
  const canRedo = useHistory((s) => s.canRedo);
  const [selectedId, setSelectedId] = useState<string | null>(clip?.choices[0]?.id ?? null);
  const [replayKey, setReplayKey] = useState(0);
  const [preview, setPreview] = useState<Partial<ChoiceDesign> | null>(null);
  const [tab, setTabState] = useState<StudioTab>(lastTab);
  const setTab = useCallback((t: StudioTab) => {
    lastTab = t;
    setPreview(null);
    setTabState(t);
  }, []);
  const { frame, offline } = useLastFrame(clip ?? ({ id: '', duration: 0, name: '', fileName: '' } as Clip));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const typing = target?.closest('input:not([type="range"]):not([type="color"]), textarea, select');
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        // An open popover or inline editor closes first, then the studio.
        const inline = document.querySelector<HTMLInputElement>('[data-inline-edit]');
        const menu = document.querySelector('[data-color-fill="open"]');
        if (inline) inline.blur();
        else if (menu) menu.dispatchEvent(new Event('close-menu'));
        else close();
      } else if (!typing && (e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key.toLowerCase() === 'y' || e.shiftKey) redo();
        else undo();
      } else if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && /^[1-7]$/.test(e.key)) {
        setTab(STUDIO_TABS[Number(e.key) - 1].id);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [setTab]);

  const choice = useMemo(() => clip?.choices.find((c) => c.id === selectedId) ?? clip?.choices[0] ?? null, [clip, selectedId]);
  // A stamp replaces a choice's drawn button whatever the style, so the style cards draw the choices without their
  // stamps; the stage and Preview still show them. (Hooks stay above the early return.)
  const thumbChoices = useMemo(() => (clip?.choices ?? []).map(({ stamp: _stamp, ...c }) => c), [clip?.choices]);
  const studio = useMemo<Studio | null>(() => {
    if (!clip) return null;
    const design = sceneDesign(clip, projectDesign);
    const custom = !!clip.choiceDesign;
    // Always patch the stored design as it is now (a drag's later steps must not undo an earlier field).
    const update = (patch: Partial<ChoiceDesign>) => {
      const s = useProject.getState();
      const c = s.clips.find((x) => x.id === clip.id);
      if (!c) return;
      setChoiceDesign(c.choiceDesign ? c.id : null, { ...sceneDesign(c, s.choiceDesign), ...patch });
    };
    // Picking a style also takes the stamp off the selected choice (a stamp hides the style): one undo step.
    const pickStyle = (p: ChoicePreset) => {
      beginGesture();
      setChoiceDesign(custom ? clip.id : null, applyPreset(design, p));
      if (choice?.stamp) updateChoice(clip.id, choice.id, { stamp: undefined });
      endGesture();
      markUsed(p);
    };
    return {
      clip,
      clips,
      design,
      custom,
      update,
      choice,
      select: setSelectedId,
      frame,
      offline,
      replay: () => setReplayKey((n) => n + 1),
      replayKey,
      setPreview,
      pickStyle,
      thumbChoices,
      tab,
      setTab,
    };
  }, [clip, clips, projectDesign, choice, frame, offline, replayKey, thumbChoices, tab, setTab, setChoiceDesign, updateChoice]);

  if (!clip || !studio) return null;
  const shown: ChoiceDesign = preview ? { ...studio.design, ...preview } : studio.design;
  const Panel = PANELS[tab];
  const meta = STUDIO_TABS.find((t) => t.id === tab)!;

  return (
    <StudioContext.Provider value={studio}>
      <motion.div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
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
          aria-labelledby="choice-design-title"
          data-testid="choice-design"
          className="flex h-[calc(100vh-24px)] max-h-[1000px] w-[calc(100vw-24px)] max-w-[1640px] flex-col overflow-hidden rounded-2xl border border-line-strong bg-panel shadow-2xl shadow-black/60"
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
        >
          <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-4">
            <Palette className="size-4 text-fg-muted" />
            <h2 id="choice-design-title" className="text-[14px] font-semibold text-fg">
              Choice Design
            </h2>
            <span className="truncate text-[12px] text-fg-muted">· {clip.name}</span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${studio.custom ? 'bg-amber-400/15 text-amber-200' : 'bg-white/[0.06] text-fg-muted'}`}
              data-testid="studio-scope-badge"
            >
              {studio.custom ? 'This scene only' : 'Project default'}
            </span>
            <div className="ml-auto flex items-center gap-1.5">
              <div className="w-[120px]">
                <Segmented<'16:9' | '9:16'> label="Aspect ratio" options={['16:9', '9:16']} value={aspect} onChange={setAspect} render={(v) => v} testIdPrefix="design-aspect" />
              </div>
              <button type="button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => undo()} className="rounded-md p-1.5 text-fg-muted hover:bg-white/[0.06] hover:text-fg disabled:opacity-40">
                <Undo2 className="size-4" />
              </button>
              <button type="button" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={() => redo()} className="rounded-md p-1.5 text-fg-muted hover:bg-white/[0.06] hover:text-fg disabled:opacity-40">
                <Redo2 className="size-4" />
              </button>
              <button type="button" aria-label="Close" onClick={close} className="rounded-md p-1.5 text-fg-subtle hover:bg-white/[0.06] hover:text-fg">
                <X className="size-4" />
              </button>
            </div>
          </header>

          <div className="flex min-h-0 flex-1">
            <StudioNav tab={tab} onTab={setTab} />
            <main className="flex min-w-0 flex-1 flex-col bg-canvas/60">
              <div className="flex min-h-0 flex-1 p-4">
                <StudioStage shown={shown} aspect={aspect} />
              </div>
              <StudioBar shown={shown} />
            </main>
            <aside
              id="studio-inspector"
              role="tabpanel"
              aria-label={`${meta.label} settings`}
              data-testid="studio-inspector"
              className="flex w-[clamp(300px,24vw,360px)] shrink-0 flex-col border-l border-line"
            >
              <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-4">
                <meta.icon className="size-4 text-accent" strokeWidth={1.75} />
                <h3 className="text-[13px] font-semibold text-fg">{meta.label}</h3>
                <span className="truncate text-[11px] text-fg-subtle">{meta.hint}</span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto" key={tab} data-testid="studio-inspector-scroll">
                <Panel />
              </div>
            </aside>
          </div>
        </motion.div>
      </motion.div>
    </StudioContext.Provider>
  );
}
