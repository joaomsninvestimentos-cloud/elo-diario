import { useMemo, useState } from 'react';
import Clock from '../components/Clock';
import CareSheet from '../components/CareSheet';
import NoteCard from '../components/NoteCard';
import { noteLabel, type Note, type SyncMeta } from '../lib/types';
import type { SyncProgress } from '../lib/sync';
import TrashSheet from '../components/TrashSheet';
import { daysSinceBackup, lastAutoBackup } from '../lib/backup';
import { isTodayPage } from '../lib/daily';
import { matchesSearch } from '../lib/search';

interface Props {
  notes: Note[];
  attachmentCaptions?: { noteId: string; caption: string; deleted: boolean }[];
  meta: SyncMeta | null;
  syncing: boolean;
  progress: SyncProgress | null;
  /** o banco do navegador não está disponível: app em modo seguro */
  safeMode?: boolean;
  safeReason?: string | null;
  retrying?: boolean;
  retryMessage?: string | null;
  onRetryStorage?: () => void;
  onStartFresh?: () => void;
  /** páginas na lixeira */
  trashed?: Note[];
  onRestoreNote?: (id: string) => void;
  /** id do usuário logado (usado para saber qual é a página do dia) */
  userId?: string | null;
  cloud: boolean;
  lastResult: string | null;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onSync: () => void;
  onSettings: () => void;
}

