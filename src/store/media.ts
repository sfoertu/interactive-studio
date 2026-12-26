import { create } from 'zustand';

export type NoticeTone = 'info' | 'warning' | 'error';

export interface Notice {
  id: number;
  tone: NoticeTone;
  text: string;
}

/**
 * Session-only state. Object URLs for local files are kept here and are never
 * persisted. After a reload a clip is "offline" until re-linked, unless its file was kept on this
 * device (IndexedDB, see store/keep.ts) and restored at startup.
 */
import type { FxKind } from './project';

export type InspectorSection = 'trim' | 'color' | 'audio' | 'speed' | 'transition' | 'fx';
export type LeftPanel = 'media' | 'effects';

interface MediaState {
  urls: Record<string, string>;
  importing: number;
  dragActive: boolean;
  previewOpen: boolean;
  /** MP4 export dialog. */
  exportOpen: boolean;
  setExportOpen: (open: boolean) => void;
  /** Settings dialog (Manage stored media). */
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  /** Projects dialog (project library, recovery points, project files). */
  projectsOpen: boolean;
  setProjectsOpen: (open: boolean) => void;
  /** Scene whose choices are open in the Choice Design panel, or null. */
  choiceDesignClipId: string | null;
  setChoiceDesignClip: (clipId: string | null) => void;
  notice: Notice | null;
  /** Timeline item whose incoming crossfade is selected (shown in the Inspector), or null. */
  selectedTransitionId: string | null;
  selectTransition: (itemId: string | null) => void;
  /** Asks the Inspector to open and highlight a section of the selected copy (nonce re-triggers it). */
  inspectorFocus: { section: InspectorSection; nonce: number } | null;
  focusInspector: (section: InspectorSection) => void;
  /** Animated effect selected on the timeline (belongs to the selected item), or null. */
  selectedFxId: string | null;
  selectFx: (id: string | null) => void;
  /** Left panel: Media bin or the Effects library. */
  leftPanel: LeftPanel;
  setLeftPanel: (panel: LeftPanel) => void;
  /** Effect being previewed from the library (shown on the monitor only, never stored). */
  fxHover: FxKind | null;
  /** With fxHover 'texture': the pack asset being previewed. */
  fxHoverAsset: string | null;
  setFxHover: (kind: FxKind | null, asset?: string | null) => void;
  /** Effect hidden on the editor monitor while the Inspector’s Before / After is held (never stored). */
  fxBypassId: string | null;
  /** Seconds the timeline width shows at zoom 1 (`nextTimelineSpan`); null = fit to the sequence on the next render. */
  timelineSpan: number | null;
  setTimelineSpan: (span: number | null) => void;
  setFxBypass: (id: string | null) => void;
  /** Story Flow cards with a link form open (session only): the layout gives them room. */
  flowFormOpen: Record<string, boolean>;
  setFlowFormOpen: (clipId: string, open: boolean) => void;
  /** Asks Story Flow to centre a node once it is on screen (nonce re-triggers it); cleared when handled. */
  flowFocus: { clipId: string; nonce: number } | null;
  requestFlowFocus: (clipId: string | null) => void;
  setUrl: (clipId: string, url: string) => void;
  removeUrl: (clipId: string) => void;
  beginImport: () => void;
  endImport: () => void;
  setDragActive: (active: boolean) => void;
  setPreviewOpen: (open: boolean) => void;
  showNotice: (text: string, tone?: NoticeTone) => void;
  clearNotice: () => void;
}

let noticeId = 0;

export const useMedia = create<MediaState>()((set, get) => ({
  urls: {},
  importing: 0,
  dragActive: false,
  previewOpen: false,
  exportOpen: false,
  setExportOpen: (exportOpen) => set({ exportOpen }),
  settingsOpen: false,
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  projectsOpen: false,
  setProjectsOpen: (projectsOpen) => set({ projectsOpen }),
  choiceDesignClipId: null,
  setChoiceDesignClip: (choiceDesignClipId) => set({ choiceDesignClipId }),
  notice: null,
  selectedTransitionId: null,
  inspectorFocus: null,
  selectedFxId: null,
  selectFx: (selectedFxId) => set({ selectedFxId }),
  leftPanel: 'media',
  setLeftPanel: (leftPanel) => set({ leftPanel }),
  fxHover: null,
  fxHoverAsset: null,
  setFxHover: (fxHover, asset = null) => set({ fxHover, fxHoverAsset: fxHover ? asset : null }),
  fxBypassId: null,
  timelineSpan: null,
  setTimelineSpan: (timelineSpan) => set({ timelineSpan }),
  setFxBypass: (fxBypassId) => set({ fxBypassId }),
  flowFormOpen: {},
  setFlowFormOpen: (clipId, open) => set((s) => (Boolean(s.flowFormOpen[clipId]) === open ? s : { flowFormOpen: { ...s.flowFormOpen, [clipId]: open } })),
  flowFocus: null,
  requestFlowFocus: (clipId) => set((s) => ({ flowFocus: clipId ? { clipId, nonce: (s.flowFocus?.nonce ?? 0) + 1 } : null })),
  focusInspector: (section) => set((s) => ({ inspectorFocus: { section, nonce: (s.inspectorFocus?.nonce ?? 0) + 1 } })),

  selectTransition: (selectedTransitionId) => set({ selectedTransitionId }),
  setUrl: (clipId, url) => {
    const previous = get().urls[clipId];
    if (previous && previous !== url) URL.revokeObjectURL(previous);
    set((s) => ({ urls: { ...s.urls, [clipId]: url } }));
  },
  removeUrl: (clipId) => {
    const previous = get().urls[clipId];
    if (previous) URL.revokeObjectURL(previous);
    set((s) => {
      const urls = { ...s.urls };
      delete urls[clipId];
      return { urls };
    });
  },
  beginImport: () => set((s) => ({ importing: s.importing + 1 })),
  endImport: () => set((s) => ({ importing: Math.max(0, s.importing - 1) })),
  setDragActive: (dragActive) => set({ dragActive }),
  setPreviewOpen: (previewOpen) => set({ previewOpen }),
  showNotice: (text, tone = 'info') => set({ notice: { id: ++noticeId, tone, text } }),
  clearNotice: () => set({ notice: null }),
}));
