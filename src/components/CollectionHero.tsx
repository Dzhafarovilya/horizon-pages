import type { CSSProperties, ReactNode } from 'react';
import { paletteCssVars } from '../lib/cover';

interface CollectionHeroProps {
  kind: 'album' | 'artist' | 'playlist' | 'liked';
  eyebrow: string;
  title: string;
  description?: ReactNode;
  meta?: ReactNode;
  art: ReactNode;
  actions?: ReactNode;
  seed: string;
  backdropUrl?: string;
}

export function CollectionHero({
  kind,
  eyebrow,
  title,
  description,
  meta,
  art,
  actions,
  seed,
  backdropUrl,
}: CollectionHeroProps) {
  const style = {
    ...paletteCssVars(seed),
    '--hero-image': backdropUrl ? `url("${backdropUrl}")` : 'none',
  } as CSSProperties;
  return (
    <section className={`collection-hero hero-${kind}`} style={style}>
      <div className="hero-backdrop" aria-hidden="true" />
      <div className="hero-shade" aria-hidden="true" />
      <div className="hero-inner">
        <div className={`hero-art ${kind === 'artist' ? 'hero-art-round' : ''}`}>{art}</div>
        <div className="hero-copy">
          <p className="eyebrow hero-eyebrow">{eyebrow}</p>
          <h1 className="hero-title">{title}</h1>
          {description && <div className="hero-description">{description}</div>}
          {meta && <div className="hero-meta">{meta}</div>}
          {actions && <div className="hero-actions">{actions}</div>}
        </div>
      </div>
    </section>
  );
}
