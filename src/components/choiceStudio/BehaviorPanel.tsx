import { ChevronDown } from 'lucide-react';
import { isAudioSource, useProject } from '../../store/project';
import { ChoiceTransitionControl } from '../ChoiceTransitionControl';
import { Slider } from '../inspector/controls';
import { Toggle } from '../ui';
import { Block, Row } from './Block';
import { ChoicePicker } from './ChoicePicker';
import { useStudio } from './context';
import { Field, KickerField } from './shared';

/** Behavior: where each choice leads and how, plus how the decision is presented (timer, dimming, kicker). */
export function BehaviorPanel() {
  const { clip, clips, choice, design, update } = useStudio();
  const updateChoice = useProject((s) => s.updateChoice);
  return (
    <div data-testid="studio-behavior">
      <Block title="Choice routing">
        <ChoicePicker />
        {choice && (
          <>
            <Field label="Opens">
              <div className="relative">
                <select
                  aria-label="Target clip"
                  value={choice.targetClipId && choice.targetClipId !== clip.id ? choice.targetClipId : ''}
                  onChange={(e) => updateChoice(clip.id, choice.id, { targetClipId: e.target.value || null })}
                  className="h-8 w-full appearance-none rounded-md border border-line-strong bg-panel pl-2 pr-7 text-[12px] text-fg outline-none focus:border-accent"
                >
                  <option value="" disabled>
                    Choose target clip…
                  </option>
                  {/* A scene never links to itself (not offered), nor twice to one clip (another link's target is disabled). */}
                  {clips
                    .filter((c) => c.id !== clip.id && !isAudioSource(c))
                    .map((c) => {
                      const taken = clip.choices.some((o) => o.id !== choice.id && o.targetClipId === c.id);
                      return (
                        <option key={c.id} value={c.id} disabled={taken}>
                          {taken ? `${c.name} (already linked)` : c.name}
                        </option>
                      );
                    })}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-muted" />
              </div>
            </Field>
            <Field label="Transition after the click">
              <ChoiceTransitionControl key={choice.id} clipId={clip.id} choice={choice} />
            </Field>
          </>
        )}
      </Block>

      <Block title="Decision">
        <Slider
          label="Decision timer"
          value={design.timerSeconds}
          min={0}
          max={30}
          step={1}
          display={design.timerSeconds ? `${design.timerSeconds} s` : 'Off'}
          onChange={(v) => update({ timerSeconds: v <= 0 ? 0 : Math.max(3, v) })}
        />
        <p className="-mt-1 text-[10px] text-fg-subtle">0 = Off, 3–30 s. In Preview the first choice is taken when time runs out; here it plays with Replay.</p>
        <Row label="Focus dimming" note="Other choices fade to 45 % while one is hovered or focused.">
          <Toggle label="Focus dimming" checked={design.focusDimming} onChange={(focusDimming) => update({ focusDimming })} />
        </Row>
        <KickerField value={design.kicker} onChange={(kicker) => update({ kicker })} />
      </Block>
    </div>
  );
}
