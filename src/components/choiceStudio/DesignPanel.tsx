import { Check, Star } from 'lucide-react';
import { useState } from 'react';
import {
  applyPreset,
  CATEGORY_LABELS,
  PRESET_CATEGORIES,
  PRESET_CATEGORY,
  PRESET_LABELS,
  PRESETS,
  type ChoicePreset,
  type PresetCategory,
} from '../../lib/choiceDesign';
import { useStudio } from './context';
import { toggleFavorite, useLibrary } from './library';
import { StampPicker } from './StampPicker';
import { StyleThumb } from './thumbs';

type Shelf = 'all' | 'favorites' | 'recent' | PresetCategory | 'stamps';

const SHELF_LABEL = (s: Shelf) =>
  s === 'all' ? 'All' : s === 'favorites' ? 'Favorites' : s === 'recent' ? 'Recent' : s === 'stamps' ? 'Stamps' : CATEGORY_LABELS[s];

/**
 * Design: the style library. Large live thumbnails (the real buttons in each style), shelves for categories,
 * favourites and recently used styles, a hover preview on the stage, and the stamps.
 */
export function DesignPanel() {
  const { clip, clips, design, frame, thumbChoices, pickStyle, setPreview, choice } = useStudio();
  const [shelf, setShelf] = useState<Shelf>('all');
  const { favorites, recent } = useLibrary();

  const listed: ChoicePreset[] =
    shelf === 'all'
      ? design.preset === 'classic'
        ? ['classic', ...PRESETS]
        : PRESETS
      : shelf === 'favorites'
        ? favorites
        : shelf === 'recent'
          ? recent
          : shelf === 'stamps'
            ? []
            : PRESETS.filter((p) => PRESET_CATEGORY[p] === shelf);
  const shelves: Shelf[] = ['all', 'favorites', 'recent', ...PRESET_CATEGORIES, 'stamps'];

  return (
    <div className="flex flex-col gap-3" data-testid="studio-design">
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Style category">
        {shelves.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={shelf === s}
            data-testid={`style-category-${s}`}
            onClick={() => setShelf(s)}
            className={`flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
              shelf === s ? 'bg-white/[0.1] text-fg' : 'text-fg-muted hover:bg-white/[0.05] hover:text-fg'
            }`}
          >
            {s === 'favorites' && <Star className="size-3" />}
            {SHELF_LABEL(s)}
            {s === 'favorites' && favorites.length > 0 && <span className="tabular-nums text-fg-subtle">{favorites.length}</span>}
          </button>
        ))}
      </div>

      {shelf === 'stamps' ? (
        <StampPicker clip={clip} choice={choice} />
      ) : listed.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-[12px] text-fg-muted">
          {shelf === 'favorites' ? 'Star a style to keep it here.' : 'Styles you apply show up here.'}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Choice style" onMouseLeave={() => setPreview(null)}>
          {listed.map((p) => {
            const active = design.preset === p;
            const fav = favorites.includes(p);
            return (
              // A div, not a button: the thumbnail holds real (inert) choice buttons, and the star is a button.
              <div
                key={p}
                role="radio"
                tabIndex={0}
                aria-checked={active}
                aria-label={PRESET_LABELS[p]}
                data-testid={`preset-${p}`}
                onClick={() => {
                  setPreview(null);
                  pickStyle(p);
                }}
                onMouseEnter={() => setPreview(applyPreset(design, p))}
                onFocus={() => setPreview(applyPreset(design, p))}
                onBlur={() => setPreview(null)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPreview(null);
                    pickStyle(p);
                  }
                }}
                className={`group relative flex cursor-pointer flex-col gap-1.5 rounded-lg border p-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent/60 ${
                  active ? 'border-accent bg-accent/[0.08]' : 'border-line hover:border-line-strong hover:bg-white/[0.02]'
                }`}
              >
                <StyleThumb design={applyPreset(design, p)} choices={thumbChoices} clips={clips} frame={frame ?? clip.thumbnail} zoom={2.3} />
                <span className="flex items-center gap-1 px-0.5">
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-fg">{PRESET_LABELS[p]}</span>
                  {p !== 'classic' && (
                    <span className="shrink-0 text-[10px] text-fg-subtle">{CATEGORY_LABELS[PRESET_CATEGORY[p]]}</span>
                  )}
                </span>
                {active && (
                  <span className="absolute left-2.5 top-2.5 flex size-5 items-center justify-center rounded-full bg-accent text-white shadow" aria-hidden>
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                )}
                {p !== 'classic' && (
                  <button
                    type="button"
                    aria-label={fav ? `Remove ${PRESET_LABELS[p]} from favorites` : `Add ${PRESET_LABELS[p]} to favorites`}
                    aria-pressed={fav}
                    data-testid={`favorite-${p}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(p);
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    className={`absolute right-2.5 top-2.5 flex size-6 items-center justify-center rounded-md bg-black/55 backdrop-blur transition-opacity hover:bg-black/75 focus-visible:opacity-100 ${
                      fav ? 'text-amber-300 opacity-100' : 'text-white/80 opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    <Star className="size-3.5" fill={fav ? 'currentColor' : 'none'} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      <p className="text-[10px] text-fg-subtle">
        Hover a style to preview it on the stage; click to apply. Styles change the look only — text, targets, placement and
        animations stay.
      </p>
    </div>
  );
}
