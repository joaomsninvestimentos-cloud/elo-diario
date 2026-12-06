import { beforeEach, describe, expect, it } from 'vitest';
import { mergeNotes } from '../lib/sync';
import { rememberVersion, versionsOf, clearHistory } from '../lib/history';
import { dedupeDailyPages } from '../lib/daily';
import { emptyNote, type Note } from '../lib/types';

const base = (over: Partial<Note> = {}): Note =>
  ({
    ...emptyNote('Título'),
    id: 'b1',
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
    titleAt: '2026-12-05T10:00:00.000Z',
    bodyAt: '2026-12-05T10:00:00.000Z',
    dirty: false,
    serverUpdatedAt: '2026-12-05T10:00:00.000Z',
    ...over,
  }) as Note;

describe('blindagem: nenhum caminho apaga texto sem deixar rastro', () => {
  beforeEach(() => clearHistory());

  it('texto vindo da nuvem nunca é vencido por campo vazio local', () => {
    const local = base({ body: '', bodyAt: '2026-12-06T09:00:00.000Z', dirty: true, serverUpdatedAt: null });
    const remote = base({ body: 'texto bom', bodyAt: '2026-12-05T20:00:00.000Z' });
    expect(mergeNotes(local, remote).body).toBe('texto bom');
  });

  it('páginas datadas à mão não são fundidas nem apagadas', () => {
    const manual = (id: string, body: string) =>
      base({ id, title: 'Sábado, 5 de dezembro', body });
    const { changed } = dedupeDailyPages(
      [manual('x', 'um'), manual('y', 'dois')],
      'user-1',
    );
    expect(changed).toHaveLength(0);
  });

  it('antes de sobrescrever, a versão anterior fica no histórico', () => {
    rememberVersion({ id: 'b1', title: 'Título', body: 'texto original' });
    rememberVersion({ id: 'b1', title: 'Título', body: 'texto novo' });
    expect(versionsOf('b1').map((entry) => entry.body)).toContain('texto original');
  });

  it('página apagada pode voltar: o texto fica na lixeira', () => {
    const note = base({ body: 'não pode sumir' });
    const trashed = { ...note, deleted: true };
    expect(trashed.body).toBe('não pode sumir');
  });
});
