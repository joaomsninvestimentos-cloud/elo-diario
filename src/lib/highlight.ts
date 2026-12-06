/**
 * Cores do marcador de texto.
 *
 * O autor escolhe a cor do destaque; o texto continua legível nos dois temas
 * (papel claro e papel escuro). A cor vai salva dentro da própria marcação,
 * então **a nuvem não precisou mudar**: `=={cor}texto==`.
 */

export type HighlightColor = 'amarelo' | 'verde' | 'azul' | 'rosa' | 'laranja';

export const HIGHLIGHT_NAMES: HighlightColor[] = ['amarelo', 'verde', 'azul', 'rosa', 'laranja'];

/** cor de referência usada na barra de formatação (igual à do CSS) */
export const HIGHLIGHT_SWATCH: Record<HighlightColor, string> = {
  amarelo: '#ffe08a',
  verde: '#cdebc4',
  azul: '#cfe3f7',
  rosa: '#f8d3de',
  laranja: '#ffd7b8',
};

export const HIGHLIGHT_LABEL: Record<HighlightColor, string> = {
  amarelo: 'Amarelo',
  verde: 'Verde',
  azul: 'Azul',
  rosa: 'Rosa',
  laranja: 'Laranja',
};

export const DEFAULT_HIGHLIGHT: HighlightColor = 'amarelo';

const KEY = 'elo:highlight-color';

export const isHighlightColor = (value: string): value is HighlightColor =>
  (HIGHLIGHT_NAMES as string[]).includes(value);

/** última cor usada (a barra lembra da escolha) */
export const loadHighlightColor = (): HighlightColor => {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && isHighlightColor(saved)) return saved;
  } catch {
    /* sem localStorage */
  }
  return DEFAULT_HIGHLIGHT;
};

export const saveHighlightColor = (color: HighlightColor): void => {
  try {
    localStorage.setItem(KEY, color);
  } catch {
    /* ignora */
  }
};

/** texto salvo: `=={cor}conteúdo==` */
export const highlightMarkupOpen = (color: HighlightColor): string => `=={${color}}`;

/** lê a cor de uma abertura `=={cor}` (ou devolve a padrão) */
export const colorFromMarkup = (open: string): HighlightColor => {
  const match = /^==\{([a-z]+)\}$/.exec(open);
  return match && isHighlightColor(match[1]) ? match[1] : DEFAULT_HIGHLIGHT;
};

/** cor de um elemento <mark> do editor */
export const colorOfMark = (element: Element): HighlightColor => {
  const attribute = element.getAttribute('data-hl');
  return attribute && isHighlightColor(attribute) ? attribute : DEFAULT_HIGHLIGHT;
};
