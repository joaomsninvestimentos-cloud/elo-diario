import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from './lib/auth';
import {
  getAllNotes,
  getAllAttachmentCaptions,
  putNote,
  putNotes,
  loadSyncMeta,
  saveSyncMeta,
  isStorageFallback,
  getStorageFallbackReason,
  retryIdb,
  startFreshDb,
} from './lib/db';
import { dailyNote, dayKey, dedupeDailyPages, isTodayPage, looksAutoTitled } from './lib/daily';
import { emptyNote, type Note, type SyncMeta } from './lib/types';
import { syncNow, type SyncProgress } from './lib/sync';
import { rememberVersion } from './lib/history';
import { runAutoBackup } from './lib/backup';
import LoginScreen from './screens/LoginScreen';
import HomeScreen from './screens/HomeScreen';
import EditorScreen from './screens/EditorScreen';
import SettingsSheet from './components/SettingsSheet';
import LockScreen from './screens/LockScreen';
import { loadLock, disableLock, type LockSettings } from './lib/lock';

type View = { name: 'home' } | { name: 'editor'; id: string };

export default function App() {
  const { session, loading, cloud, signOut } = useAuth();
  const [notes, setNotes] = useState<Note[]>([]);
  const [attachmentCaptions, setAttachmentCaptions] = useState<{ noteId: string; caption: string; deleted: boolean }[]>([]);
  const userId = session?.user.id;
  const [meta, setMeta] = useState<SyncMeta | null>(null);
  const [view, setView] = useState<View>({ name: 'home' });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [safeMode, setSafeMode] = useState(isStorageFallback());
  const [safeReason, setSafeReason] = useState<string | null>(getStorageFallbackReason());
  const [retrying, setRetrying] = useState(false);
  const [retryMessage, setRetryMessage] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [lock, setLock] = useState<LockSettings | null>(null);
  const [locked, setLocked] = useState(false);
  const [lockReady, setLockReady] = useState(false);
  const syncTimer = useRef<number | null>(null);
  const revision = useRef(0);
  const hiddenAt = useRef<number | null>(null);
  /** a primeira sincronização já rodou? (evita criar página repetida) */
  const firstSyncRef = useRef(false);
  const progressTimer = useRef<number | null>(null);
  /** espelho das notas para ler a versão atual dentro de callbacks estáveis */
  const notesRef = useRef<Note[]>([]);
  notesRef.current = notes;

  /**
   * Relê o banco local. Uma leitura que começou antes de uma gravação mais nova
   * é descartada (senão uma página recém-criada "sumiria" da tela).
   */
  const refresh = useCallback(async () => {
    const stamp = ++revision.current;
    try {
      const [stored, storedMeta, captions] = await Promise.all([
        getAllNotes(),
        loadSyncMeta(),
        getAllAttachmentCaptions(),
      ]);
      if (stamp !== revision.current) return;
      setNotes(stored);
      setMeta(storedMeta);
      setAttachmentCaptions(captions);
    } catch (error) {
      // banco local com problema não pode deixar o app na tela de carregando
      console.error('[elo] falha ao ler o banco local', error);
      if (stamp === revision.current) setNotes([]);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  /** conserto definitivo: abandona o banco quebrado e começa um novo */
  const startFresh = useCallback(async () => {
    if (
      !window.confirm(
        'Começar um banco novo neste aparelho?\n\nO app deixa de usar o banco antigo (que está travado) e cria um em folha. Suas páginas vêm da nuvem na sincronização.',
      )
    ) {
      return;
    }
    setRetrying(true);
    setRetryMessage(null);
    try {
      const { ok, reason } = await startFreshDb();
      setSafeMode(!ok);
      setSafeReason(ok ? null : (reason ?? getStorageFallbackReason()));
      setRetryMessage(
        ok
          ? 'Banco novo criado e funcionando. Vou recarregar…'
          : `Ainda não deu (${reason ?? 'erro'}). Tente "Recomeçar o banco" no Diagnóstico.`,
      );
      if (ok) {
        await refresh();
        window.setTimeout(() => window.location.reload(), 1200);
      }
    } finally {
      setRetrying(false);
    }
  }, [refresh]);

  /**
   * Repara páginas do dia duplicadas criadas antes desta correção:
   * junta o texto numa só e manda as outras para a lixeira (sincroniza).
   */
  const repairRef = useRef(false);
  useEffect(() => {
    if (!userId || !notes.length) return;
    const preferredId = notes.find((note) => isTodayPage(note, userId))?.id;
    const { notes: fixed, changed } = dedupeDailyPages(notes, userId, undefined, preferredId);
    if (!changed.length) {
      repairRef.current = true;
      return;
    }
    // roda quantas vezes for preciso (inclusive depois da sincronização trazer cópias)
    revision.current += 1;
    putNotes(changed).then(() => {
      repairRef.current = true;
      setNotes(fixed);
    });
  }, [notes, userId]);


  // carrega a configuração de bloqueio antes de mostrar qualquer conteúdo
  useEffect(() => {
    loadLock().then((stored) => {
      setLock(stored);
      setLocked(Boolean(stored?.enabled));
      setLockReady(true);
    });
  }, []);

  /**
   * Trava o app ao voltar do segundo plano depois do tempo configurado.
   * "Só ao fechar" (0) trava em toda saída do app.
   */
  useEffect(() => {
    const onVisibility = () => {
      if (!lock?.enabled) return;
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        return;
      }
      const away = hiddenAt.current ? Date.now() - hiddenAt.current : 0;
      // avisos do sistema (notificação, permissão) escondem a janela por
      // instantes: não valem como "saí do app"
      if (away < 2_000) {
        hiddenAt.current = null;
        return;
      }
      const limit = lock.autoLockMinutes * 60_000;
      // 0 = travar em toda saída real do app
      if (lock.autoLockMinutes === 0 || away >= limit) setLocked(true);
      hiddenAt.current = null;
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [lock]);

  // escuta o botão voltar do Android
  useEffect(() => () => {
    if (progressTimer.current) window.clearTimeout(progressTimer.current);
  }, []);

  // o banco do navegador pode cair a qualquer momento: a tela avisa na hora
  useEffect(() => {
    const sync = () => {
      setSafeMode(isStorageFallback());
      setSafeReason(getStorageFallbackReason());
    };
    window.addEventListener('elo:storage-change', sync);
    sync();
    return () => window.removeEventListener('elo:storage-change', sync);
  }, []);

  /** tenta voltar ao banco normal depois que a janela antiga foi fechada */
  const retryStorage = useCallback(async () => {
    setRetrying(true);
    setRetryMessage(null);
    try {
      const { ok, reason } = await retryIdb();
      setSafeMode(!ok);
      setSafeReason(ok ? null : (reason ?? getStorageFallbackReason()));
      setRetryMessage(
        ok
          ? 'Banco normal de volta — o aviso vai sumir.'
          : `Ainda não deu (${reason ?? 'banco indisponível'}). Feche as outras janelas do app e tente de novo.`,
      );
      if (ok) await refresh();
    } catch (error) {
      setRetryMessage(
        `Ainda não deu (${error instanceof Error ? error.message : 'erro'}). Tente de novo.`,
      );
    } finally {
      setRetrying(false);
    }
  }, [refresh]);

  useEffect(() => {
    const onPop = () => {
      setView({ name: 'home' });
      void refresh();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [refresh]);

  const runSync = useCallback(async () => {
    if (!session?.user.id || !cloud) return;
    setSyncing(true);
    setLastResult(null);
    setProgress(null);
    let result;
    try {
      result = await syncNow(session.user.id, (next) => setProgress(next));
    } catch (error) {
      // nada pode deixar o botão girando para sempre
      setSyncing(false);
      setProgress(null);
      setLastResult(`erro: ${error instanceof Error ? error.message : 'falha ao sincronizar'}`);
      return;
    }
    await refresh();
    setSyncing(false);
    firstSyncRef.current = true;
    // deixa o "Pronto" visível por um instante antes de sumir
    progressTimer.current = window.setTimeout(() => setProgress(null), 900);
    if (result.error) setLastResult(`erro: ${result.error}`);
    else if (result.trashConflicts)
      setLastResult(`${result.trashConflicts} página(s) mudaram na lixeira em outro aparelho; mantive o estado já salvo na nuvem`);
    else if (result.oversize)
      setLastResult(
        `${result.incoming ? `${result.incoming} novidade(s) · ` : ''}${result.oversize} imagem(ns) grande(s) demais ficaram só neste aparelho`,
      );
    else if (result.incoming) setLastResult(`${result.incoming} novidade(s) de outro aparelho`);
    else setLastResult('Tudo sincronizado');
  }, [session, cloud, refresh]);

  // sincroniza ao abrir, ao voltar o foco e a cada 30s enquanto o app estiver visível
  useEffect(() => {
    if (!session || !cloud) return;
    runSync();
    const onVisible = () => {
      if (document.visibilityState === 'visible') runSync();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', runSync);
    window.addEventListener('focus', runSync);
    syncTimer.current = window.setInterval(() => {
      if (document.visibilityState === 'visible') runSync();
    }, 30_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', runSync);
      window.removeEventListener('focus', runSync);
      if (syncTimer.current) window.clearInterval(syncTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, cloud]);

  const saveNote = useCallback(
    async (note: Note) => {
      // a versão que está no aparelho vira histórico antes de ser substituída
      const previous = notesRef.current.find((item) => item.id === note.id);
      if (previous && (previous.body !== note.body || previous.title !== note.title)) {
        rememberVersion(previous);
      }
      revision.current += 1;
      await putNote({ ...note, dirty: true });
      setNotes((prev) => {
        const rest = prev.filter((item) => item.id !== note.id);
        return [note, ...rest].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      });
      const current = await loadSyncMeta();
      await saveSyncMeta({ ...current, lastError: null });
    },
    [],
  );

  /**
   * Salva no aparelho e já empurra para a nuvem, sem esperar o ciclo de 60s.
   * É o que o botão "Salvar" do editor chama.
   */
  const saveNoteNow = useCallback(
    async (note: Note) => {
      await saveNote(note);
      if (!session?.user.id || !cloud) return;
      const result = await syncNow(session.user.id);
      await refresh();
      if (result.error) setLastResult(`erro: ${result.error}`);
      else if (result.trashConflicts)
        setLastResult(`${result.trashConflicts} página(s) mudaram na lixeira em outro aparelho; mantive o estado já salvo na nuvem`);
      else if (result.incoming) setLastResult(`${result.incoming} novidade(s) de outro aparelho`);
      else setLastResult('Tudo sincronizado · nada novo');
      if (result.error) throw new Error(result.error);
    },
    [saveNote, session, cloud, refresh],
  );

  /** cria a página do dia com id determinístico (sem duplicar entre aparelhos) */
  const createDaily = useCallback(async () => {
    const note = dailyNote(userId ?? 'local');
    revision.current += 1;
    await putNote(note);
    setNotes((prev) => [note, ...prev.filter((item) => item.id !== note.id)]);
  }, [userId]);

  const createNote = useCallback(async (title = '', open = true) => {
    const note = emptyNote(title);
    revision.current += 1;
    await putNote(note);
    setNotes((prev) => [note, ...prev]);
    if (!open) return;
    setView({ name: 'editor', id: note.id });
    window.history.pushState({ note }, '');
  }, []);

  /**
   * Ao abrir o app: se ainda não existe a página de hoje, ela é criada
   * com a data no título. Se já existe, nada acontece.
   */
  const dailyRef = useRef(false);
  useEffect(() => {
    if (dailyRef.current || loading) return;
    // numa instalação nova a lista local chega vazia: esperar a primeira
    // sincronização evita criar uma página do dia que já existe na nuvem
    if (userId && cloud && !firstSyncRef.current) return;
    dailyRef.current = true;
    const key = dayKey();
    // se você apagou a página de hoje de propósito, ela não volta sozinha
    if (localStorage.getItem('elo:daily-skipped') === key) return;
    if (userId && notes.some((note) => !note.deleted && isTodayPage(note, userId))) return;
    // migração: se já existe uma página do dia criada antes da correção, não cria outra
    if (notes.some((note) => !note.deleted && looksAutoTitled(note))) return;
    createDaily();
  }, [loading, notes, createNote]);

  const openNote = (id: string) => {
    setView({ name: 'editor', id });
    window.history.pushState({ id }, '');
  };

  // backup automático: uma cópia por dia, sem atrapalhar o uso
  useEffect(() => {
    if (loading || !notes.length) return;
    try {
      runAutoBackup(notes);
    } catch {
      /* backup nunca pode travar o app */
    }
  }, [loading, notes]);

  /** tira a página da lixeira (volta para a lista) */
  const restoreNote = async (id: string) => {
    const note = notes.find((item) => item.id === id);
    if (!note) return;
    const now = new Date().toISOString();
    revision.current += 1;
    const previousStateAt = Date.parse(note.deletedStateAt || note.serverUpdatedAt || note.updatedAt);
    const stateAt = new Date(Math.max(Date.parse(now), Number.isFinite(previousStateAt) ? previousStateAt + 1 : 0)).toISOString();
    await putNote({ ...note, deleted: false, deletedStateAt: stateAt, dirty: true, updatedAt: stateAt });
    await refresh();
    setLastResult('Página restaurada da lixeira');
  };

  const deleteNote = async (id: string) => {
    const note = notes.find((item) => item.id === id);
    if (!note) return;
    rememberVersion(note);
    const now = new Date().toISOString();
    // apagar a página do dia não a recria ao reabrir o app
    if (looksAutoTitled(note)) localStorage.setItem('elo:daily-skipped', dayKey());
    const previousStateAt = Date.parse(note.deletedStateAt || note.serverUpdatedAt || note.updatedAt);
    const stateAt = new Date(Math.max(Date.parse(now), Number.isFinite(previousStateAt) ? previousStateAt + 1 : 0)).toISOString();
    const trashed: Note = { ...note, deleted: true, deletedStateAt: stateAt, dirty: true, updatedAt: stateAt };
    revision.current += 1;
    await putNote(trashed);
    setNotes((prev) => prev.filter((item) => item.id !== id));
    setView({ name: 'home' });
    window.history.back();
  };

  // rede de segurança: nunca ficar preso na tela de carregando
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!lockReady) setLockReady(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [lockReady]);

  if (loading || !lockReady) {
    return (
      <div className="boot-screen">
        <span className="brand-mark">é</span>
        <p>Carregando…</p>
      </div>
    );
  }

  if (locked && lock) {
    return (
      <LockScreen
        settings={lock}
        onUnlock={() => setLocked(false)}
        onForgot={async () => {
          // sem o PIN, o acesso é refeito: desliga o bloqueio e pede o login de novo
          if (
            !window.confirm(
              'Sem o PIN, o bloqueio será desligado e você entrará de novo na sua conta. Continuar?',
            )
          ) {
            return;
          }
          await disableLock();
          setLock(null);
          setLocked(false);
          // refaz o acesso pela conta (quando há nuvem configurada)
          if (cloud) await signOut();
        }}
      />
    );
  }

  if (cloud && !session) return <LoginScreen onCloudChange={() => window.location.reload()} />;

  const activeNote =
    view.name === 'editor' ? notes.find((item) => item.id === view.id) ?? null : null;

  return (
    <div className="app-shell">
      {view.name === 'editor' && activeNote ? (
        <EditorScreen
          key={activeNote.id}
          note={activeNote}
          onSave={saveNote}
          onSaveNow={saveNoteNow}
          onBack={() => {
            setView({ name: 'home' });
            window.history.back();
            if (cloud) runSync();
          }}
          onDelete={deleteNote}
          onRestoreVersion={(title, body) => {
            const now = new Date().toISOString();
            const current = notesRef.current.find((item) => item.id === activeNote.id);
            if (!current) return;
            rememberVersion(current);
            void saveNote({ ...current, title, body, titleAt: now, bodyAt: now, updatedAt: now });
            setLastResult('Versão anterior restaurada');
          }}
        />
      ) : (
        <HomeScreen
          notes={notes.filter((note) => !note.deleted)}
          attachmentCaptions={attachmentCaptions}
          meta={meta}
          syncing={syncing}
          progress={progress}
          safeMode={safeMode}
          safeReason={safeReason}
          retrying={retrying}
          retryMessage={retryMessage}
          onRetryStorage={retryStorage}
          onStartFresh={startFresh}
          trashed={notes.filter((note) => note.deleted)}
          userId={session?.user.id ?? null}
          onRestoreNote={restoreNote}
          cloud={cloud}
          lastResult={lastResult}
          onOpen={openNote}
          onCreate={() => createNote()}
          onSync={runSync}
          onSettings={() => setSettingsOpen(true)}
        />
      )}

      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        meta={meta}
        syncing={syncing}
        onSync={runSync}
        onReload={refresh}
        lock={lock}
        onLockChange={(next) => {
          setLock(next);
          if (!next) setLocked(false);
        }}
      />
    </div>
  );
}
