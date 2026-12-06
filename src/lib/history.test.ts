import { beforeEach, describe, expect, it } from 'vitest';
import { clearHistory, rememberVersion, versionsOf, notesWithHistory } from './history';

const page = (body: string, title = 'Página') => ({ id: 'p1', title, body });

describe('histórico de versões', () => {
  beforeEach(() => clearHistory());

  it('guarda a versão anterior quando o texto muda', () => {
    rememberVersion(page('primeira versão'));
    rememberVersion(page('segunda versão'));
    // mais recente primeiro
    const versions = versionsOf('p1');
    expect(versions.map((item) => item.body)).toEqual(['segunda versão', 'primeira versão']);
  });

  it('não guarda versões repetidas nem vazias', () => {
    rememberVersion(page('texto'));
    rememberVersion(page('texto'));
    expect(versionsOf('p1')).toHaveLength(1);
    rememberVersion(page('', ''));
    expect(versionsOf('p1')).toHaveLength(1);
  });

  it('guarda no máximo 20 versões por página', () => {
    for (let i = 0; i < 30; i += 1) rememberVersion(page(`versão ${i}`));
    expect(versionsOf('p1')).toHaveLength(20);
    // a mais recente fica na frente
    expect(versionsOf('p1')[0].body).toBe('versão 29');
  });

  it('é por página: uma não invade a outra', () => {
    rememberVersion({ id: 'a', title: 'A', body: 'texto A' });
    rememberVersion({ id: 'b', title: 'B', body: 'texto B' });
    expect(versionsOf('a')[0].body).toBe('texto A');
    expect(versionsOf('b')[0].body).toBe('texto B');
    expect(notesWithHistory()).toBe(2);
  });

  it('sobrevive a recarregar (fica no aparelho)', () => {
    rememberVersion(page('guardado'));
    const raw = localStorage.getItem('elo:history');
    expect(raw).toContain('guardado');
  });
});
