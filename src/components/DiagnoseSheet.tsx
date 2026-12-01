import { useEffect, useState } from 'react';
import { getAllNotes } from '../lib/db';
import { localDiagnose, reportToText, type DiagnoseReport } from '../lib/diagnose';
import type { Note } from '../lib/types';

interface Props {
  userId: string | null;
  onClose: () => void;
  onSync: () => void;
}

export default function DiagnoseSheet({ userId, onClose, onSync }: Props) {
  const [report, setReport] = useState<DiagnoseReport | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    Promise.all([localDiagnose(userId), getAllNotes()]).then(([diagnose, stored]) => {
      setReport(diagnose);
      setNotes(stored);
    });
  }, [userId]);

  const copy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(reportToText(report, notes));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-handle" />
        <h2 className="sheet-title">Diagnóstico deste aparelho</h2>
        <p className="sheet-sub">Feito no próprio aparelho. Nada é enviado para fora.</p>

        {!report ? (
          <p className="muted small">Verificando…</p>
        ) : (
          <>
            <p className="diagnose-summary">{report.summary}</p>
            <div className="diagnose-list">
              {report.lines.map((line) => (
                <div key={line.label} className={line.bad ? 'diagnose-row bad' : 'diagnose-row'}>
                  <span className="diagnose-label">{line.label}</span>
                  <span className="diagnose-value">{line.value}</span>
                </div>
              ))}
            </div>

            <h3 className="sheet-label">Páginas neste aparelho</h3>
            <div className="diagnose-list">
              {notes
                .filter((note) => !note.deleted)
                .slice(0, 12)
                .map((note) => (
                  <div key={note.id} className={note.dirty ? 'diagnose-row bad' : 'diagnose-row'}>
                    <span className="diagnose-label">
                      {new Date(note.updatedAt).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span className="diagnose-value">
                      {note.title || '(sem título)'}
                      {note.dirty ? ' · não enviada' : ''}
                    </span>
                  </div>
                ))}
            </div>

            <div className="btn-row">
              <button type="button" className="btn btn-ghost" onClick={onSync}>
                Enviar o que falta
              </button>
              <button type="button" className="btn btn-ghost" onClick={copy}>
                {copied ? 'Copiado ✓' : 'Copiar relatório'}
              </button>
            </div>
          </>
        )}

        <button type="button" className="btn btn-primary" onClick={onClose}>
          Fechar
        </button>
      </div>
    </div>
  );
}
