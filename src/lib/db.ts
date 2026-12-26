import {
  openDB,
  type IDBPDatabase,
  type IDBPTransaction,
  type StoreNames,
} from 'idb';
import type { Attachment, Note, SyncMeta } from './types';

const DB_NAME = 'elo-diario';
/** nome do banco em uso: se o antigo estiver inutilizável, o app abandona ele */
const NAME_KEY = 'elo:db-name';
const isName = (value: string) => /^elo-diario(-[a-z0-9]+)?$/.test(value);
const dbName = (): string => {
  try {
    const saved = localStorage.getItem(NAME_KEY);
    if (saved && isName(saved)) return saved;
  } catch {
    /* sem localStorage */
  }
  return DB_NAME;
};
/** versão mínima do banco (v2 = páginas + imagens + meta) */
const MIN_VERSION = 2;
/** versão usada ao criar um banco novo: com folga, para versões antigas do
 *  app (que ainda possam estar abertas) não segurarem o banco novo */
const FRESH_VERSION = 3;
const VERSION_KEY = 'elo:db-version';
const FALLBACK_KEY = 'elo:local-backup';

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;
/** conexão aberta (para poder fechá-la antes de recomeçar o banco) */
let currentDb: IDBPDatabase<Schema> | null = null;
/** transações abertas: se uma travar, é por causa delas */
const openTransactions = new Set<IDBPTransaction<Schema, StoreNames<Schema>[], 'readwrite'>>();

interface Schema {
  notes: Note;
  attachments: Attachment;
  meta: { key: string; value: unknown };
}

/* ------------------------------------------------------------------ *
 * Modo seguro: quando o banco do navegador não funciona de jeito     *
 * nenhum, o app continua utilizável guardando as páginas num backup  *
 * simples (localStorage) — e a nuvem continua sendo a fonte oficial. *
 * ------------------------------------------------------------------ */

let backend: 'idb' | 'backup' = 'idb' as 'idb' | 'backup';
let backendReason: string | null = null;

export const isStorageFallback = (): boolean => backend === 'backup';
export const getStorageFallbackReason = (): string | null => backendReason;

/** último motivo de falha do banco local (mostrado no Diagnóstico) */
let lastDbProblem: string | null = null;
export const getDbProblem = (): string | null => lastDbProblem;
/** o banco foi bloqueado por outra janela? */
let dbBlocked = false;
export const wasDbBlocked = (): boolean => dbBlocked;

interface BackupData {
  notes: Note[];
  meta: Record<string, unknown>;
}

let backup: BackupData | null = null;
/** imagens no modo seguro ficam só na memória (não cabem no backup) */
const backupAttachments = new Map<string, Attachment>();

const loadBackup = (): BackupData => {
  if (backup) return backup;
  let parsed: Partial<BackupData> = {};
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (raw) parsed = JSON.parse(raw) as Partial<BackupData>;
  } catch {
    /* backup ilegível: começa vazio */
  }
  backup = {
    notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    meta: parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {},
  };
  return backup;
};

const saveBackup = () => {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(loadBackup()));
  } catch {
    /* sem espaço: segue em memória */
  }
};

/** passa para o modo seguro (uma vez); avisa a interface */
export const switchToBackupMode = (reason: string): void => {
  if (backend === 'backup') return;
  backend = 'backup';
  backendReason = reason;
  lastDbProblem = reason;
  try {
    window.dispatchEvent(new Event('elo:storage-change'));
  } catch {
    /* sem window (testes) */
  }
};

/**
 * Sai do modo seguro e tenta o banco do navegador de novo (usado pelo aviso
 * na tela inicial quando a outra janela já foi fechada).
 */
/**
 * Testa o banco do navegador **sem sair do modo seguro** e, só se ele
 * funcionar, leva o conteúdo do backup para lá. Se falhar, nada muda — é isso
 * que faz o botão "Tentar o banco normal de novo" responder sempre.
 */
