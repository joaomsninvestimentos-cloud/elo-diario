import { describe, expect, it } from 'vitest';
import { analyzeJournal, normalize } from './signals';
import type { Note } from './types';

// data recente: o teste não pode depender do dia em que roda
const recent = (hoursAgo = 1) => new Date(Date.now() - hoursAgo * 3600_000).toISOString();

const note = (id: string, body: string, updatedAt = recent(), title = ''): Note =>
  ({
    id,
    title,
    body,
    ink: [],
    createdAt: updatedAt,
    updatedAt,
    titleAt: updatedAt,
    bodyAt: updatedAt,
    inkAt: updatedAt,
    deleted: false,
    dirty: false,
    serverUpdatedAt: updatedAt,
  }) as Note;

describe('analyzeJournal (leitura local de todas as páginas)', () => {
  it('lê todas as páginas já escritas', () => {
    const report = analyzeJournal([
      note('1', 'hoje foi um dia bom, fiquei feliz'),
      note('2', 'consegui terminar o trabalho, orgulho'),
      note('3', 'alegria com a família'),
    ]);
    expect(report.pagesRead).toBe(3);
    expect(report.level).toBe('good');
  });

  it('conta palavras lidas', () => {
    const report = analyzeJournal([note('1', 'uma duas tres quatro')]);
    expect(report.wordsRead).toBeGreaterThanOrEqual(4);
  });

  it('levanta sinal de cuidado com frase de sofrimento', () => {
    const report = analyzeJournal([note('1', 'ando pensando em morrer, não vejo saída')]);
    expect(report.level).toBe('care');
    expect(report.detail).toContain('188');
    expect(report.hits[0].noteId).toBe('1');
  });

  it('enxerga acento e maiúscula (não vê "NÃO" como outra palavra)', () => {
    const report = analyzeJournal([note('1', 'NÃO QUERO MAIS VIVER')]);
    expect(report.level).toBe('care');
  });

  it('aponta atenção quando o tom pesa', () => {
    const report = analyzeJournal([
      note('1', 'cansado demais, sem forças, ansiedade, insônia, solidão'),
      note('2', 'desespero e medo, não aguento mais'),
    ]);
    expect(report.level).toBe('attention');
    expect(report.hits.length).toBeGreaterThan(0);
  });

  it('pede atenção quando passa uma semana sem escrever', () => {
    const old = '2026-10-01T12:00:00.000Z';
    const report = analyzeJournal([note('1', 'dia tranquilo e feliz', old)], Date.parse('2026-11-28T00:00:00Z'));
    expect(report.level).toBe('attention');
    expect(report.headline).toContain('dias');
  });

  it('ignora páginas na lixeira', () => {
    const deleted = { ...note('1', 'quero morrer'), deleted: true } as Note;
    const report = analyzeJournal([deleted]);
    expect(report.level).toBe('good');
    expect(report.pagesRead).toBe(0);
  });

  it('não vaza o texto inteiro no trecho exibido', () => {
    const long = `${'palavra '.repeat(50)}ansiedade e desespero ${'resto '.repeat(50)}`;
    const report = analyzeJournal([note('1', long)]);
    expect(report.hits[0].excerpt.length).toBeLessThan(120);
  });

  it('lida com diário vazio', () => {
    const report = analyzeJournal([]);
    expect(report.pagesRead).toBe(0);
    expect(report.headline).toContain('Nada escrito');
  });

  it('normaliza acentos para comparação', () => {
    expect(normalize('Não AGUENTO mais')).toBe('nao aguento mais');
  });
});
