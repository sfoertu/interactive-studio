import { useEffect, useRef } from 'react';
import { auditionFrame } from '../../lib/audio';
import { setElementGain } from '../../lib/audioOut';
import { useMedia } from '../../store/media';
import { player } from '../../store/player';
import { useProject } from '../../store/project';

type Source = { clipId: string; inPoint: number; outPoint: number; volume: number; fadeIn: number; fadeOut: number; speed?: number };

/** The range a listened source plays: a V1 copy (with its speed) or a free audio clip. */
function sourceOf(a: { kind: 'item' | 'audio'; id: string } | null): Source | null {
  if (!a) return null;
  const s = useProject.getState();
  if (a.kind === 'audio') return s.audioClips.find((x) => x.id === a.id) ?? null;
  return s.sequence.find((x) => x.id === a.id) ?? null;
}

/** Starts / stops listening to one source alone (Audio panel ▶ / ❚❚); the timeline transport pauses. */
export function toggleAudition(kind: 'item' | 'audio', id: string) {
  const cur = useMedia.getState().audition;
  if (cur && cur.kind === kind && cur.id === id) return useMedia.getState().setAudition(null);
  player.pause();
  useMedia.getState().setAudition({ kind, id });
}

/**
 * Plays the Audio panel's listened source alone on one hidden <audio>: from its In to its Out, at its speed, with its
 * volume (0–200 %, through Web Audio above 100 %) and S-curve fades (`auditionFrame`), live as they are edited. Stops at
 * the Out, when the timeline starts playing, when the source is removed and when the panel closes.
 */
export function AuditionPlayer() {
  const audition = useMedia((s) => s.audition);
  const url = useMedia((s) => {
    const src = sourceOf(s.audition);
    return src ? s.urls[src.clipId] : undefined;
  });
  const el = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const stop = () => useMedia.getState().setAudition(null);
    const off = player.store.subscribe((s) => s.playing && stop());
    return () => {
      off();
      stop();
    };
  }, []);

  useEffect(() => {
    const audio = el.current;
    const src = sourceOf(audition);
    if (!audio || !audition || !src || !url) {
      audio?.pause();
      if (audition && (!src || !url)) useMedia.getState().setAudition(null);
      return;
    }
    let raf = 0;
    let cancelled = false;
    const start = () => {
      audio.playbackRate = src.speed ?? 1;
      audio.preservesPitch = true;
      audio.currentTime = src.inPoint;
      setElementGain(audio, auditionFrame(src, src.inPoint).gain);
      void audio.play().catch(() => !cancelled && useMedia.getState().setAudition(null));
      const tick = () => {
        const now = sourceOf(audition);
        if (!now) return useMedia.getState().setAudition(null);
        const f = auditionFrame(now, audio.currentTime);
        audio.playbackRate = now.speed ?? 1;
        setElementGain(audio, f.gain);
        if (f.done || audio.ended) return useMedia.getState().setAudition(null);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    if (audio.readyState >= 1 && audio.src === url) start();
    else {
      audio.src = url;
      audio.addEventListener('loadedmetadata', start, { once: true });
    }
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      audio.removeEventListener('loadedmetadata', start);
      audio.pause();
    };
  }, [audition, url]);

  return <audio ref={el} hidden preload="auto" data-testid="audition-player" data-audition={audition ? `${audition.kind}:${audition.id}` : ''} />;
}
