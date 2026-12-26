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

  it('lê e continua podendo restaurar cópias antigas sem excludedCount', async () => {
    const { AUTO_BACKUP_KEY, lastRestorableAutoBackup } = await import('./backup');
    const legacy = { savedAt: '2026-12-01T10:00:00.000Z', day: '2026-12-01', count: 1, notes: [page('legada', 'guardado')] };
    localStorage.setItem(AUTO_BACKUP_KEY, JSON.stringify([legacy]));
    expect(lastAutoBackup()?.excludedCount).toBeUndefined();
    expect(lastRestorableAutoBackup()?.notes[0].id).toBe('legada');
  });

  it('não faz nada sem páginas', () => {
    expect(runAutoBackup([])).toBe(false);
    expect(autoBackups()).toHaveLength(0);
  });

  it('prioriza páginas mais recentes e registra quantas ficaram fora do limite', () => {
    const old = { ...page('antiga', 'x'.repeat(700_000)), updatedAt: '2026-12-01T10:00:00.000Z' };
    const latest = { ...page('recente', 'y'.repeat(700_000)), updatedAt: '2026-12-06T10:00:00.000Z' };
    const middle = { ...page('meio', 'z'.repeat(700_000)), updatedAt: '2026-12-03T10:00:00.000Z' };
    expect(runAutoBackup([old, latest, middle], new Date('2026-12-06T12:00:00.000Z'))).toBe(true);
    expect(lastAutoBackup()?.notes[0].id).toBe('recente');
    expect(lastAutoBackup()?.count).toBe(1);
    expect(lastAutoBackup()?.excludedCount).toBe(2);
  });

  it('registra quando nem a página mais recente cabe e não oferece essa cópia vazia para restaurar', async () => {
    const { lastRestorableAutoBackup } = await import('./backup');
    const huge = page('enorme', 'x'.repeat(1_500_000));
    expect(runAutoBackup([huge], new Date('2026-12-07T12:00:00.000Z'))).toBe(true);
    expect(lastAutoBackup()?.count).toBe(0);
    expect(lastAutoBackup()?.excludedCount).toBe(1);
    expect(lastRestorableAutoBackup()).toBeNull();
  });
});