export const retryIdb = async (timeoutMs = 4000): Promise<{ ok: boolean; reason: string | null }> => {
  // 1) testa abrindo uma conexão isolada, sem mexer no estado atual
  dbPromise = null;
  closeCurrent();
  let testDb: IDBPDatabase<Schema> | null = null;
  try {
    testDb = await Promise.race([
      db(),
      new Promise<never>((_, reject) =>
        window.setTimeout(
          () => reject(new Error('o banco local não respondeu')),
          timeoutMs,
        ),
      ),
    ]);
  } catch (error) {
    dbPromise = null;
    closeCurrent();
    return {
      ok: false,
      reason: error instanceof Error ? error.message : 'banco local indisponível',
    };
  }

  // 2) funcionou: leva o que está no backup e passa a usar o banco normal
  const pendingNotes = loadBackup().notes;
  const pendingMeta = { ...loadBackup().meta };
  const pendingAttachments = [...backupAttachments.values()];
  (backend as string) = 'idb';
  backendReason = null;
  lastDbProblem = null;
  try {
    if (pendingNotes.length) {
      const existing = await testDb.getAll('notes');
      const ids = new Set(existing.map((note) => note.id));
      const missing = pendingNotes.filter((note) => !ids.has(note.id));
      if (missing.length) {
        const tx = testDb.transaction('notes', 'readwrite');
        await Promise.all(missing.map((note) => tx.objectStore('notes').put(note)));
        await tx.done;
      }
    }
    if (pendingAttachments.length) {
      const tx = testDb.transaction('attachments', 'readwrite');
      await Promise.all(pendingAttachments.map((item) => tx.objectStore('attachments').put(item)));
      await tx.done;
    }
    for (const key of Object.keys(pendingMeta)) {
      if (key === 'sync' || key === 'supabase-config') continue;
      await testDb.put('meta', { key, value: pendingMeta[key] });
    }
    backup = null;
    backupAttachments.clear();
    try {
      localStorage.removeItem(FALLBACK_KEY);
    } catch {
      /* sem localStorage */
    }
    window.dispatchEvent(new Event('elo:storage-change'));
    return { ok: true, reason: null };
  } catch (error) {
    // abriu, mas não deu para copiar: mantém o modo seguro como está
    return {
      ok: false,
      reason: error instanceof Error ? error.message : 'não consegui copiar o conteúdo',
    };
  }
};

/* ---------------------------- abertura ---------------------------- */

/** versão a usar: lê a que já existe no navegador e nunca a diminui */
const resolveVersion = async (): Promise<number> => {
  let stored = 0;
  try {
    stored = Number(localStorage.getItem(VERSION_KEY)) || 0;
  } catch {
    stored = 0;
  }
  let existing: number | null = null;
  try {
    const databases = await indexedDB.databases?.();
    existing = databases?.find((item) => item.name === dbName())?.version ?? null;
  } catch {
    existing = null;
  }
  // banco já existe: abre exatamente a versão dele (sem upgrade = sem bloqueio)
  if (existing && existing >= MIN_VERSION) return existing;
  // nada existe: cria uma versão nova, longe das versões antigas do app
  if (!existing && !stored) return FRESH_VERSION;
  return Math.max(stored, MIN_VERSION);
};

const rememberVersion = (version: number) => {
  try {
    localStorage.setItem(VERSION_KEY, String(version));
  } catch {
    /* sem localStorage: segue sem lembrar */
  }
};

const closeCurrent = () => {
  try {
    currentDb?.close();
  } catch {
    /* já fechada */
  }
  currentDb = null;
};

