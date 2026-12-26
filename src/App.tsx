import { useEffect, useRef, type ChangeEvent, type ReactNode } from 'react';
import { useAppStore, fileToIncoming } from './store';
import { useRoute, routeKey } from './lib/router';
import { isAudioFileName } from './lib/metadata';
import { useSwipeMenu } from './lib/useSwipeMenu';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { PlayerBar } from './components/PlayerBar';
import { MobileNav } from './components/MobileNav';
import { NowPlaying } from './components/NowPlaying';
import { QueueDrawer } from './components/QueueDrawer';
import { ContextMenu } from './components/ContextMenu';
import { AddMusicModal } from './components/AddMusicModal';
import { EqualizerPanel } from './components/EqualizerPanel';
import { CoverEditorModal } from './components/CoverEditorModal';
import { ConfirmDialog, CreatePlaylistModal, PlaylistPicker } from './components/PlaylistModals';
import {
  BootSplash,
  DropOverlay,
  ImportPill,
  ReconnectBanner,
  Toasts,
} from './components/Feedback';
import { HomePage } from './pages/HomePage';
import { SearchPage } from './pages/SearchPage';
import { ReleasesPage } from './pages/ReleasesPage';
import { LibraryPage } from './pages/LibraryPage';
import { PlaylistPage } from './pages/PlaylistPage';
import { AlbumPage } from './pages/AlbumPage';
import { ArtistPage } from './pages/ArtistPage';
import { LikedPage } from './pages/LikedPage';
import { NotFoundPage } from './pages/NotFoundPage';

const AUDIO_ACCEPT =
  'audio/*,.mp3,.m4a,.m4b,.aac,.flac,.ogg,.oga,.opus,.wav,.aiff,.aif,.aifc,.weba,.webm';

export default function App() {
  const route = useRoute();
  const hydrated = useAppStore((state) => state.hydrated);
  const init = useAppStore((state) => state.init);
  const hasPlayer = useAppStore((state) => state.tracks.length > 0);
  const key = routeKey(route);

  const mainRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const browserInputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  useEffect(() => {
    void init();
  }, [init]);
  useSwipeMenu();

  // Folder picker fallback: webkitdirectory has to be set as an attribute.
  useEffect(() => {
    if (!hydrated) return;
    const folderInput = folderInputRef.current;
    if (folderInput) {
      folderInput.setAttribute('webkitdirectory', '');
      folderInput.setAttribute('directory', '');
    }
  }, [hydrated]);

  useEffect(() => {
    const state = useAppStore.getState();
    state.setSidebarOpen(false);
    state.closeContextMenu();
    state.setNowPlayingOpen(false);
    state.setQueueOpen(false);
    state.setEqOpen(false);
    state.closeCoverEditor();
    mainRef.current?.scrollTo({ top: 0 });
  }, [key]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        useAppStore.getState().handleEscape();
        return;
      }
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (typing) return;
      const state = useAppStore.getState();
      if (state.confirm || state.playlistModal || state.playlistPicker || state.addMusicOpen) return;
      if (event.code === 'Space') {
        if (target?.closest('button, a, [role="button"], [role="menuitem"]')) return;
        event.preventDefault();
        state.togglePlay();
      } else if (event.key === 'ArrowRight' && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        state.seekBy(5);
      } else if (event.key === 'ArrowLeft' && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        state.seekBy(-5);
      } else if (event.key.toLocaleLowerCase('en') === 'e' && !event.altKey && !event.ctrlKey && !event.metaKey) {
        if (state.nowPlayingOpen || state.queueOpen || state.sidebarOpen || state.coverEditorTrackId) return;
        event.preventDefault();
        state.setEqOpen(!state.eqOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current += 1;
      useAppStore.getState().setDragActive(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) useAppStore.getState().setDragActive(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current = 0;
      useAppStore.getState().setDragActive(false);
      const transfer = event.dataTransfer;
      if (transfer) void useAppStore.getState().handleDrop(transfer);
    };
    const onDragEnd = () => {
      dragDepth.current = 0;
      useAppStore.getState().setDragActive(false);
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', onDragEnd);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', onDragEnd);
    };
  }, []);

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    const incoming = files
      .filter((file) => isAudioFileName(file.name))
      .map((file) => fileToIncoming(file, false));
    const state = useAppStore.getState();
    state.setAddMusicOpen(false);
    void state.importIncomingFiles(incoming);
  };

  const handleFolderInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    const incoming = files
      .filter((file) => isAudioFileName(file.name))
      .map((file) => fileToIncoming(file, true));
    const state = useAppStore.getState();
    state.setAddMusicOpen(false);
    void state.importIncomingFiles(incoming);
  };

  const handleBrowserFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    const incoming = files
      .filter((file) => isAudioFileName(file.name))
      .map((file) => fileToIncoming(file, false));
    const state = useAppStore.getState();
    state.setAddMusicOpen(false);
    void state.saveFilesToBrowser(incoming);
  };

  if (!hydrated) return <BootSplash />;

  let content: ReactNode;
  switch (route.name) {
    case 'home':
      content = <HomePage />;
      break;
    case 'search':
      content = <SearchPage />;
      break;
    case 'releases':
      content = <ReleasesPage />;
      break;
    case 'library':
      content = <LibraryPage tab={route.tab} />;
      break;
    case 'liked':
      content = <LikedPage />;
      break;
    case 'playlist':
      content = <PlaylistPage id={route.id} />;
      break;
    case 'album':
      content = <AlbumPage id={route.id} />;
      break;
    case 'artist':
      content = <ArtistPage id={route.id} />;
      break;
    default:
      content = <NotFoundPage />;
  }

  return (
    <div className={`app ${hasPlayer ? 'has-player' : ''}`}>
      <Sidebar />
      <main className="main" ref={mainRef} id="main-content">
        <Topbar />
        <div className="main-content">
          <ReconnectBanner />
          {content}
        </div>
      </main>

      <PlayerBar />
      <MobileNav />

      <NowPlaying />
      <QueueDrawer />
      <ContextMenu />
      <AddMusicModal />
      <EqualizerPanel />
      <CoverEditorModal />
      <CreatePlaylistModal />
      <PlaylistPicker />
      <ConfirmDialog />
      <ImportPill />
      <Toasts />
      <DropOverlay />

      <input
        ref={fileInputRef}
        id="file-input"
        data-testid="file-input"
        className="visually-hidden"
        type="file"
        accept={AUDIO_ACCEPT}
        multiple
        tabIndex={-1}
        onChange={handleFileInput}
        aria-hidden="true"
      />
      <input
        ref={folderInputRef}
        id="folder-input"
        data-testid="folder-input"
        className="visually-hidden"
        type="file"
        multiple
        tabIndex={-1}
        onChange={handleFolderInput}
        aria-hidden="true"
      />
      <input
        ref={browserInputRef}
        id="browser-file-input"
        data-testid="browser-file-input"
        className="visually-hidden"
        type="file"
        accept={AUDIO_ACCEPT}
        multiple
        tabIndex={-1}
        onChange={handleBrowserFileInput}
        aria-hidden="true"
      />
    </div>
  );
}
