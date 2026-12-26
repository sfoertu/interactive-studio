import { ChevronDown, Eye, Play, RotateCcw, Square, Trash2, WandSparkles, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  activeFxPreset,
  DEFAULT_INTENSITY,
  defaultParams,
  effectLabel,
  FX_PRESET_LABELS,
  FX_PRESET_NAMES,
  fxDef,
  fxPeakTime,
  fxPreset,
  type FxParamDef,
  type FxPresetName,
} from '../../lib/fx';
import { categoryLabel, textureMeta, useTexturePack } from '../../lib/texturePack';
import type { TimelineItem } from '../../lib/sequence';
import { formatTime, roundTenth } from '../../lib/time';
import { beginGesture, endGesture } from '../../store/history';
import { useMedia } from '../../store/media';
import { player, usePlayer } from '../../store/player';
import { MIN_FX, useProject, type ClipEffect } from '../../store/project';
import { fitFxRange } from '../../lib/fxDrag';
import { Tooltip } from '../ui';
import { Slider } from './controls';
import { TimeInput } from './TimeInput';

/** One undo step for a change made of several store writes (preset, reset, fit). */
function oneStep(change: () => void) {
  beginGesture();
  try {
    change();
  } finally {
    endGesture();
  }
}

function ToolIcon({
  icon: Icon,
  label,
  tooltip,
  active,
  danger,
  disabled,
  ...events
}: {
  icon: LucideIcon;
  label: string;
  /** Omitted for the eye: its hint line under the header says the same, and a tooltip would cover it while held. */
  tooltip?: ReactNode;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
} & Pick<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'onClick' | 'onPointerDown' | 'onPointerUp' | 'onPointerCancel' | 'onPointerLeave' | 'onKeyDown' | 'onKeyUp' | 'onBlur'
> & { pressed?: boolean; testId?: string }) {
  const { pressed, testId, ...handlers } = events;
  const button = (
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        data-testid={testId}
        disabled={disabled}
        {...handlers}
        className={`grid size-7 place-items-center rounded-md transition-colors disabled:text-fg-subtle/50 disabled:hover:bg-transparent ${
          active ? 'bg-accent/20 text-blue-200' : danger ? 'text-fg-muted hover:bg-white/[0.08] hover:text-red-300' : 'text-fg-muted hover:bg-white/[0.08] hover:text-fg'
        }`}
      >
        <Icon className="size-[15px]" strokeWidth={1.75} />
      </button>
  );
  return tooltip ? (
    <Tooltip label={tooltip} align="end">
      {button}
    </Tooltip>
  ) : (
    button
  );
}

