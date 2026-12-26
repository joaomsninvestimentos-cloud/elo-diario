import { useRef, useState } from 'react';
import { useAuth } from '../lib/auth';
import { exportAll, importAll, putNotes } from '../lib/db';
import { lastAutoBackup, lastRestorableAutoBackup, daysSinceBackup } from '../lib/backup';
import type { SyncMeta } from '../lib/types';
import LockSettingsSection from './LockSettings';
import CloudSetup from './CloudSetup';
import DiagnoseSheet from './DiagnoseSheet';
import { BUILD_ID, hardRefresh } from '../lib/version';
import type { LockSettings } from '../lib/lock';

interface Props {
  open: boolean;
  onClose: () => void;
  meta: SyncMeta | null;
  syncing: boolean;
  onSync: () => void;
  onReload: () => void;
  lock: LockSettings | null;
  onLockChange: (settings: LockSettings | null) => void;
}

export default function SettingsSheet({
  open,
  onClose,
  meta,
  syncing,
  onSync,
  onReload,
  lock,
  onLockChange,
}: Props) {
  const { session, signOut, cloud } = useAuth();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [diagnoseOpen, setDiagnoseOpen] = useState(false);
  const [autoMessage, setAutoMessage] = useState<string | null>(null);

  if (!open) return null;

  const download = async () => {
    const payload = await exportAll();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `elo-diario-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const upload = async (file: File) => {
    try {
      const text = await file.text();
      const count = await importAll(JSON.parse(text));
      setMessage(`${count} página(s) restaurada(s).`);
      onReload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha ao restaurar o backup.');
    }
  };

  const lastBackup = lastAutoBackup();
  const restorableBackup = lastRestorableAutoBackup();
  const age = daysSinceBackup();

  /**
   * Volta o diário para a última cópia automática.
   * O que está lá agora vira histórico antes (nada se perde em silêncio).
   */
  const restoreAutoBackup = async () => {
    if (!restorableBackup) return;
    if (
      !window.confirm(
        `Voltar o diário para a cópia de ${new Date(restorableBackup.savedAt).toLocaleString('pt-BR')}?\n\n` +
          'As páginas escritas depois disso podem ficar como estavam na cópia. O texto atual continua no Histórico de cada página.',
      )
    ) {
      return;
    }
    const { rememberVersion } = await import('../lib/history');
    const { getAllNotes } = await import('../lib/db');
    const current = await getAllNotes();
    current.forEach((note) => rememberVersion(note));
    await putNotes(restorableBackup.notes.map((note) => ({ ...note, dirty: true })));
    setAutoMessage('Cópia restaurada. Sincronizando com a nuvem…');
    onReload();
  };

  const lastSync = meta?.lastSyncedAt
    ? new Date(meta.lastSyncedAt).toLocaleString('pt-BR')
    : 'nunca';

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-handle" />
        <h2>Conta e backup</h2>

        <CloudSetup onChanged={onReload} />

        <section className="sheet-section">
          <h3>Conta</h3>
          <p className="muted">{session?.user.email ?? 'Sem sessão'}</p>
          <p className="muted small">
            Nuvem: {cloud ? 'configurada' : 'não configurada'} · Última sincronização: {lastSync}
          </p>
          {meta?.lastError && <p className="form-error small">Último erro: {meta.lastError}</p>}
          <div className="row-buttons">
            <button type="button" className="btn btn-ghost" onClick={onSync} disabled={syncing || !cloud}>
              {syncing ? 'Sincronizando…' : 'Sincronizar agora'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={signOut}>
              Sair
            </button>
          </div>
        </section>

        <LockSettingsSection
          settings={lock}
          onChange={onLockChange}
          userEmail={session?.user.email}
        />

        <section className="sheet-section">
          <h3>Backup local</h3>
          <p className="muted small">
            Exporte páginas e imagens anexadas em um arquivo JSON. A cópia manual é completa;
            não contém senha nem credenciais.
          </p>
          <div className="row-buttons">
            <button type="button" className="btn btn-ghost" onClick={download}>
              Exportar
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
              Restaurar
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) upload(file);
              event.target.value = '';
            }}
          />
          {message && <p className="form-info small">{message}</p>}

          <h3 style={{ marginTop: 18 }}>Backup automático</h3>
          <p className="muted small">
            Feito sozinho, uma vez por dia, ao abrir o app. Ficam as 3 últimas cópias neste
            aparelho — sem imagens, por causa do espaço. A exportação manual inclui os anexos.
          </p>
          <p className="muted small">
            {lastBackup
              ? `Última cópia: ${new Date(lastBackup.savedAt).toLocaleString('pt-BR')} · ${lastBackup.count} página(s)` +
                (lastBackup.excludedCount ? ` · ${lastBackup.excludedCount} fora do limite` : '') +
                (age !== null ? ` · há ${age} dia(s)` : '')
              : 'Ainda não houve cópia automática neste aparelho.'}
          </p>
          {Boolean(lastBackup?.excludedCount) && (
            <p className="form-error small" role="alert">
              Esta cópia automática está incompleta: {lastBackup?.excludedCount} página(s) ficaram fora por limite de espaço. Use Exportar para salvar o diário completo, incluindo imagens.
            </p>
          )}
          {restorableBackup && (
            <div className="row-buttons">
              <button type="button" className="btn btn-ghost" onClick={restoreAutoBackup}>
                Voltar a uma cópia automática
              </button>
            </div>
          )}
          {autoMessage && <p className="form-info small">{autoMessage}</p>}
        </section>

        <section className="sheet-section">
          <h3>Versão do app</h3>
          <p className="muted small">
            {BUILD_ID} · se algo parecer desatualizado, force a atualização:
          </p>
          <button type="button" className="btn btn-ghost" onClick={hardRefresh}>
            Atualizar o app agora
          </button>
        </section>

        <section className="sheet-section">
          <h3 className="sheet-label">Diagnóstico</h3>
          <p className="sheet-sub">
            Se uma página não aparece em outro aparelho, veja aqui o que ainda falta enviar.
          </p>
          <button type="button" className="btn btn-ghost" onClick={() => setDiagnoseOpen(true)}>
            Ver diagnóstico deste aparelho
          </button>
        </section>

        <button type="button" className="btn btn-primary" onClick={onClose}>
          Fechar
        </button>

        {diagnoseOpen && (
          <DiagnoseSheet
            userId={session?.user.id ?? null}
            onClose={() => setDiagnoseOpen(false)}
            onSync={onSync}
          />
        )}
      </div>
    </div>
  );
}
