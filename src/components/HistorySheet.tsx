import { useState } from 'react';
import { versionsOf, type HistoryEntry } from '../lib/history';
import type { Note } from '../lib/types';

interface Props {
  note: Note;
  onRestore: (entry: HistoryEntry) => void;
  onClose: () => void;
}

const when = (iso: string) => {
  const date = new Date(iso);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return sameDay
    ? `hoje, ${time}`
    : date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

const preview = (entry: HistoryEntry) => {
  const text = entry.body.replace(/\n+/g, ' ').trim();
  return text.length > 90 ? `${text.slice(0, 90)}…` : text || '(sem texto)';
};

export default function HistorySheet({ note, onRestore, onClose }: Props) {
  const [entries] = useState<HistoryEntry[]>(() => versionsOf(note.id));
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-handle" />
        <h2 className="sheet-title">Histórico desta página</h2>
        <p className="sheet-sub">
          Versões guardadas neste aparelho. Nada é enviado para fora.
        </p>

        {!entries.length && (
          <p className="muted small">
            Ainda não há versões anteriores. Elas aparecem aqui a cada alteração do texto.
          </p>
        )}

        <div className="history-list">
          {entries.map((entry) => (
            <div key={entry.id} className="history-item">
              <div className="history-head">
                <span className="history-when">{when(entry.savedAt)}</span>
                <button
                  type="button"
                  className="btn btn-ghost small"
                  onClick={() => setOpenId(openId === entry.id ? null : entry.id)}
                >
                  {openId === entry.id ? 'Fechar' : 'Ver'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary small"
                  onClick={() => {
                    if (window.confirm('Voltar o texto desta página para esta versão?')) {
                      onRestore(entry);
                    }
                  }}
                >
                  Voltar para esta
                </button>
              </div>
              <p className="history-title small">{entry.title || '(sem título)'}</p>
              {openId === entry.id ? (
                <pre className="history-body">{entry.body || '(sem texto)'}</pre>
              ) : (
                <p className="history-preview small">{preview(entry)}</p>
              )}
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
