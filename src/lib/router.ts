import { useEffect, useState } from 'react';
import type { LibraryTab } from '../types';

export type Route =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'releases' }
  | { name: 'library'; tab: LibraryTab }
  | { name: 'liked' }
  | { name: 'playlist'; id: string }
  | { name: 'album'; id: string }
  | { name: 'artist'; id: string }
  | { name: 'notFound' };

const TABS: LibraryTab[] = ['tracks', 'albums', 'artists', 'playlists'];

function isTab(value: string | undefined): value is LibraryTab {
  return !!value && (TABS as string[]).includes(value);
}

export function parseRoute(hash: string): Route {
  const raw = (hash || '').replace(/^#/, '') || '/';
  const pathPart = raw.split('?')[0];
  const parts = pathPart.split('/').filter(Boolean);
  if (parts.length === 0) return { name: 'home' };
  switch (parts[0]) {
    case 'search':
      return { name: 'search' };
    case 'releases':
      return { name: 'releases' };
    case 'library':
      return { name: 'library', tab: isTab(parts[1]) ? parts[1] : 'tracks' };
    case 'liked':
      return { name: 'liked' };
    case 'playlist':
      return parts[1] ? { name: 'playlist', id: decodeURIComponent(parts[1]) } : { name: 'notFound' };
    case 'album':
      return parts[1] ? { name: 'album', id: decodeURIComponent(parts[1]) } : { name: 'notFound' };
    case 'artist':
      return parts[1] ? { name: 'artist', id: decodeURIComponent(parts[1]) } : { name: 'notFound' };
    default:
      return { name: 'notFound' };
  }
}

export function navigate(path: string, options: { replace?: boolean } = {}): void {
  if (typeof window === 'undefined') return;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const target = `#${normalized}`;
  if (window.location.hash === target) return;
  if (options.replace) {
    window.history.replaceState(null, '', target);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = target;
  }
}

export function useRoute(): Route {
  const [hash, setHash] = useState(() => (typeof window === 'undefined' ? '#/' : window.location.hash || '#/'));
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return parseRoute(hash);
}

export function routeKey(route: Route): string {
  switch (route.name) {
    case 'library':
      return `library:${route.tab}`;
    case 'playlist':
    case 'album':
    case 'artist':
      return `${route.name}:${route.id}`;
    default:
      return route.name;
  }
}
