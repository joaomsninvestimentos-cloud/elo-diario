/**
 * Backup automático — uma cópia do diário por dia, no próprio aparelho.
 * As imagens não entram por causa do limite local; o backup manual JSON inclui
 * páginas e anexos sem corte.
 */
import type { Note } from './types';

const KEY = 'elo:auto-backup';
const MAX_COPIES = 3;
/** limite aproximado por cópia, em unidades UTF-16 do localStorage */
const MAX_BYTES = 1_400_000;

export interface AutoBackup {
  savedAt: string;
  /** dia no formato 2026-12-06 */
  day: string;
  /** quantidade preservada (compatível com backups antigos) */
  count: number;
  /** páginas que ficaram de fora por limite de espaço; ausente em cópias antigas */
  excludedCount?: number;
  notes: Note[];
}

const readAll = (): AutoBackup[] => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AutoBackup[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeAll = (copies: AutoBackup[]): boolean => {
  try {
    localStorage.setItem(KEY, JSON.stringify(copies));
    return true;
  } catch {
    return false;
  }
};

export const dayOf = (date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const copySize = (copy: AutoBackup): number => JSON.stringify(copy).length;

/**
 * Faz a cópia do dia (uma vez só). Se não couber tudo, preserva primeiro as
 * páginas mais recentes e grava excludedCount para nunca esconder o corte.
 */
export const runAutoBackup = (notes: Note[], now = new Date()): boolean => {
  const alive = notes
    .filter((note) => !note.deleted)
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt));
  if (!alive.length) return false;

  const day = dayOf(now);
  const copies = readAll();
  if (copies.some((copy) => copy.day === day)) return false;

  // só o essencial: texto e desenho (imagens ficam de fora por causa do espaço)
  const slim: Note[] = alive.map((note) => ({ ...note, dirty: false }));
  const base = { savedAt: now.toISOString(), day };
  let low = 0;
  let high = slim.length;
  let best: AutoBackup = { ...base, count: 0, excludedCount: slim.length, notes: [] };

  // Maior prefixo possível dentro do teto. A busca binária evita serializar
  // milhares de combinações quando o diário cresce.
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const included = slim.slice(0, mid);
    const candidate: AutoBackup = {
      ...base,
      count: included.length,
      excludedCount: slim.length - included.length,
      notes: included,
    };
    if (copySize(candidate) <= MAX_BYTES) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  const older = copies.filter((copy) => copy.day !== day).slice(0, MAX_COPIES - 1);
  let attempt = best;
  while (true) {
    if (writeAll([attempt, ...older])) return true;
    if (!attempt.notes.length) return false; // falha atômica: as cópias anteriores ficam intactas
    const included = attempt.notes.slice(0, Math.floor(attempt.notes.length / 2));
    attempt = {
      ...attempt,
      notes: included,
      count: included.length,
      excludedCount: slim.length - included.length,
    };
  }
};

export const autoBackups = (): AutoBackup[] =>
  readAll()
    .slice()
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));

/** Cópia mais recente com pelo menos uma página que possa ser restaurada. */
export const lastRestorableAutoBackup = (): AutoBackup | null =>
  autoBackups().find((copy) => copy.notes.length > 0) ?? null;

export const lastAutoBackup = (): AutoBackup | null => autoBackups()[0] ?? null;

/** dias desde a última tentativa de cópia (null quando nunca houve) */
export const daysSinceBackup = (now = new Date()): number | null => {
  const last = lastAutoBackup();
  if (!last) return null;
  const diff = now.getTime() - new Date(last.savedAt).getTime();
  return Math.max(0, Math.floor(diff / 86_400_000));
};

export const clearAutoBackups = (): void => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignora */
  }
};

export const AUTO_BACKUP_KEY = KEY;
export const AUTO_BACKUP_MAX_BYTES = MAX_BYTES;
