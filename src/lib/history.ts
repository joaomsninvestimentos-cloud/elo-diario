/**
 * Histórico de versões — a rede de segurança contra perda de texto.
 *
 * Cada vez que o texto de uma página muda de forma relevante, a versão
 * **anterior** é guardada aqui antes de ser substituída. Se algo sumir (bug,
 * sincronização, toque errado), dá para voltar.
 *
 * Guarda no aparelho (localStorage), com limite de tamanho e de idade.
 * Nada é enviado para fora.
 */
import type { Note } from './types';

const KEY = 'elo:history';
const MAX_PER_NOTE = 20;
const MAX_NOTES = 60;
/** versões com mais de 30 dias são descartadas */
const MAX_AGE_DAYS = 30;

export interface HistoryEntry {
  id: string;
  noteId: string;
  title: string;
  body: string;
  /** quando a versão foi substituída */
  savedAt: string;
}

type HistoryMap = Record<string, HistoryEntry[]>;

const read = (): HistoryMap => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as HistoryMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const write = (data: HistoryMap) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // sem espaço: descarta o histórico mais antigo e tenta de novo
    const trimmed = prune(data, true);
    try {
      localStorage.setItem(KEY, JSON.stringify(trimmed));
    } catch {
      /* desiste: o app continua funcionando sem histórico */
    }
  }
};

const prune = (data: HistoryMap, aggressive = false): HistoryMap => {
  const limit = Date.now() - MAX_AGE_DAYS * 86_400_000;
  const out: HistoryMap = {};
  for (const [noteId, entries] of Object.entries(data)) {
    const fresh = entries
      .filter((entry) => new Date(entry.savedAt).getTime() >= limit)
      .slice(0, aggressive ? 5 : MAX_PER_NOTE);
    if (fresh.length) out[noteId] = fresh;
  }
  // no máximo MAX_NOTES páginas com histórico; as mais recentes ficam
  const ids = Object.keys(out);
  if (ids.length > (aggressive ? 15 : MAX_NOTES)) {
    ids
      .sort((a, b) => (out[b][0]?.savedAt ?? '').localeCompare(out[a][0]?.savedAt ?? ''))
      .slice(aggressive ? 15 : MAX_NOTES)
      .forEach((id) => delete out[id]);
  }
  return out;
};

/** guarda a versão atual de uma página antes de ela ser alterada */
export const rememberVersion = (note: Pick<Note, 'id' | 'title' | 'body'>): void => {
  const data = read();
  const entries = data[note.id] ?? [];
  const last = entries[0];
  // só registra quando o texto (ou o título) realmente mudou
  if (last && last.title === note.title && last.body === note.body) return;
  // e ignora versões vazias: elas não ajudam em nada
  if (!note.title.trim() && !note.body.trim()) return;
  const entry: HistoryEntry = {
    id: crypto.randomUUID(),
    noteId: note.id,
    title: note.title,
    body: note.body,
    savedAt: new Date().toISOString(),
  };
  data[note.id] = [entry, ...entries].slice(0, MAX_PER_NOTE);
  write(prune(data));
};

/** versões guardadas de uma página (mais recente primeiro) */
export const versionsOf = (noteId: string): HistoryEntry[] => {
  const data = read();
  return (data[noteId] ?? []).slice().sort((a, b) => b.savedAt.localeCompare(a.savedAt));
};

/** quantas páginas têm histórico */
export const notesWithHistory = (): number => Object.keys(read()).length;

/** devolve a versão ao editor (o texto volta como está salvo) */
export const restoreVersion = (entry: HistoryEntry): { title: string; body: string } => ({
  title: entry.title,
  body: entry.body,
});

export const clearHistory = (noteId?: string): void => {
  if (!noteId) {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignora */
    }
    return;
  }
  const data = read();
  delete data[noteId];
  write(data);
};

export const HISTORY_KEY = KEY;
