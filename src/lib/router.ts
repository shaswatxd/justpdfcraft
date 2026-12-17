import { useSyncExternalStore } from 'react';

const CHANGE = 'jpc:navigate';

const decodePath = (path: string) => {
  try {
    return decodeURI(path);
  } catch {
    // A malformed address must not blank the app; it simply matches no tool.
    return path;
  }
};

const currentRoute = () => decodePath(window.location.pathname).replace(/^\/+|\/+$/g, '').replace(/(^index)?\.html$/, '');

export function navigate(route: string) {
  if (currentRoute() === route) return;
  history.pushState(null, '', `/${route}`);
  window.dispatchEvent(new Event(CHANGE));
}

/** Links shared before path routing used "#tool-id". */
function upgradeHashLink() {
  const old = window.location.hash.match(/^#\/?([a-z0-9-]+)$/);
  if (!old) return;
  history.replaceState(null, '', `/${old[1]}`);
  window.dispatchEvent(new Event(CHANGE));
}

upgradeHashLink();
window.addEventListener('hashchange', upgradeHashLink);

// Keep ordinary links (good for search engines and "open in new tab") without full reloads.
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = (e.target as Element).closest?.('a');
  const href = link?.getAttribute('href');
  if (!link || !href?.startsWith('/') || href.startsWith('//') || link.target || link.hasAttribute('download')) return;
  e.preventDefault();
  navigate(href.slice(1));
});

const subscribe = (listener: () => void) => {
  window.addEventListener(CHANGE, listener);
  window.addEventListener('popstate', listener);
  return () => {
    window.removeEventListener(CHANGE, listener);
    window.removeEventListener('popstate', listener);
  };
};

/** Routes are "tool-id", "privacy" or empty for home. */
export function useRoute(): string {
  return useSyncExternalStore(subscribe, currentRoute);
}
