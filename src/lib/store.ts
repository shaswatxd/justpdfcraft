import { useSyncExternalStore } from 'react';

interface State {
  theme: 'light' | 'dark';
  favorites: string[];
  recent: string[];
}

const KEY = 'jpc:v2';

function load(): State {
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const base: State = { theme: prefersDark ? 'dark' : 'light', favorites: [], recent: [] };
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
  document.documentElement.classList.toggle('dark', state.theme === 'dark');
  listeners.forEach((l) => l());
}

document.documentElement.classList.toggle('dark', state.theme === 'dark');

export const actions = {
  toggleTheme: () => set({ theme: state.theme === 'dark' ? 'light' : 'dark' }),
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
