import { useMemo, useState } from 'react';
import type { Note } from '../lib/types';
import { SIGNAL_LABEL, analyzeJournal, type SignalReport } from '../lib/signals';

interface Props {
  notes: Note[];
  onOpenNote: (id: string) => void;
  onClose: () => void;
}

const ICON: Record<SignalReport['level'], string> = {
  care: '🤍',
  attention: '🟡',
  good: '🟢',
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

export default function CareSheet({ notes, onOpenNote, onClose }: Props) {
  const [scope, setScope] = useState<'all' | 'recent'>('all');

  const report = useMemo(() => {
    if (scope === 'all') return analyzeJournal(notes);
    const cutoff = Date.now() - 30 * 86_400_000;
    return analyzeJournal(notes.filter((note) => new Date(note.updatedAt).getTime() >= cutoff));
  }, [notes, scope]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-handle" />
        <h2 className="sheet-title">Como você está</h2>
        <p className="sheet-sub">
          Leitura feita <strong>no seu aparelho</strong>, sem enviar nada para fora.
        </p>

        <div className={`care-card care-${report.level}`}>
          <span className="care-icon" aria-hidden="true">
            {ICON[report.level]}
          </span>
          <div>
            <strong className="care-headline">{report.headline}</strong>
            <span className="care-badge">{SIGNAL_LABEL[report.level]}</span>
            <p className="care-detail">{report.detail}</p>
          </div>
        </div>

        {report.level === 'care' && (
          <a className="btn btn-primary care-help" href="tel:188">
            Ligar para o CVV · 188 (gratuito, 24h)
          </a>
        )}

        <div className="care-scope">
          <button
            type="button"
            className={scope === 'all' ? 'chip active' : 'chip'}
            onClick={() => setScope('all')}
          >
            Tudo o que já escrevi
          </button>
          <button
            type="button"
            className={scope === 'recent' ? 'chip active' : 'chip'}
            onClick={() => setScope('recent')}
          >
            Últimos 30 dias
          </button>
        </div>

        <p className="care-stats">
          {report.pagesRead} {report.pagesRead === 1 ? 'página lida' : 'páginas lidas'} ·{' '}
          {report.wordsRead.toLocaleString('pt-BR')} palavras
          {report.daysSinceLast !== null && ` · última escrita há ${report.daysSinceLast} dia(s)`}
        </p>

        {report.hits.length > 0 && (
          <div className="care-hits">
            <h3 className="sheet-label">Trechos que chamaram atenção</h3>
            {report.hits.map((hit) => (
              <button
                key={hit.noteId}
                type="button"
                className="care-hit"
                onClick={() => onOpenNote(hit.noteId)}
              >
                <span className="care-hit-date">{formatDate(hit.date)}</span>
                <span className="care-hit-title">{hit.noteTitle}</span>
                <span className="care-hit-excerpt">{hit.excerpt}</span>
              </button>
            ))}
          </div>
        )}

        <p className="care-note">
          Esta leitura olha apenas palavras-chave — não é diagnóstico nem substitui ajuda
          profissional. Se algo aqui te incomodou, procure uma pessoa de confiança ou um
          profissional de saúde.
        </p>

        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Fechar
        </button>
      </div>
    </div>
  );
}
