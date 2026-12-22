import { Clapperboard, Globe } from 'lucide-react';
import { useProject } from '../../store/project';
import { Block } from './Block';
import { useStudio } from './context';

/** Scene: whether this scene follows the project default design or has its own, and moving designs between them. */
export function ScenePanel() {
  const { clip, custom } = useStudio();
  const setSceneDesign = useProject((s) => s.setSceneDesign);
  const makeDefault = useProject((s) => s.makeSceneDesignDefault);
  const scenes = useProject((s) => s.clips).filter((c) => c.choices.length > 0);
  const own = scenes.filter((c) => c.choiceDesign).length;
  const option = (active: boolean) =>
    `flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${active ? 'border-accent bg-accent/[0.08]' : 'border-line hover:border-line-strong'}`;
  return (
    <div data-testid="studio-scene">
      <Block title="Applies to">
        <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Design scope">
          <button type="button" role="radio" aria-checked={!custom} data-testid="design-scope-project" onClick={() => setSceneDesign(clip.id, false)} className={option(!custom)}>
            <Globe className="mt-0.5 size-4 shrink-0 text-fg-muted" />
            <span className="flex flex-col">
              <span className="text-[12px] font-medium text-fg">Project default</span>
              <span className="text-[11px] text-fg-muted">Changes apply to every scene that follows the project default.</span>
            </span>
          </button>
          <button type="button" role="radio" aria-checked={custom} data-testid="design-scope-scene" onClick={() => setSceneDesign(clip.id, true)} className={option(custom)}>
            <Clapperboard className="mt-0.5 size-4 shrink-0 text-fg-muted" />
            <span className="flex flex-col">
              <span className="text-[12px] font-medium text-fg">This scene only</span>
              <span className="text-[11px] text-fg-muted">“{clip.name}” gets its own copy; other scenes are not touched.</span>
            </span>
          </button>
        </div>
      </Block>

      {custom && (
        <Block title="This scene’s design">
          <button
            type="button"
            data-testid="design-make-default"
            onClick={() => makeDefault(clip.id)}
            className="h-8 rounded-md border border-line-strong px-3 text-[12px] font-medium text-fg hover:border-accent/60"
          >
            Make this the project default
          </button>
          <button
            type="button"
            data-testid="design-reset-scene"
            onClick={() => setSceneDesign(clip.id, false)}
            className="h-8 rounded-md border border-line-strong px-3 text-[12px] font-medium text-fg-muted hover:text-fg"
          >
            Reset to project default
          </button>
          <p className="text-[10px] text-fg-subtle">Reset drops this scene’s own design; it follows the project default again.</p>
        </Block>
      )}

      <Block title="Project">
        <p className="text-[11px] text-fg-muted">
          <span className="tabular-nums text-fg">{scenes.length}</span> scene{scenes.length === 1 ? '' : 's'} with choices ·{' '}
          <span className="tabular-nums text-fg">{own}</span> with their own design.
        </p>
      </Block>
    </div>
  );
}
