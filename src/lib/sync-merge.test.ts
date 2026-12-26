import { describe, expect, it } from 'vitest';
import { mergeNotes, planPushDetailed } from './sync';
import { dailyNoteId } from './daily';
import type { Note } from './types';

const mk = (over: Partial<Note> = {}): Note =>
  ({
    id: 'n1',
    title: 'T',
    body: '',
    ink: [],
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
    titleAt: '2026-12-05T10:00:00.000Z',
    bodyAt: '2026-12-05T10:00:00.000Z',
    inkAt: null,
    deleted: false,
    dirty: false,
    serverUpdatedAt: '2026-12-05T10:00:00.000Z',
    ...over,
  }) as Note;

describe('aparelho novo não apaga o texto que está na nuvem', () => {
  it('página do dia recém-criada (vazia) não vence o texto de ontem', () => {
    const local = mk({
      body: '',
      bodyAt: '2026-12-06T09:00:00.000Z',
      dirty: true,
      serverUpdatedAt: null,
    });
    const remote = mk({ body: 'escrevi ontem no tablet', bodyAt: '2026-12-05T20:00:00.000Z' });

    const merged = mergeNotes(local, remote);
    expect(merged.body).toBe('escrevi ontem no tablet');
    // e nada é enviado por cima: a nuvem está correta
    const plan = planPushDetailed([local], [merged], new Set([local.id]));
    expect(plan.push).toHaveLength(0);
  });

  it('depois de sincronizar, quem tem carimbo mais novo volta a vencer', () => {
    const local = mk({
      body: '',
      bodyAt: '2026-12-06T09:00:00.000Z',
      dirty: true,
      serverUpdatedAt: '2026-12-06T08:00:00.000Z',
    });
    const remote = mk({ body: 'texto antigo', bodyAt: '2026-12-05T20:00:00.000Z' });
    // já sincronizou antes: apagar de propósito tem de valer
    expect(mergeNotes(local, remote).body).toBe('');
  });

  it('página que só existe aqui continua subindo', () => {
    const local = mk({ id: 'so-daqui', body: 'nunca subiu', dirty: true, serverUpdatedAt: null });
    const plan = planPushDetailed([local], [], new Set());
    expect(plan.push.map((note) => note.id)).toEqual(['so-daqui']);
  });

  it('a restauração mais nova entra no plano de envio para a nuvem', () => {
    const local = mk({ deleted: false, deletedStateAt: '2026-12-06T12:00:00.000Z', dirty: true });
    const remote = mk({ deleted: true, deletedStateAt: '2026-12-06T11:00:00.000Z' });
    const merged = mergeNotes(local, remote);
    const plan = planPushDetailed([local], [merged], new Set([local.id]));
    expect(merged.deleted).toBe(false);
    expect(plan.push.map((note) => note.deleted)).toEqual([false]);
  });

  it('envia edição local pendente de página conhecida que não mudou na nuvem', () => {
    const local = mk({ body: 'edição offline', dirty: true });
    const plan = planPushDetailed([local], [], new Set([local.id]));
    expect(plan.push.map((note) => note.body)).toEqual(['edição offline']);
  });

  it('página do dia já sincronizada sai do estado pendente (não fica brigando)', () => {
    const id = dailyNoteId('user-1', '2026-12-06');
    const local = mk({ id, title: '', body: '', dirty: true, serverUpdatedAt: null });
    const remote = mk({ id, title: 'Sexta', body: 'texto', bodyAt: '2026-12-05T20:00:00.000Z' });
    const merged = mergeNotes(local, remote);
    const plan = planPushDetailed([local], [merged], new Set([id]));
    expect(plan.push).toHaveLength(0);
    expect(plan.settle.map((note) => note.id)).toEqual([id]);
  });
});
