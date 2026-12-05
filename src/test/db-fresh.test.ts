import { describe, expect, it } from 'vitest';
import { startFreshDb, isStorageFallback, getAllNotes, putNote, switchToBackupMode } from '../lib/db';
import { emptyNote } from '../lib/types';

describe('conserto definitivo: banco novo', () => {
  it('abandona o banco antigo e leva junto o que estava no modo seguro', async () => {
    localStorage.clear();
    switchToBackupMode('banco antigo travado');
    await putNote({ ...emptyNote(), id: 'f-1', title: 'só no modo seguro' });
    const before = localStorage.getItem('elo:db-name');

    const result = await startFreshDb(4000);

    expect(result.ok).toBe(true);
    expect(localStorage.getItem('elo:db-name')).not.toBe(before);
    expect(isStorageFallback()).toBe(false);
    expect((await getAllNotes()).some((note) => note.id === 'f-1')).toBe(true);
  });

  it('funciona duas vezes seguidas (alterna entre os bancos)', async () => {
    const first = localStorage.getItem('elo:db-name');
    expect((await startFreshDb(4000)).ok).toBe(true);
    expect(localStorage.getItem('elo:db-name')).not.toBe(first);
  });
});