/** Inspector panel of the selected animated effect: toolbar, presets, main settings, timing and advanced settings. */
export function FxPanel({ item, fxId }: { item: TimelineItem; fxId: string }) {
  const updateFx = useProject((s) => s.updateFx);
  const removeFx = useProject((s) => s.removeFx);
  const fx = item.fx.find((e) => e.id === fxId);
  const pack = useTexturePack(fx?.kind === 'texture');
  const bypassed = useMedia((s) => s.fxBypassId === fxId);
  const playing = usePlayer((s) => s.playing);
  const [looping, setLooping] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Replay FX: loops the effect's range on the monitor until the transport stops (Space, a click, this button).
  const loopFrom = fx ? item.start + fx.start : 0;
  const loopTo = fx ? loopFrom + fx.duration : 0;
  useEffect(() => {
    if (!looping) return;
    return usePlayer.subscribe((s) => {
      if (!s.playing) setLooping(false);
      else if (s.currentTime >= loopTo || s.currentTime < loopFrom - 0.05) player.seek(loopFrom);
    });
  }, [looping, loopFrom, loopTo]);
  useEffect(() => {
    if (looping && !playing) setLooping(false);
  }, [looping, playing]);
  // Leaving the panel ends a held Before / After and a running replay.
  useEffect(
    () => () => {
      if (useMedia.getState().fxBypassId === fxId) useMedia.getState().setFxBypass(null);
    },
    [fxId],
  );
  useEffect(() => () => setLooping(false), [fxId]);

  if (!fx) return null;
  const def = fxDef(fx.kind); // undefined: a kind from a newer version (K-1)
  const label = effectLabel(fx);
  const texture = fx.kind === 'texture' ? textureMeta(fx.asset) : undefined;
  const textureMissing = fx.kind === 'texture' && (pack.status === 'ready' || pack.status === 'error') && !texture;
  const update = (patch: Partial<Omit<ClipEffect, 'id' | 'kind'>>) => updateFx(item.id, fx.id, patch);

  /** While a setting changes and the playhead is outside the effect, park it on the effect's strongest frame. */
  const showPeak = () => {
    const { currentTime, playing: isPlaying } = usePlayer.getState();
    if (isPlaying) return;
    const local = currentTime - item.start;
    if (local >= fx.start && local <= fx.start + fx.duration) return;
    player.seek(item.start + fxPeakTime(fx));
  };

  const startCompare = () => {
    showPeak();
    useMedia.getState().setFxBypass(fx.id);
  };
  const endCompare = () => {
    if (useMedia.getState().fxBypassId === fx.id) useMedia.getState().setFxBypass(null);
  };

  const replay = () => {
    if (looping) {
      player.pause();
      setLooping(false);
      return;
    }
    player.seek(loopFrom);
    player.play();
    setLooping(true);
  };

  const isDefault =
    !!def &&
    Math.abs(fx.intensity - DEFAULT_INTENSITY) < 0.005 &&
    def.params.every((p) => Math.abs((fx.params[p.key] ?? p.default) - p.default) < p.step / 2);
  const reset = () => {
    if (!def) return;
    oneStep(() => update({ intensity: DEFAULT_INTENSITY, params: defaultParams(fx.kind) }));
    showPeak();
  };

  const applyPreset = (name: FxPresetName) => {
    const preset = fxPreset(fx.kind, name);
    if (!preset) return;
    oneStep(() => update({ intensity: preset.intensity, params: preset.params }));
    showPeak();
  };
  const activePreset = def?.presets ? activeFxPreset(fx) : null;

  const fitted = fx.start === 0 && Math.abs(fx.duration - item.length) < 0.05;
  const fit = () => {
    oneStep(() => update({ start: 0, duration: Math.max(MIN_FX, roundTenth(item.length)) }));
  };

  const slider = (p: FxParamDef) => {
    const value = fx.params[p.key] ?? p.default;
    return (
      <Slider
        key={p.key}
        label={p.label}
        value={value}
        min={p.min}
        max={p.max}
        step={p.step}
        display={p.format(value)}
        onChange={(v) => {
          update({ params: { [p.key]: v } });
          showPeak();
        }}
      />
    );
  };
  const primary = def?.params.filter((p) => !p.advanced) ?? [];
  const advanced = def?.params.filter((p) => p.advanced) ?? [];

  return (
    <section data-testid="fx-inspector" className="border-b border-line bg-amber-300/[0.05] px-4 pb-4 pt-3">
      {/* Header: name + toolbar. The name gives way (ellipsis) before the buttons do. */}
      <div className="flex min-w-0 items-center gap-2">
        <WandSparkles className="size-4 shrink-0 text-amber-300" strokeWidth={1.75} />
        <h3 className="min-w-0 flex-1 truncate text-[13px] font-semibold text-fg" title={label}>
          {label}
        </h3>
        <div role="toolbar" aria-label="Effect actions" className="flex shrink-0 items-center gap-0.5">
          {def && (
            <ToolIcon
              icon={Eye}
              label="Hold to see the original"
              testId="fx-compare"
              active={bypassed}
              pressed={bypassed}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                startCompare();
              }}
              onPointerUp={endCompare}
              onPointerCancel={endCompare}
              onKeyDown={(e) => {
                if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                  e.preventDefault();
                  startCompare();
                }
              }}
              onKeyUp={(e) => {
                if (e.key === ' ' || e.key === 'Enter') endCompare();
              }}
              onBlur={endCompare}
            />
          )}
          <ToolIcon
            icon={looping ? Square : Play}
            label={looping ? 'Stop replay' : 'Replay effect'}
            tooltip={looping ? 'Stop replay' : 'Loop this effect on the monitor'}
            testId="fx-replay"
            active={looping}
            pressed={looping}
            onClick={replay}
          />
          {def && (
            <ToolIcon
              icon={RotateCcw}
              label="Reset effect"
              tooltip="Reset to the default look"
              testId="fx-reset"
              disabled={isDefault}
              onClick={reset}
            />
          )}
          <ToolIcon
            icon={Trash2}
            label={`Remove ${label}`}
            tooltip="Remove the effect (the clip stays)"
            danger
            onClick={() => {
              endCompare();
              removeFx(item.id, fx.id);
              useMedia.getState().selectFx(null);
            }}
          />
        </div>
      </div>

      <p className="mt-1 flex min-w-0 items-baseline gap-1 text-[11px] text-fg-muted">
        <span className="min-w-0 truncate" title={item.clip.name}>
          On “{item.clip.name}”
        </span>
        <span data-testid="fx-project-range" className="shrink-0 tabular-nums text-fg">
          {formatTime(item.start + fx.start)} → {formatTime(item.start + fx.start + fx.duration)}
        </span>
      </p>
      {def && (
        <p data-testid="fx-compare-hint" aria-live="polite" className={`mt-0.5 text-[11px] ${bypassed ? 'text-amber-200' : 'text-fg-subtle'}`}>
          {bypassed ? 'Showing the original' : 'Hold the eye to see the original'}
        </p>
      )}

      {texture && (
        <p data-testid="fx-texture-info" className="mt-3 text-[11px] text-fg-muted">
          {categoryLabel(texture.category)} · {texture.blend === 'overlay' ? 'Overlay blend' : 'Screen blend'}
          {texture.edgeFade ? ' · Soft edges' : ''}
          {texture.portrait ? ' · Made for 9:16' : ''}
        </p>
      )}
      {textureMissing && (
        <p data-testid="fx-texture-missing" className="mt-3 rounded-md border border-line bg-raised/60 px-3 py-2 text-[12px] text-fg-muted">
          This texture isn’t available in this version, so it isn’t shown or exported. You can still move it or remove
          it.
        </p>
      )}
      {!def && (
        <p data-testid="fx-unavailable" className="mt-3 rounded-md border border-line bg-raised/60 px-3 py-2 text-[12px] text-fg-muted">
          This effect was added in a newer version of Interactive Studio. It stays in the project but isn’t shown or
          exported here. You can still move it or remove it.
        </p>
      )}

      {def?.presets && (
        <div role="radiogroup" aria-label="Preset" data-testid="fx-presets" className="mt-4 flex rounded-lg border border-line bg-raised/60 p-0.5">
          {FX_PRESET_NAMES.map((name) => (
            <button
              key={name}
              type="button"
              role="radio"
              aria-checked={activePreset === name}
              data-testid={`fx-preset-${name}`}
              onClick={() => applyPreset(name)}
              className={`h-7 flex-1 rounded-md px-2 text-[12px] font-medium transition-colors ${
                activePreset === name ? 'bg-accent text-white' : 'text-fg-muted hover:bg-white/[0.06] hover:text-fg'
              }`}
            >
              {FX_PRESET_LABELS[name]}
            </button>
          ))}
        </div>
      )}

      {def && (
        <div className="mt-4 flex flex-col gap-4">
          <Slider
            label="Intensity"
            value={Math.round(fx.intensity * 100)}
            min={0}
            max={100}
            step={1}
            display={`${Math.round(fx.intensity * 100)}%`}
            onChange={(v) => {
              update({ intensity: v / 100 });
              showPeak();
            }}
          />
          {primary.map(slider)}
        </div>
      )}

      {/* Timing: one source of truth for start and length (the old Length slider repeated Duration). */}
      <div className="mt-5 border-t border-line pt-4">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-[12px] font-semibold text-fg">Timing</h4>
          <Tooltip label="Run the effect over the whole copy" align="end">
            <button
              type="button"
              data-testid="fx-fit"
              onClick={fit}
              disabled={fitted}
              className="h-6 rounded-md px-2 text-[12px] font-medium text-fg-muted transition-colors hover:bg-white/[0.08] hover:text-fg disabled:text-fg-subtle/60 disabled:hover:bg-transparent"
            >
              Fit to clip
            </button>
          </Tooltip>
        </div>
        {/* Times in the clip (from the copy's start); the strip on the Effects track follows every change, and a typed
            value that would break the range moves the other edge instead (at least 0.2 s, inside the copy). */}
        <div className="grid grid-cols-2 gap-3" data-testid="fx-timing">
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-muted">Start</span>
            <TimeInput
              label="Effect start (in the clip)"
              value={fx.start}
              onCommit={(t) => {
                const range = fitFxRange(t, fx.start + fx.duration, item.length, 'start');
                update(range);
                player.pause();
                player.seek(item.start + range.start);
              }}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-muted">End</span>
            <TimeInput
              label="Effect end (in the clip)"
              value={fx.start + fx.duration}
              onCommit={(t) => {
                const range = fitFxRange(fx.start, t, item.length, 'end');
                update(range);
                player.pause();
                player.seek(item.start + Math.max(range.start, range.start + range.duration - 0.03));
              }}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-muted">Duration</span>
            <TimeInput
              label="Effect duration"
              value={fx.duration}
              onCommit={(t) => update(fitFxRange(fx.start, fx.start + Math.max(MIN_FX, t), item.length, 'start'))}
            />
          </label>
        </div>
      </div>

      {advanced.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <button
            type="button"
            aria-expanded={advancedOpen}
            data-testid="fx-advanced"
            onClick={() => setAdvancedOpen((o) => !o)}
            className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-white/[0.04]"
          >
            <span className="text-[12px] font-semibold text-fg">Advanced</span>
            <span className="text-[11px] tabular-nums text-fg-subtle">{advanced.length}</span>
            <ChevronDown className={`ml-auto size-4 text-fg-subtle transition-transform ${advancedOpen ? 'rotate-180' : ''}`} />
          </button>
          {advancedOpen && <div className="mt-3 flex flex-col gap-4">{advanced.map(slider)}</div>}
        </div>
      )}
    </section>
  );
}
