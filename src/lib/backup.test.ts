import { beforeEach, describe, expect, it } from 'vitest';
import {
  autoBackups,
  clearAutoBackups,
  daysSinceBackup,
  lastAutoBackup,
  runAutoBackup,
} from './backup';
import { emptyNote } from './types';

const page = (id: string, body: string) => ({ ...emptyNote('Página'), id, body });

describe('backup automático', () => {
  beforeEach(() => clearAutoBackups());

  it('faz uma cópia por dia, não várias', () => {
    const notes = [page('a', 'texto')];
    expect(runAutoBackup(notes, new Date('2026-12-06T09:00:00'))).toBe(true);
    expect(runAutoBackup(notes, new Date('2026-12-06T18:00:00'))).toBe(false);
    expect(autoBackups()).toHaveLength(1);
  });

  it('guarda no máximo 3 cópias', () => {
    for (const day of [3, 4, 5, 6]) {
      runAutoBackup([page('a', `texto ${day}`)], new Date(`2026-12-0${day}T09:00:00`));
    }
    expect(autoBackups()).toHaveLength(3);
    // a mais recente fica na frente
    expect(autoBackups()[0].day).toBe('2026-12-06');
  });

  it('ignora páginas apagadas', () => {
    expect(runAutoBackup([{ ...page('a', 'x'), deleted: true }])).toBe(false);
  });

  it('sabe há quantos dias foi a última cópia', () => {
    runAutoBackup([page('a', 'texto')], new Date('2026-12-04T09:00:00'));
    expect(daysSinceBackup(new Date('2026-12-06T09:00:00'))).toBe(2);
    expect(lastAutoBackup()?.count).toBe(1);
  });

  it('guarda o texto das páginas (é o que se recupera)', () => {
    runAutoBackup([page('a', 'meu texto importante')]);
    expect(JSON.stringify(lastAutoBackup())).toContain('meu texto importante');
  });

  it('não faz nada sem páginas', () => {
    expect(runAutoBackup([])).toBe(false);
    expect(autoBackups()).toHaveLength(0);
  });
});
