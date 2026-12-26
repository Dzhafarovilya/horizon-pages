import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { paletteCssVars } from '../lib/cover';

interface CoverProps {
  src?: string;
  alt: string;
  seed: string;
  className?: string;
  fallback?: ReactNode;
  eager?: boolean;
  decorative?: boolean;
  fallbackLabel?: string;
}

export function Cover({
  src,
  alt,
  seed,
  className = '',
  fallback,
  eager = false,
  decorative = false,
  fallbackLabel,
}: CoverProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImage = !!src && !failed;
  return (
    <div
      className={`cover ${className}`}
      style={paletteCssVars(seed) as CSSProperties}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : alt}
    >
      {showImage ? (
        <img
          src={src}
          alt={decorative ? '' : alt}
          loading={eager ? 'eager' : 'lazy'}
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        fallback ?? <CoverFallback label={fallbackLabel ?? alt} />
      )}
    </div>
  );
}

export function CoverFallback({ label }: { label: string }) {
  const letter = label.trim().charAt(0).toLocaleUpperCase('ru') || '♪';
  return (
    <div className="cover-fallback" aria-hidden="true">
      <span className="cover-orb cover-orb-one" />
      <span className="cover-orb cover-orb-two" />
      <svg className="cover-waves" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d="M-10 67 C 12 40, 30 90, 52 58 S 84 36, 112 60" stroke="rgba(255,255,255,0.44)" strokeWidth="1.6" fill="none" />
        <path d="M-10 78 C 14 52, 32 98, 56 70 S 88 52, 112 72" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" fill="none" />
        <path d="M-10 56 C 16 32, 28 78, 50 46 S 82 26, 112 48" stroke="rgba(255,255,255,0.16)" strokeWidth="1" fill="none" />
      </svg>
      <span className="cover-letter">{letter}</span>
    </div>
  );
}
