import { describe, expect, it } from 'vitest';
import { emptyNote } from './types';

describe('emptyNote com título', () => {
  it('nasce com o título e sujo para sincronizar', () => {
    const note = emptyNote('Sábado, 28 de novembro');
    expect(note.title).toBe('Sábado, 28 de novembro');
    expect(note.body).toBe('');
    expect(note.dirty).toBe(true);
    expect(note.deleted).toBe(false);
  });
});
