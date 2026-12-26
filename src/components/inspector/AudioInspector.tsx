import { AudioLines, Blend, Clock, Download, Loader2, Scissors, Trash2, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { splitAtPlayhead } from '../../lib/commands';
import { audioCrossfades, audioEnd, audioLength, audioSegment, audioSplitCheck, gainLabel, laneLabel, maxFade, routeLane, segmentSuffix, trimAudio } from '../../lib/audio';
import { formatTime } from '../../lib/time';
import { useMedia } from '../../store/media';
import { player } from '../../store/player';
import { a1Blocked, clipTag, useProject, type AudioClip } from '../../store/project';
import { Toggle } from '../ui';
import { ReadOnlyField, Section, Slider } from './controls';
import { TimeInput } from './TimeInput';

/**
 * Inspector for a free audio clip (lanes A2…): timing, volume 0–200 %, mute, Fade In / Fade Out (the same values the
 * bar's line and corner handles edit) and the crossfade it shares with a clip on its lane.
 */
const actionBtn =
  'flex h-7 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line text-[12px] text-fg-muted transition-colors hover:border-line-strong hover:bg-white/[0.04] hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent';

export function AudioInspector({ id }: { id: string }) {
  const audio = useProject((s) => s.audioClips.find((a) => a.id === id) ?? null);
  const all = useProject((s) => s.audioClips);
  const clips = useProject((s) => s.clips);
  const playhead = player.store((s) => s.currentTime);
  const online = useMedia((s) => !!audio && !!s.urls[audio.clipId]);
  const [busy, setBusy] = useState(false);
  const clip = audio ? clips.find((c) => c.id === audio.clipId) : undefined;
  if (!audio || !clip) return null;
  const len = audioLength(audio);
  const update = (patch: Partial<Omit<AudioClip, 'id' | 'clipId'>>) => useProject.getState().updateAudioClip(audio.id, patch);
  /** Timing edits keep the lane rule: a clip that would hide another moves to the next lane that fits. */
  const place = (next: AudioClip) =>
    update({ start: next.start, inPoint: next.inPoint, outPoint: next.outPoint, lane: routeLane(useProject.getState().audioClips, next, audio.lane, a1Blocked(useProject.getState().sequence, useProject.getState().audioClips)) });
  const trim = (edge: 'in' | 'out', value: number) =>
    place({ ...audio, ...trimAudio(audio, edge, value - (edge === 'in' ? audio.inPoint : audio.outPoint), clip.duration) });
  const xfades = audioCrossfades(all).filter((x) => x.fromId === audio.id || x.toId === audio.id);
  const nameOf = (otherId: string) => {
    const other = all.find((a) => a.id === otherId);
    const c = other && clips.find((k) => k.id === other.clipId);
    return c ? `${clipTag(c, clips)} ${c.name}` : 'another clip';
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto" data-testid="audio-inspector">
      <Section>
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-teal-400/15 text-teal-200 ring-1 ring-teal-300/25">
            <AudioLines className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold text-fg" title={clip.name}>
              <span className="mr-1 tabular-nums text-fg-muted">
                {clipTag(clip, clips)}
                {segmentSuffix(audioSegment(all, audio))}
              </span>
              {clip.name}
            </p>
            <p className="text-[12px] text-fg-muted">Audio clip · {laneLabel(audio.lane)}</p>
          </div>
          <button
            type="button"
            aria-label="Delete audio clip"
            data-testid="audio-delete"
            onClick={() => {
              useProject.getState().removeAudioClip(audio.id);
              useMedia.getState().selectAudio(null);
            }}
            className="rounded-md p-1.5 text-fg-subtle hover:bg-white/10 hover:text-red-300"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
        {/* This piece alone: cut it at the playhead (S / Ctrl+B), or download just this segment as .wav. */}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            data-testid="audio-split"
            disabled={!audioSplitCheck(audio, playhead).ok}
            title={audioSplitCheck(audio, playhead).ok ? 'Split this clip at the playhead (S / Ctrl+B)' : 'Move the playhead inside this clip (at least 0.2 s from its edges) to split it'}
            onClick={() => splitAtPlayhead()}
            className={actionBtn}
          >
            <Scissors className="size-3.5" />
            Split at playhead
          </button>
          <button
            type="button"
            data-testid="audio-download"
            disabled={!online || busy}
            title={online ? 'Download just this segment as .wav (its trim, volume and fades)' : 'Offline — locate the file first'}
            onClick={async () => {
              setBusy(true);
              try {
                const { downloadAudioClip } = await import('../../lib/export/audioDownload');
                await downloadAudioClip(audio);
              } catch (err) {
                useMedia.getState().showNotice(`Couldn’t export “${clip.name}”: ${(err as Error).message}`, 'error');
              } finally {
                setBusy(false);
              }
            }}
            className={actionBtn}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
            Download .wav
          </button>
        </div>
      </Section>

      <Section icon={Clock} title="Timing">
        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-muted">Starts at</span>
            <TimeInput
              label="Audio clip start"
              value={audio.start}
              onCommit={(t) => {
                place({ ...audio, start: Math.max(0, t) });
                player.pause();
                player.seek(Math.max(0, t));
              }}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-muted">In</span>
            <TimeInput label="Audio In point" value={audio.inPoint} onCommit={(t) => trim('in', t)} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-muted">Out</span>
            <TimeInput label="Audio Out point" value={audio.outPoint} onCommit={(t) => trim('out', t)} />
          </label>
        </div>
        <div className="mt-3 flex gap-3">
          <ReadOnlyField label="Ends at" value={formatTime(audioEnd(audio))} testId="audio-end" />
          <ReadOnlyField label="Duration" value={formatTime(len)} testId="audio-duration" />
        </div>
        <p className="mt-2 text-[11px] text-fg-subtle">Or drag it on the timeline (also to another lane); drag its edges to trim.</p>
      </Section>

      <Section icon={Volume2} title="Audio" testId="audio-clip-section">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-fg-muted">Mute</span>
            <Toggle label="Mute" checked={audio.muted} onChange={(muted) => update({ muted })} />
          </div>
          <Slider
            label="Volume"
            value={Math.round(audio.volume * 100)}
            min={0}
            max={200}
            step={1}
            display={gainLabel(audio.volume)}
            disabled={audio.muted}
            onChange={(v) => update({ volume: v / 100 })}
          />
          <Slider
            label="Fade In"
            value={audio.fadeIn}
            min={0}
            max={Math.floor(maxFade(len, audio.fadeOut) * 10) / 10}
            step={0.1}
            display={`${audio.fadeIn.toFixed(1)} s`}
            onChange={(v) => update({ fadeIn: v })}
          />
          <Slider
            label="Fade Out"
            value={audio.fadeOut}
            min={0}
            max={Math.floor(maxFade(len, audio.fadeIn) * 10) / 10}
            step={0.1}
            display={`${audio.fadeOut.toFixed(1)} s`}
            onChange={(v) => update({ fadeOut: v })}
          />
        </div>
      </Section>

      {xfades.length > 0 && (
        <Section icon={Blend} title="Crossfade">
          <ul className="flex flex-col gap-1.5 text-[12px]" data-testid="audio-crossfade-info">
            {xfades.map((x) => (
              <li key={`${x.fromId}-${x.toId}`} className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate text-fg-muted">
                  {x.toId === audio.id ? 'From' : 'Into'} {nameOf(x.toId === audio.id ? x.fromId : x.toId)}
                </span>
                <span className="shrink-0 tabular-nums text-fg">{(x.end - x.start).toFixed(1)} s</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-fg-subtle">
            Clips that overlap on one lane crossfade with equal power, so the level holds steady. Overlap on different lanes to
            hear both at once.
          </p>
        </Section>
      )}
    </div>
  );
}
