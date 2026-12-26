/**
 * iOS (all browsers use WebKit there) suspends AudioContext as soon as the
 * page is backgrounded or the screen is locked. A plain <audio> element can
 * keep playing in an installed web app, so on iOS we bypass the Web Audio
 * equalizer and let the system media session control the element directly.
 */
export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const touchMac = navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
  return /iPad|iPhone|iPod/.test(ua) || touchMac;
}

/**
 * Declare the page as a media playback app (Audio Session API, Safari 17+).
 * This helps iOS keep playback alive when the screen is locked and lets it
 * ignore the silent switch, like a native music player.
 */
export function configureIOSAudioSession(): void {
  if (!isIOSDevice()) return;
  const nav = navigator as Navigator & { audioSession?: { type?: string } };
  if (!nav.audioSession) return;
  try {
    nav.audioSession.type = 'playback';
  } catch {
    // Older Safari: no-op, plain media element still works.
  }
}

/** True when running as an installed Home Screen web app (iOS or desktop). */
export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return (
    iosStandalone ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
  );
}
