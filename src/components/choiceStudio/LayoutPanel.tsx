import { AlignCenterVertical, AlignEndVertical, AlignStartVertical, RotateCcw } from 'lucide-react';
import type { ChoiceLayout, ChoicePosition } from '../../lib/choiceDesign';
import { Segmented, Slider } from '../inspector/controls';
import { Toggle } from '../ui';
import { Block, Row } from './Block';
import { useStudio } from './context';
import { EDGE, measure, movedOffset, round3 } from './geometry';
import { Field, useFocusGesture } from './shared';

/** A percentage field for X / Y (one undo step from focus to blur). */
function PercentInput({ label, value, onChange, testId }: { label: string; value: number; onChange: (v: number) => void; testId: string }) {
  const gesture = useFocusGesture();
  return (
    <label className="flex h-8 flex-1 items-center gap-1.5 rounded-md border border-line-strong bg-panel px-2 focus-within:border-accent">
      <span className="text-[11px] font-medium text-fg-subtle">{label}</span>
      <input
        type="number"
        aria-label={`${label} offset (% of the frame)`}
        data-testid={testId}
        step={1}
        min={-45}
        max={45}
        value={Math.round(value * 1000) / 10}
        {...gesture}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(Math.max(-45, Math.min(45, v)) / 100);
        }}
        className="w-full min-w-0 bg-transparent text-right text-[12px] tabular-nums text-fg outline-none"
      />
      <span className="text-[11px] text-fg-subtle">%</span>
    </label>
  );
}

/** Layout: where the choices sit (anchor + free offset), their size, arrangement and spacing, and the scrim. */
export function LayoutPanel() {
  const { design, update } = useStudio();
  // Snap the group to the left / right title-safe margin or back to the centre line, measured on the stage.
  const alignTo = (side: 'left' | 'center' | 'right') => {
    if (side === 'center') return update({ offsetX: 0 });
    const m = measure();
    if (!m) return;
    const gap = m.frame.width * EDGE;
    const dx = side === 'left' ? m.frame.left + gap - m.group.left : m.frame.right - gap - m.group.right;
    const { offsetX } = movedOffset(m, { x: design.offsetX, y: design.offsetY }, dx, 0);
    update({ offsetX: round3(offsetX) });
  };
  const moved = design.offsetX !== 0 || design.offsetY !== 0 || design.scale !== 1 || design.spacing !== 1;
  return (
    <div data-testid="studio-layout">
      <Block
        title="Placement"
        aside={
          moved && (
            <button
              type="button"
              data-testid="layout-reset"
              onClick={() => update({ offsetX: 0, offsetY: 0, scale: 1, spacing: 1 })}
              className="flex items-center gap-1 text-[11px] font-medium text-fg-muted hover:text-fg"
            >
              <RotateCcw className="size-3" />
              Reset
            </button>
          )
        }
      >
        <Field label="Anchor">
          <Segmented<ChoicePosition> label="Position" options={['bottom', 'center']} value={design.position} onChange={(position) => update({ position })} render={(v) => (v === 'bottom' ? 'Bottom center' : 'Center')} testIdPrefix="design-position" />
        </Field>
        <Field label="Offset from the anchor">
          <div className="flex gap-2">
            <PercentInput label="X" value={design.offsetX} onChange={(offsetX) => update({ offsetX })} testId="layout-x" />
            <PercentInput label="Y" value={design.offsetY} onChange={(offsetY) => update({ offsetY })} testId="layout-y" />
          </div>
        </Field>
        <Field label="Align">
          <div className="flex gap-1" role="group" aria-label="Align the choices">
            {(
              [
                ['left', AlignStartVertical, 'Align left'],
                ['center', AlignCenterVertical, 'Center horizontally'],
                ['right', AlignEndVertical, 'Align right'],
              ] as const
            ).map(([side, Icon, label]) => (
              <button
                key={side}
                type="button"
                aria-label={label}
                title={label}
                data-testid={`layout-align-${side}`}
                onClick={() => alignTo(side)}
                className="flex h-8 flex-1 items-center justify-center rounded-md border border-line-strong text-fg-muted hover:border-accent/60 hover:text-fg"
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
        </Field>
        <p className="text-[10px] text-fg-subtle">Drag the choices on the stage to move them; they always stay inside the frame.</p>
      </Block>

      <Block title="Size and spacing">
        <Slider label="Button size" value={Math.round(design.scale * 100)} min={60} max={160} step={1} display={`${Math.round(design.scale * 100)}%`} onChange={(v) => update({ scale: v / 100 })} />
        <Slider label="Spacing" value={Math.round(design.spacing * 100)} min={50} max={250} step={5} display={`${Math.round(design.spacing * 100)}%`} onChange={(v) => update({ spacing: v / 100 })} />
        <p className="text-[10px] text-fg-subtle">Or drag a corner handle on the stage. Width and height follow the text, the size and the arrangement.</p>
      </Block>

      <Block title="Arrangement">
        <Segmented<ChoiceLayout> label="Arrange" options={['row', 'column']} value={design.layout} onChange={(layout) => update({ layout })} render={(v) => (v === 'row' ? 'Side by side' : 'Stacked')} testIdPrefix="design-layout" />
        <p className="text-[10px] text-fg-subtle">Side by side switches to stacked automatically when the frame is narrow or 9:16.</p>
        <Row label="Bottom scrim" note="Soft darkening from the bottom edge for readability.">
          <Toggle label="Bottom scrim" checked={design.bottomScrim} onChange={(bottomScrim) => update({ bottomScrim })} />
        </Row>
      </Block>
    </div>
  );
}
