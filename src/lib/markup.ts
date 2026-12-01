/**
 * Formatação de texto com marcações simples.
 *
 * O corpo da página é guardado como texto puro com marcações leves —
 * nada de HTML no banco — e o mesmo texto é exibido no editor (como
 * prévia) e no cartão da página.
 *
 * Marcações:
 *   **negrito**   _itálico_   ==marcado==   - item de lista
 */
export type Mark = 'bold' | 'italic' | 'underline' | 'highlight';

export const WRAP: Record<Mark, string> = {
  bold: '**',
  italic: '_',
  underline: '__',
  highlight: '==',
};

/** Aplica (ou remove) uma marcação no trecho selecionado. */
export const toggleMark = (
  text: string,
  start: number,
  end: number,
  mark: Mark,
): { text: string; start: number; end: number } => {
  const wrap = WRAP[mark];
  const len = wrap.length;
  const selected = text.slice(start, end);

  // já está marcado por dentro? então remove
  const already =
    selected.length >= len * 2 &&
    selected.startsWith(wrap) &&
    selected.endsWith(wrap);

  if (already) {
    return {
      text: text.slice(0, start) + selected.slice(len, -len) + text.slice(end),
      start: start + len,
      end: end - len,
    };
  }

  // marcado logo em volta da seleção? remove as marcas de fora
  const outerStart = text.slice(Math.max(0, start - len), start);
  const outerEnd = text.slice(end, end + len);
  if (start >= len && outerStart === wrap && outerEnd === wrap) {
    return {
      text: text.slice(0, start - len) + selected + text.slice(end + len),
      start: start - len,
      end: end - len,
    };
  }

  const body = selected || 'texto';
  const next =
    text.slice(0, start) + wrap + body + wrap + text.slice(end);
  return {
    text: next,
    start: start + len,
    end: start + len + body.length,
  };
};

/** Liga/desliga o marcador de lista no começo da linha do cursor. */
export const toggleBullet = (
  text: string,
  caret: number,
): { text: string; caret: number } => {
  const lineStart = text.lastIndexOf('\n', Math.max(0, caret - 1)) + 1;
  const hasBullet = text.slice(lineStart, lineStart + 2) === '- ';
  if (hasBullet) {
    return { text: text.slice(0, lineStart) + text.slice(lineStart + 2), caret: Math.max(lineStart, caret - 2) };
  }
  return { text: `${text.slice(0, lineStart)}- ${text.slice(lineStart)}`, caret: caret + 2 };
};

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/**
 * Converte as marcações em HTML só para exibição.
 * Sempre escapa o texto antes: nada escrito pelo usuário vira tag.
 */
export const renderMarkup = (raw: string): string => {
  const lines = escapeHtml(raw).split('\n');
  const html = lines.map((line) => {
    let out = line;
    out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    // sublinhado antes do itálico (__texto__ não é itálico)
    out = out.replace(/__(.+?)__/g, '<u>$1</u>');
    out = out.replace(/==(.+?)==/g, '<mark>$1</mark>');
    out = out.replace(/(^|[^_\w])_(.+?)_(?=[^_\w]|$)/g, '$1<em>$2</em>');
    if (out.startsWith('- ')) out = `<span class="bullet">•</span>${out.slice(2)}`;
    return out;
  });
  return html.join('<br>');
};

/** Versão em texto puro (para busca e para o OCR comparar). */
export const stripMarkup = (raw: string): string =>
  raw
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/==(.+?)==/g, '$1')
    .replace(/(^|[^_\w])_(.+?)_(?=[^_\w]|$)/g, '$1$2')
    .replace(/^- /gm, '');
