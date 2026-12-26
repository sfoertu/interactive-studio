import { useCallback, useEffect, useRef } from 'react';
import { audioEnd, audioGainAt, audioSourceTime, liveSolo, soloGain } from '../../lib/audio';
import { setElementGain } from '../../lib/audioOut';
import { useMedia } from '../../store/media';
import type { Transport } from '../../store/player';
import { useProject } from '../../store/project';

/**
 * Plays the free audio clips (lanes A2…) beside a SequenceVideo, on the same transport: one hidden <audio> per clip,
 * started at its own time and kept in step with the playhead (the picture's video is the clock). Overlapping clips
 * play at once; each one's gain (volume, fades, same-lane equal-power crossfade) comes from lib/audio, as in the export.
 */
export function AudioClipsPlayer({ transport }: { transport: Transport }) {
  const audioClips = useProject((s) => s.audioClips);
  const urls = useMedia((s) => s.urls);
  const playing = transport.store((s) => s.playing);
  const seekId = transport.store((s) => s.seekId);
  const solo = useMedia((s) => s.soloAudioIds);
  const els = useRef(new Map<string, HTMLAudioElement>());
  const clipsRef = useRef(audioClips);
  clipsRef.current = audioClips;

  const sync = useCallback(() => {
    const { currentTime: t, playing: on } = transport.store.getState();
    const list = clipsRef.current;
    const solo = liveSolo(useMedia.getState().soloAudioIds, list);
    for (const a of list) {
      const el = els.current.get(a.id);
      if (!el) continue;
      const active = t >= a.start && t < audioEnd(a);
      setElementGain(el, active ? soloGain(solo, a.id) * audioGainAt(a, t, list) : 0);
      if (!on || !active) {
        if (!el.paused) el.pause();
        continue;
      }
      if (el.readyState < 1) continue;
      const want = audioSourceTime(a, t);
      if (el.paused) {
        if (Math.abs(el.currentTime - want) > 0.03) el.currentTime = want;
        void el.play().catch(() => undefined);
      } else if (Math.abs(el.currentTime - want) > 0.15) {
        el.currentTime = want;
      }
    }
  }, [transport]);

  useEffect(() => sync(), [sync, playing, seekId, audioClips, urls, solo]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      sync();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, sync]);

  useEffect(() => {
    const map = els.current;
    return () => map.forEach((el) => el.pause());
  }, []);

  return (
    <div hidden>
      {audioClips.map((a) =>
        urls[a.clipId] ? (
          <audio
            key={a.id}
            ref={(el) => {
              if (el) els.current.set(a.id, el);
              else els.current.delete(a.id);
            }}
            src={urls[a.clipId]}
            preload="auto"
            data-testid="audio-clip-player"
            data-audio-id={a.id}
            onLoadedMetadata={sync}
          />
        ) : null,
      )}
    </div>
  );
}
