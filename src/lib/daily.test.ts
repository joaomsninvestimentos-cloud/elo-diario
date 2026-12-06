import { describe, expect, it } from 'vitest';
import { dayKey, dayTitle, dedupeDailyPages, dailyNoteId } from './daily';
import { emptyNote, type Note } from './types';

describe('páginas datadas escritas à mão', () => {
  const manual = (id: string, title: string, body: string) =>
    ({
      ...emptyNote(title),
      id,
      body,
      createdAt: '2026-12-05T10:00:00.000Z',
      updatedAt: '2026-12-05T10:00:00.000Z',
    }) as Note;

  it('duas páginas datadas à mão não são juntadas nem apagadas', () => {
    const notes = [
      manual('a', 'Sábado, 5 de dezembro', 'meu texto de sábado'),
      manual('b', 'Sábado, 5 de dezembro', 'outro texto, mesma data'),
    ];
    const { changed } = dedupeDailyPages(notes, 'user-1');
    expect(changed).toHaveLength(0);
  });

  it('cópia antiga da página do app ainda é consertada quando a canônica existe', () => {
    const userId = 'user-1';
    const day = new Date('2026-12-05T12:00:00.000Z');
    const id = dailyNoteId(userId, dayKey(day));
    const notes = [
      { ...manual(id, dayTitle(day), 'primeiro'), createdAt: day.toISOString() },
      { ...manual('copia-antiga', dayTitle(day), 'segundo'), createdAt: day.toISOString() },
    ];
    const { changed } = dedupeDailyPages(notes, userId);
    expect(changed.length).toBeGreaterThan(0);
  });
});