const db = () => {
  if (!dbPromise) {
    dbPromise = (async () => {
      const version = await resolveVersion();
      const database = await openDB<Schema>(dbName(), version, {
        upgrade(database) {
          if (!database.objectStoreNames.contains('notes')) {
            const notes = database.createObjectStore('notes', { keyPath: 'id' });
            notes.createIndex('by-updated', 'updatedAt');
          }
          if (!database.objectStoreNames.contains('attachments')) {
            const attachments = database.createObjectStore('attachments', { keyPath: 'id' });
            attachments.createIndex('by-note', 'noteId');
          }
          if (!database.objectStoreNames.contains('meta')) {
            database.createObjectStore('meta', { keyPath: 'key' });
          }
        },
        blocked() {
          // outra janela (versão antiga do app) está segurando o banco
          dbBlocked = true;
          closeCurrent();
        },
        blocking() {
          // esta conexão está segurando outra: solta na hora
          dbBlocked = true;
          closeCurrent();
        },
        terminated() {
          dbPromise = null;
          currentDb = null;
        },
      });
      rememberVersion(version);
      currentDb = database;
      dbBlocked = false;
      return database;
    })().catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
};

/** ultimo erro explicado de um jeito que o usuário entenda */
const explainDbError = (error: unknown): string => {
  const raw = error instanceof Error ? error.message : String(error);
  if (dbBlocked) return 'outra janela do Elo Diário está aberta e segura o banco local';
  return raw;
};

/**
 * Abertura com rede de segurança: se o banco não responder (janela antiga
 * segurando, migração travada, aparelho lento), tenta de novo, tenta
 * recomeçar e, no fim, cai no **modo seguro** em vez de travar o app.
 */
export const openDbSafe = async (timeoutMs = 3000) => {
  if (backend === 'backup') throw new Error('modo seguro ativo');
  const withTimeout = <T,>(promise: Promise<T>, ms: number) =>
    Promise.race([
      promise,
      new Promise<never>((_, reject) =>
        window.setTimeout(
          () =>
            reject(
              new Error(
                `o banco local não respondeu em ${Math.round(ms / 1000)}s` +
                  (openTransactions.size ? ' (há uma gravação pendente)' : ''),
              ),
            ),
          ms,
        ),
      ),
    ]);

  try {
    const database = await withTimeout(db(), timeoutMs);
    lastDbProblem = null;
    return database;
  } catch (first) {
    lastDbProblem = explainDbError(first);
    // solta o que estiver pendurado: transação presa congela tudo
    abortPendingTransactions();
    closeCurrent();
    dbPromise = null;

    try {
      const database = await withTimeout(db(), timeoutMs);
      lastDbProblem = null;
      return database;
    } catch (second) {
      lastDbProblem = explainDbError(second);
      // banco bloqueado por outra janela: recomeçar não resolve
      if (!dbBlocked) {
        try {
          await repairDb();
          const database = await withTimeout(db(), timeoutMs);
          lastDbProblem = null;
          return database;
        } catch {
          /* cai no modo seguro abaixo */
        }
      }
      const reason = lastDbProblem ?? 'banco local indisponível';
      switchToBackupMode(reason);
      throw new Error(reason);
    }
  }
};

/** aborta gravações pendentes — sem isso elas seguram o banco para sempre */
const abortPendingTransactions = () => {
  for (const tx of openTransactions) {
    try {
      tx.abort();
    } catch {
      /* já terminou */
    }
  }
  openTransactions.clear();
};

/** executa gravações numa transação rastreável (para poder abortar se travar) */
const withTx = async <T>(
  stores: StoreNames<Schema>[],
  run: (tx: IDBPTransaction<Schema, StoreNames<Schema>[], 'readwrite'>) => Promise<T>,
): Promise<T> => {
  const database = await openDbSafe();
  const tx = database.transaction(stores, 'readwrite');
  openTransactions.add(tx);
  try {
    const result = await run(tx);
    await tx.done;
    return result;
  } finally {
    openTransactions.delete(tx);
  }
};

/**
 * Recomeça o banco local: apaga o IndexedDB do app e devolve `true` quando
 * conseguiu. Usado quando a abertura fica travada (banco antigo/corrompido).
 * As páginas continuam na nuvem.
 */
export const repairDb = async (timeoutMs = 3000): Promise<boolean> => {
  abortPendingTransactions();
  closeCurrent();
  dbPromise = null;
  try {
    localStorage.removeItem(VERSION_KEY);
  } catch {
    /* sem localStorage */
  }
  try {
    const request = indexedDB.deleteDatabase(dbName());
    const done = new Promise<boolean>((resolve) => {
      request.onsuccess = () => resolve(true);
      request.onerror = () => resolve(false);
      request.onblocked = () => resolve(false);
    });
    const result = await Promise.race([
      done,
      new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), timeoutMs)),
    ]);
    dbPromise = null;
    return result;
  } catch {
    dbPromise = null;
    return false;
  }
};

