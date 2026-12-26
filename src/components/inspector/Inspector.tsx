import {
  ArrowDown,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Clapperboard,
  Crop,
  Flag,
  Gauge,
  Info,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Split,
  Volume2,
  WandSparkles,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { effectsFilter, useTimelineLayout, WIPE_DIRECTIONS, type TimelineItem } from '../../lib/sequence';
import { formatTime } from '../../lib/time';
import { useMedia, type InspectorSection } from '../../store/media';
import { seekToTrimEdge } from '../../store/player';
import {
  NEUTRAL_EFFECTS,
  selectActiveClip,
  SPEEDS,
  TRANSITION_LABELS,
  transitionLabel,
  useProject,
  type Clip,
  type TransitionKind,
  clipTag,
  type WipeDirection,
} from '../../store/project';
import { OfflineBadge, PanelHeader, StartBadge, Toggle } from '../ui';
import { linkedClips } from '../../lib/sceneOrder';
import { LinkBadge } from '../editor/LinkBadge';
import { useStory } from '../../store/branch';
import { FxPanel } from './FxPanel';
import { effectLabel } from '../../lib/fx';
import { useTexturePack } from '../../lib/texturePack';
import { isGlTransition } from '../../lib/transitionsGl';
import { ReadOnlyField, Section, Segmented, Slider } from './controls';
import { OverlayInspector } from './OverlayInspector';
import { AudioInspector } from './AudioInspector';
import { ColorPanel, ColorRecordToggle, colorSummary } from './ColorPanel';
import { TimeInput } from './TimeInput';

const KINDS: TransitionKind[] = ['crossfade', 'dip', 'slide', 'wipe', 'zoom', 'whipPan', 'lightStreaks'];

/** Whip Pan: the direction the pictures move (the incoming one arrives from the opposite side). */
const WHIP_DIRECTIONS: [WipeDirection, typeof ArrowRight, string][] = [
  ['left', ArrowLeft, 'Pictures move left'],
  ['right', ArrowRight, 'Pictures move right'],
  ['up', ArrowUp, 'Pictures move up'],
  ['down', ArrowDown, 'Pictures move down'],
];

const DIRECTION_ICONS: [WipeDirection, typeof ArrowRight][] = [
  ['upLeft', ArrowUpLeft],
  ['up', ArrowUp],
  ['upRight', ArrowUpRight],
  ['left', ArrowLeft],
  ['right', ArrowRight],
  ['downLeft', ArrowDownLeft],
  ['down', ArrowDown],
  ['downRight', ArrowDownRight],
];

/** The incoming transition of a timeline copy: type, and its range in project time. Follows live drags. */
function TransitionPanel({ item }: { item: TimelineItem }) {
  const layout = useTimelineLayout();
  const prev = layout.items[item.index - 1];
  const setKind = useProject((s) => s.setTransitionKind);
  const setSettings = useProject((s) => s.setTransitionSettings);
  const end = item.start + item.overlapIn;
  const ts = item.transitionSettings;
  return (
    <>
      <p className="mb-3 truncate text-[11px] text-fg-muted" title={`${prev?.clip.name ?? ''} → ${item.clip.name}`}>
        {prev?.clip.name} → {item.clip.name}
      </p>
      <div role="radiogroup" aria-label="Transition type" className="grid grid-cols-3 gap-1 rounded-lg border border-line bg-raised/60 p-0.5">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={k === item.transitionKind}
            data-testid={`transition-kind-${k}`}
            onClick={() => setKind(item.id, k)}
            className={`h-8 truncate rounded-md px-1.5 text-[12px] font-medium transition-colors ${
              k === item.transitionKind ? 'bg-accent text-white' : 'text-fg-muted hover:bg-white/[0.06] hover:text-fg'
            }`}
            title={TRANSITION_LABELS[k]}
          >
            {k === 'wipe' ? 'Wipe' : k === 'lightStreaks' ? 'Streaks' : TRANSITION_LABELS[k]}
          </button>
        ))}
      </div>
      {item.transitionKind === 'wipe' && (
        <div className="mt-4 flex flex-col gap-4" data-testid="wipe-settings">
          <div>
            <p className="mb-2 text-[12px] text-fg-muted">
              Direction <span className="text-fg">· {WIPE_DIRECTIONS[ts.direction].label}</span>
            </p>
            <div role="radiogroup" aria-label="Wipe direction" className="grid w-[124px] grid-cols-3 gap-1">
              {DIRECTION_ICONS.map(([d, Icon], i) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={ts.direction === d}
                  aria-label={WIPE_DIRECTIONS[d].label}
                  title={WIPE_DIRECTIONS[d].label}
                  data-testid={`wipe-dir-${d}`}
                  onClick={() => setSettings(item.id, { direction: d })}
                  className={`grid h-9 place-items-center rounded-md border transition-colors ${i === 4 ? 'col-start-3' : ''} ${
                    ts.direction === d ? 'border-accent bg-accent text-white' : 'border-line bg-raised/60 text-fg-muted hover:text-fg'
                  }`}
                >
                  <Icon className="size-4" />
                </button>
              ))}
            </div>
          </div>
          <Slider
            label="Edge softness"
            value={Math.round(ts.softness * 100)}
            min={0}
            max={100}
            step={5}
            display={`${Math.round(ts.softness * 100)}%${Math.abs(ts.softness - 0.5) < 1e-3 ? ' · default' : ''}`}
            onChange={(v) => setSettings(item.id, { softness: v / 100 })}
          />
        </div>
      )}
      {item.transitionKind === 'zoom' && (
        <div className="mt-4" data-testid="zoom-settings">
          <Slider
            label="Zoom part"
            value={Math.round(ts.quickness * 100)}
            min={20}
            max={100}
            step={5}
            display={`${Math.round(ts.quickness * 100)}%${Math.abs(ts.quickness - 0.8) < 1e-3 ? ' · default' : ''}`}
            onChange={(v) => setSettings(item.id, { quickness: v / 100 })}
          />
          <p className="mt-2 text-[11px] text-fg-subtle">Share of the transition spent zooming into the outgoing clip before it fades.</p>
        </div>
      )}
      {item.transitionKind === 'whipPan' && (
        <div className="mt-4 flex flex-col gap-4" data-testid="whip-settings">
          <div>
            <p className="mb-2 text-[12px] text-fg-muted">
              Direction{' '}
              <span className="text-fg">· {WHIP_DIRECTIONS.find(([d]) => d === ts.direction)?.[2] ?? 'Diagonal'}</span>
            </p>
            <div role="radiogroup" aria-label="Whip direction" className="grid w-[164px] grid-cols-4 gap-1">
              {WHIP_DIRECTIONS.map(([d, Icon, label]) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={ts.direction === d}
                  aria-label={label}
                  title={label}
                  data-testid={`whip-dir-${d}`}
                  onClick={() => setSettings(item.id, { direction: d })}
                  className={`grid h-9 place-items-center rounded-md border transition-colors ${
                    ts.direction === d ? 'border-accent bg-accent text-white' : 'border-line bg-raised/60 text-fg-muted hover:text-fg'
                  }`}
                >
                  <Icon className="size-4" />
                </button>
              ))}
            </div>
          </div>
          <Slider
            label="Motion blur"
            value={Math.round(ts.softness * 100)}
            min={0}
            max={100}
            step={5}
            display={`${Math.round(ts.softness * 100)}%${Math.abs(ts.softness - 0.5) < 1e-3 ? ' · default' : ''}`}
            onChange={(v) => setSettings(item.id, { softness: v / 100 })}
          />
        </div>
      )}
      {item.transitionKind === 'lightStreaks' && (
        <div className="mt-4 flex flex-col gap-4" data-testid="streaks-settings">
          <div>
            <p className="mb-2 text-[12px] text-fg-muted">Streaks</p>
            <Segmented
              label="Streak orientation"
              options={['horizontal', 'vertical'] as const}
              value={ts.direction === 'up' || ts.direction === 'down' ? 'vertical' : 'horizontal'}
              onChange={(v) => setSettings(item.id, { direction: v === 'vertical' ? 'up' : 'right' })}
              render={(v) => (v === 'vertical' ? 'Vertical' : 'Horizontal')}
              testIdPrefix="streaks"
            />
          </div>
          <Slider
            label="Intensity"
            value={Math.round(ts.softness * 100)}
            min={0}
            max={100}
            step={5}
            display={`${Math.round(ts.softness * 100)}%${Math.abs(ts.softness - 0.5) < 1e-3 ? ' · default' : ''}`}
            onChange={(v) => setSettings(item.id, { softness: v / 100 })}
          />
        </div>
      )}
      {isGlTransition(item.transitionKind) && (
        <p className="mt-2 text-[11px] text-fg-subtle" data-testid="gl-transition-note">
          Drawn with WebGL. Where WebGL is unavailable it plays as a {item.transitionKind === 'whipPan' ? 'blurred slide' : 'crossfade with a flash'}.
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <ReadOnlyField label="Start" value={formatTime(item.start)} testId="crossfade-start" />
        <ReadOnlyField label="End" value={formatTime(end)} testId="crossfade-end" />
        <ReadOnlyField label="Duration" value={`${item.overlapIn.toFixed(1)} s`} testId="crossfade-duration" />
      </div>
      <p className="mt-2 text-[11px] text-fg-subtle">Project time. Drag the clip or the transition on the timeline to change its length.</p>
    </>
  );
}

