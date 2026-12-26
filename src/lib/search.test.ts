import { describe, expect, it } from 'vitest';
import { findSearchMatch, matchesSearch, searchExcerpt } from './search';

describe('busca sem acentos e sem diferença entre maiúsculas/minúsculas', () => {
  it('encontra texto com acento por consulta sem acento', () => {
    expect(matchesSearch('Uma oração importante', 'oracao')).toBe(true);
    expect(matchesSearch('UMA ORAÇÃO IMPORTANTE', 'oracao')).toBe(true);
  });

  it('ignora marcações de formatação e mantém os offsets do trecho visível', () => {
    expect(findSearchMatch('antes **Oração** depois', 'oracao')).toEqual({ start: 6, end: 12 });
    expect(matchesSearch('texto sem acento', 'oração')).toBe(false);
  });

  it('busca vazia não filtra nenhum resultado', () => {
    expect(matchesSearch('qualquer coisa', '')).toBe(true);
  });

  it('monta trecho contextual com a palavra encontrada separada para destaque', () => {
    expect(searchExcerpt('começo '.repeat(12) + 'Oração no centro ' + 'fim '.repeat(12), 'oracao'))
      .toMatchObject({ match: 'Oração' });
  });
});
