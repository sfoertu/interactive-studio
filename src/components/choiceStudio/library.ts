import { useSyncExternalStore } from 'react';
import { PRESET_DESIGNS, type ChoicePreset } from '../../lib/choiceDesign';

/**
 * Favourite and recently used choice styles: a user preference of this browser, kept in its own localStorage key
 * (never in the project, so it is not part of undo / redo or of the saved story).
 */
const KEY = 'interactive-studio-choice-library';
const RECENT_MAX = 8;

interface Library {
  favorites: ChoicePreset[];
  recent: ChoicePreset[];
}

const valid = (list: unknown): ChoicePreset[] =>
  Array.isArray(list) ? list.filter((p): p is ChoicePreset => typeof p === 'string' && p in PRESET_DESIGNS) : [];

function load(): Library {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { favorites: valid(raw.favorites), recent: valid(raw.recent).slice(0, RECENT_MAX) };
  } catch {
    return { favorites: [], recent: [] };
  }
}

let state: Library = typeof localStorage === 'undefined' ? { favorites: [], recent: [] } : load();
const listeners = new Set<() => void>();

function save(next: Library) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the lists still work for this session.
  }
  listeners.forEach((l) => l());
}

export const toggleFavorite = (p: ChoicePreset) =>
  save({ ...state, favorites: state.favorites.includes(p) ? state.favorites.filter((f) => f !== p) : [...state.favorites, p] });

export const markUsed = (p: ChoicePreset) => save({ ...state, recent: [p, ...state.recent.filter((r) => r !== p)].slice(0, RECENT_MAX) });

export function useLibrary(): Library {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