/**
 * Abandona o banco atual e cria um novo, em folha.
 *
 * Serve para o caso em que o banco do navegador está **inutilizável de
 * verdade** (não abre nem com prazo, nem depois de recomeçar). Como a nuvem é
 * a fonte oficial, o app pode simplesmente começar num banco novo — sem
 * depender de conseguir apagar o antigo, o que dá errado quando uma conexão
 * presa segura o arquivo.
 */
export const startFreshDb = async (timeoutMs = 5000): Promise<{ ok: boolean; reason: string | null }> => {
  const previous = dbName();
  const next = previous === DB_NAME ? 'elo-diario-b' : DB_NAME;
  // guarda o que existe no modo seguro para levar junto
  const pendingNotes = loadBackup().notes;
  const pendingMeta = { ...loadBackup().meta };
  const pendingAttachments = [...backupAttachments.values()];

  abortPendingTransactions();
  closeCurrent();
  dbPromise = null;
  try {
    localStorage.setItem(NAME_KEY, next);
  } catch {
    return { ok: false, reason: 'o navegador não permite guardar a escolha' };
  }

  try {
    const database = await Promise.race([
      db(),
      new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error('o banco novo não abriu')), timeoutMs),
      ),
    ]);
    // banco novo funciona: passa a ser o oficial
    (backend as string) = 'idb';
    backendReason = null;
    lastDbProblem = null;
    dbBlocked = false;
    currentDb = database;
    if (pendingNotes.length) {
      const tx = database.transaction('notes', 'readwrite');
      await Promise.all(pendingNotes.map((note) => tx.objectStore('notes').put(note)));
      await tx.done;
    }
    if (pendingAttachments.length) {
      const tx = database.transaction('attachments', 'readwrite');
      await Promise.all(pendingAttachments.map((item) => tx.objectStore('attachments').put(item)));
      await tx.done;
    }
    for (const key of Object.keys(pendingMeta)) {
      if (key === 'sync' || key === 'supabase-config') continue;
      await database.put('meta', { key, value: pendingMeta[key] });
    }
    backup = null;
    backupAttachments.clear();
    try {
      localStorage.removeItem(FALLBACK_KEY);
    } catch {
      /* sem localStorage */
    }
    // limpa o banco antigo em segundo plano (se der, ótimo; se não, é ignorado)
    try {
      indexedDB.deleteDatabase(previous);
    } catch {
      /* ignora */
    }
    window.dispatchEvent(new Event('elo:storage-change'));
    return { ok: true, reason: null };
  } catch (error) {
    // não deu: volta para o banco anterior e continua no modo seguro
    try {
      localStorage.setItem(NAME_KEY, previous);
    } catch {
      /* ignora */
    }
    dbPromise = null;
    closeCurrent();
    switchToBackupMode(
      error instanceof Error ? error.message : 'não consegui criar um banco novo',
    );
    return {
      ok: false,
      reason: error instanceof Error ? error.message : 'não consegui criar um banco novo',
    };
  }
};

/** testa o banco local sem gravar nada — usado no Diagnóstico */
export const checkDb = async (): Promise<string | null> => {
  if (backend === 'backup') return backendReason ?? 'modo seguro ativo';
  try {
    await openDbSafe(3000);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'banco local indisponível';
  }
};

/* ------------------------- páginas (notes) ------------------------- */

