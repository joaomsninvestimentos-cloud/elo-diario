import { beforeEach, describe, expect, it } from 'vitest';
import { localDiagnose, reportToText } from '../lib/diagnose';
import { clearAll, putNote } from '../lib/db';
import { dailyNote, dayKey, dailyNoteId } from '../lib/daily';
import type { Note } from '../lib/types';

const USER = 'a1b2c3d4-0000-4000-8000-123456789abc';

const note = (id: string, dirty = false): Note => ({
  id,
  title: 'Página',
  body: 'texto',
  ink: [],
  createdAt: '2026-11-30T10:00:00.000Z',
  updatedAt: '2026-11-30T10:00:00.000Z',
  titleAt: '2026-11-30T10:00:00.000Z',
  bodyAt: '2026-11-30T10:00:00.000Z',
  inkAt: null,
  deleted: false,
  dirty,
  serverUpdatedAt: null,
});

describe('diagnóstico do aparelho', () => {
  beforeEach(async () => {
    await clearAll();
  });

  it('aponta páginas esperando envio', async () => {
    await putNote(note('a', true));
    await putNote(note('b', false));
    const report = await localDiagnose(USER);
    const pending = report.lines.find((line) => line.label === 'Esperando envio');
    expect(pending?.value).toBe('1 página(s)');
    expect(pending?.bad).toBe(true);
  });

  it('diz quando a página de hoje não existe no aparelho', async () => {
    const report = await localDiagnose(USER);
    const today = report.lines.find((line) => line.label === 'Página de hoje');
    expect(today?.bad).toBe(true);
  });

  it('reconhece a página do dia quando ela existe', async () => {
    const daily = dailyNote(USER);
    await putNote(daily);
    const report = await localDiagnose(USER);
    const today = report.lines.find((line) => line.label === 'Página de hoje');
    expect(today?.bad).toBe(false);
    expect(daily.id).toBe(dailyNoteId(USER, dayKey()));
  });

  it('aponta carimbos inválidos', async () => {
    await putNote({ ...note('x'), createdAt: '' });
    const report = await localDiagnose(USER);
    const bad = report.lines.find((line) => line.label === 'Carimbos inválidos');
    expect(bad?.bad).toBe(true);
  });

  it('gera relatório em texto para copiar e colar', async () => {
    await putNote(note('a', true));
    const report = await localDiagnose(USER);
    const text = reportToText(report, [note('a', true)]);
    expect(text).toContain('Diagnóstico Elo Diário');
    expect(text).toContain('pendente');
  });

  it('sem login avisa que está em modo local', async () => {
    const report = await localDiagnose(null);
    const account = report.lines.find((line) => line.label === 'Conta');
    expect(account?.bad).toBe(true);
  });
});
