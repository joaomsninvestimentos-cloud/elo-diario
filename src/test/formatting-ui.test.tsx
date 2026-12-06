import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EditorScreen from '../screens/EditorScreen';
import type { Note } from '../lib/types';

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

describe('formatação no editor visual', () => {
  it('mostra o texto já formatado ao abrir (sem símbolos)', () => {
    render(
      <EditorScreen note={note('isso é **forte** e ==marcado==')} onSave={() => {}} onBack={() => {}} onDelete={() => {}} />,
    );
    const editor = screen.getByLabelText('Texto da página');
    expect(editor.innerHTML).toContain('<strong>forte</strong>');
    expect(editor.innerHTML).toContain('<mark data-hl="amarelo">marcado</mark>');
    expect(editor.textContent).not.toContain('**');
  });

  it('o botão Negrito aplica negrito na seleção', async () => {
    const user = userEvent.setup();
    render(<EditorScreen note={note('palavra')} onSave={() => {}} onBack={() => {}} onDelete={() => {}} />);
    const editor = screen.getByLabelText('Texto da página');

    const range = document.createRange();
    range.selectNodeContents(editor);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    await user.click(screen.getByRole('button', { name: 'Negrito' }));
    expect(editor.innerHTML).toContain('<strong>');
  });

  it('guarda a marcação ao salvar', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<EditorScreen note={note('forte')} onSave={onSave} onBack={() => {}} onDelete={() => {}} />);
    const editor = screen.getByLabelText('Texto da página');

    const range = document.createRange();
    range.selectNodeContents(editor);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);

    await user.click(screen.getByRole('button', { name: 'Negrito' }));
    await user.click(screen.getByRole('button', { name: 'Salvar agora' }));

    expect(onSave).toHaveBeenCalled();
    expect(onSave.mock.calls[0][0].body).toBe('**forte**');
  });
});

describe('botão Sublinhado', () => {
  it('aplica sublinhado na seleção e guarda como __', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(
      <EditorScreen note={note('importante')} onSave={onSave} onBack={() => {}} onDelete={() => {}} />,
    );
    const editor = screen.getByLabelText('Texto da página');

    const range = document.createRange();
    range.selectNodeContents(editor);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);

    await user.click(screen.getByRole('button', { name: 'Sublinhado' }));
    expect(editor.innerHTML).toContain('<u>');

    await user.click(screen.getByRole('button', { name: 'Salvar agora' }));
    expect(onSave.mock.calls[0][0].body).toBe('__importante__');
  });

  it('a barra tem B, I e U (sem lista)', () => {
    render(<EditorScreen note={note('')} onSave={() => {}} onBack={() => {}} onDelete={() => {}} />);
    const titles = ['Negrito', 'Itálico', 'Sublinhado'];
    titles.forEach((title) => expect(screen.getByRole('button', { name: title })).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Lista com marcadores' })).toBeNull();
  });
});
