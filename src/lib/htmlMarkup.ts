/**
 * Converte entre as marcações salvas e o HTML do editor visual.
 *
 * O banco continua guardando texto com marcações (**negrito**, _itálico_,
 * ==marcado==, "- item") — nada muda na sincronização.
 * O editor mostra isso como texto formatado de verdade.
 */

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
      out = out.replace(/==(.+?)==/g, '<mark>$1</mark>');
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
  const out: string[] = [];

  const walk = (node: Node, bold: boolean, italic: boolean, mark: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      let text = node.textContent ?? '';
      if (!text) return;
      if (bold) text = `**${text}**`;
      if (italic) text = `_${text}_`;
      if (mark) text = `==${text}==`;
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
    const isBullet = element.classList.contains('bullet');

    if (isBullet) {
      out.push('- ');
      return;
    }

    element.childNodes.forEach((child) => walk(child, isBold, isItalic, isMark));
  };

  doc.body.childNodes.forEach((child) => walk(child, false, false, false));

  return out
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\n+$/, '')
    .trimEnd();
};

/** aplica negrito/itálico/marcador na seleção do editor visual */
export const wrapSelection = (mark: 'bold' | 'italic' | 'highlight'): boolean => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  if (range.collapsed) return false;

  const tag = mark === 'bold' ? 'strong' : mark === 'italic' ? 'em' : 'mark';
  const element = document.createElement(tag);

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

/** liga/desliga o marcador de lista na linha do cursor */
export const toggleList = (): boolean => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  const element =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? (range.startContainer as HTMLElement)
      : range.startContainer.parentElement;
  const block = (element?.closest('div,p') ?? element?.parentElement) as HTMLElement | null;
  if (!block) return false;

  if (block.dataset.bullet === '1') {
    delete block.dataset.bullet;
    block.style.paddingLeft = '';
    block.textContent = block.textContent?.replace(/^•\s*/, '') ?? '';
  } else {
    block.dataset.bullet = '1';
    block.style.paddingLeft = '1.2em';
    block.style.textIndent = '-1.2em';
    block.textContent = `• ${block.textContent ?? ''}`;
  }
  return true;
};

export { escapeHtml };
