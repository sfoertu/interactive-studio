import { AudioLines, Download, Loader2, Pause, Play, Plus, RotateCcw, Trash2, Unlink, Volume2, VolumeX, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { audioEnd, audioLength, audioSegment, detachedCopies, fadeEnvelope, gainLabel, laneLabel, maxFade, segmentSuffix } from '../../lib/audio';
import { AuditionPlayer, toggleAudition } from './AuditionPlayer';
import { AUDIO_ACCEPT_ATTR, importAudioFiles, importAudioWithPicker } from '../../lib/importer';
import { formatTime } from '../../lib/time';
import { useTimelineLayout } from '../../lib/sequence';
import { linkingActive } from '../../store/links';
import { useMedia } from '../../store/media';
import { clipTag, useProject, type AudioClip, type Clip } from '../../store/project';
import { Tooltip } from '../ui';
import { Slider } from '../inspector/controls';

/**
 * The Audio toggle in the level bar, right beside Story Flow (h-6 · 11 px): opens / closes the Audio panel. Story Flow
 * and the Audio panel share the space beside the monitor, so opening one closes the other.
 */
export function AudioToggle() {
  const open = useMedia((s) => s.audioPanelOpen);
  const count = useProject((s) => s.audioClips.length);
  return (
    <Tooltip label={open ? 'Close the Audio panel' : 'Audio: every sound source, import and export'} side="bottom">
      <button
        type="button"
        data-testid="audio-panel-toggle"
        aria-pressed={open}
        onClick={() => useMedia.getState().setAudioPanelOpen(!open)}
        className={`flex h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border px-2 text-[11px] font-medium transition-colors ${
          open ? 'border-accent bg-accent/15 text-fg' : 'border-line text-fg-muted hover:border-line-strong hover:bg-white/[0.04] hover:text-fg'
        }`}
      >
        <AudioLines className={`size-3.5 ${open ? 'text-blue-300' : ''}`} strokeWidth={1.75} />
        <span>Audio</span>
        {count > 0 && <span className="tabular-nums text-fg-subtle">{count}</span>}
      </button>
    </Tooltip>
  );
}

/** A small waveform of a clip's In … Out range, drawn with its volume and fades. */
function MiniWave({ clip, audio }: { clip: Clip; audio: AudioClip }) {
  const peaks = clip.waveform?.peaks ?? [];
  const wfDur = clip.waveform?.duration || clip.duration || 1;
  const len = audioLength(audio);
  const bars = 72;
  let d = '';
  if (peaks.length) {
    for (let i = 0; i < bars; i++) {
      const u = ((i + 0.5) / bars) * len;
      const p = peaks[Math.min(peaks.length - 1, Math.floor(((audio.inPoint + u) / wfDur) * peaks.length))] ?? 0;
      const g = audio.muted ? 0 : Math.min(2, audio.volume) * fadeEnvelope(audio.fadeIn, audio.fadeOut, len, u);
      const h = Math.min(15, Math.max(p, 0.04) * 11 * g);
      if (h > 0.1) d += `M${i + 0.5} ${16 - h}V${16 + h}`;
    }
  }
  return (
    <svg viewBox={`0 0 ${bars} 32`} preserveAspectRatio="none" className="h-7 w-full rounded bg-teal-400/[0.07]" aria-hidden data-testid="audio-panel-wave">
      {d ? <path d={d} stroke="rgb(94 234 212 / 0.8)" strokeWidth={0.6} /> : <line x1={0} x2={bars} y1={16} y2={16} stroke="rgb(94 234 212 / 0.35)" strokeWidth={0.5} />}
    </svg>
  );
}

const iconBtn =
  'flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-white/10 hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent';
const textBtn =
  'flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-line px-2 text-[11px] text-fg-muted transition-colors hover:border-line-strong hover:bg-white/[0.04] hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent';

/** ▶ / ❚❚: listens to one source alone (its In … Out, volume and fades), the rest of the timeline silent. */
function ListenButton({ kind, id, name, disabled }: { kind: 'item' | 'audio'; id: string; name: string; disabled?: boolean }) {
  const on = useMedia((s) => s.audition?.kind === kind && s.audition.id === id);
  return (
    <button
      type="button"
      className={`${iconBtn} ${on ? 'bg-accent/20 text-blue-200' : ''}`}
      aria-label={on ? `Stop listening to ${name}` : `Listen to ${name} alone`}
      aria-pressed={on}
      data-testid="audio-panel-listen"
      title={disabled ? 'Offline — locate the file first' : on ? 'Stop' : 'Listen to this alone (trim, volume and fades applied)'}
      disabled={disabled}
      onClick={() => toggleAudition(kind, id)}
    >
      {on ? <Pause className="size-3.5" fill="currentColor" strokeWidth={0} /> : <Play className="size-3.5" fill="currentColor" strokeWidth={0} />}
    </button>
  );
}

/** S: solo this clip during timeline playback (session only; every other sound is silent while any clip is soloed). */
function SoloButton({ id }: { id: string }) {
  const on = useMedia((s) => s.soloAudioIds.includes(id));
  return (
    <button
      type="button"
      aria-label="Solo"
      aria-pressed={on}
      data-testid="audio-panel-solo"
      title={on ? 'Solo on — only soloed clips play. Click to turn off' : 'Solo: hear only this clip (and other soloed ones) while the timeline plays'}
      onClick={() => useMedia.getState().toggleSolo(id)}
      className={`flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[11px] font-bold tabular-nums transition-colors ${
        on ? 'bg-amber-400 text-black' : 'text-fg-subtle hover:bg-white/10 hover:text-fg'
      }`}
    >
      S
    </button>
  );
}

function FreeClipCard({ audio, clip, clips }: { audio: AudioClip; clip: Clip; clips: Clip[] }) {
  const selected = useMedia((s) => s.selectedAudioId === audio.id);
  const online = useMedia((s) => !!s.urls[audio.clipId]);
  const [busy, setBusy] = useState(false);
  const len = audioLength(audio);
  const suffix = useProject((s) => segmentSuffix(audioSegment(s.audioClips, audio)));
  const update = (patch: Partial<Omit<AudioClip, 'id' | 'clipId'>>) => useProject.getState().updateAudioClip(audio.id, patch);
  const download = async () => {
    setBusy(true);
    try {
      const { downloadAudioClip } = await import('../../lib/export/audioDownload');
      await downloadAudioClip(audio);
    } catch (err) {
      useMedia.getState().showNotice(`Couldn’t export “${clip.name}”: ${(err as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <li
      data-testid="audio-panel-clip"
      data-audio-id={audio.id}
      className={`flex flex-col gap-2 rounded-lg border p-2 transition-colors ${selected ? 'border-accent/70 bg-accent/[0.07]' : 'border-line bg-white/[0.02]'}`}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => useMedia.getState().selectAudio(audio.id)}
          className="flex min-w-0 flex-1 cursor-pointer items-baseline gap-1.5 text-left"
          title={`${clip.name} — select it on the timeline`}
        >
          <span className="shrink-0 text-[10px] tabular-nums text-fg-subtle" data-testid="audio-panel-tag">
            {clipTag(clip, clips)}
            {suffix}
          </span>
          <span className="min-w-0 truncate text-[12px] font-medium text-fg">{clip.name}</span>
          <span className="shrink-0 text-[10px] tabular-nums text-fg-subtle">
            {laneLabel(audio.lane)} · {formatTime(len)}
          </span>
        </button>
      </div>
      <p className="-mt-1.5 text-[10px] tabular-nums text-fg-subtle" data-testid="audio-panel-range">
        {formatTime(audio.start)} – {formatTime(audioEnd(audio))}
      </p>
      <div className="-my-1 flex items-center gap-0.5">
        <ListenButton kind="audio" id={audio.id} name={clip.name} disabled={!online} />
        <SoloButton id={audio.id} />
        <button type="button" className={iconBtn} aria-label={audio.muted ? 'Unmute' : 'Mute'} aria-pressed={audio.muted} data-testid="audio-panel-mute" title={audio.muted ? 'Unmute' : 'Mute'} onClick={() => update({ muted: !audio.muted })}>
          {audio.muted ? <VolumeX className="size-3.5 text-amber-300" /> : <Volume2 className="size-3.5" />}
        </button>
        <span className="flex-1" />
        <button type="button" className={iconBtn} aria-label="Download .wav" data-testid="audio-panel-download" title={online ? 'Download this clip as .wav (trim, volume and fades applied)' : 'Offline — locate the file first'} disabled={!online || busy} onClick={download}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
        </button>
        <button
          type="button"
          className={`${iconBtn} hover:text-red-300`}
          aria-label="Delete audio clip"
          data-testid="audio-panel-delete"
          title="Delete"
          onClick={() => {
            useProject.getState().removeAudioClip(audio.id);
            if (useMedia.getState().selectedAudioId === audio.id) useMedia.getState().selectAudio(null);
          }}
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
      <MiniWave clip={clip} audio={audio} />
      <div className="flex flex-col gap-2 [&_.mb-2]:mb-1 [&_span]:text-[11px]">
        <Slider label="Volume" value={Math.round(audio.volume * 100)} min={0} max={200} step={1} display={gainLabel(audio.volume)} disabled={audio.muted} onChange={(v) => update({ volume: v / 100 })} />
        <div className="grid grid-cols-2 gap-3">
          <Slider label="Fade In" value={audio.fadeIn} min={0} max={Math.floor(maxFade(len, audio.fadeOut) * 10) / 10} step={0.1} display={`${audio.fadeIn.toFixed(1)} s`} onChange={(v) => update({ fadeIn: v })} />
          <Slider label="Fade Out" value={audio.fadeOut} min={0} max={Math.floor(maxFade(len, audio.fadeIn) * 10) / 10} step={0.1} display={`${audio.fadeOut.toFixed(1)} s`} onChange={(v) => update({ fadeOut: v })} />
        </div>
      </div>
    </li>
  );
}

/**
 * Beside the monitor (Audio toggle): every sound source of the project. "In video clips" lists the V1 copies' own
 * sound (#ID, name, duration) with Detach — the sound moves to an audio lane as a free clip with the same trim, volume
 * and fades, and the copy is muted (one undo step). "Audio clips" lists the free clips with a mini waveform, Volume,
 * Fade In / Out, Mute, Delete and a .wav Download. Footer: + Import Audio (MP3 / WAV) and Export Mix (.wav).
 */
export function AudioPanel() {
  const clips = useProject((s) => s.clips);
  const audioClips = useProject((s) => s.audioClips);
  const urls = useMedia((s) => s.urls);
  const layout = useTimelineLayout();
  const fileInput = useRef<HTMLInputElement>(null);
  const [mixing, setMixing] = useState(false);
  const byId = new Map(clips.map((c) => [c.id, c]));
  const free = [...audioClips].sort((a, b) => a.lane - b.lane || a.start - b.start);

  const importAudio = () => (linkingActive() ? void importAudioWithPicker() : fileInput.current?.click());
  const exportMix = async () => {
    setMixing(true);
    try {
      const { downloadMix } = await import('../../lib/export/audioDownload');
      await downloadMix();
    } catch (err) {
      useMedia.getState().showNotice(`Couldn’t export the mix: ${(err as Error).message}`, 'error');
    } finally {
      setMixing(false);
    }
  };

  return (
    <aside data-testid="audio-panel" aria-label="Audio" className="flex w-[300px] min-w-0 shrink-0 flex-col overflow-hidden rounded-lg border border-line bg-panel">
      <AuditionPlayer />
      <div className="flex h-8 shrink-0 items-center gap-2 border-b border-line px-3">
        <AudioLines className="size-3.5 text-fg-muted" strokeWidth={1.75} />
        <h2 className="text-[12px] font-semibold text-fg">Audio</h2>
        <span className="text-[11px] tabular-nums text-fg-subtle">
          {layout.items.length + free.length} {layout.items.length + free.length === 1 ? 'source' : 'sources'}
        </span>
        <button type="button" aria-label="Close the Audio panel" data-testid="audio-panel-close" className={`${iconBtn} ml-auto`} onClick={() => useMedia.getState().setAudioPanelOpen(false)}>
          <X className="size-3.5" />
        </button>
      </div>

      <div className="branch-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
        <section>
          <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">In video clips</h3>
          {layout.items.length === 0 ? (
            <p className="text-[11px] text-fg-subtle">Clips on V1 show their sound here.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {layout.items.map((item) => {
                const why = item.speed !== 1 ? 'Set the copy to 1× to detach its sound' : null;
                const copies = detachedCopies(audioClips, item.id);
                const detach = () => {
                  const id = useProject.getState().detachItemAudio(item.id);
                  if (id) useMedia.getState().selectAudio(id);
                };
                return (
                  <li key={item.id} data-testid="audio-panel-embedded" className="flex h-8 min-w-0 items-center gap-1.5 rounded-md px-1.5 hover:bg-white/[0.03]">
                    <span className="shrink-0 text-[10px] tabular-nums text-fg-subtle">{clipTag(item.clip, clips)}</span>
                    <span className="min-w-0 flex-1 truncate text-[12px] text-fg" title={item.clip.name}>
                      {item.clip.name}
                    </span>
                    <span className="shrink-0 text-[10px] tabular-nums text-fg-subtle">{formatTime(item.end - item.start)}</span>
                    <ListenButton kind="item" id={item.id} name={item.clip.name} disabled={!urls[item.clip.id]} />
                    {item.muted ? (
                      <>
                        {/* Never locked: Restore brings the copy's own sound back (and removes its detached copy, if any);
                            the Unlink icon detaches another copy. */}
                        <button
                          type="button"
                          data-testid="audio-panel-restore"
                          title={copies.length ? 'Restore: unmute this copy and remove its detached audio clip' : 'Restore audio: unmute this copy'}
                          onClick={() => {
                            const sel = useMedia.getState().selectedAudioId;
                            useProject.getState().restoreItemAudio(item.id);
                            if (sel && copies.some((c) => c.id === sel)) useMedia.getState().selectAudio(null);
                          }}
                          className={textBtn}
                        >
                          <RotateCcw className="size-3" strokeWidth={2} />
                          Restore
                        </button>
                        <button
                          type="button"
                          className={iconBtn}
                          data-testid="audio-panel-detach"
                          aria-label={copies.length ? 'Detach another copy' : 'Detach'}
                          disabled={!!why}
                          title={why ?? (copies.length ? 'Detach another copy of this sound to an audio lane' : 'Detach: put this copy’s sound on an audio lane again')}
                          onClick={detach}
                        >
                          <Unlink className="size-3.5" strokeWidth={2} />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-testid="audio-panel-detach"
                        disabled={!!why}
                        title={why ?? 'Detach: move this copy’s sound to an audio lane (the copy is muted)'}
                        onClick={detach}
                        className={textBtn}
                      >
                        <Unlink className="size-3" strokeWidth={2} />
                        Detach
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">Audio clips</h3>
          {free.length === 0 ? (
            <p className="text-[11px] text-fg-subtle">Import an .mp3 or .wav, detach a clip’s sound, or drag a clip from Media onto the audio lanes.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {free.map((a) => {
                const clip = byId.get(a.clipId);
                return clip ? <FreeClipCard key={a.id} audio={a} clip={clip} clips={clips} /> : null;
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="flex h-10 shrink-0 items-center gap-1.5 border-t border-line px-3">
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={AUDIO_ACCEPT_ATTR}
          data-testid="audio-import-input"
          onChange={(e) => {
            if (e.target.files?.length) void importAudioFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          data-testid="audio-import"
          onClick={importAudio}
          className="flex h-6 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-line px-2 text-[11px] font-medium text-fg transition-colors hover:border-line-strong hover:bg-white/[0.05]"
        >
          <Plus className="size-3.5" strokeWidth={2} />
          Import Audio (MP3 / WAV)
        </button>
        <button
          type="button"
          data-testid="audio-export-mix"
          disabled={mixing || (layout.items.length === 0 && free.length === 0)}
          onClick={exportMix}
          title="Download the soundtrack — the clips’ own sound and every audio lane — as one .wav"
          className="ml-auto flex h-6 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md bg-accent px-2 text-[11px] font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {mixing ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
          Export Mix
        </button>
      </div>
      <p className="shrink-0 px-3 pb-2 text-[10px] leading-snug text-fg-subtle">.wav (16-bit PCM). MP3 isn’t offered: no MIT / ISC licensed encoder is available.</p>
    </aside>
  );
}
