/**
 * Converte entre as marcações salvas e o HTML do editor visual.
 *
 * O banco continua guardando texto com marcações (**negrito**, _itálico_,
 * ==marcado==, "- item") — nada muda na sincronização.
 * O editor mostra isso como texto formatado de verdade.
 */

import { colorOfMark, DEFAULT_HIGHLIGHT, type HighlightColor } from './highlight';

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** marcação → HTML do editor (linha a linha, sem perder os bullet points) */
export const markupToHtml = (raw: string): string => {
  if (!raw) return '';
  return raw
    .split('\n')
    .map((line) => {
      let out = escapeHtml(line);
      out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      out = out.replace(/__(.+?)__/g, '<u>$1</u>');
      // com cor: =={verde}texto==   ·   sem cor (versões antigas): ==texto==
      out = out.replace(/==\{([a-z]+)\}(.+?)==/g, (_all, color, text) => {
        const safe = /^(amarelo|verde|azul|rosa|laranja)$/.test(color) ? color : 'amarelo';
        return `<mark data-hl="${safe}">${text}</mark>`;
      });
      out = out.replace(/==(.+?)==/g, '<mark data-hl="amarelo">$1</mark>');
      out = out.replace(/(^|[^_\w])_(.+?)_(?=[^_\w]|$)/g, '$1<em>$2</em>');
      if (out.startsWith('- ')) {
        return `<div data-bullet="1" style="padding-left:1.2em;text-indent:-1.2em">• ${out.slice(2)}</div>`;
      }
      return `<div>${out || '<br>'}</div>`;
    })
    .join('');
};

/** HTML do editor → marcação salva */
export const htmlToMarkup = (html: string): string => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // remove restos do marcador de rolagem antes de converter
  doc.querySelectorAll('[data-scroll-marker]').forEach((node) => node.remove());
  const out: string[] = [];

  const walk = (
    node: Node,
    bold: boolean,
    italic: boolean,
    mark: boolean,
    underline = false,
    markColor: HighlightColor = DEFAULT_HIGHLIGHT,
  ) => {
    if (node.nodeType === Node.TEXT_NODE) {
      // o marcador de rolagem não é conteúdo: nunca deve ser salvo
      const parent = node.parentElement;
      if (parent?.hasAttribute('data-scroll-marker')) return;
      let text = (node.textContent ?? '').replace(/\u200b/g, '');
      if (!text) return;
      if (bold) text = `**${text}**`;
      if (italic) text = `_${text}_`;
      if (underline) text = `__${text}__`;
      if (mark) text = `=={${markColor}}${text}==`;
      out.push(text);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const element = node as HTMLElement;
    const tag = element.tagName.toLowerCase();

    if (tag === 'br') {
      out.push('\n');
      return;
    }
    if (tag === 'div' || tag === 'p') {
      // uma quebra por bloco (não duas)
      if (out.length && !out[out.length - 1].endsWith('\n')) out.push('\n');
    }

    const isBold = bold || tag === 'b' || tag === 'strong';
    const isItalic = italic || tag === 'i' || tag === 'em';
    const isMark = mark || tag === 'mark';
    const color = tag === 'mark' ? colorOfMark(element) : markColor;
    const isUnderline = underline || tag === 'u';
    const isBullet = element.classList.contains('bullet');

    if (isBullet) {
      out.push('- ');
      return;
    }

    element.childNodes.forEach((child) =>
      walk(child, isBold, isItalic, isMark, isUnderline, color),
    );
  };

  doc.body.childNodes.forEach((child) => walk(child, false, false, false));

  return out
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\n+$/, '')
    .trimEnd();
};

/** o elemento já está "envelopado" pela tag? (para poder desfazer) */
const sameTagAncestor = (node: Node | null, root: HTMLElement, tag: string): HTMLElement | null => {
  let current: Node | null = node;
  while (current && current !== root) {
    if (current.nodeType === Node.ELEMENT_NODE && (current as HTMLElement).tagName.toLowerCase() === tag) {
      return current as HTMLElement;
    }
    current = current.parentNode;
  }
  return null;
};

const unwrap = (element: HTMLElement) => {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  parent.removeChild(element);
  (parent as Element).normalize?.();
};

const selectContents = (element: HTMLElement) => {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
};

/**
 * Aplica **ou desfaz** negrito/itálico/sublinhado/marcador na seleção.
 *
 * Antes só aplicava: tocar de novo no ▮ deixava o texto marcado para sempre.
 * Agora, se o trecho já tem a formatação, o toque **remove**.
 */
