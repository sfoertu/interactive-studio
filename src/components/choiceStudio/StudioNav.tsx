import { Clapperboard, GitBranch, LayoutGrid, LayoutTemplate, Palette, Sparkles, Type, type LucideIcon } from 'lucide-react';
import type { StudioTab } from './context';

export const STUDIO_TABS: { id: StudioTab; label: string; icon: LucideIcon; hint: string }[] = [
  { id: 'design', label: 'Design', icon: LayoutTemplate, hint: 'Style library, favorites and stamps' },
  { id: 'text', label: 'Text', icon: Type, hint: 'Titles, typography and text effects' },
  { id: 'style', label: 'Style', icon: Palette, hint: 'Surface, colors, border and accent' },
  { id: 'layout', label: 'Layout', icon: LayoutGrid, hint: 'Position, size, arrangement and spacing' },
  { id: 'animation', label: 'Animation', icon: Sparkles, hint: 'Entrance, text animation and timing' },
  { id: 'behavior', label: 'Behavior', icon: GitBranch, hint: 'Targets, transitions, timer and kicker' },
  { id: 'scene', label: 'Scene', icon: Clapperboard, hint: 'Project default or this scene only' },
];

/** The studio's left rail: one inspector category at a time (keys 1–7 switch too). */
export function StudioNav({ tab, onTab }: { tab: StudioTab; onTab: (t: StudioTab) => void }) {
  return (
    <nav className="flex w-[76px] shrink-0 flex-col gap-1 border-r border-line bg-canvas/40 p-1.5" aria-label="Choice design categories" role="tablist" aria-orientation="vertical">
      {STUDIO_TABS.map((t, i) => {
        const active = tab === t.id;
        const Icon = t.icon;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls="studio-inspector"
            data-testid={`studio-tab-${t.id}`}
            title={`${t.label} — ${t.hint} (${i + 1})`}
            onClick={() => onTab(t.id)}
            className={`relative flex h-[54px] flex-col items-center justify-center gap-1 rounded-lg text-[10px] font-medium transition-colors ${
              active ? 'bg-accent/15 text-fg' : 'text-fg-muted hover:bg-white/[0.05] hover:text-fg'
            }`}
          >
            {active && <span className="absolute inset-y-3 left-0 w-0.5 rounded-full bg-accent" aria-hidden />}
            <Icon className={`size-[18px] ${active ? 'text-accent' : ''}`} strokeWidth={1.75} />
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}
