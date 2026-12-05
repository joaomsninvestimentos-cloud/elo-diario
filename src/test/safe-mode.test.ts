import { describe, expect, it, vi, beforeEach } from 'vitest';

// banco do navegador quebrado de verdade: openDB sempre rejeita
vi.mock('idb', () => ({
  openDB: () => Promise.reject(new Error('banco corrompido')),
}));

import {
  getAllNotes,
  isStorageFallback,
  putNote,
  getMeta,
  setMeta,
  switchToBackupMode,
} from '../lib/db';
import { emptyNote } from '../lib/types';

const note = (id: string, title: string) =>
  ({ ...emptyNote(), id, title, body: title, userId: 'u1' }) as ReturnType<typeof emptyNote>;

describe('modo seguro com o banco do navegador quebrado', () => {
  beforeEach(() => {
    localStorage.clear();
    switchToBackupMode('banco corrompido');
  });

  it('continua guardando e lendo páginas sem o IndexedDB', async () => {
    expect(isStorageFallback()).toBe(true);
    await putNote(note('s-1', 'primeira'));
    await putNote(note('s-2', 'segunda'));
    const notes = await getAllNotes();
    expect(notes.map((item) => item.id).sort()).toEqual(['s-1', 's-2']);
  });

  it('o backup sobrevive a recarregar a página (fica no localStorage)', async () => {
    await putNote(note('s-3', 'persistente'));
    const raw = localStorage.getItem('elo:local-backup');
    expect(raw).toContain('persistente');
  });

  it('ajustes também funcionam no modo seguro', async () => {
    await setMeta('qualquer', { a: 1 });
    expect(await getMeta('qualquer', null)).toEqual({ a: 1 });
  });
});

describe('voltar do modo seguro sem perder nada', () => {
  it('as páginas escritas no modo seguro continuam existindo', async () => {
    localStorage.clear();
    switchToBackupMode('teste');
    await putNote({ ...emptyNote(), id: 'v-1', title: 'escrita no modo seguro' });
    const notes = await getAllNotes();
    expect(notes.some((note) => note.id === 'v-1')).toBe(true);
  });
});
