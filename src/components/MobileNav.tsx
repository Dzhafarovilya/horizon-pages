import { House, LibraryBig, Search } from 'lucide-react';
import { useRoute } from '../lib/router';

export function MobileNav() {
  const route = useRoute();
  const isHome = route.name === 'home';
  const isSearch = route.name === 'search';
  const isLibrary =
    route.name === 'library' ||
    route.name === 'liked' ||
    route.name === 'playlist' ||
    route.name === 'album' ||
    route.name === 'artist';
  return (
    <nav className="mobile-nav" aria-label="Основная навигация">
      <a
        href="#/"
        className={`mobile-nav-item ${isHome ? 'is-active' : ''}`}
        aria-current={isHome ? 'page' : undefined}
      >
        <House size={21} strokeWidth={1.9} />
        <span>Главная</span>
      </a>
      <a
        href="#/search"
        className={`mobile-nav-item ${isSearch ? 'is-active' : ''}`}
        aria-current={isSearch ? 'page' : undefined}
      >
        <Search size={21} strokeWidth={1.9} />
        <span>Поиск</span>
      </a>
      <a
        href="#/library/tracks"
        className={`mobile-nav-item ${isLibrary ? 'is-active' : ''}`}
        aria-current={isLibrary ? 'page' : undefined}
      >
        <LibraryBig size={21} strokeWidth={1.9} />
        <span>Медиатека</span>
      </a>
    </nav>
  );
}
