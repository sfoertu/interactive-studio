import { createContext, useContext } from 'react';
import type { ChoiceDesign, ChoicePreset } from '../../lib/choiceDesign';
import type { Choice, Clip } from '../../store/project';

/** The inspector categories of the Choice Design Studio (left navigation). */
export type StudioTab = 'design' | 'text' | 'style' | 'layout' | 'animation' | 'behavior' | 'scene';

/** What every part of the studio reads: the scene, its effective design and the editing actions. */
export interface Studio {
  clip: Clip;
  clips: Clip[];
  /** The scene's effective design (its own, else the project default). */
  design: ChoiceDesign;
  /** The scene has its own design (else it follows the project default). */
  custom: boolean;
  /** Changes the effective design (the scene's own, else the project default): one undo step per call. */
  update: (patch: Partial<ChoiceDesign>) => void;
  /** The selected choice (stage, choice list and the Text / Behavior panels edit it). */
  choice: Choice | null;
  select: (id: string | null) => void;
  /** The scene's trimmed last frame (null while offline: the thumbnail is shown). */
  frame: string | null;
  offline: boolean;
  /** Replays the entrance and text animations on the stage. */
  replay: () => void;
  replayKey: number;
  /** A look shown on the stage while a library card is hovered (never saved). */
  setPreview: (patch: Partial<ChoiceDesign> | null) => void;
  /** Applies a style preset (also clears the selected choice's stamp: one undo step). */
  pickStyle: (p: ChoicePreset) => void;
  /** The scene's choices without stamps, for style thumbnails (a stamp hides the style). */
  thumbChoices: Choice[];
  tab: StudioTab;
  setTab: (tab: StudioTab) => void;
}

export const StudioContext = createContext<Studio | null>(null);

export function useStudio(): Studio {
  const s = useContext(StudioContext);
  if (!s) throw new Error('useStudio outside the Choice Design Studio');
  return s;
}
