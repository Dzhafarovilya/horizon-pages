export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`brand-inner ${compact ? 'is-compact' : ''}`}>
      <span className="brand-word">
        Horizon<span className="brand-dot">.</span>
      </span>
    </span>
  );
}
