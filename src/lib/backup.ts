/**
 * Backup automático — uma cópia do diário por dia, no próprio aparelho.
 *
 * O backup manual (Ajustes → exportar) depende de a pessoa lembrar. Este roda
 * sozinho uma vez por dia, guarda as últimas cópias e permite voltar tudo de
 * uma vez se algo der muito errado.
 *
 * Nada é enviado para fora.
 */
import type { Note } from './types';

const KEY = 'elo:auto-backup';
const MAX_COPIES = 3;
/** tamanho máximo de cada cópia (o navegador tem pouco espaço em localStorage) */
const MAX_BYTES = 1_400_000;

export interface AutoBackup {
  savedAt: string;
  /** dia no formato 2026-12-06 */
  day: string;
  count: number;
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

/**
 * Faz a cópia do dia (uma vez só). Devolve `true` quando realmente gravou.
 * Falha em silêncio: backup nunca pode atrapalhar o uso do app.
 */
export const runAutoBackup = (notes: Note[], now = new Date()): boolean => {
  const alive = notes.filter((note) => !note.deleted);
  if (!alive.length) return false;

  const day = dayOf(now);
  const copies = readAll();
  if (copies.some((copy) => copy.day === day)) return false;

  // só o essencial: texto e desenho (imagens ficam de fora por causa do espaço)
  const slim: Note[] = alive.map((note) => ({ ...note, dirty: false }));
  const candidate: AutoBackup = {
    savedAt: now.toISOString(),
    day,
    count: slim.length,
    notes: slim,
  };

  // se não couber, guarda as páginas mais recentes até caber
  let notes_ = candidate.notes;
  let attempt = candidate;
  while (notes_.length > 1 && JSON.stringify(attempt).length > MAX_BYTES) {
    notes_ = notes_.slice(0, Math.max(1, Math.floor(notes_.length / 2)));
    attempt = { ...candidate, notes: notes_, count: notes_.length };
  }
  if (JSON.stringify(attempt).length > MAX_BYTES) return false;

  const next = [attempt, ...copies.filter((copy) => copy.day !== day)].slice(0, MAX_COPIES);
  if (!writeAll(next)) {
    // sem espaço: tenta manter só a cópia nova
    return writeAll([attempt]);
  }
  return true;
};

export const autoBackups = (): AutoBackup[] =>
  readAll()
    .slice()
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));

export const lastAutoBackup = (): AutoBackup | null => autoBackups()[0] ?? null;

/** dias desde o último backup (null quando nunca houve) */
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
