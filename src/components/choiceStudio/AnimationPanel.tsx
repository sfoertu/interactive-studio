import { Play } from 'lucide-react';
import { useState } from 'react';
import {
  TEXT_ANIMATION_LABELS,
  TEXT_ANIMATIONS,
  type ChoiceAnimation,
  type ChoiceAnimationSpeed,
  type ChoiceDesign,
  type ChoiceTextAnimation,
} from '../../lib/choiceDesign';
import type { Choice } from '../../store/project';
import { Segmented, Slider } from '../inspector/controls';
import { Block } from './Block';
import { useStudio } from './context';
import { Field, SPEEDS } from './shared';
import { StyleThumb } from './thumbs';

const ENTRANCES: { value: ChoiceAnimation; label: string }[] = [
  { value: 'instant', label: 'Instant' },
  { value: 'fade', label: 'Fade In' },
  { value: 'slideUp', label: 'Slide Up' },
];

/** One sample button for the animation cards (the real ChoiceButtons, so a card plays exactly what the stage plays). */
const SAMPLE: Choice[] = [{ id: 'sample', label: 'Go now', targetClipId: null, transition: { kind: 'cut', duration: 0.5 } }];

/**
 * An animation card: a still sample until it is hovered or focused, then the real animation plays in the card
 * (and on the stage, through `onPreview`). Clicking applies it; clicking the applied card replays it.
 */
function MotionCard({
  label,
  design,
  selected,
  testId,
  onPick,
  onPreview,
}: {
  label: string;
  design: ChoiceDesign;
  selected: boolean;
  testId: string;
  onPick: () => void;
  onPreview: (on: boolean) => void;
}) {
  const { clips } = useStudio();
  const [live, setLive] = useState<number | undefined>(undefined);
  const start = () => {
    setLive((n) => (n ?? 0) + 1);
    onPreview(true);
  };
  const stop = () => {
    setLive(undefined);
    onPreview(false);
  };
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      data-testid={testId}
      data-live={live === undefined ? '' : '1'}
      onClick={onPick}
      onMouseEnter={start}
      onMouseLeave={stop}
      onFocus={start}
      onBlur={stop}
      className={`flex flex-col gap-1 rounded-lg border p-1 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent/60 ${
        selected ? 'border-accent bg-accent/[0.08]' : 'border-line hover:border-line-strong'
      }`}
    >
      <StyleThumb design={design} choices={SAMPLE} clips={clips} live={live} zoom={4.4} />
      <span className={`truncate px-0.5 text-[11px] font-medium ${selected ? 'text-fg' : 'text-fg-muted'}`}>{label}</span>
    </button>
  );
}

/** Animation: how the buttons enter and how their titles animate, speed and stagger, with live previews. */
export function AnimationPanel() {
  const { design, update, replay, setPreview } = useStudio();
  // Cards show one centred button, so they play only their own animation (no scrim, timer or kicker).
  const card = (patch: Partial<ChoiceDesign>): ChoiceDesign => ({
    ...design,
    position: 'center',
    layout: 'row',
    bottomScrim: false,
    kicker: '',
    timerSeconds: 0,
    stagger: 0,
    animation: 'instant',
    textAnimation: 'instant',
    ...patch,
  });
  const preview = (patch: Partial<ChoiceDesign>) => (on: boolean) => {
    setPreview(on ? { ...design, ...patch } : null);
    if (on) replay();
  };
  return (
    <div data-testid="studio-animation">
      <Block
        title="Button entrance"
        aside={
          <button type="button" onClick={replay} data-testid="animation-replay" className="flex items-center gap-1 text-[11px] font-medium text-fg-muted hover:text-fg">
            <Play className="size-3" />
            Replay
          </button>
        }
      >
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Entrance animation">
          {ENTRANCES.map((e) => (
            <MotionCard
              key={e.value}
              label={e.label}
              testId={`design-animation-${e.value}`}
              design={card({ animation: e.value, textAnimation: design.textAnimation })}
              selected={design.animation === e.value}
              onPreview={preview({ animation: e.value })}
              onPick={() => (design.animation === e.value ? replay() : update({ animation: e.value }))}
            />
          ))}
        </div>
      </Block>

      <Block title="Text animation">
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Text animation">
          {TEXT_ANIMATIONS.map((kind: ChoiceTextAnimation) => (
            <MotionCard
              key={kind}
              label={TEXT_ANIMATION_LABELS[kind]}
              testId={`text-animation-${kind}`}
              design={card({ textAnimation: kind })}
              selected={design.textAnimation === kind}
              onPreview={preview({ textAnimation: kind })}
              onPick={() => {
                setPreview(null);
                if (design.textAnimation === kind) replay();
                else update({ textAnimation: kind });
              }}
            />
          ))}
        </div>
        <p className="text-[10px] text-fg-subtle">Hover a card to play it here and on the stage. Off when the system asks for reduced motion.</p>
      </Block>

      <Block title="Timing">
        <Field label="Speed">
          <Segmented<ChoiceAnimationSpeed>
            label="Animation speed"
            options={SPEEDS}
            value={design.animationSpeed}
            onChange={(animationSpeed) => update({ animationSpeed })}
            render={(v) => (v === 'slow' ? 'Slow' : v === 'normal' ? 'Normal' : 'Fast')}
            testIdPrefix="design-speed"
          />
        </Field>
        <Slider
          label="Stagger between choices"
          value={Math.round(design.stagger * 1000)}
          min={0}
          max={400}
          step={10}
          display={`${Math.round(design.stagger * 1000)} ms`}
          onChange={(v) => update({ stagger: v / 1000 })}
        />
      </Block>
    </div>
  );
}