const sortNotes = (notes: Note[]) => notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

export const getAllNotes = async (): Promise<Note[]> => {
  if (backend === 'backup') return sortNotes(loadBackup().notes);
  try {
    const database = await openDbSafe();
    return sortNotes(await database.getAll('notes'));
  } catch {
    return sortNotes(loadBackup().notes);
  }
};

export const putNote = async (note: Note): Promise<void> => {
  if (backend !== 'idb') {
    const data = loadBackup();
    data.notes = [...data.notes.filter((item) => item.id !== note.id), note];
    saveBackup();
    return;
  }
  try {
    const database = await openDbSafe();
    await database.put('notes', note);
  } catch {
    const data = loadBackup();
    data.notes = [...data.notes.filter((item) => item.id !== note.id), note];
    saveBackup();
  }
};

export const putNotes = async (notes: Note[]): Promise<void> => {
  if (!notes.length) return;
  if (backend !== 'idb') {
    const data = loadBackup();
    const map = new Map(data.notes.map((item) => [item.id, item]));
    notes.forEach((note) => map.set(note.id, note));
    data.notes = [...map.values()];
    saveBackup();
    return;
  }
  try {
    await withTx(['notes'], async (tx) => {
      const store = tx.objectStore('notes');
      await Promise.all(notes.map((note) => store.put(note)));
    });
  } catch {
    const data = loadBackup();
    const map = new Map(data.notes.map((item) => [item.id, item]));
    notes.forEach((note) => map.set(note.id, note));
    data.notes = [...map.values()];
    saveBackup();
  }
};

export const deleteNoteLocal = async (id: string): Promise<void> => {
  if (backend === 'backup') {
    const data = loadBackup();
    data.notes = data.notes.filter((note) => note.id !== id);
    saveBackup();
    return;
  }
  try {
    const database = await openDbSafe();
    await database.delete('notes', id);
  } catch {
    const data = loadBackup();
    data.notes = data.notes.filter((note) => note.id !== id);
    saveBackup();
  }
};

/* ---------------------------- meta ---------------------------- */

export const getMeta = async <T,>(key: string, fallback: T): Promise<T> => {
  if (backend === 'backup') {
    const data = loadBackup();
    return (key in data.meta ? (data.meta[key] as T) : fallback);
  }
  try {
    const database = await openDbSafe();
    const row = await database.get('meta', key);
    return row ? (row.value as T) : fallback;
  } catch {
    const data = loadBackup();
    return (key in data.meta ? (data.meta[key] as T) : fallback);
  }
};

export const setMeta = async (key: string, value: unknown): Promise<void> => {
  if (backend === 'backup') {
    const data = loadBackup();
    data.meta[key] = value;
    saveBackup();
    return;
  }
  try {
    const database = await openDbSafe();
    await database.put('meta', { key, value });
  } catch {
    const data = loadBackup();
    data.meta[key] = value;
    saveBackup();
  }
};

const defaultSyncMeta = (): SyncMeta => ({
  lastPulledAt: null,
  deviceId: crypto.randomUUID(),
  lastSyncedAt: null,
  lastError: null,
});

export const loadSyncMeta = async (): Promise<SyncMeta> => {
  const existing = await getMeta<SyncMeta | null>('sync', null);
  if (existing) return existing;
  const fresh = defaultSyncMeta();
  await setMeta('sync', fresh);
  return fresh;
};

export const saveSyncMeta = async (meta: SyncMeta): Promise<void> => setMeta('sync', meta);

/** Exporta tudo para um JSON de backup (sem credenciais). */
export const exportAll = async () => {
  const [notes, attachments] = await Promise.all([getAllNotes(), getAllAttachments()]);
  return {
    app: 'elo-diario',
    version: 2,
    exportedAt: new Date().toISOString(),
    notes,
    attachments,
  };
};

