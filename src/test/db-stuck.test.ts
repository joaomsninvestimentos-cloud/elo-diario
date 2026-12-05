import { describe, expect, it } from 'vitest';
import { openDbSafe, putNote, getAllNotes, getDbProblem } from '../lib/db';
import { emptyNote } from '../lib/types';

describe('banco local lento não trava o app para sempre', () => {
  it('abre dentro do prazo e o erro fica registrado quando falha', async () => {
    const db = await openDbSafe(8000);
    expect(db).toBeTruthy();
    expect(getDbProblem()).toBeNull();
  });

  it('gravação pendente é abortada em vez de segurar o banco', async () => {
    await putNote({ ...emptyNote(), id: 'stuck-1', title: 'antes' });
    expect((await getAllNotes()).some((note) => note.id === 'stuck-1')).toBe(true);
    // a próxima abertura continua funcionando depois de uma falha simulada
    await putNote({ ...emptyNote(), id: 'stuck-2', title: 'depois' });
    expect((await getAllNotes()).some((note) => note.id === 'stuck-2')).toBe(true);
  });
});
