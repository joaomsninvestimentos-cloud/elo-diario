import { useRef, useState } from 'react';
import type { Attachment } from '../lib/types';
import { formatBytes } from '../lib/images';

interface Props {
  attachments: Attachment[];
  busy: boolean;
  error: string | null;
  onPick: (file: File) => void;
  onRemove: (id: string) => void;
  onCaption: (id: string, caption: string) => void;
}

export default function ImageAttachments({
  attachments,
  busy,
  error,
  onPick,
  onRemove,
  onCaption,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [zoom, setZoom] = useState<Attachment | null>(null);

  return (
    <div className="images-block">
      <div className="images-actions">
        <button type="button" className="image-button" onClick={() => fileRef.current?.click()}>
          🖼 Imagem
        </button>
        <button
          type="button"
          className="image-button"
          onClick={() => cameraRef.current?.click()}
          title="Tirar foto com a câmera"
        >
          📷 Foto
        </button>
        <span className="images-hint">
          {busy ? 'Preparando a imagem…' : 'No PC, também dá para colar com Ctrl+V'}
        </span>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          Array.from(event.target.files ?? []).forEach(onPick);
          event.target.value = '';
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onPick(file);
          event.target.value = '';
        }}
      />

      {error && <p className="images-error">{error}</p>}

      {attachments.length > 0 && (
        <div className="images-grid">
          {attachments.map((attachment) => (
            <figure key={attachment.id} className="image-card">
              <button
                type="button"
                className="image-thumb-button"
                onClick={() => setZoom(attachment)}
                aria-label="Ampliar imagem"
              >
                <img src={attachment.dataUrl} alt={attachment.caption || 'Imagem da página'} />
              </button>
              <input
                className="image-caption"
                value={attachment.caption}
                placeholder="Legenda (opcional)"
                onChange={(event) => onCaption(attachment.id, event.target.value)}
              />
              <figcaption className="image-meta">
                {attachment.width}×{attachment.height} ·{' '}
                {formatBytes(Math.round((attachment.dataUrl.length * 3) / 4))}
                <button
                  type="button"
                  className="image-remove"
                  onClick={() => onRemove(attachment.id)}
                  aria-label="Remover imagem"
                >
                  Remover
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {zoom && (
        <div className="image-zoom" onClick={() => setZoom(null)}>
          <img src={zoom.dataUrl} alt={zoom.caption || 'Imagem ampliada'} />
          {zoom.caption && <p>{zoom.caption}</p>}
          <button type="button" className="btn btn-ghost" onClick={() => setZoom(null)}>
            Fechar
          </button>
        </div>
      )}
    </div>
  );
}