export default function HomeScreen({
  notes,
  attachmentCaptions = [],
  meta,
  syncing,
  progress,
  safeMode = false,
  safeReason = null,
  retrying = false,
  retryMessage = null,
  onRetryStorage,
  onStartFresh,
  trashed = [],
  onRestoreNote,
  userId = null,
  cloud,
  lastResult,
  onOpen,
  onCreate,
  onSync,
  onSettings,
}: Props) {
  const [query, setQuery] = useState('');
  const [careOpen, setCareOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const backupAge = daysSinceBackup();
  const backup = lastAutoBackup();
  const backupStale = !notes.length ? false : backupAge === null || backupAge >= 3;
  // a página editada por último, para continuar de onde parou
  const lastEdited = useMemo(
    () =>
      [...notes]
        .filter((note) => !note.deleted)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null,
    [notes],
  );

  const captionsByNote = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const item of attachmentCaptions) {
      if (item.deleted || !item.caption.trim()) continue;
      map.set(item.noteId, [...(map.get(item.noteId) ?? []), item.caption]);
    }
    return map;
  }, [attachmentCaptions]);

  const searchable = (note: Note) => {
    if (!query.trim()) return true;
    return (
      matchesSearch(`${note.title} ${note.body}`, query) ||
      (captionsByNote.get(note.id) ?? []).some((caption) => matchesSearch(caption, query))
    );
  };

  /**
   * A página do dia é criada sozinha. Enquanto estiver vazia (sem texto,
   * sem desenho, sem imagem), ela não ocupa espaço na lista — mas continua
   * existindo e é aberta pelo botão "Nova página".
   */
  const isEmptyDaily = (note: Note) =>
    Boolean(userId && isTodayPage(note, userId)) &&
    !note.body.trim() &&
    !note.title.trim() &&
    note.ink.length === 0;

  const { today, older } = useMemo(() => {
    const visible = notes
      .filter((note) => !isEmptyDaily(note))
      .filter(searchable)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    return {
      today: visible.filter((note) => new Date(note.updatedAt) >= todayStart),
      older: visible.filter((note) => new Date(note.updatedAt) < todayStart),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, query, userId, captionsByNote]);

  const pending = notes.filter((note) => note.dirty).length;

  return (
    <div className="home">
      <header className="home-header">
        <div>
          <p className="home-eyebrow">
            {new Date().toLocaleDateString('pt-BR', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </p>
          <h1>Elo Diário</h1>
        </div>
        <div className="header-actions">
          <Clock />
          <button
            type="button"
            className="icon-button"
            onClick={() => setCareOpen(true)}
            aria-label="Como você está"
            title="Como você está"
          >
            💚
          </button>
          <button type="button" className="icon-button" onClick={onSettings} aria-label="Ajustes">
            ⚙
          </button>
        </div>
      </header>

      {lastEdited && !query && (
        <button type="button" className="continue-card" onClick={() => onOpen(lastEdited.id)}>
          <span className="continue-label">Continuar de onde parei</span>
          <span className="continue-title">{noteLabel(lastEdited)}</span>
          <span className="continue-when">
            {new Date(lastEdited.updatedAt).toLocaleString('pt-BR', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        </button>
      )}

      <div className="search-row">
        <input
          className="search-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar no diário…"
        />
        <button
          type="button"
          className={syncing ? 'sync-button syncing' : 'sync-button'}
          onClick={onSync}
          disabled={syncing || !cloud}
          aria-label="Sincronizar"
        >
          {syncing ? '↻' : '⟳'}
        </button>
      </div>

      {safeMode && (
        <div className="safe-mode-banner" role="alert">
          <strong>Modo seguro</strong>
          <p className="small">
            <strong>Está tudo sincronizado.</strong> Isto é só o aviso de que este aparelho está
            guardando por um caminho alternativo — nada se perde.
          </p>
          <p className="small">
            O banco do navegador não abriu{safeReason ? ` (${safeReason})` : ''}. O app continua
            funcionando: suas páginas vão para a nuvem e ficam guardadas num backup simples aqui.
          </p>
          <p className="small">
            Isso quase sempre acontece com <strong>outra janela do Elo Diário aberta</strong>.
            Feche todas as outras e toque abaixo.
          </p>
          {onRetryStorage && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onRetryStorage}
              disabled={retrying}
            >
              {retrying ? 'Testando…' : 'Tentar o banco normal de novo'}
            </button>
          )}
          {onStartFresh && (
            <button
              type="button"
              className="btn btn-ghost safe-fresh"
              onClick={onStartFresh}
              disabled={retrying}
            >
              Criar um banco novo (conserto definitivo)
            </button>
          )}
          {retryMessage && <p className="small safe-retry-msg">{retryMessage}</p>}
        </div>
      )}

      {cloud && (syncing || progress) && (
        <div className="sync-progress" role="status" aria-live="polite">
          <div className="sync-progress-track">
            <div
              className={progress?.stage === 'done' ? 'sync-progress-fill done' : 'sync-progress-fill'}
              style={{ width: `${Math.round((progress?.fraction ?? 0.05) * 100)}%` }}
            />
          </div>
          <span className="sync-progress-label">
            {progress
              ? progress.stage === 'done'
                ? progress.pages > 0
                  ? `Pronto — ${progress.pages} página(s) atualizada(s)`
                  : 'Pronto'
                : progress.label
              : 'Conectando à nuvem'}
            {syncing && <em className="sync-dots" aria-hidden="true">…</em>}
          </span>
        </div>
      )}

      {(trashed.length > 0 || trashOpen) && (
        <button type="button" className="trash-link" onClick={() => setTrashOpen(true)}>
          🗑 Lixeira{trashed.length ? ` (${trashed.length})` : ''}
        </button>
      )}

      {backupStale && (
        <p className="backup-warning small">
          {backup
            ? `Último backup automático: há ${backupAge} dia(s). Abra o app em outro aparelho ou faça um backup em Ajustes.`
            : 'Ainda não há backup automático neste aparelho. Ele é feito sozinho uma vez por dia, ao abrir o app.'}
        </p>
      )}
      {Boolean(backup?.excludedCount) && (
        <p className="backup-warning small" role="alert">
          Backup automático incompleto: {backup?.excludedCount} página(s) ficaram fora por limite de espaço. Em ⚙ → Backup local → Exportar, a cópia manual inclui páginas e imagens.
        </p>
      )}

      <p className="sync-line">
        {!cloud
          ? 'Modo local — configure a nuvem para sincronizar.'
          : syncing
            ? 'Sincronizando…'
            : pending
              ? `${pending} página(s) aguardando envio.`
              : meta?.lastSyncedAt
                ? `Tudo sincronizado · ${new Date(meta.lastSyncedAt).toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : 'Pronto para sincronizar.'}
        {lastResult && ` · ${lastResult}`}
      </p>

      <div className="note-grid">
        <button type="button" className="new-note-card" onClick={onCreate}>
          <span>+</span>
          <p>Nova página</p>
        </button>
        {today.map((note) => (
          <NoteCard
            key={note.id}
            note={note}
            captions={captionsByNote.get(note.id) ?? []}
            searchQuery={query}
            onClick={() => onOpen(note.id)}
          />
        ))}
      </div>

      {older.length > 0 && (
        <>
          <h2 className="section-title">Antes</h2>
          <div className="note-grid">
            {older.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                captions={captionsByNote.get(note.id) ?? []}
                searchQuery={query}
                onClick={() => onOpen(note.id)}
              />
            ))}
          </div>
        </>
      )}

      {!notes.length && (
        <div className="empty-state">
          <p>Nenhuma página neste aparelho.</p>
          {cloud ? (
            <>
              <p className="muted small">
                Suas páginas ficam na nuvem. Toque abaixo para baixar o diário para este aparelho.
              </p>
              <button
                type="button"
                className="btn btn-primary empty-restore"
                onClick={onSync}
                disabled={syncing}
              >
                {syncing ? 'Baixando do diário na nuvem…' : '⬇ Baixar minhas páginas da nuvem'}
              </button>
            </>
          ) : (
            <>
              <p className="muted small">
                Toque em “Nova página” e use a caneta ou o dedo para começar a escrever.
              </p>
              <p className="muted small">
                Se você já escrevia em outro aparelho, conecte a nuvem nos Ajustes para trazer o diário.
              </p>
            </>
          )}
        </div>
      )}
      {trashOpen && (
        <TrashSheet
          notes={trashed}
          onClose={() => setTrashOpen(false)}
          onRestore={(id) => {
            onRestoreNote?.(id);
          }}
        />
      )}
      {careOpen && (
        <CareSheet
          notes={notes}
          onOpenNote={(id) => {
            setCareOpen(false);
            onOpen(id);
          }}
          onClose={() => setCareOpen(false)}
        />
      )}
    </div>
  );
}
