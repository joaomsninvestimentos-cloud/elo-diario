import { describe, expect, it } from 'vitest';
import { dayTitle, emptyNote } from './types';

describe('dayTitle (página do dia)', () => {
  it('usa a data por extenso em português', () => {
    const title = dayTitle(new Date(2026, 10, 28));
    expect(title).toBe('Sábado, 28 de novembro');
  });

  it('começa com maiúscula', () => {
    const title = dayTitle(new Date(2026, 0, 1));
    expect(title[0]).toBe(title[0].toUpperCase());
  });

  it('muda de dia para dia', () => {
    expect(dayTitle(new Date(2026, 0, 1))).not.toBe(dayTitle(new Date(2026, 0, 2)));
  });
});

describe('emptyNote com título', () => {
  it('nasce com o título e sujo para sincronizar', () => {
    const note = emptyNote('Sábado, 28 de novembro');
    expect(note.title).toBe('Sábado, 28 de novembro');
    expect(note.body).toBe('');
    expect(note.dirty).toBe(true);
    expect(note.deleted).toBe(false);
  });
});
