import { DEFAULT_DESIGN } from '../lib/choiceDesign';
import { buildLayout } from '../lib/sequence';
import { DEFAULT_TITLE, useProject, type Clip } from '../store/project';

export function makeClip(id: string, duration: number, extra: Partial<Clip> = {}): Clip {
  return {
    id,
    name: id.toUpperCase(),
    fileName: `${id}.mp4`,
    fileSize: 1000,
    mimeType: 'video/mp4',
    duration,
    width: 1280,
    height: 720,
    thumbnail: 'data:image/jpeg;base64,',
    waveform: null,
    waveformStatus: 'none',
    choices: [],
    position: null,
    ...extra,
  };
}

export function resetProject() {
  useProject.setState({
    title: DEFAULT_TITLE,
    clips: [],
    sequence: [],
    overlays: [],
    audioClips: [],
    selectedItemId: null,
    selectedOverlayId: null,
    startClipId: null,
    activeClipId: null,
    aspectRatio: '16:9',
    tab: 'editor',
    timelineZoom: 1,
    choiceDesign: DEFAULT_DESIGN,
    lastSerial: undefined,
  });
}

/** Fresh project with the given clips imported in order ([id, duration] pairs). */
export function project(...clips: [string, number][]) {
  resetProject();
  for (const [id, duration] of clips) useProject.getState().addClip(makeClip(id, duration));
  return useProject.getState();
}

export const store = () => useProject.getState();
export const seq = () => useProject.getState().sequence;
/** Timeline item id of the n-th placement. */
export const itemId = (n: number) => seq()[n].id;
export const layout = () => buildLayout(seq(), store().clips);
