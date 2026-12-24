import { Trash2, WandSparkles } from 'lucide-react';
import { effectLabel, fxDef } from '../../lib/fx';
import { categoryLabel, textureMeta, useTexturePack } from '../../lib/texturePack';
import type { TimelineItem } from '../../lib/sequence';
import { formatTime, roundTenth } from '../../lib/time';
import { useMedia } from '../../store/media';
import { player } from '../../store/player';
import { MIN_FX, useProject } from '../../store/project';
import { Slider } from './controls';
import { TimeInput } from './TimeInput';

/** Inspector panel of the selected animated effect: intensity, start, duration and its own settings. */
export function FxPanel({ item, fxId }: { item: TimelineItem; fxId: string }) {
  const updateFx = useProject((s) => s.updateFx);
  const removeFx = useProject((s) => s.removeFx);
  const fx = item.fx.find((e) => e.id === fxId);
  const pack = useTexturePack(fx?.kind === 'texture');
  if (!fx) return null;
  const def = fxDef(fx.kind); // undefined: a kind from a newer version (K-1)
  const label = effectLabel(fx);
  const texture = fx.kind === 'texture' ? textureMeta(fx.asset) : undefined;
  const textureMissing = fx.kind === 'texture' && (pack.status === 'ready' || pack.status === 'error') && !texture;
  const maxDuration = Math.max(MIN_FX, roundTenth(item.length - fx.start));

  return (
    <section data-testid="fx-inspector" className="border-b border-line bg-amber-300/[0.05] px-4 py-4">
      <div className="mb-1 flex items-center gap-2">
        <WandSparkles className="size-4 text-amber-300" strokeWidth={1.75} />
        <h3 className="text-[13px] font-semibold text-fg">{label}</h3>
        <button
          type="button"
          aria-label={`Remove ${label}`}
          title="Remove the effect (the clip stays)"
          onClick={() => {
            removeFx(item.id, fx.id);
            useMedia.getState().selectFx(null);
          }}
          className="ml-auto rounded-md p-1 text-fg-subtle hover:bg-white/10 hover:text-red-300"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      <p className="mb-4 text-[11px] text-fg-muted">
        On “{item.clip.name}” · project time{' '}
        <span data-testid="fx-project-range" className="tabular-nums text-fg">
          {formatTime(item.start + fx.start)} → {formatTime(item.start + fx.start + fx.duration)}
        </span>
      </p>
      {texture && (
        <p data-testid="fx-texture-info" className="mb-4 text-[11px] text-fg-muted">
          {categoryLabel(texture.category)} · {texture.blend === 'overlay' ? 'Overlay blend' : 'Screen blend'}
          {texture.edgeFade ? ' · Soft edges' : ''}
          {texture.portrait ? ' · Made for 9:16' : ''}
        </p>
      )}
      {textureMissing && (
        <p data-testid="fx-texture-missing" className="mb-4 rounded-md border border-line bg-raised/60 px-3 py-2 text-[12px] text-fg-muted">
          This texture isn’t available in this version, so it isn’t shown or exported. You can still move it or remove
          it.
        </p>
      )}
      {!def && (
        <p data-testid="fx-unavailable" className="mb-4 rounded-md border border-line bg-raised/60 px-3 py-2 text-[12px] text-fg-muted">
          This effect was added in a newer version of Interactive Studio. It stays in the project but isn’t shown or
          exported here. You can still move it or remove it.
        </p>
      )}

      <div className="flex flex-col gap-4">
        {def && (
          <Slider
            label="Intensity"
            value={Math.round(fx.intensity * 100)}
            min={0}
            max={100}
            step={1}
            display={`${Math.round(fx.intensity * 100)}%`}
            onChange={(v) => updateFx(item.id, fx.id, { intensity: v / 100 })}
          />
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-muted">Start (in clip)</span>
            <TimeInput
              label="Effect start"
              value={fx.start}
              onCommit={(t) => {
                updateFx(item.id, fx.id, { start: roundTenth(Math.max(0, t)) });
                player.pause();
                player.seek(item.start + Math.max(0, t));
              }}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-fg-muted">Duration</span>
            <TimeInput label="Effect duration" value={fx.duration} onCommit={(t) => updateFx(item.id, fx.id, { duration: roundTenth(t) })} />
          </label>
        </div>
        <Slider
          label="Length"
          value={fx.duration}
          min={MIN_FX}
          max={maxDuration}
          step={0.1}
          display={`${fx.duration.toFixed(1)} s`}
          onChange={(v) => updateFx(item.id, fx.id, { duration: v })}
        />
        {def?.params.map((p) => {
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
              onChange={(v) => updateFx(item.id, fx.id, { params: { [p.key]: v } })}
            />
          );
        })}
      </div>
    </section>
  );
}
