import { beforeEach, describe, expect, it } from 'vitest';
import { htmlToMarkup, markupToHtml, toggleSelectionFormat } from '../lib/htmlMarkup';

/** monta o editor e seleciona o texto indicado */
const setup = (html: string, textToSelect?: string) => {
  const editor = document.createElement('div');
  editor.innerHTML = html;
  document.body.innerHTML = '';
  document.body.appendChild(editor);

  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const ranges: Range[] = [];
  let node = walker.nextNode();
  while (node) {
    const range = document.createRange();
    range.selectNodeContents(node);
    ranges.push(range);
    node = walker.nextNode();
  }
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  if (!ranges.length) return editor;

  if (textToSelect) {
    const full = document.createRange();
    full.selectNodeContents(editor);
    selection.addRange(full);
    // reduz a seleção para o trecho pedido
    const whole = editor.textContent ?? '';
    const start = whole.indexOf(textToSelect);
    const textNodes: Text[] = [];
    const w2 = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let n2 = w2.nextNode();
    while (n2) {
      textNodes.push(n2 as Text);
      n2 = w2.nextNode();
    }
    let acc = 0;
    let from: { node: Text; offset: number } | null = null;
    let to: { node: Text; offset: number } | null = null;
    for (const textNode of textNodes) {
      const len = textNode.textContent?.length ?? 0;
      if (!from && start <= acc + len) from = { node: textNode, offset: start - acc };
      if (!to && start + textToSelect.length <= acc + len) {
        to = { node: textNode, offset: start + textToSelect.length - acc };
        break;
      }
      acc += len;
    }
    if (from && to) {
      const range = document.createRange();
      range.setStart(from.node, from.offset);
      range.setEnd(to.node, to.offset);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  } else {
    selection.addRange(ranges[0]);
  }
  return editor;
};

describe('tirar a formatação tocando de novo', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('destaque: aplica na primeira vez, remove na segunda', () => {
    const editor = setup(markupToHtml('um trecho marcado aqui'), 'trecho marcado');
    expect(toggleSelectionFormat('highlight', 'verde')).toBe(true);
    expect(htmlToMarkup(editor.innerHTML)).toContain('=={verde}');

    // seleciona de novo o trecho (agora dentro do mark) e desfaz
    const mark = editor.querySelector('mark')!;
    const range = document.createRange();
    range.selectNodeContents(mark);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    expect(toggleSelectionFormat('highlight', 'verde')).toBe(true);
    expect(editor.querySelector('mark')).toBeNull();
    expect(htmlToMarkup(editor.innerHTML)).not.toContain('==');
  });

  it('negrito também desfaz', () => {
    const editor = setup(markupToHtml('texto simples'), 'texto simples');
    toggleSelectionFormat('bold');
    expect(editor.querySelector('strong')).toBeTruthy();
    const strong = editor.querySelector('strong')!;
    const range = document.createRange();
    range.selectNodeContents(strong);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    toggleSelectionFormat('bold');
    expect(editor.querySelector('strong')).toBeNull();
  });

  it('itálico e sublinhado também desfazem', () => {
    for (const [mark, tag] of [
      ['italic', 'em'],
      ['underline', 'u'],
    ] as const) {
      const editor = setup(markupToHtml('abc'), 'abc');
      toggleSelectionFormat(mark);
      expect(editor.querySelector(tag)).toBeTruthy();
      const element = editor.querySelector(tag)!;
      const range = document.createRange();
      range.selectNodeContents(element);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      toggleSelectionFormat(mark);
      expect(editor.querySelector(tag)).toBeNull();
    }
  });

  it('selecionar o texto cru com ==...== também limpa', () => {
    const editor = setup(markupToHtml('a =={azul}marcado== b'), 'marcado');
    // simula seleção que incluía as marcações
    const mark = editor.querySelector('mark')!;
    const range = document.createRange();
    range.selectNodeContents(mark);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    toggleSelectionFormat('highlight', 'azul');
    expect(editor.querySelector('mark')).toBeNull();
  });
});
