import type { Mark } from './markup';
import { toggleBullet, toggleMark } from './markup';

export type FormatAction = Mark | 'bullet';

export const BUTTONS: { action: FormatAction; label: string; title: string }[] = [
  { action: 'bold', label: 'B', title: 'Negrito' },
  { action: 'italic', label: 'I', title: 'Itálico' },
  { action: 'highlight', label: '▮', title: 'Marcador de texto' },
  { action: 'bullet', label: '•', title: 'Lista com marcadores' },
];

/**
 * Executa a formatação sobre o textarea real, respeitando a seleção
 * e o histórico de desfazer do navegador.
 */
export const applyFormat = (
  element: HTMLTextAreaElement,
  action: FormatAction,
): { text: string; caret: number } => {
  const value = element.value;
  const start = element.selectionStart ?? value.length;
  const end = element.selectionEnd ?? value.length;

  if (action === 'bullet') {
    const result = toggleBullet(value, start);
    element.value = result.text;
    element.setSelectionRange(result.caret, result.caret);
    return result;
  }

  const result = toggleMark(value, start, end, action);
  element.value = result.text;
  element.setSelectionRange(result.start, result.end);
  return { text: result.text, caret: result.end };
};
