import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkDb, clearAll, putNote, getAllNotes, repairDb } from '../lib/db';
import { emptyNote } from '../lib/types';

const note = () => ({ ...emptyNote(), id: 'r-1', title: 'teste', userId: 'u1' });

describe('recomeçar o banco local', () => {
  beforeEach(async () => {
    await clearAll();
  });

  it('banco normal responde e o teste de saúde passa', async () => {
    await putNote(note());
    expect(await checkDb()).toBeNull();
    expect((await getAllNotes()).length).toBe(1);
  });

  it('depois de recomeçar, o banco abre vazio e funcionando', async () => {
    await putNote(note());
    const ok = await repairDb();
    expect(ok).toBe(true);
    expect(await checkDb()).toBeNull();
    expect(await getAllNotes()).toHaveLength(0);
    await putNote({ ...note(), id: 'r-2' });
    expect(await getAllNotes()).toHaveLength(1);
    vi.restoreAllMocks();
  });
});
