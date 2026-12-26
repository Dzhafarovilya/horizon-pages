import { useEffect } from 'react';
import { useAppStore } from '../store';

/**
 * Mobile navigation gestures on screens outside Now Playing:
 * - swipe right anywhere (except inputs, sliders and horizontal tab strips)
 *   opens the sidebar (the hamburger/three-line menu);
 * - swipe left while the sidebar is open closes it.
 * Now Playing owns its own horizontal swipe (opening the queue).
 */
export function useSwipeMenu(): void {
  useEffect(() => {
    let tracking = false;
    let swiped = false;
    let mode: 'open' | 'close' | null = null;
    let startX = 0;
    let startY = 0;
    let suppressClickUntil = 0;

    const inHorizontalScroller = (target: Element): boolean => {
      let node: Element | null = target;
      while (node && node !== document.documentElement) {
        const style = getComputedStyle(node);
        if (
          (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
          node.scrollWidth > node.clientWidth + 4
        ) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const onStart = (event: TouchEvent) => {
      tracking = false;
      swiped = false;
      mode = null;
      // A fresh touch is a new intent; don't let the previous swipe's click
      // suppression swallow this tap.
      suppressClickUntil = 0;
      if (event.touches.length !== 1) return;
      if (typeof window === 'undefined' || !window.matchMedia('(max-width: 980px)').matches) return;
      const state = useAppStore.getState();
      if (state.sidebarOpen) {
        mode = 'close';
        tracking = true;
        startX = event.touches[0].clientX;
        startY = event.touches[0].clientY;
        return;
      }
      if (
        state.nowPlayingOpen ||
        state.queueOpen ||
        state.eqOpen ||
        state.coverEditorTrackId !== null ||
        state.addMusicOpen ||
        state.playlistModal ||
        state.playlistPicker ||
        state.confirm ||
        state.contextMenu
      ) {
        return;
      }
      const target = event.target as Element | null;
      if (target?.closest('input, textarea, select, [role="slider"], .range, .progress-range')) return;
      if (target && inHorizontalScroller(target)) return;
      mode = 'open';
      tracking = true;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
    };

    const onMove = (event: TouchEvent) => {
      if (!tracking || event.touches.length !== 1 || !mode) return;
      const dx = event.touches[0].clientX - startX;
      const dy = event.touches[0].clientY - startY;
      if (!swiped) {
        const horizontal = mode === 'open' ? dx > 0 : dx < 0;
        if (!horizontal || Math.abs(dx) < Math.abs(dy) * 1.15) {
          if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx)) tracking = false;
          return;
        }
        // Decide ownership early: on iOS the browser otherwise starts a native
        // vertical scroll on the first few pixels of an intended side swipe.
        if (Math.abs(dx) < 10) return;
        swiped = true;
      }
      if (event.cancelable) event.preventDefault();
    };

    const finish = () => {
      if (!tracking) return;
      tracking = false;
      if (!swiped || !mode) return;
      suppressClickUntil = performance.now() + 450;
      useAppStore.getState().setSidebarOpen(mode === 'open');
    };

    const onCancel = () => {
      tracking = false;
      swiped = false;
      mode = null;
    };

    // A swipe should not turn into a click on a card/link underneath.
    const onClickCapture = (event: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', finish, { passive: true });
    window.addEventListener('touchcancel', onCancel, { passive: true });
    window.addEventListener('click', onClickCapture, true);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', finish);
      window.removeEventListener('touchcancel', onCancel);
      window.removeEventListener('click', onClickCapture, true);
    };
  }, []);
}
