import { isIOSDevice, isStandalonePWA } from '../lib/platform';

/**
 * Safari tabs and the Home Screen PWA have separate storage containers on iOS.
 * Safari can also evict script-writable storage after a week without a visit.
 * Show a clear warning while the user is still in a Safari tab.
 */
export function IosInstallNotice({ compact = false }: { compact?: boolean }) {
  if (!isIOSDevice() || isStandalonePWA()) return null;
  return (
    <div className={`ios-install-note ${compact ? 'is-compact' : ''}`} role="status" data-testid="ios-install-note">
      <strong>Открыто в Safari.</strong> Safari и приложение с экрана «Домой» хранят медиатеку отдельно, а
      Safari может очищать данные сайта. Добавьте Horizon на экран «Домой» (Поделиться → На экран «Домой»)
      и добавляйте музыку уже там: треки сохранятся, а плеер сможет играть в фоне.
    </div>
  );
}
