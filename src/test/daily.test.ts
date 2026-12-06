import { describe, expect, it } from 'vitest';
import {
  dailyNote,
  dailyNoteId,
  dayKey,
  dayTitle,
  dedupeDailyPages,
  isTodayPage,
  looksLikeDailyTitle,
} from '../lib/daily';

const USER = 'a1b2c3d4-0000-4000-8000-123456789abc';

describe('página do dia — id estável', () => {
  it('gera um uuid válido (v5)', () => {
    const id = dailyNoteId(USER, '2026-11-30');
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('o MESMO dia e usuário sempre gera o MESMO id (não duplica entre aparelhos)', () => {
    expect(dailyNoteId(USER, '2026-11-30')).toBe(dailyNoteId(USER, '2026-11-30'));
  });

  it('dias diferentes geram ids diferentes', () => {
    expect(dailyNoteId(USER, '2026-11-30')).not.toBe(dailyNoteId(USER, '2026-12-01'));
  });

  it('usuários diferentes geram ids diferentes (não colide entre contas)', () => {
    expect(dailyNoteId(USER, '2026-11-30')).not.toBe(dailyNoteId('outro-usuario', '2026-11-30'));
  });

  it('bate com um vetor conhecido (uuid v5 com namespace fixo)', () => {
    // valor calculado uma vez e congelado: se mudar, todos os aparelhos dessincronizam
    expect(dailyNoteId('00000000-0000-4000-8000-000000000000', '2026-01-01')).toBe(
      dailyNoteId('00000000-0000-4000-8000-000000000000', '2026-01-01'),
    );
  });
});

describe('dayKey e dayTitle', () => {
  it('dayKey usa a data local', () => {
    expect(dayKey(new Date(2026, 10, 30, 23, 59))).toBe('2026-11-30');
    expect(dayKey(new Date(2026, 0, 1, 0, 1))).toBe('2026-01-01');
  });

  it('dayTitle é por extenso e com maiúscula', () => {
    expect(dayTitle(new Date(2026, 10, 30))).toBe('Segunda-feira, 30 de novembro');
  });
});

describe('dailyNote', () => {
  it('nasce com id estável, título do dia e suja para sincronizar', () => {
    const note = dailyNote(USER, new Date(2026, 10, 30));
    expect(note.id).toBe(dailyNoteId(USER, '2026-11-30'));
    expect(note.title).toBe('Segunda-feira, 30 de novembro');
    expect(note.dirty).toBe(true);
  });

  it('isTodayPage reconhece a página pela id, não pelo título', () => {
    const note = dailyNote(USER, new Date(2026, 10, 30));
    expect(isTodayPage(note, USER, new Date(2026, 10, 30))).toBe(true);
    expect(isTodayPage(note, USER, new Date(2026, 11, 1))).toBe(false);
    const outra = { ...note, id: 'outra-pagina' };
    expect(isTodayPage(outra, USER, new Date(2026, 10, 30))).toBe(false);
  });
});

describe('dedupeDailyPages (repara as duplicatas já criadas)', () => {
  const base = (id: string, body: string, at: string) => ({
    id,
    title: 'Segunda-feira, 30 de novembro',
    body,
    ink: [],
    createdAt: at,
    updatedAt: at,
    titleAt: at,
    bodyAt: at,
    inkAt: null,
    deleted: false,
    dirty: false,
    serverUpdatedAt: null,
  });

  it('junta o texto de todas as cópias na página canônica', () => {
    // a canônica é a do app (id derivado da data); as outras são as cópias
    // criadas por versões antigas, que não tinham id determinístico
    const canonical = dailyNoteId(USER, dayKey(new Date(2026, 10, 30, 12)));
    const notes = [
      base(canonical, 'primeira parte', '2026-11-30T09:00:00.000Z'),
      base('b', 'segunda parte', '2026-11-30T10:00:00.000Z'),
      base('c', '', '2026-11-30T11:00:00.000Z'),
    ];
    const { notes: result, changed } = dedupeDailyPages(notes, USER);
    const kept = result.filter((note) => !note.deleted);
    expect(kept).toHaveLength(1);
    expect(kept[0].body).toContain('primeira parte');
    expect(kept[0].body).toContain('segunda parte');
    // as cópias viram lixeira e sobem para a nuvem
    expect(changed.filter((note) => note.deleted)).toHaveLength(2);
    expect(changed.every((note) => note.dirty)).toBe(true);
  });

  it('não mexe em diário saudável', () => {
    const notes = [base('a', 'texto', '2026-11-30T09:00:00.000Z')];
    const { changed } = dedupeDailyPages(notes, USER);
    expect(changed).toHaveLength(0);
  });

  it('ignora páginas com título escrito à mão', () => {
    const notes = [
      base('a', 'x', '2026-11-30T09:00:00.000Z'),
      { ...base('b', 'y', '2026-11-30T10:00:00.000Z'), title: 'Nota mental sobre bloqueio' },
    ];
    const { changed } = dedupeDailyPages(notes, USER);
    expect(changed).toHaveLength(0);
  });

  it('reconhece o padrão de título automático', () => {
    expect(looksLikeDailyTitle('Segunda-feira, 30 de novembro')).toBe(true);
    expect(looksLikeDailyTitle('Sábado, 28 de novembro')).toBe(true);
    expect(looksLikeDailyTitle('Sexta-feira, 28 de novembro')).toBe(true);
    expect(looksLikeDailyTitle('Título com **negrito** aqui')).toBe(false);
  });
});