export const toggleSelectionFormat = (
  mark: 'bold' | 'italic' | 'underline' | 'highlight',
  highlightColor: HighlightColor = DEFAULT_HIGHLIGHT,
): boolean => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  if (range.collapsed) return false;

  const tag =
    mark === 'bold'
      ? 'strong'
      : mark === 'italic'
        ? 'em'
        : mark === 'underline'
          ? 'u'
          : 'mark';

  // 1) o trecho selecionado está TODO dentro da mesma tag? então é remoção
  const startAncestor = sameTagAncestor(range.startContainer, range.commonAncestorContainer.parentElement ?? document.body, tag);
  if (startAncestor) {
    const endAncestor = sameTagAncestor(range.endContainer, document.body, tag);
    if (endAncestor && startAncestor.contains(range.endContainer)) {
      // guarda a posição aproximada antes de desmanchar
      unwrap(startAncestor);
      selection.removeAllRanges();
      const after = document.createRange();
      after.selectNodeContents(range.commonAncestorContainer);
      selection.addRange(after);
      return true;
    }
  }

  // 2) a própria seleção inclui as marcações por dentro (ex.: selecionou "==texto==")
  const text = range.toString();
  if (/^==\{[a-z]+\}.*==$/s.test(text) || /^==.*==$/s.test(text)) {
    if (mark === 'highlight') {
      const inner = text.replace(/^==(\{[a-z]+\})?/, '').replace(/==$/, '');
      range.deleteContents();
      range.insertNode(document.createTextNode(inner));
      return true;
    }
  }

  // 3) aplicar
  const element = document.createElement(tag);
  if (tag === 'mark') element.setAttribute('data-hl', highlightColor);
  try {
    element.appendChild(range.extractContents());
    range.insertNode(element);
    selectContents(element);
    return true;
  } catch {
    return false;
  }
};

/** aplica negrito/itálico/marcador na seleção do editor visual */
export const wrapSelection = (
  mark: 'bold' | 'italic' | 'underline' | 'highlight',
  highlightColor: HighlightColor = DEFAULT_HIGHLIGHT,
): boolean => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  if (range.collapsed) return false;

  const tag =
    mark === 'bold'
      ? 'strong'
      : mark === 'italic'
        ? 'em'
        : mark === 'underline'
          ? 'u'
          : 'mark';
  const element = document.createElement(tag);
  if (tag === 'mark') element.setAttribute('data-hl', highlightColor);

  try {
    element.appendChild(range.extractContents());
    range.insertNode(element);
    selection.removeAllRanges();
    const after = document.createRange();
    after.selectNodeContents(element);
    selection.addRange(after);
    return true;
  } catch {
    return false;
  }
};

export { escapeHtml };

/** posição do cursor em "quantidade de caracteres" dentro do editor */
export const caretOffset = (root: HTMLElement): number => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return -1;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer)) return -1;

  const before = document.createRange();
  before.selectNodeContents(root);
  before.setEnd(range.startContainer, range.startOffset);
  return before.toString().length;
};

/** coloca o cursor na posição indicada (usado ao reabrir a página) */
export const setCaretAtOffset = (root: HTMLElement, offset: number): boolean => {
  if (offset < 0) return false;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  let node = walker.nextNode();
  while (node) {
    const length = node.textContent?.length ?? 0;
    if (remaining <= length) {
      const range = document.createRange();
      range.setStart(node, remaining);
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return true;
    }
    remaining -= length;
    node = walker.nextNode();
  }
  return false;
};

/** acha o nó de texto e o deslocamento dentro dele para uma posição global */
const findTextPoint = (root: HTMLElement, offset: number): { node: Text; index: number } | null => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, offset);
  let node = walker.nextNode();
  while (node) {
    const length = node.textContent?.length ?? 0;
    if (remaining <= length) return { node: node as Text, index: remaining };
    remaining -= length;
    node = walker.nextNode();
  }
  return null;
};

/**
 * Rola até a posição usando o recurso do navegador (scrollIntoView),
 * que funciona não importa qual elemento é o que rola.
 * Deixa um marcador temporário para dar o destino ao navegador.
 */
