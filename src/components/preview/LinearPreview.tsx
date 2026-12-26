import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Link2, Play, RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ratioOf, useFitBox } from '../../lib/hooks';
import { getLayout, itemAt, useTimelineLayout } from '../../lib/sequence';
import { useMedia } from '../../store/media';
import { createTransport, player } from '../../store/player';
import { useProject } from '../../store/project';
import { OverlayLayer } from '../editor/OverlayLayer';
import { SequenceVideo } from '../editor/SequenceVideo';
import { AudioClipsPlayer } from '../editor/AudioClipsPlayer';
import { glass } from './glass';

/** Where the plain edit starts: the optional Start scene's first placement, else the top of the timeline. */
function startTime() {
  const { startClipId } = useProject.getState();
  const item = getLayout().items.find((i) => i.clip.id === startClipId);
  return item?.start ?? 0;
}

/** Full-screen playback of the timeline as edited — same engine (transitions, speed, effects, audio, overlays) as the editor monitor. */
export function LinearPreview() {
  const [transport] = useState(createTransport);
  const useTransport = transport.store;
  const title = useProject((s) => s.title);
  const aspect = useProject((s) => s.aspectRatio);
  const layout = useTimelineLayout();
  const time = useTransport((s) => s.currentTime);
  const playing = useTransport((s) => s.playing);
  const urls = useMedia((s) => s.urls);
  const close = useCallback(() => useMedia.getState().setPreviewOpen(false), []);
  const [chrome, setChrome] = useState(true);

  const frameRef = useRef<HTMLDivElement>(null);
  const box = useFitBox(frameRef, ratioOf(aspect));

  const current = itemAt(layout, time);
  const offline = current ? !urls[current.clip.id] : false;
  const ended = !playing && layout.total > 0 && time >= layout.total - 0.05;
  const progress = layout.total > 0 ? Math.min(1, time / layout.total) : 0;

  const restart = useCallback(() => {
    transport.seek(startTime());
    transport.play();
  }, [transport]);

  useEffect(() => {
    player.pause();
    restart();
  }, [restart]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === ' ') {
        e.preventDefault();
        if (!ended) transport.toggle();
      } else if ((e.key === 'r' || e.key === 'R') && ended) restart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, ended, restart, transport]);

  useEffect(() => {
    let timer = window.setTimeout(() => setChrome(false), 2500);
    const onMove = () => {
      setChrome(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setChrome(false), 2500);
    };
    window.addEventListener('mousemove', onMove);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.clearTimeout(timer);
    };
  }, []);

  const showChrome = chrome || !playing;

  return (
    <motion.div
      className="fixed inset-0 z-50 bg-black"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      role="dialog"
      aria-modal="true"
      aria-label="Story preview"
      style={{ cursor: showChrome ? 'default' : 'none' }}
    >
      <div ref={frameRef} className="absolute inset-0 flex items-center justify-center">
        <div className="relative overflow-hidden bg-black" style={{ width: box.width, height: box.height }}>
          <SequenceVideo transport={transport} />
          <AudioClipsPlayer transport={transport} />
          <OverlayLayer time={time} width={box.width} height={box.height} />
          <button
            type="button"
            tabIndex={-1}
            aria-label="Play or pause"
            className="absolute inset-0 z-[3] cursor-default"
            onClick={() => !ended && transport.toggle()}
          />
          <div className="absolute inset-x-0 bottom-0 z-[4] h-[3px] bg-white/10">
            <div className="h-full origin-left bg-white/70" style={{ transform: `scaleX(${progress})` }} />
          </div>
        </div>
      </div>

      <motion.div
        className="absolute inset-x-0 top-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent px-6 pb-10 pt-5"
        animate={{ opacity: showChrome ? 1 : 0 }}
        transition={{ duration: 0.25 }}
      >
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold text-white">{title}</p>
          {current && <p className="truncate text-[12px] text-white/60">{current.clip.name}</p>}
        </div>
        <button type="button" onClick={close} className={`flex h-9 items-center gap-2 rounded-xl px-3 text-[13px] font-medium ${glass}`}>
          <X className="size-4" />
          Close
          <kbd className="rounded border border-white/20 px-1 text-[10px] text-white/60">Esc</kbd>
        </button>
      </motion.div>

      <AnimatePresence>
        {!playing && !ended && !offline && (
          <motion.button
            type="button"
            key="paused"
            onClick={() => transport.play()}
            className={`absolute left-1/2 top-1/2 z-10 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full ${glass}`}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            aria-label="Resume"
          >
            <Play className="size-6 translate-x-0.5 fill-current" />
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {(ended || offline) && (
          <motion.div
            key="end"
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="flex w-[360px] flex-col items-center gap-2 rounded-3xl border border-white/15 bg-white/[0.07] px-8 py-7 text-center backdrop-blur-2xl"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
            >
              {offline && current ? (
                <>
                  <Link2 className="size-6 text-amber-300" />
                  <p className="text-[16px] font-semibold text-white">Media offline</p>
                  <p className="text-[13px] text-white/60">“{current.clip.name}” needs to be located in the Media panel.</p>
                </>
              ) : (
                <>
                  <p className="text-[18px] font-semibold text-white">The End</p>
                  <p className="text-[13px] text-white/60">You reached the end of the story.</p>
                </>
              )}
              <div className="mt-4 flex w-full gap-2">
                <button type="button" onClick={restart} className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-[13px] font-medium ${glass}`}>
                  <RotateCcw className="size-4" />
                  Restart
                </button>
                <button type="button" onClick={close} className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-[13px] font-medium ${glass}`}>
                  <ArrowLeft className="size-4" />
                  Back to Editor
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
