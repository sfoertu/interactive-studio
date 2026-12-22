import { METALLIC_EFFECTS, PRESET_LABELS, PRESET_TRAITS, TEXT_EFFECT_LABELS } from '../../lib/choiceDesign';
import { Slider } from '../inspector/controls';
import { Block } from './Block';
import { useStudio } from './context';
import { ColorField, Field, metallicCss } from './shared';

/** Style: the button surface, border, corners, accent and the text colours / metallic gradient of the title. */
export function StylePanel() {
  const { design, update } = useStudio();
  const traits = PRESET_TRAITS[design.preset];
  const metallic = METALLIC_EFFECTS.includes(design.textEffect) ? design.textEffect : null;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div data-testid="studio-style">
      <p className="px-4 pt-3 text-[11px] text-fg-muted">
        Fine-tune <span className="font-medium text-fg">{PRESET_LABELS[design.preset]}</span>. Picking another style in Design replaces these values.
      </p>
      <Block title="Surface">
        <ColorField label="Background" value={design.background} onChange={(background) => update({ background })} />
        <Slider label="Opacity" value={Math.round(design.opacity * 100)} min={0} max={100} step={1} display={pct(design.opacity)} onChange={(v) => update({ opacity: v / 100 })} />
        <Slider label="Corner radius" value={design.radius} min={0} max={40} step={1} display={`${design.radius}px`} onChange={(radius) => update({ radius })} />
      </Block>

      <Block title="Text color">
        <ColorField label="Title" value={design.title.color} onChange={(color) => update({ title: { ...design.title, color }, ...(metallic ? { textEffect: 'clean' as const } : {}) })} />
        <ColorField label="Subtitle" value={design.subtitle.color} onChange={(color) => update({ subtitle: { ...design.subtitle, color } })} />
        <Field label="Title gradient">
          <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Title gradient">
            {METALLIC_EFFECTS.map((fx) => (
              <button
                key={fx}
                type="button"
                role="radio"
                aria-checked={metallic === fx}
                data-testid={`style-metallic-${fx}`}
                onClick={() => update({ textEffect: metallic === fx ? 'clean' : fx })}
                className={`flex items-center gap-2 rounded-lg border p-1.5 text-left transition-colors ${
                  metallic === fx ? 'border-accent bg-accent/[0.08]' : 'border-line hover:border-line-strong'
                }`}
              >
                <span className="h-5 w-7 shrink-0 rounded" style={{ background: metallicCss(fx) }} />
                <span className="truncate text-[11px] font-medium text-fg">{TEXT_EFFECT_LABELS[fx]}</span>
              </button>
            ))}
          </div>
        </Field>
        <p className="text-[10px] text-fg-subtle">Color single words in Text → Color / Fill. A gradient covers the whole title; a solid title color turns it off.</p>
      </Block>

      <Block title="Border">
        <ColorField label="Border" value={design.border} onChange={(border) => update({ border })} />
        <Slider label="Border opacity" value={Math.round(design.borderOpacity * 100)} min={0} max={100} step={1} display={pct(design.borderOpacity)} onChange={(v) => update({ borderOpacity: v / 100 })} />
        <Slider label="Border width" value={design.borderWidth} min={0} max={6} step={0.5} display={`${design.borderWidth}px`} onChange={(borderWidth) => update({ borderWidth })} />
      </Block>

      {traits.accent && (
        <Block title="Accent">
          <ColorField label="Accent" value={design.accent} onChange={(accent) => update({ accent })} />
          <p className="text-[10px] text-fg-subtle">Drives this style’s rail, line, badge or glow.</p>
        </Block>
      )}
    </div>
  );
}
