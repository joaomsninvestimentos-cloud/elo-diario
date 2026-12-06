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

  it('mostra marcador como <mark> amarelo (formato antigo, sem cor)', () => {
    expect(markupToHtml('trecho ==destacado== aqui')).toContain(
      '<mark data-hl="amarelo">destacado</mark>',
    );
  });

  it('respeita a cor escolhida no destaque', () => {
    const html = markupToHtml('trecho =={verde}destacado== aqui');
    expect(html).toContain('<mark data-hl="verde">destacado</mark>');
  });

  it('cor desconhecida cai no amarelo (não quebra texto antigo)', () => {
    expect(markupToHtml('=={roxo}texto==')).toContain('<mark data-hl="amarelo">texto</mark>');
  });

  it('guarda a cor ao voltar do editor para o texto', () => {
    const html = markupToHtml('=={azul}azulado==');
    expect(htmlToMarkup(html)).toBe('=={azul}azulado==');
  });

  it('texto antigo sem cor continua igual ao voltar (sem inventar marcação)', () => {
    const html = markupToHtml('==marca==');
    expect(htmlToMarkup(html)).toBe('=={amarelo}marca==');
    expect(markupToHtml(htmlToMarkup(html))).toContain('data-hl="amarelo"');
  });

  it('mostra lista com bolinha', () => {
    expect(markupToHtml('- item um')).toContain('• item um');
  });

  it('volta do editor para marcação (ida e volta estável)', () => {
    const html = markupToHtml('**forte** e _leve_ e =={amarelo}marca==');
    expect(htmlToMarkup(html)).toBe('**forte** e _leve_ e =={amarelo}marca==');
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

describe('destaques coloridos (e o negrito no papel escuro)', () => {
  it('cada cor sobrevive à ida e volta pelo editor', () => {
    for (const color of ['amarelo', 'verde', 'azul', 'rosa', 'laranja']) {
      const html = markupToHtml(`=={${color}}trecho==`);
      expect(html).toContain(`data-hl="${color}"`);
      expect(htmlToMarkup(html)).toBe(`=={${color}}trecho==`);
    }
  });

  it('destaque e itálico convivem no mesmo trecho', () => {
    const html = markupToHtml('=={verde}_importante_==');
    expect(html).toContain('<mark data-hl="verde">');
    expect(html).toContain('<em>importante</em>');
  });

  it('texto antigo com ==marca== continua legível (vira amarelo)', () => {
    expect(markupToHtml('==marca==')).toContain('data-hl="amarelo"');
  });
});
