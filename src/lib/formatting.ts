import type { Mark } from './markup';

export type FormatAction = Mark;

export const BUTTONS: { action: FormatAction; label: string; title: string }[] = [
  { action: 'bold', label: 'B', title: 'Negrito' },
  { action: 'italic', label: 'I', title: 'Itálico' },
  { action: 'underline', label: 'U', title: 'Sublinhado' },
  { action: 'highlight', label: '▮', title: 'Marcador de texto' },
];
