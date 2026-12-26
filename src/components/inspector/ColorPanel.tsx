import { ChevronLeft, ChevronRight, Diamond, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { colorAt, keyIndexAt, newTake, record, removeKey, rescaleKeys, upsertKey, type RecordTake } from '../../lib/colorKeys';
import type { TimelineItem } from '../../lib/sequence';
import { clamp, formatTime } from '../../lib/time';
import { beginGesture, endGesture } from '../../store/history';
import { useMedia } from '../../store/media';
import { player, usePlayer } from '../../store/player';
import { EFFECT_PRESETS, NEUTRAL_EFFECTS, useProject, type Effects } from '../../store/project';
import { Slider } from './controls';
import { TimeInput } from './TimeInput';

const same = (a: Effects, b: Effects) =>
  Math.abs(a.brightness - b.brightness) < 1e-3 && Math.abs(a.contrast - b.contrast) < 1e-3 && Math.abs(a.saturation - b.saturation) < 1e-3;

/** Summary in the Color header: preset name, Custom, or the number of keyframes. */
export function colorSummary(item: Pick<TimelineItem, 'effects' | 'colorKeys'>) {
  const n = item.colorKeys?.length ?? 0;
  if (n) return `${n} keyframe${n === 1 ? '' : 's'}`;
  const e = item.effects;
  if (same(e, NEUTRAL_EFFECTS)) return 'None';
  for (const p of Object.values(EFFECT_PRESETS)) if (same(e, p.effects)) return p.label;
  return 'Custom';
}

const pctLabel = (v: number) => `${Math.round(v * 100)}%`;
const chip =
  'flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40';
const quiet = 'border-line text-fg-muted hover:border-line-strong hover:text-fg';

/** ● Rec toggle for the Color header: while armed, slider moves during playback record keyframes at the playhead. */
export function ColorRecordToggle() {
  const armed = useMedia((s) => s.colorRecord);
  const playing = usePlayer((s) => s.playing);
  const live = armed && playing;
  return (
    <button
      type="button"
      data-testid="color-record"
      aria-pressed={armed}
      title={armed ? 'Stop recording color keyframes' : 'Record: move a color slider while the video plays to write keyframes at the playhead'}
      onClick={() => useMedia.getState().setColorRecord(!armed)}
      className={`${chip} h-6 px-1.5 text-[10.5px] ${armed ? 'border-red-400/60 bg-red-500/15 text-red-200' : quiet}`}
    >
      <span aria-hidden className={`size-2 rounded-full ${armed ? 'bg-red-500' : 'bg-fg-subtle'} ${live ? 'animate-pulse shadow-[0_0_6px_rgba(239,68,68,0.9)]' : ''}`} />
      Rec
    </button>
  );
}

/**
 * Inspector → Color for one copy: presets, sliders and keyframes. Without keys the sliders edit the copy's static
 * colour; with keys they edit (or add) the key at the playhead, and the panel follows the interpolated colour as the
 * playhead moves. With Rec armed and the video playing, slider moves are recorded (throttled, lib/colorKeys `record`).
 */
export function ColorPanel({ item }: { item: TimelineItem }) {
  const setItemSettings = useProject((s) => s.setItemSettings);
  const setColorKeys = useProject((s) => s.setColorKeys);
  const currentTime = usePlayer((s) => s.currentTime);
  const playing = usePlayer((s) => s.playing);
  const armed = useMedia((s) => s.colorRecord);
  const take = useRef<RecordTake>(newTake());

  // Every play / pause or arm / disarm starts a new take.
  useEffect(() => {
    take.current = newTake();
  }, [playing, armed, item.id]);

  const len = item.length;
  const keys = item.colorKeys ?? [];
  const hasKeys = keys.length > 0;
  const inside = currentTime >= item.start - 1e-6 && currentTime <= item.end + 1e-6;
  const u = clamp(currentTime - item.start, 0, len);
  const shown = colorAt(item, u);
  const atKey = hasKeys ? keyIndexAt(keys, u) : -1;

  /** Latest copy from the store (a slider fires many changes before React re-renders). */
  const live = () => useProject.getState().sequence.find((i) => i.id === item.id);

  const apply = (values: Effects) => {
    const cur = live();
    if (!cur) return;
    const t = clamp(usePlayer.getState().currentTime - item.start, 0, len);
    const curKeys = cur.colorKeys ?? [];
    if (armed && usePlayer.getState().playing && inside) {
      const next = record({ effects: cur.effects, colorKeys: curKeys }, take.current, t, values, len);
      take.current = next.take;
      setColorKeys(item.id, next.keys);
    } else if (curKeys.length || armed) {
      setColorKeys(item.id, upsertKey(curKeys, t, values, len));
    } else {
      setItemSettings(item.id, { effects: values });
    }
  };
  const setFx = (patch: Partial<Effects>) => {
    const cur = live();
    if (!cur) return;
    const t = clamp(usePlayer.getState().currentTime - item.start, 0, len);
    apply({ ...colorAt(cur, t), ...patch });
  };

  const presetName = (() => {
    for (const p of Object.values(EFFECT_PRESETS)) if (same(shown, p.effects)) return p.label;
    return null;
  })();
  const neutral = !hasKeys && same(item.effects, NEUTRAL_EFFECTS);

  const reset = () => {
    beginGesture();
    setColorKeys(item.id, undefined);
    setItemSettings(item.id, { effects: { ...NEUTRAL_EFFECTS } });
    endGesture();
  };
  const seekCopy = (t: number) => player.seek(item.start + clamp(t, 0, len));
  const toggleKey = () => {
    if (atKey >= 0) setColorKeys(item.id, removeKey(keys, atKey));
    else setColorKeys(item.id, upsertKey(keys, u, shown, len));
  };
  const prev = [...keys].reverse().find((k) => k.t < u - 1e-3);
  const next = keys.find((k) => k.t > u + 1e-3);
  const first = keys[0];
  const last = keys[keys.length - 1];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-1.5">
        {Object.entries(EFFECT_PRESETS).map(([key, p]) => (
          <button
            key={key}
            type="button"
            aria-pressed={presetName === p.label}
            title={hasKeys ? `${p.label} at the playhead (keyframe)` : p.label}
            onClick={() => apply({ ...p.effects })}
            className={`${chip} flex-1 ${presetName === p.label ? 'border-accent bg-accent/15 text-fg' : quiet}`}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          onClick={reset}
          disabled={neutral}
          title={hasKeys ? 'Reset color and remove its keyframes' : 'Reset color'}
          className={`${chip} ${quiet}`}
        >
          <RotateCcw className="size-3" />
          Reset
        </button>
      </div>

      <Slider label="Brightness" value={shown.brightness} min={0} max={2} step={0.01} display={pctLabel(shown.brightness)} onChange={(v) => setFx({ brightness: v })} />
      <Slider label="Contrast" value={shown.contrast} min={0} max={2} step={0.01} display={pctLabel(shown.contrast)} onChange={(v) => setFx({ contrast: v })} />
      <Slider label="Saturation" value={shown.saturation} min={0} max={2} step={0.01} display={pctLabel(shown.saturation)} onChange={(v) => setFx({ saturation: v })} />

      {/* Keyframes: jump to an exact time, add / remove the key there, step between keys, set the keyed range. */}
      <div className="flex flex-col gap-2.5 border-t border-line pt-3" data-testid="color-keyframes">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-fg-muted">Keyframes</span>
          {hasKeys ? (
            <span className="flex items-center gap-1.5 tabular-nums text-fg-subtle">
              <span data-testid="color-key-count">{keys.length}</span>
              <button
                type="button"
                data-testid="color-keys-clear"
                title="Remove every color keyframe (keeps the color at the playhead)"
                onClick={() => {
                  beginGesture();
                  setItemSettings(item.id, { effects: shown });
                  setColorKeys(item.id, undefined);
                  endGesture();
                }}
                className="flex h-5 cursor-pointer items-center gap-0.5 rounded px-1 text-fg-muted hover:bg-white/5 hover:text-fg"
              >
                <X className="size-3" />
                Clear
              </button>
            </span>
          ) : (
            <span className="text-fg-subtle">None</span>
          )}
        </div>
        <div className="flex items-end gap-1.5">
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-[10.5px] text-fg-subtle">At (in this clip)</span>
            <TimeInput label="Keyframe time" value={u} onCommit={seekCopy} />
          </label>
          <button type="button" aria-label="Previous keyframe" title="Previous keyframe" disabled={!prev} onClick={() => prev && seekCopy(prev.t)} className={`${chip} h-9 w-7 px-0 ${quiet}`}>
            <ChevronLeft className="size-3.5" />
          </button>
          <button
            type="button"
            data-testid="color-key-toggle"
            aria-pressed={atKey >= 0}
            title={atKey >= 0 ? 'Remove the keyframe at the playhead' : 'Save the current color as a keyframe at the playhead'}
            onClick={toggleKey}
            className={`${chip} h-9 ${atKey >= 0 ? 'border-amber-300/60 bg-amber-300/15 text-amber-100' : quiet}`}
          >
            <Diamond className={`size-3 ${atKey >= 0 ? 'fill-amber-300 text-amber-300' : ''}`} />
            {atKey >= 0 ? 'Remove' : 'Keyframe'}
          </button>
          <button type="button" aria-label="Next keyframe" title="Next keyframe" disabled={!next} onClick={() => next && seekCopy(next.t)} className={`${chip} h-9 w-7 px-0 ${quiet}`}>
            <ChevronRight className="size-3.5" />
          </button>
        </div>
        {keys.length >= 2 && (
          <div className="grid grid-cols-2 gap-2" data-testid="color-key-range">
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-fg-subtle">Start</span>
              <TimeInput label="Color range start" value={first.t} onCommit={(s) => setColorKeys(item.id, rescaleKeys(keys, s, last.t, len))} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] text-fg-subtle">End</span>
              <TimeInput label="Color range end" value={last.t} onCommit={(e) => setColorKeys(item.id, rescaleKeys(keys, first.t, e, len))} />
            </label>
          </div>
        )}
        <p className="text-[11px] leading-snug text-fg-subtle">
          {armed
            ? playing && inside
              ? 'Recording — move a slider to write keyframes.'
              : 'Rec is on: press Play and move a slider to record.'
            : hasKeys
              ? `Color changes between ${formatTime(first.t)} and ${formatTime(last.t)}. Moving a slider edits the keyframe at the playhead.`
              : 'Add a keyframe, move the playhead, change the color and add another to animate it.'}
        </p>
      </div>
    </div>
  );
}
