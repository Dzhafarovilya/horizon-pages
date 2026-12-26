import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Menu, Plus, Search, X } from 'lucide-react';
import { useAppStore } from '../store';
import { navigate, useRoute } from '../lib/router';
import { Brand } from './Logo';

export function Topbar() {
  const route = useRoute();
  const searchQuery = useAppStore((state) => state.searchQuery);
  const setSearchQuery = useAppStore((state) => state.setSearchQuery);
  const setAddMusicOpen = useAppStore((state) => state.setAddMusicOpen);
  const setSidebarOpen = useAppStore((state) => state.setSidebarOpen);
  const inputRef = useRef<HTMLInputElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const main = document.getElementById('main-content');
    if (!main) return;
    const onScroll = () => setScrolled(main.scrollTop > 12);
    onScroll();
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => main.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      const isSlash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey;
      const isK = event.key.toLocaleLowerCase('en') === 'k' && (event.ctrlKey || event.metaKey);
      if ((isSlash && !typing) || isK) {
        const state = useAppStore.getState();
        if (
          state.addMusicOpen ||
          state.playlistModal ||
          state.playlistPicker ||
          state.confirm ||
          state.nowPlayingOpen ||
          state.queueOpen ||
          state.sidebarOpen
        ) {
          return;
        }
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const goSearchMobile = () => {
    navigate('/search');
    window.setTimeout(() => {
      const field = document.querySelector<HTMLInputElement>('.search-page-input');
      field?.focus();
    }, 60);
  };

  return (
    <header className={`topbar ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="topbar-left">
        <button
          type="button"
          className="icon-btn topbar-menu-btn"
          onClick={() => setSidebarOpen(true)}
          aria-label="Открыть меню"
          title="Меню"
        >
          <Menu size={21} />
        </button>
        <a className="topbar-mobile-brand" href="#/" aria-label="Horizon — на главную">
          <Brand compact />
        </a>
        <div className="topbar-history">
          <button
            type="button"
            className="icon-btn topbar-arrow"
            onClick={() => window.history.back()}
            aria-label="Назад"
            title="Назад"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            className="icon-btn topbar-arrow"
            onClick={() => window.history.forward()}
            aria-label="Вперёд"
            title="Вперёд"
          >
            <ChevronRight size={20} />
          </button>
        </div>
      </div>

      <div className="topbar-search">
        <Search size={18} className="topbar-search-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          className="topbar-search-input"
          placeholder="Найти в темноте…"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && searchQuery) {
              event.stopPropagation();
              setSearchQuery('');
              event.currentTarget.blur();
            }
            if (event.key === 'Enter' && searchQuery.trim()) {
              navigate('/search');
            }
          }}
          aria-label="Поиск по медиатеке"
          autoComplete="off"
          spellCheck={false}
        />
        {searchQuery ? (
          <button
            type="button"
            className="topbar-search-clear"
            onClick={() => {
              setSearchQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Очистить поиск"
            title="Очистить"
          >
            <X size={15} />
          </button>
        ) : (
          <kbd className="topbar-kbd" aria-hidden="true">
            /
          </kbd>
        )}
      </div>

      <div className="topbar-right">
        <span className="local-badge" title="Файлы остаются на вашем устройстве">
          <span className="local-dot" aria-hidden="true" />
          Локально
        </span>
        <button
          type="button"
          className="icon-btn topbar-search-mobile"
          onClick={goSearchMobile}
          aria-label="Открыть поиск"
          title="Поиск"
        >
          <Search size={20} />
        </button>
        <button
          type="button"
          className="btn btn-accent topbar-add-btn"
          onClick={() => setAddMusicOpen(true)}
          aria-label="Добавить музыку"
        >
          <Plus size={18} />
          <span className="topbar-add-label">Добавить музыку</span>
        </button>
      </div>
      {route.name === 'search' && <span className="sr-only">Открыт поиск</span>}
    </header>
  );
}