const pctLabel = (v: number) => `${Math.round(v * 100)}%`;

function ClipInspector({ clip }: { clip: Clip }) {
  // Choices lead one level down from the selected clip (levels: link distance from the start scene, L0).
  const { activeLevel } = useStory();
  const startClipId = useProject((s) => s.startClipId);
  const setStartClip = useProject((s) => s.setStartClip);
  const updateClip = useProject((s) => s.updateClip);
  const setTrim = useProject((s) => s.setTrim);
  const setItemSettings = useProject((s) => s.setItemSettings);
  const selectedItemId = useProject((s) => s.selectedItemId);
  const layout = useTimelineLayout();
  // Everything below the header belongs to the selected timeline copy of this clip.
  const item = layout.items.find((i) => i.id === selectedItemId && i.clip.id === clip.id) ?? null;
  const placements = layout.items.filter((i) => i.clip.id === clip.id);
  const copyNumber = item ? placements.findIndex((i) => i.id === item.id) + 1 : 0;
  const next = item ? layout.items[item.index + 1] : undefined;
  const offline = useMedia((s) => !s.urls[clip.id]);
  const transitionSelected = useMedia((s) => item !== null && item.overlapIn > 0 && s.selectedTransitionId === item.id);
  const focus = useMedia((s) => s.inspectorFocus);
  const selectedFxId = useMedia((s) => s.selectedFxId);
  useTexturePack(); // texture effects are named once the pack manifest has loaded
  const fxSelected = item && item.fx.some((e) => e.id === selectedFxId) ? selectedFxId : null;
  const isStart = startClipId === clip.id;
  const trimmed = item ? item.inPoint > 0 || item.outPoint < clip.duration : false;

  const [open, setOpen] = useState<Record<'speed' | 'audio' | 'color', boolean>>({ speed: false, audio: false, color: false });
  const [highlight, setHighlight] = useState<InspectorSection | null>(null);
  const refs = {
    trim: useRef<HTMLElement>(null),
    speed: useRef<HTMLElement>(null),
    audio: useRef<HTMLElement>(null),
    color: useRef<HTMLElement>(null),
    transition: useRef<HTMLElement>(null),
    fx: useRef<HTMLElement>(null),
  };

  // Menu actions (Trim, Color, Speed…) open and highlight the matching section.
  useEffect(() => {
    if (!focus) return;
    const { section } = focus;
    if (section === 'speed' || section === 'audio' || section === 'color') setOpen((o) => ({ ...o, [section]: true }));
    setHighlight(section);
    requestAnimationFrame(() => refs[section].current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    const id = window.setTimeout(() => setHighlight(null), 1600);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  const commitTrim = (edge: 'in' | 'out', seconds: number) => {
    if (!item) return;
    setTrim(item.id, edge === 'in' ? { inPoint: seconds } : { outPoint: seconds });
    seekToTrimEdge(item.id, edge);
  };
  const toggle = (k: keyof typeof open) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const needCopy = (
    <p className="rounded-lg border border-dashed border-line-strong px-3 py-2.5 text-[12px] text-fg-muted">
      {placements.length ? 'Select one of this clip’s copies on the timeline.' : 'Drag this clip onto the timeline first.'}
    </p>
  );
  const fx = item?.effects ?? NEUTRAL_EFFECTS;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {transitionSelected && item && (
        <section data-testid="crossfade-inspector" className="border-b border-line bg-accent/[0.06] px-4 py-4">
          <div className="mb-1 flex items-center gap-2">
            <Clapperboard className="size-4 text-accent" strokeWidth={1.75} />
            <h3 className="text-[13px] font-semibold text-fg">{transitionLabel(item.transitionKind)}</h3>
          </div>
          <TransitionPanel item={item} />
        </section>
      )}

      {fxSelected && item && <FxPanel key={fxSelected} item={item} fxId={fxSelected} />}

      <Section>
        <div className="flex gap-3">
          <div className="aspect-video w-[104px] shrink-0 overflow-hidden rounded-md bg-black ring-1 ring-line">
            <img src={clip.thumbnail || undefined} alt="" className="size-full object-cover" style={{ filter: effectsFilter(fx) }} />
          </div>
          <div className="min-w-0 flex-1">
            <input
              value={clip.name}
              aria-label="Clip name"
              title={clip.name}
              maxLength={80}
              onChange={(e) => updateClip(clip.id, { name: e.target.value })}
              onBlur={(e) => {
                if (!e.target.value.trim()) updateClip(clip.id, { name: clip.fileName.replace(/\.[^.]+$/, '') });
              }}
              className="-ml-1 w-full min-w-0 text-ellipsis rounded-md border border-transparent bg-transparent px-1 py-0.5 text-[14px] font-semibold text-fg outline-none hover:border-line focus:border-accent"
            />
            <p className="mt-0.5 text-[12px] text-fg-muted">
              Video clip · <span className="tabular-nums">{formatTime(clip.duration)}</span>
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {isStart && <StartBadge />}
              {offline && <OfflineBadge />}
            </div>
          </div>
        </div>
        {item && placements.length > 1 && (
          <p data-testid="copy-label" className="mt-3 text-[11px] text-fg-muted">
            Timeline copy {copyNumber} of {placements.length} — trim, speed, audio, effects and color apply to this copy only.
          </p>
        )}
      </Section>

      <Section>
        <div className="flex items-center gap-3">
          <Flag className="size-4 shrink-0 text-fg-muted" strokeWidth={1.75} />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-fg">Set as Start Point (L0)</p>
            <p className="text-[11px] text-fg-muted">Optional — otherwise Preview starts at the first timeline clip.</p>
          </div>
          <Toggle label="Set as Start Point (L0)" checked={isStart} onChange={(on) => setStartClip(on ? clip.id : null)} />
        </div>
      </Section>

      <Section
        icon={Crop}
        title="In / Out"
        sectionRef={refs.trim}
        highlight={highlight === 'trim'}
        testId="trim-section"
        aside={
          item &&
          trimmed && (
            <button
              type="button"
              onClick={() => {
                setTrim(item.id, { inPoint: 0, outPoint: clip.duration });
                seekToTrimEdge(item.id, 'in');
              }}
              className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-fg-muted hover:bg-white/[0.06] hover:text-fg"
            >
              <RotateCcw className="size-3" />
              Reset
            </button>
          )
        }
      >
        {item ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-fg-muted">In</span>
                <TimeInput label="In point" value={item.inPoint} onCommit={(t) => commitTrim('in', t)} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-fg-muted">Out</span>
                <TimeInput label="Out point" value={item.outPoint} onCommit={(t) => commitTrim('out', t)} />
              </label>
            </div>
            <p className="mt-2.5 text-[11px] text-fg-muted">
              Plays <span className="tabular-nums text-fg">{formatTime(item.outPoint - item.inPoint)}</span> of{' '}
              <span className="tabular-nums">{formatTime(clip.duration)}</span>
              {item.speed !== 1 && (
                <>
                  {' '}· <span className="tabular-nums text-fg">{formatTime(item.length)}</span> on the timeline at {item.speed}×
                </>
              )}
            </p>
          </>
        ) : (
          needCopy
        )}
      </Section>

      <Section
        icon={Gauge}
        title="Speed"
        collapsible
        open={open.speed}
        onToggle={() => toggle('speed')}
        summary={item ? `${item.speed}×` : '—'}
        sectionRef={refs.speed}
        highlight={highlight === 'speed'}
        testId="speed-section"
      >
        {item ? (
          <>
            <Segmented
              label="Speed"
              options={SPEEDS}
              value={item.speed as (typeof SPEEDS)[number]}
              onChange={(sp) => setItemSettings(item.id, { speed: sp })}
              render={(sp) => `${sp}×`}
              testIdPrefix="speed"
            />
            <p className="mt-2 text-[11px] text-fg-muted">
              Takes <span className="tabular-nums text-fg">{formatTime(item.length)}</span> on the timeline; later clips move with it.
            </p>
          </>
        ) : (
          needCopy
        )}
      </Section>

      <Section
        icon={Volume2}
        title="Audio"
        collapsible
        open={open.audio}
        onToggle={() => toggle('audio')}
        summary={item ? (item.muted ? 'Muted' : pctLabel(item.volume)) : '—'}
        sectionRef={refs.audio}
        highlight={highlight === 'audio'}
        testId="audio-section"
      >
        {item ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-fg-muted">Mute</span>
              <Toggle label="Mute" checked={item.muted} onChange={(muted) => setItemSettings(item.id, { muted })} />
            </div>
            {item.muted && <DetachedAudioRow itemId={item.id} />}
            <Slider
              label="Volume"
              value={Math.round(item.volume * 100)}
              min={0}
              max={200}
              step={1}
              display={pctLabel(item.volume)}
              disabled={item.muted}
              onChange={(v) => setItemSettings(item.id, { volume: v / 100 })}
            />
            <Slider
              label="Fade In"
              value={item.fadeIn}
              min={0}
              max={Math.max(0, Math.floor((item.length - item.fadeOut) * 10) / 10)}
              step={0.1}
              display={`${item.fadeIn.toFixed(1)} s`}
              onChange={(v) => setItemSettings(item.id, { fadeIn: v })}
            />
            <Slider
              label="Fade Out"
              value={item.fadeOut}
              min={0}
              max={Math.max(0, Math.floor((item.length - item.fadeIn) * 10) / 10)}
              step={0.1}
              display={`${item.fadeOut.toFixed(1)} s`}
              onChange={(v) => setItemSettings(item.id, { fadeOut: v })}
            />
            {(item.overlapIn > 0 || (next?.overlapIn ?? 0) > 0) && (
              <p className="text-[11px] text-fg-subtle">
                Transitions mix the audio too: fades and transition mixes multiply.
              </p>
            )}
          </div>
        ) : (
          needCopy
        )}
      </Section>

      <Section
        icon={WandSparkles}
        title="Effects"
        sectionRef={refs.fx}
        testId="fx-section"
        aside={
          <button
            type="button"
            onClick={() => useMedia.getState().setLeftPanel('effects')}
            className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-fg-muted hover:bg-white/[0.06] hover:text-fg"
          >
            <Plus className="size-3" />
            Library
          </button>
        }
      >
        {item ? (
          item.fx.length ? (
            <div className="flex flex-wrap gap-1.5">
              {item.fx.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  aria-pressed={e.id === fxSelected}
                  onClick={() => useMedia.getState().selectFx(e.id)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                    e.id === fxSelected ? 'border-accent bg-accent/15 text-fg' : 'border-amber-300/25 bg-amber-300/10 text-amber-100 hover:border-amber-300/50'
                  }`}
                >
                  {effectLabel(e)} · {formatTime(e.start)}–{formatTime(e.start + e.duration)}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[12px] text-fg-muted">No effects on this copy. Open the library to add Slow Push, Ken Burns and more.</p>
          )
        ) : (
          needCopy
        )}
      </Section>

      <Section
        icon={Palette}
        title="Color"
        collapsible
        open={open.color}
        onToggle={() => toggle('color')}
        summary={item ? colorSummary(item) : '—'}
        action={item && open.color ? <ColorRecordToggle /> : undefined}
        sectionRef={refs.color}
        highlight={highlight === 'color'}
        testId="color-section"
      >
        {item ? <ColorPanel key={item.id} item={item} /> : needCopy}
      </Section>

      <Section icon={Split} title={`Interactive Choices${activeLevel !== null ? ` (L${activeLevel + 1})` : ''}`}>
        <ChoicesSummary clip={clip} />
      </Section>

      <Section icon={Clapperboard} title="Transition" sectionRef={refs.transition} highlight={highlight === 'transition'} testId="transition-section">
        {!item ? (
          <p className="text-[12px] text-fg-muted">Select a copy on the timeline to see its transition.</p>
        ) : item.overlapIn > 0 && !transitionSelected ? (
          <TransitionPanel item={item} />
        ) : item.overlapIn > 0 ? (
          <p className="text-[12px] text-fg-muted">Shown at the top while the transition is selected.</p>
        ) : (
          <>
            <div data-testid="transition-cut" className="flex h-9 items-center rounded-lg border border-line bg-raised/60 px-2.5 text-[13px] text-fg">
              Cut
            </div>
            <p className="mt-2 text-[11px] text-fg-muted">
              {item.index === 0
                ? 'First clip on the timeline — nothing to transition from.'
                : 'Drag this clip onto the end of the previous one on the timeline for a transition; drag it back to cut.'}
            </p>
          </>
        )}
      </Section>
    </div>
  );
}

/** Links are set with the Link to control under the monitor; the Inspector says where this clip leads. */
function ChoicesSummary({ clip }: { clip: Clip }) {
  const clips = useProject((s) => s.clips);
  const n = clip.choices.length;
  // Same choice numbers (1, 2, 3…) as the branch cards and the Link to menu, with each target's fixed #ID.
  const links = useMemo(() => linkedClips(clip, clips), [clip, clips]);
  const { activeLevel } = useStory();
  return (
    <div>
      {links.length === 0 ? (
        <p data-testid="choices-summary" className="text-[12px] text-fg-muted">
          Not linked
        </p>
      ) : (
        <ol data-testid="choices-summary" aria-label="Leads to" className="flex flex-col gap-1.5">
          {links.map((l) => (
            <li key={l.choice.id} data-number={l.number} data-target={l.target.id} className="flex min-w-0 items-center gap-2 text-[12px] text-fg">
              <LinkBadge number={l.number} size="sm" />
              <span className="min-w-0 truncate" title={l.target.name}>
                {l.target.name}
              </span>
              <span data-testid="choices-summary-id" className="shrink-0 tabular-nums text-fg-muted">
                ({clipTag(l.target, clips)})
              </span>
            </li>
          ))}
        </ol>
      )}
      <p data-testid="level-flow" className="mt-2 text-[11px] tabular-nums text-fg-muted">
        {activeLevel === null
          ? 'Level flow: not reached from the Start Point'
          : `Level flow: ${activeLevel === 0 ? 'Start Point (L0)' : `Level ${activeLevel}`} → Level ${activeLevel + 1} (${links.length} ${links.length === 1 ? 'choice' : 'choices'} defined)`}
      </p>
      {n > 0 && (
        // The full Choice Design Studio (presets, frames, stamps, animation) for this scene's buttons.
        <button
          type="button"
          data-testid="design-choices"
          onClick={() => useMedia.getState().setChoiceDesignClip(clip.id)}
          className="mt-2 text-[12px] font-medium text-blue-300 hover:text-blue-200"
        >
          Advanced button design
        </button>
      )}
    </div>
  );
}

export function Inspector() {
  const clip = useProject(selectActiveClip);
  const overlayId = useProject((s) => s.selectedOverlayId);
  const audioId = useMedia((s) => s.selectedAudioId);
  const audioExists = useProject((s) => Boolean(audioId && s.audioClips.some((a) => a.id === audioId)));
  return (
    <aside data-testid="inspector-panel" className="flex w-[272px] shrink-0 flex-col border-l border-line bg-panel">
      <PanelHeader icon={Info} title="Inspector" />
      {audioId && audioExists ? (
        <AudioInspector key={audioId} id={audioId} />
      ) : overlayId ? (
        <OverlayInspector key={overlayId} id={overlayId} />
      ) : clip ? (
        <ClipInspector key={clip.id} clip={clip} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
          <SlidersHorizontal className="size-9 text-fg-muted" strokeWidth={1.25} />
          <p className="text-[14px] font-semibold text-fg">Select a clip to edit</p>
          <p className="text-[12px] text-fg-subtle">Trim, speed, audio, effects, color, start scene and choices appear here.</p>
        </div>
      )}
    </aside>
  );
}

/**
 * Under Mute, while a copy is muted: its sound is never locked away. Restore audio unmutes it (and removes its detached
 * audio clips, if any — one undo step); Detach puts its sound on an audio lane again (1× copies).
 */
function DetachedAudioRow({ itemId }: { itemId: string }) {
  const copies = useProject((s) => s.audioClips.filter((a) => a.detachedFrom === itemId).length);
  const speed = useProject((s) => s.sequence.find((i) => i.id === itemId)?.speed ?? 1);
  const btn =
    'flex h-6 cursor-pointer items-center gap-1 rounded-md border border-line px-2 text-[11px] text-fg-muted transition-colors hover:border-line-strong hover:bg-white/[0.04] hover:text-fg disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <div className="flex items-center gap-1.5" data-testid="inspector-detached-audio">
      <span className="min-w-0 flex-1 truncate text-[11px] text-fg-subtle">{copies ? `Sound detached to ${copies === 1 ? 'an audio clip' : `${copies} audio clips`}` : 'Sound muted'}</span>
      <button type="button" className={btn} data-testid="inspector-restore-audio" onClick={() => useProject.getState().restoreItemAudio(itemId)} title={copies ? 'Unmute this copy and remove its detached audio clip' : 'Unmute this copy'}>
        Restore audio
      </button>
      <button
        type="button"
        className={btn}
        disabled={speed !== 1}
        title={speed !== 1 ? 'Set the copy to 1× to detach its sound' : copies ? 'Detach another copy of this sound' : 'Detach this copy’s sound to an audio lane'}
        onClick={() => {
          const id = useProject.getState().detachItemAudio(itemId);
          if (id) useMedia.getState().selectAudio(id);
        }}
      >
        Detach
      </button>
    </div>
  );
}
