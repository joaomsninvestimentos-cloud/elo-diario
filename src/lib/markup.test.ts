import { describe, expect, it } from 'vitest';
import { renderMarkup, stripMarkup, toggleBullet, toggleMark } from './markup';

describe('toggleMark (negrito, itálico, marcador)', () => {
  it('envolve o trecho selecionado em negrito', () => {
    const out = toggleMark('hoje foi bom', 5, 8, 'bold');
    expect(out.text).toBe('hoje **foi** bom');
    expect(out.start).toBe(7);
    expect(out.end).toBe(10);
  });

  it('remove o negrito se o trecho já está marcado', () => {
    const out = toggleMark('hoje **foi** bom', 7, 10, 'bold');
    expect(out.text).toBe('hoje foi bom');
  });

  it('seleção dentro de um trecho já marcado recebe outra marca', () => {
    const out = toggleMark('hoje **foi** bom', 7, 10, 'italic');
    expect(out.text).toBe('hoje **_foi_** bom');
  });

  it('usa _ para itálico e == para marcador', () => {
    expect(toggleMark('abc', 0, 3, 'italic').text).toBe('_abc_');
    expect(toggleMark('abc', 0, 3, 'highlight').text).toBe('==abc==');
  });

  it('sem seleção insere a palavra "texto" já selecionada', () => {
    const out = toggleMark('olá ', 4, 4, 'bold');
    expect(out.text).toBe('olá **texto**');
    expect(out.text.slice(out.start, out.end)).toBe('texto');
  });
});

describe('toggleBullet (lista)', () => {
  it('adiciona marcador no começo da linha', () => {
    expect(toggleBullet('item um', 3).text).toBe('- item um');
  });

  it('remove o marcador se já existe', () => {
    expect(toggleBullet('- item um', 4).text).toBe('item um');
  });

  it('mexe apenas na linha do cursor', () => {
    const out = toggleBullet('primeira\nsegunda', 12);
    expect(out.text).toBe('primeira\n- segunda');
  });
});

describe('renderMarkup (exibição)', () => {
  it('converte as marcações em HTML', () => {
    expect(renderMarkup('**forte** _leve_ ==marca==')).toBe(
      '<strong>forte</strong> <em>leve</em> <mark>marca</mark>',
    );
  });

  it('respeita quebras de linha', () => {
    expect(renderMarkup('a\nb')).toBe('a<br>b');
  });

  it('escapa HTML escrito pelo usuário (sem injeção)', () => {
    const html = renderMarkup('<img src=x onerror=alert(1)>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });

  it('não estraga underline_snake_case', () => {
    expect(renderMarkup('nome_snake_case')).toBe('nome_snake_case');
  });

  it('transforma "- " em marcador de lista', () => {
    expect(renderMarkup('- item')).toContain('class="bullet"');
  });
});

describe('stripMarkup (busca)', () => {
  it('devolve texto limpo', () => {
    expect(stripMarkup('**forte** e ==marca== _it_')).toBe('forte e marca it');
  });
});

describe('sublinhado', () => {
  it('usa __ para envolver', () => {
    expect(toggleMark('abc', 0, 3, 'underline').text).toBe('__abc__');
  });

  it('renderMarkup não transforma __ em itálico', () => {
    expect(renderMarkup('__forte__')).toBe('<u>forte</u>');
  });

  it('stripMarkup remove o sublinhado', () => {
    expect(stripMarkup('__abc__')).toBe('abc');
  });
});
