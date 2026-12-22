import { FONT_META, FONTS, METALLIC_EFFECTS, STAMPS, TEXT_EFFECT_LABELS, TEXT_EFFECTS, TRACKINGS, type ChoiceTracking } from '../../lib/choiceDesign';
import { useProject } from '../../store/project';
import { EffectSample } from '../ChoiceButtons';
import { Segmented } from '../inspector/controls';
import { Toggle } from '../ui';
import { Block, Row } from './Block';
import { ChoicePicker } from './ChoicePicker';
import { useStudio } from './context';
import { Field, TEXT_EFFECT_NOTES, TextStyleControls, useFocusGesture } from './shared';
import { TitleEditor } from './TitleEditor';

/** The selected choice's title (rich text + Color / Fill) and subtitle. */
function ChoiceTextFields() {
  const { clip, choice, design, update } = useStudio();
  const updateChoice = useProject((s) => s.updateChoice);
  const gesture = useFocusGesture();
  if (!choice) return null;
  const stamp = choice.stamp && Object.hasOwn(STAMPS, choice.stamp) ? STAMPS[choice.stamp] : undefined;
  return (
    <div className="flex flex-col gap-3" data-testid="choice-text-controls" key={choice.id}>
      {stamp && (
        // A stamped choice shows only its image, so say why the typed title is not on the stage.
        <div className="rounded-lg border border-line bg-white/[0.03] px-2.5 py-2 text-[11px] leading-relaxed text-fg-muted" data-testid="choice-stamp-note">
          This choice shows the “{stamp.label}” stamp, so its title is not drawn. The title stays its accessible name.{' '}
          <button type="button" onClick={() => updateChoice(clip.id, choice.id, { stamp: undefined })} className="font-medium text-blue-300 hover:text-blue-200">
            Remove stamp
          </button>
        </div>
      )}
      <TitleEditor key={choice.id} clip={clip} choice={choice} design={design} onDesign={update} />
      <label className="flex flex-col gap-1.5">
        <span className="text-[12px] text-fg-muted">Subtitle (optional)</span>
        <input
          value={choice.subtitle ?? ''}
          aria-label="Choice subtitle"
          placeholder="A short line under the title"
          maxLength={120}
          {...gesture}
          onChange={(e) => updateChoice(clip.id, choice.id, { subtitle: e.target.value || undefined })}
          className="h-9 rounded-lg border border-line-strong bg-panel px-2.5 text-[13px] text-fg outline-none placeholder:text-fg-subtle focus:border-accent"
        />
      </label>
    </div>
  );
}

/** Text: what the choices say and how the title is set (font, size, weight, alignment, tracking, effects). */
export function TextPanel() {
  const { design, update } = useStudio();
  return (
    <div data-testid="studio-text">
      <Block title="Choice text">
        <ChoicePicker />
        <ChoiceTextFields />
      </Block>

      <Block title="Title typography">
        <Field label="Title font">
          <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Title font">
            {FONTS.map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={design.font === f}
                data-testid={`design-font-${f}`}
                onClick={() => update({ font: f })}
                className={`flex h-11 flex-col items-start justify-center rounded-lg border px-2.5 text-left transition-colors ${
                  design.font === f ? 'border-accent bg-accent/[0.08]' : 'border-line hover:border-line-strong'
                }`}
              >
                <span className="truncate text-[15px] leading-tight text-fg" style={{ fontFamily: FONT_META[f].family, fontWeight: FONT_META[f].fixedWeight ?? 600, fontSize: 15 * FONT_META[f].scale }}>
                  {FONT_META[f].label}
                </span>
                <span className="truncate text-[10px] text-fg-subtle">{FONT_META[f].note}</span>
              </button>
            ))}
          </div>
        </Field>
        <TextStyleControls label="Title" value={design.title} onChange={(title) => update({ title })} />
        <Field label="Tracking">
          <Segmented<ChoiceTracking>
            label="Tracking"
            options={TRACKINGS}
            value={design.tracking}
            onChange={(tracking) => update({ tracking })}
            render={(v) => (v === 'tight' ? 'Tight' : v === 'normal' ? 'Normal' : v === 'wide' ? 'Wide' : 'Cinema')}
            testIdPrefix="design-tracking"
          />
        </Field>
        <Row label="Uppercase" note="Follows the viewer’s language (Turkish i → İ).">
          <Toggle label="Uppercase" checked={design.uppercase} onChange={(uppercase) => update({ uppercase })} />
        </Row>
      </Block>

      <Block title="Text effect">
        <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Text effect">
          {TEXT_EFFECTS.filter((fx) => !METALLIC_EFFECTS.includes(fx)).map((fx) => (
            <button
              key={fx}
              type="button"
              role="radio"
              aria-checked={design.textEffect === fx}
              data-testid={`design-effect-${fx}`}
              onClick={() => update({ textEffect: fx })}
              className={`flex items-center gap-2.5 rounded-lg border p-1.5 text-left transition-colors ${
                design.textEffect === fx ? 'border-accent bg-accent/[0.08]' : 'border-line hover:border-line-strong'
              }`}
            >
              <span className="flex h-10 w-[104px] shrink-0 items-center justify-center overflow-hidden rounded-md bg-gradient-to-br from-slate-700 via-slate-900 to-black px-1">
                <EffectSample design={design} effect={fx} size={16} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[12px] font-medium text-fg">{TEXT_EFFECT_LABELS[fx]}</span>
                <span className="truncate text-[10px] text-fg-subtle">{TEXT_EFFECT_NOTES[fx]}</span>
              </span>
            </button>
          ))}
        </div>
        {METALLIC_EFFECTS.includes(design.textEffect) && (
          <p className="text-[10px] text-fg-subtle" data-testid="metallic-note">
            The title uses the {TEXT_EFFECT_LABELS[design.textEffect]} metallic fill (Color / Fill or Style). Pick an effect here to replace it.
          </p>
        )}
      </Block>

      <Block title="Subtitle typography" collapsible>
        <TextStyleControls label="Subtitle" value={design.subtitle} onChange={(subtitle) => update({ subtitle })} />
        <p className="text-[10px] text-fg-subtle">The subtitle stays in Inter for readability; font, effect and tracking apply to the title.</p>
      </Block>
    </div>
  );
}
