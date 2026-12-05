import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EditorScreen from '../screens/EditorScreen';
import {
  caretOffset,
  scrollToOffset,
  scrollToOffsetReliable,
  setCaretAtOffset,
} from '../lib/htmlMarkup';
import { clearPosition, loadPositions, resumeOffset, savePosition } from '../lib/types';
import type { Note } from '../lib/types';

const longBody = Array.from({ length: 60 }, (_, i) => `linha ${i + 1} do diário`).join('\n');

const note = (body: string): Note => ({
  id: 'n1',
  title: 'T',
  body,
  ink: [],
  createdAt: '2026-11-30T10:00:00.000Z',
  updatedAt: '2026-11-30T10:00:00.000Z',
  titleAt: '2026-11-30T10:00:00.000Z',
  bodyAt: '2026-11-30T10:00:00.000Z',
  inkAt: null,
  deleted: false,
  dirty: false,
  serverUpdatedAt: null,
});

describe('onde parei de escrever', () => {
  beforeEach(() => {
    localStorage.clear();
    clearPosition('n1');
  });

  it('guarda a posição por página', () => {
    savePosition('n1', 42);
    expect(loadPositions().n1).toBe(42);
  });

  it('não mistura páginas diferentes', () => {
    savePosition('n1', 10);
    savePosition('n2', 99);
    expect(loadPositions()).toEqual({ n1: 10, n2: 99 });
  });

  it('mantém o texto intacto ao lembrar posição', () => {
    savePosition('n1', 10);
    expect(loadPositions().n1).toBe(10);
    expect(note(longBody).body).toBe(longBody);
  });

  it('descobre a posição do cursor no editor', () => {
    const div = document.createElement('div');
    div.innerHTML = '<div>primeira linha</div>';
    document.body.appendChild(div);
    const range = document.createRange();
    range.setStart(div.firstChild!.firstChild!, 7);
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    expect(caretOffset(div)).toBe(7);
    document.body.removeChild(div);
  });

  it('coloca o cursor de volta na posição', () => {
    const div = document.createElement('div');
    div.innerHTML = '<div>abcdefghij</div>';
    div.contentEditable = 'true';
    document.body.appendChild(div);
    expect(setCaretAtOffset(div, 6)).toBe(true);
    expect(caretOffset(div)).toBe(6);
    document.body.removeChild(div);
  });

  it('rola até a posição', () => {
    const div = document.createElement('div');
    div.innerHTML = '<div>abc</div><div>def</div>';
    expect(scrollToOffset(div, 4)).toBe(true);
  });

  it('o editor oferece os atalhos Começo e Onde parei', () => {
    render(<EditorScreen note={note(longBody)} onSave={() => {}} onBack={() => {}} onDelete={() => {}} />);
    expect(screen.getByRole('button', { name: '↑ Começo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /parei/i })).toBeTruthy();
  });

  it('a posição é lembrada enquanto se escreve', async () => {
    const user = userEvent.setup();
    render(<EditorScreen note={note('texto')} onSave={() => {}} onBack={() => {}} onDelete={() => {}} />);
    const editor = screen.getByLabelText('Texto da página');
    await user.click(editor);
    await user.type(editor, ' e mais');
    window.dispatchEvent(new Event('selectionchange'));
    expect(loadPositions().n1).toBeGreaterThan(0);
  });
});

describe('rolagem confiável (o editor é quem rola)', () => {
  it('rola pela proporção do texto quando a geometria não ajuda', () => {
    const div = document.createElement('div');
    div.innerHTML = '<div>a</div><div>b</div><div>c</div>';
    // jsdom não tem layout: cai no cálculo por proporção
    Object.defineProperty(div, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(div, 'clientHeight', { value: 300, configurable: true });
    expect(scrollToOffset(div, 5)).toBe(true);
    expect(div.scrollTop).toBeGreaterThan(0);
  });

  it('posição zero não rola', () => {
    const div = document.createElement('div');
    div.innerHTML = '<div>abc</div>';
    expect(scrollToOffset(div, 0)).toBe(true);
    expect(div.scrollTop).toBe(0);
  });
});

describe('rolagem confiável (scrollIntoView)', () => {
  it('coloca um marcador no ponto e rola até ele', () => {
    const div = document.createElement('div');
    div.innerHTML = '<div>primeira linha longa</div><div>segunda linha longa</div>';
    document.body.appendChild(div);

    let called: unknown = null;
    Element.prototype.scrollIntoView = function (this: Element, arg: unknown) {
      called = arg;
    };

    expect(scrollToOffsetReliable(div, 25)).toBe(true);
    expect(called).toBeTruthy();
    document.body.removeChild(div);
  });

  it('avisa quando a posição não existe', () => {
    const div = document.createElement('div');
    expect(scrollToOffsetReliable(div, 999)).toBe(false);
  });
});

describe('a posição nunca é perdida para o topo', () => {
  beforeEach(() => {
    localStorage.clear();
    clearPosition('n1');
  });

  it('ignora tentativa de gravar 0', () => {
    savePosition('n1', 320);
    savePosition('n1', 0);
    expect(loadPositions().n1).toBe(320);
  });

  it('ignora valores inválidos', () => {
    savePosition('n1', 50);
    savePosition('n1', Number.NaN);
    savePosition('n1', -5);
    expect(loadPositions().n1).toBe(50);
  });

  it('retoma a última posição salva', () => {
    const text = 'a'.repeat(500);
    savePosition('n1', 400);
    expect(resumeOffset('n1', text.length)).toBe(400);
  });

  it('sem posição salva, retoma no fim do texto (não no começo)', () => {
    const text = 'a'.repeat(500);
    expect(resumeOffset('n1', text.length)).toBe(499);
  });

  it('posição maior que o texto é limitada ao fim', () => {
    savePosition('n1', 9000);
    expect(resumeOffset('n1', 500)).toBe(499);
  });
});

describe('botão "Fim" leva ao fim do texto', () => {
  it('existe na barra e avisa que foi para o fim', async () => {
    const user = userEvent.setup();
    render(<EditorScreen note={note(longBody)} onSave={() => {}} onBack={() => {}} onDelete={() => {}} />);
    const end = screen.getByRole('button', { name: '↓ Fim' });
    await user.click(end);
    expect(await screen.findByText(/fim do texto/i)).toBeTruthy();
  });

  it('leva cada container rolável ao fim, sem depender de geometria', async () => {
    const user = userEvent.setup();
    render(<EditorScreen note={note(longBody)} onSave={() => {}} onBack={() => {}} onDelete={() => {}} />);
    const editor = screen.getByLabelText('Texto da página');
    Object.defineProperty(editor, 'scrollHeight', { value: 3000, configurable: true });
    Object.defineProperty(editor, 'clientHeight', { value: 400, configurable: true });
    await user.click(screen.getByRole('button', { name: '↓ Fim' }));
    expect(editor.scrollTop).toBe(3000);
  });
});