export const importAll = async (payload: unknown): Promise<number> => {
  const data = payload as { notes?: Note[]; attachments?: Attachment[] };
  if (!data || !Array.isArray(data.notes)) throw new Error('Arquivo de backup inválido.');
  const clean = data.notes.filter((note) => note && typeof note.id === 'string');
  const prepared = clean.map((note) => ({
    ...note,
    ink: Array.isArray(note.ink) ? note.ink : [],
    deleted: Boolean(note.deleted),
    dirty: true,
    serverUpdatedAt: null,
  })) as Note[];
  const attachments = Array.isArray(data.attachments)
    ? data.attachments
        .filter((item) => item && typeof item.id === 'string' && typeof item.noteId === 'string')
        .map((item) => ({ ...item, dirty: true, serverUpdatedAt: null }))
    : [];
  await putNotes(prepared);
  await putAttachments(attachments);
  return prepared.length;
};

/** Apaga tudo do aparelho — usado só nos testes. */
export const clearAll = async (): Promise<void> => {
  if (backend === 'idb') {
    try {
      const database = await db();
      await Promise.all(['notes', 'attachments', 'meta'].map((store) => database.clear(store)));
    } catch {
      /* no modo seguro abaixo */
    }
  }
  backup = { notes: [], meta: {} };
  backupAttachments.clear();
  try {
    localStorage.removeItem(FALLBACK_KEY);
  } catch {
    /* sem localStorage */
  }
};

/* ------------------------ anexos (imagens) ------------------------ */

export const getAllAttachments = async (): Promise<Attachment[]> => {
  if (backend === 'backup') return [...backupAttachments.values()];
  try {
    const database = await openDbSafe();
    return await database.getAll('attachments');
  } catch {
    return [...backupAttachments.values()];
  }
};

/** Lê apenas metadados de legenda para busca; não mantém data URLs na tela inicial. */
export const getAllAttachmentCaptions = async (): Promise<{ noteId: string; caption: string; deleted: boolean }[]> => {
  if (backend === 'backup') {
    return [...backupAttachments.values()].map(({ noteId, caption, deleted }) => ({ noteId, caption, deleted }));
  }
  try {
    const database = await openDbSafe();
    const transaction = database.transaction('attachments', 'readonly');
    const captions: { noteId: string; caption: string; deleted: boolean }[] = [];
    let cursor = await transaction.store.openCursor();
    while (cursor) {
      const { noteId, caption, deleted } = cursor.value;
      captions.push({ noteId, caption, deleted });
      cursor = await cursor.continue();
    }
    await transaction.done;
    return captions;
  } catch {
    return [...backupAttachments.values()].map(({ noteId, caption, deleted }) => ({ noteId, caption, deleted }));
  }
};

export const getAttachmentsForNote = async (noteId: string): Promise<Attachment[]> => {
  if (backend === 'backup') {
    return [...backupAttachments.values()]
      .filter((row) => row.noteId === noteId && !row.deleted)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  try {
    const database = await openDbSafe();
    const rows = await database.getAllFromIndex('attachments', 'by-note', noteId);
    return rows.filter((row) => !row.deleted).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [...backupAttachments.values()].filter((row) => row.noteId === noteId && !row.deleted);
  }
};

export const putAttachment = async (attachment: Attachment): Promise<void> => {
  if (backend === 'backup') {
    backupAttachments.set(attachment.id, attachment);
    return;
  }
  try {
    const database = await openDbSafe();
    await database.put('attachments', attachment);
  } catch {
    backupAttachments.set(attachment.id, attachment);
  }
};

export const putAttachments = async (attachments: Attachment[]): Promise<void> => {
  if (!attachments.length) return;
  if (backend === 'backup') {
    attachments.forEach((item) => backupAttachments.set(item.id, item));
    return;
  }
  try {
    await withTx(['attachments'], async (tx) => {
      const store = tx.objectStore('attachments');
      await Promise.all(attachments.map((item) => store.put(item)));
    });
  } catch {
    attachments.forEach((item) => backupAttachments.set(item.id, item));
  }
};
