import { useState } from 'react';
import type { Note } from '../lib/types';
import { matchesSearch } from '../lib/search';

interface Props {
  notes: Note[];
  onRestore: (id: string) => void;
  onClose: () => void;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const preview = (note: Note) => {
  const text = note.body.replace(/\n+/g, ' ').trim();
  return text.length > 80 ? `${text.slice(0, 80)}…` : text || '(sem texto)';
};

export default function TrashSheet({ notes, onRestore, onClose }: Props) {
  const [query, setQuery] = useState('');
  const matches = notes
    .filter((note) => matchesSearch(`${note.title} ${note.body}`, query))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-handle" />
        <h2 className="sheet-title">Lixeira</h2>
        <p className="sheet-sub">
          Páginas apagadas continuam aqui até você esvaziar. Restaurar traz o texto de volta.
        </p>

        <input
          type="search"
          className="search-input"
          placeholder="Buscar na lixeira…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />

        {!matches.length && <p className="muted small">Nada na lixeira.</p>}

        <div className="history-list">
          {matches.map((note) => (
            <div key={note.id} className="history-item">
              <div className="history-head">
                <span className="history-when">apagada em {when(note.updatedAt)}</span>
                <button
                  type="button"
                  className="btn btn-primary small"
                  onClick={() => {
                    onRestore(note.id);
                  }}
                >
                  Restaurar
                </button>
              </div>
              <p className="history-title small">{note.title || '(sem título)'}</p>
              <p className="history-preview small">{preview(note)}</p>
            </div>
          ))}
        </div>

        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Fechar
        </button>
      </div>
    </div>
  );
}