export const scrollToOffsetReliable = (root: HTMLElement, offset: number): boolean => {
  const point = findTextPoint(root, offset);
  if (!point) return scrollToOffset(root, offset);

  const marker = document.createElement('span');
  marker.setAttribute('data-scroll-marker', '1');
  marker.setAttribute('contenteditable', 'false');
  marker.textContent = '\u200b';
  try {
    const range = document.createRange();
    range.setStart(point.node, point.index);
    range.collapse(true);
    range.insertNode(marker);
  } catch {
    return scrollToOffset(root, offset);
  }

  let moved = false;
  try {
    marker.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    moved = true;
  } catch {
    moved = false;
  }

  // o marcador é só um alvo: sai na hora e os nós de texto voltam a ser um só
  const parent = marker.parentNode;
  marker.remove();
  (parent as Node | null)?.normalize?.();

  // reforça sempre pela conta antiga: no celular o scrollIntoView às vezes
  // rola só um pedacinho e a pessoa fica "no meio do caminho"
  scrollToOffset(root, offset);
  if (!moved) return scrollToOffset(root, offset);
  return true;
};

/**
 * Coloca o cursor no ponto salvo, foca o editor e garante a rolagem.
 *
 * No celular, o Android costuma **trazer o cursor para a tela** ao focar um
 * campo editável — e ele faz isso *depois* do nosso scroll, desfazendo tudo.
 * Por isso a rolagem é repetida em alguns quadros (que é justamente quando o
 * navegador termina de mover o cursor).
 */
export const resumeAtOffset = (root: HTMLElement, offset: number): boolean => {
  const placed = setCaretAtOffset(root, offset);
  try {
    root.focus({ preventScroll: false });
  } catch {
    root.focus();
  }
  // rolar agora, de novo logo depois e mais duas vezes enquanto o navegador
  // (e o teclado virtual) terminam de ajustar a tela
  const times = [0, 60, 180, 400];
  let ok = scrollToOffsetReliable(root, offset);
  times.forEach((delay) => {
    window.setTimeout(() => {
      const done = scrollToOffsetReliable(root, offset);
      if (done) ok = true;
    }, delay);
  });
  return ok || placed;
};

/** sobe na árvore até achar quem realmente rola (no celular pode ser um wrapper) */
const scrollParentOf = (element: HTMLElement): HTMLElement => {
  let node: HTMLElement | null = element.parentElement;
  while (node) {
    const style = window.getComputedStyle(node);
    const canScroll =
      /(auto|scroll|overlay)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 2;
    if (canScroll) return node;
    node = node.parentElement;
  }
  return element;
};

/**
 * Rola a página até a posição indicada, deixando-a confortável:
 * um terço abaixo do topo, em vez de colada na borda.
 */
export const scrollToOffset = (root: HTMLElement, offset: number): boolean => {
  if (offset < 0) return false;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  let node = walker.nextNode();
  let target: Range | null = null;

  while (node) {
    const length = node.textContent?.length ?? 0;
    if (remaining <= length) {
      const range = document.createRange();
      range.setStart(node, Math.min(remaining, length));
      range.collapse(true);
      target = range;
      break;
    }
    remaining -= length;
    node = walker.nextNode();
  }

  // posição além do texto (ou texto sem nós): usa o fim
  if (!target) {
    const total = root.textContent?.length ?? 0;
    if (!total) return false;
    root.scrollTop = Math.max(0, (root.scrollHeight * Math.min(offset, total)) / total - root.clientHeight / 3);
    return true;
  }

  if (!target) return false;

  // posição aproximada pela linha do texto (funciona também sem layout real)
  const container =
    target.startContainer.nodeType === Node.TEXT_NODE
      ? target.startContainer.parentElement
      : (target.startContainer as HTMLElement);

  const scroller = scrollParentOf(root);
  if (container && typeof container.getBoundingClientRect === 'function') {
    const rect = container.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    // só usa a geometria se ela for confiável (layout real, não jsdom)
    if (rect.height > 0 && scrollerRect.height > 0) {
      const desired = rect.top - scrollerRect.top - scrollerRect.height / 3;
      scroller.scrollTop = Math.max(0, scroller.scrollTop + desired);
      // o alvo também pode estar dentro do próprio editor (que rola)
      if (root !== scroller) {
        const inner = rect.top - root.getBoundingClientRect().top;
        if (root.scrollHeight > root.clientHeight + 2) {
          root.scrollTop = Math.max(0, inner - root.clientHeight / 3);
        }
      }
      if (scroller.scrollTop > 0 || root.scrollTop > 0) return true;
    }
  }

  // reserva: proporção do texto (funciona sempre)
  const total = root.textContent?.length || 1;
  const scrollerFinal = root.scrollHeight > root.clientHeight + 2 ? root : scroller;
  scrollerFinal.scrollTop = Math.max(
    0,
    (scrollerFinal.scrollHeight * offset) / total - scrollerFinal.clientHeight / 3,
  );
  return true;
};
