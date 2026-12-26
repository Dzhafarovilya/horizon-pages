import { ArrowLeft, Disc3 } from 'lucide-react';

export function NotFoundPage({
  title = 'Здесь ничего нет',
  text = 'Возможно, плейлист был удалён, а трек — убран из медиатеки. Вернитесь на главную и продолжим слушать.',
}: {
  title?: string;
  text?: string;
}) {
  return (
    <div className="page not-found-page">
      <div className="not-found-art" aria-hidden="true">
        <span className="not-found-ring" />
        <span className="not-found-disc">
          <Disc3 size={42} strokeWidth={1.3} />
        </span>
        <span className="not-found-dot" />
      </div>
      <p className="eyebrow">404 · потерянный трек</p>
      <h1 className="page-title">{title}</h1>
      <p className="page-lead">{text}</p>
      <a href="#/" className="btn btn-accent">
        <ArrowLeft size={17} />
        На главную
      </a>
    </div>
  );
}
