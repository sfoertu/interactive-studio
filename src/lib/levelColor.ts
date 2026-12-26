/**
 * One colour per story level, shared by the level pills, the branch header, the monitor badge, the breadcrumb and
 * Story Tree, so the level being edited reads the same everywhere. L0 is warm amber / gold (dark text for contrast);
 * L1 royal blue, L2 emerald, L3 violet, L4 rose, then the four cycle again for deeper levels. Solid surfaces carry
 * crisp text; `soft` is the quiet outline form for levels that are not open. Literal class strings (Tailwind scans them).
 */
export interface LevelTone {
  /** Solid fill + text, for the open level. */
  solid: string;
  /** Tinted outline + text, for a level that is not open. */
  soft: string;
  /** Text colour alone (breadcrumb, headers). */
  text: string;
  /** Border colour alone (Story Tree cards). */
  border: string;
  /** Background alone (the open level's marker under its pill). */
  bar: string;
  /** Story Flow card: soft translucent tint, hairline border and a left accent in the level colour. */
  card: string;
  /** The selected clip's card: a little stronger tint and a ring. */
  cardActive: string;
  /** Crisp ring round a card's thumbnail. */
  thumbRing: string;
  /** Light wash laid over a thumbnail on hover. */
  wash: string;
}

const L0: LevelTone = {
  solid: 'border-amber-400 bg-amber-400 text-[#1c1407]',
  soft: 'border-amber-400/50 bg-amber-400/10 text-amber-300',
  text: 'text-amber-300',
  border: 'border-amber-400/70',
  bar: 'bg-amber-400',
  card: 'border-amber-500/25 border-l-amber-400/70 bg-amber-500/[0.08] hover:bg-amber-500/[0.12]',
  cardActive: 'border-amber-400/60 border-l-amber-400 bg-amber-500/[0.14] ring-1 ring-amber-400/50',
  thumbRing: 'ring-amber-400/40',
  wash: 'bg-amber-400/15',
};

const CYCLE: LevelTone[] = [
  { solid: 'border-blue-600 bg-blue-600 text-white', soft: 'border-blue-500/45 bg-blue-500/10 text-blue-300', text: 'text-blue-300', border: 'border-blue-500/70', bar: 'bg-blue-500',
    card: 'border-blue-500/25 border-l-blue-400/70 bg-blue-500/[0.08] hover:bg-blue-500/[0.12]',
    cardActive: 'border-blue-400/60 border-l-blue-400 bg-blue-500/[0.14] ring-1 ring-blue-400/50',
    thumbRing: 'ring-blue-400/40',
    wash: 'bg-blue-400/15' },
  { solid: 'border-emerald-600 bg-emerald-600 text-white', soft: 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300', text: 'text-emerald-300', border: 'border-emerald-500/70', bar: 'bg-emerald-500',
    card: 'border-emerald-500/25 border-l-emerald-400/70 bg-emerald-500/[0.08] hover:bg-emerald-500/[0.12]',
    cardActive: 'border-emerald-400/60 border-l-emerald-400 bg-emerald-500/[0.14] ring-1 ring-emerald-400/50',
    thumbRing: 'ring-emerald-400/40',
    wash: 'bg-emerald-400/15' },
  { solid: 'border-violet-600 bg-violet-600 text-white', soft: 'border-violet-500/45 bg-violet-500/10 text-violet-300', text: 'text-violet-300', border: 'border-violet-500/70', bar: 'bg-violet-500',
    card: 'border-violet-500/25 border-l-violet-400/70 bg-violet-500/[0.08] hover:bg-violet-500/[0.12]',
    cardActive: 'border-violet-400/60 border-l-violet-400 bg-violet-500/[0.14] ring-1 ring-violet-400/50',
    thumbRing: 'ring-violet-400/40',
    wash: 'bg-violet-400/15' },
  { solid: 'border-rose-600 bg-rose-600 text-white', soft: 'border-rose-500/45 bg-rose-500/10 text-rose-300', text: 'text-rose-300', border: 'border-rose-500/70', bar: 'bg-rose-500',
    card: 'border-rose-500/25 border-l-rose-400/70 bg-rose-500/[0.08] hover:bg-rose-500/[0.12]',
    cardActive: 'border-rose-400/60 border-l-rose-400 bg-rose-500/[0.14] ring-1 ring-rose-400/50',
    thumbRing: 'ring-rose-400/40',
    wash: 'bg-rose-400/15' },
];

/** Neutral tone for a clip the start does not reach. */
export const UNLINKED_TONE: LevelTone = {
  solid: 'border-zinc-600 bg-zinc-700 text-white',
  soft: 'border-white/15 bg-white/[0.04] text-fg-muted',
  text: 'text-fg-muted',
  border: 'border-line',
  bar: 'bg-zinc-500',
  card: 'border-white/10 border-l-white/25 bg-white/[0.03] hover:bg-white/[0.05]',
  cardActive: 'border-white/30 border-l-white/60 bg-white/[0.07] ring-1 ring-white/30',
  thumbRing: 'ring-white/15',
  wash: 'bg-white/10',
};

export function levelTone(level: number | null): LevelTone {
  if (level === null || level < 0) return UNLINKED_TONE;
  return level === 0 ? L0 : CYCLE[(level - 1) % CYCLE.length];
}
