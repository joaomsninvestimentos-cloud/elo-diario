import { describe, expect, it } from 'vitest';
import { htmlToMarkup, markupToHtml, scrollToOffset } from './htmlMarkup';

describe('editor visual — texto formatado de verdade', () => {
  it('mostra negrito como <strong> (não símbolos)', () => {
    const html = markupToHtml('hoje foi **muito bom**');
    expect(html).toContain('<strong>muito bom</strong>');
    expect(html).not.toContain('**');
  });

  it('mostra itálico como <em>', () => {
    expect(markupToHtml('isso é _importante_')).toContain('<em>importante</em>');
  });

  it('mostra marcador como <mark> (amarelo)', () => {
    expect(markupToHtml('trecho ==destacado== aqui')).toContain('<mark>destacado</mark>');
  });

  it('mostra lista com bolinha', () => {
    expect(markupToHtml('- item um')).toContain('• item um');
  });

  it('volta do editor para marcação (ida e volta estável)', () => {
    const html = markupToHtml('**forte** e _leve_ e ==marca==');
    expect(htmlToMarkup(html)).toBe('**forte** e _leve_ e ==marca==');
  });

  it('preserva parágrafos', () => {
    const html = markupToHtml('primeira\nsegunda');
    expect(htmlToMarkup(html)).toBe('primeira\nsegunda');
  });

  it('não deixa HTML perigoso passar', () => {
    const html = markupToHtml('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('<img');
  });

  it('texto vazio vira vazio', () => {
    expect(markupToHtml('')).toBe('');
    expect(htmlToMarkup('')).toBe('');
  });
});

describe('sublinhado', () => {
  it('mostra sublinhado como <u> (não como itálico)', () => {
    const html = markupToHtml('isso é __sublinhado__');
    expect(html).toContain('<u>sublinhado</u>');
    expect(html).not.toContain('<em>');
  });

  it('converte de volta para __', () => {
    expect(htmlToMarkup(markupToHtml('__texto__'))).toBe('__texto__');
  });

  it('convive com negrito e itálico', () => {
    const raw = '**forte** e _leve_ e __linha__';
    expect(htmlToMarkup(markupToHtml(raw))).toBe(raw);
  });
});

describe('rolagem no celular (container que rola não é o próprio editor)', () => {
  it('rola o container pai quando é ele quem tem a barra de rolagem', () => {
    document.body.innerHTML = `
      <div id="wrap" style="overflow-y:auto">
        <div id="editor"><div>primeira linha</div><div>última linha</div></div>
      </div>`;
    const wrap = document.getElementById('wrap') as HTMLElement;
    const editor = document.getElementById('editor') as HTMLElement;
    // jsdom não calcula layout: simulamos um container rolável de verdade
    Object.defineProperty(wrap, 'scrollHeight', { value: 1200, configurable: true });
    Object.defineProperty(wrap, 'clientHeight', { value: 400, configurable: true });
    Object.defineProperty(editor, 'scrollHeight', { value: 400, configurable: true });
    Object.defineProperty(editor, 'clientHeight', { value: 400, configurable: true });

    const ok = scrollToOffset(editor, 20);
    expect(ok).toBe(true);
    expect(wrap.scrollTop).toBeGreaterThan(0);
  });
});
