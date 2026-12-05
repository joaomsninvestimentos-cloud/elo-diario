import {
  openDB,
  type IDBPDatabase,
  type IDBPTransaction,
  type StoreNames,
} from 'idb';
import type { Attachment, Note, SyncMeta } from './types';

const DB_NAME = 'elo-diario';
const DB_VERSION = 2;

interface Schema {
  notes: Note;
  attachments: Attachment;
  meta: { key: string; value: unknown };
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;
/** conexão aberta (para poder fechá-la antes de recomeçar o banco) */
let currentDb: IDBPDatabase<Schema> | null = null;
/** transações abertas: se uma travar, é por causa delas */
const openTransactions = new Set<IDBPTransaction<Schema, StoreNames<Schema>[], 'readwrite'>>();

const db = () => {
  if (!dbPromise) {
    dbPromise = openDB<Schema>(DB_NAME, DB_VERSION, {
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
        // outra aba/instância está com uma versão antiga aberta: fecha a conexão
        // antiga para a migração poder acontecer (senão o app fica preso no boot)
        dbPromise?.then((database) => database.close()).catch(() => {});
        currentDb = null;
      },
    });
    dbPromise.then(
      (database) => {
        currentDb = database;
      },
      () => {},
    );
  }
  return dbPromise;
};

/**
 * Abertura com rede de segurança: se o banco local estourar o tempo
 * (migração travada por outra aba, aparelho lento), recria a conexão em vez
 * de deixar o app para sempre na tela de carregando.
 */
/** último motivo de falha do banco local (mostrado no Diagnóstico) */
let lastDbProblem: string | null = null;
/** o app já tentou se consertar sozinho nesta sessão? */
let autoRepairTried = false;

export const getDbProblem = (): string | null => lastDbProblem;

export const openDbSafe = async (timeoutMs = 10_000) => {
  const attempt = db();
  const timeout = new Promise<never>((_, reject) =>
    window.setTimeout(
      () =>
        reject(
          new Error(
            `o banco local não respondeu em ${Math.round(timeoutMs / 1000)}s` +
              (openTransactions.size ? ' (há uma gravação pendente)' : ''),
          ),
        ),
      timeoutMs,
    ),
  );
  try {
    const database = await Promise.race([attempt, timeout]);
    lastDbProblem = null;
    return database;
  } catch (error) {
    lastDbProblem = error instanceof Error ? error.message : String(error);
    // fecha o que estiver pendurado: transação presa congela todas as outras
    abortPendingTransactions();
    try {
      currentDb?.close();
    } catch {
      /* já fechada */
    }
    currentDb = null;
    dbPromise = null;
    try {
      const database = await Promise.race([db(), timeout]);
      lastDbProblem = null;
      return database;
    } catch (second) {
      // segunda falha seguida: tenta recomeçar o banco sozinho, uma vez por
      // sessão. Um banco travado deixava o app inutilizável até alguém
      // entrar no Diagnóstico e consertar na mão.
      if (!autoRepairTried) {
        autoRepairTried = true;
        try {
          if (await repairDb()) {
            const database = await Promise.race([db(), timeout]);
            lastDbProblem = null;
            return database;
          }
        } catch {
          /* segue para o erro abaixo */
        }
      }
      lastDbProblem = second instanceof Error ? second.message : String(second);
      throw second;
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
  run: (
    tx: IDBPTransaction<Schema, StoreNames<Schema>[], 'readwrite'>,
  ) => Promise<T>,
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
 * conseguiu. Usado quando a abertura fica travada (banco antigo/corrompido ou
 * outra janela segurando a conexão). As páginas continuam na nuvem.
 */
export const repairDb = async (timeoutMs = 6000): Promise<boolean> => {
  // fecha a conexão atual: sem isso o apagamento fica "bloqueado" para sempre
  try {
    currentDb?.close();
  } catch {
    /* já estava fechada */
  }
  currentDb = null;
  dbPromise = null;
  try {
    const request = indexedDB.deleteDatabase(DB_NAME);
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

/** testa o banco local sem gravar nada — usado no Diagnóstico */
export const checkDb = async (): Promise<string | null> => {
  try {
    await openDbSafe(3000);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'banco local indisponível';
  }
};

export const getAllNotes = async (): Promise<Note[]> => {
  const database = await openDbSafe();
  const notes = await database.getAll('notes');
  return notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
};

export const putNote = async (note: Note): Promise<void> => {
  const database = await openDbSafe();
  await database.put('notes', note);
};

export const putNotes = async (notes: Note[]): Promise<void> => {
  if (!notes.length) return;
  await withTx(['notes'], async (tx) => {
    const store = tx.objectStore('notes');
    await Promise.all(notes.map((note) => store.put(note)));
  });
};

export const deleteNoteLocal = async (id: string): Promise<void> => {
  const database = await openDbSafe();
  await database.delete('notes', id);
};

export const getMeta = async <T>(key: string, fallback: T): Promise<T> => {
  const database = await openDbSafe();
  const row = await database.get('meta', key);
  return row ? (row.value as T) : fallback;
};

export const setMeta = async (key: string, value: unknown): Promise<void> => {
  // tempo limite também nas gravações: se o banco local estiver travado
  // (outra aba com versão antiga), a tela não pode ficar presa em "Conectando…"
  const database = await openDbSafe();
  await database.put('meta', { key, value });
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
  const notes = await getAllNotes();
  return {
    app: 'elo-diario',
    version: 1,
    exportedAt: new Date().toISOString(),
    notes,
  };
};

export const importAll = async (payload: unknown): Promise<number> => {
  const data = payload as { notes?: Note[] };
  if (!data || !Array.isArray(data.notes)) throw new Error('Arquivo de backup inválido.');
  const clean = data.notes.filter((note) => note && typeof note.id === 'string');
  const prepared = clean.map((note) => ({
    ...note,
    ink: Array.isArray(note.ink) ? note.ink : [],
    deleted: Boolean(note.deleted),
    dirty: true,
    serverUpdatedAt: null,
  })) as Note[];
  await putNotes(prepared);
  return prepared.length;
};

/** Apaga tudo do aparelho — usado só nos testes. */
export const clearAll = async (): Promise<void> => {
  const database = await db();
  await Promise.all(['notes', 'attachments', 'meta'].map((store) => database.clear(store)));
};

/* ---------------- anexos (imagens) ---------------- */

export const getAllAttachments = async (): Promise<Attachment[]> => {
  const database = await openDbSafe();
  return database.getAll('attachments');
};

export const getAttachmentsForNote = async (noteId: string): Promise<Attachment[]> => {
  const database = await openDbSafe();
  const rows = await database.getAllFromIndex('attachments', 'by-note', noteId);
  return rows.filter((row) => !row.deleted).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
};

export const putAttachment = async (attachment: Attachment): Promise<void> => {
  const database = await openDbSafe();
  await database.put('attachments', attachment);
};

export const putAttachments = async (attachments: Attachment[]): Promise<void> => {
  if (!attachments.length) return;
  await withTx(['attachments'], async (tx) => {
    const store = tx.objectStore('attachments');
    await Promise.all(attachments.map((item) => store.put(item)));
  });
};
