import { downloadBlob } from '../frameGrab';
import { audioEnd, audioSegment } from '../audio';
import { getLayout } from '../sequence';
import { useMedia } from '../../store/media';
import { useProject, type AudioClip } from '../../store/project';
import { audioFileName, encodeWav, renderClipChannels } from './audioExport';
import { mixAudio, SAMPLE_RATE } from './audioMix';

/**
 * Audio panel downloads (browser glue around the pure `audioExport` maths): one free audio clip as it plays, or the
 * whole soundtrack mix (A1 + every audio lane, to the end of the last sound). Always 16-bit PCM .wav, 48 kHz.
 */

const wavBlob = (channels: Float32Array[]) => new Blob([encodeWav(channels, SAMPLE_RATE)], { type: 'audio/wav' });

/** Downloads one free audio clip (a whole clip or one split / trimmed piece): its In … Out slice with its volume, mute and fades. */
export async function downloadAudioClip(a: AudioClip) {
  const { clips, audioClips } = useProject.getState();
  const source = clips.find((c) => c.id === a.clipId);
  const seg = audioSegment(audioClips, a);
  const url = useMedia.getState().urls[a.clipId];
  if (!source || !url) throw new Error('The audio file is offline — locate it first.');
  const bytes = await (await fetch(url)).arrayBuffer();
  const buffer = await new OfflineAudioContext(2, 1, SAMPLE_RATE).decodeAudioData(bytes);
  downloadBlob(wavBlob(renderClipChannels(buffer, a)), audioFileName(seg.count > 1 ? `${source.name}-part${seg.index}` : source.name));
}

/** Downloads the soundtrack mix: the timeline's own sound and every free audio clip, to the end of the last sound. */
export async function downloadMix(signal: AbortSignal = new AbortController().signal) {
  const { audioClips, title } = useProject.getState();
  const layout = getLayout();
  const until = Math.max(layout.total, ...audioClips.map(audioEnd), 0);
  if (until <= 0) throw new Error('There is no sound to export yet.');
  const mixed = await mixAudio({ layout, audioClips, urls: useMedia.getState().urls, signal, onProgress: () => {}, until });
  if (!mixed) throw new Error('There is no sound to export yet.');
  const channels = Array.from({ length: mixed.numberOfChannels }, (_, i) => mixed.getChannelData(i));
  downloadBlob(wavBlob(channels), audioFileName(`${title || 'Interactive Studio'} - mix`));
}
