import { useSyncExternalStore } from 'react';

interface State {
  favorites: string[];
  recent: string[];
}

const KEY = 'jpc:v2';

function load(): State {
  const base: State = { favorites: [], recent: [] };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return base;
  }
}

let state = load();
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}

export const actions = {
  toggleFavorite: (id: string) =>
    set({ favorites: state.favorites.includes(id) ? state.favorites.filter((f) => f !== id) : [...state.favorites, id] }),
  visit: (id: string) => set({ recent: [id, ...state.recent.filter((r) => r !== id)].slice(0, 6) }),
  clearRecent: () => set({ recent: [] }),
};

export function useStore(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state
  );
}
