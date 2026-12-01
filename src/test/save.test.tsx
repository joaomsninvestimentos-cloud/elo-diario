import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EditorScreen from '../screens/EditorScreen';
import type { Note } from '../lib/types';

const note = (): Note => ({
  id: 'n1',
  title: 'Segunda-feira, 30 de novembro',
  body: 'texto',
  ink: [],
  createdAt: '2026-11-30T10:00:00.000Z',
  updatedAt: '2026-11-30T10:00:00.000Z',
  titleAt: '2026-11-30T10:00:00.000Z',
  bodyAt: '2026-11-30T10:00:00.000Z',
  inkAt: null,
  deleted: false,
  dirty: false,
  serverUpdatedAt: '2026-11-30T10:00:00.000Z',
});

describe('botão Salvar (além do salvamento automático)', () => {
  it('aparece no editor', () => {
    render(<EditorScreen note={note()} onSave={() => {}} onBack={() => {}} onDelete={() => {}} />);
    expect(screen.getByRole('button', { name: 'Salvar agora' })).toBeTruthy();
  });

  it('grava na hora o que estiver pendente e envia para a nuvem', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onSaveNow = vi.fn().mockResolvedValue(undefined);
    render(
      <EditorScreen
        note={note()}
        onSave={onSave}
        onSaveNow={onSaveNow}
        onBack={() => {}}
        onDelete={() => {}}
      />,
    );

    const body = screen.getByPlaceholderText('Escreva aqui o texto do diário…');
    await user.type(body, ' mais uma frase');
    await user.click(screen.getByRole('button', { name: 'Salvar agora' }));

    expect(onSave).toHaveBeenCalled();
    expect(onSaveNow).toHaveBeenCalledTimes(1);
    expect(onSaveNow.mock.calls[0][0].body).toContain('mais uma frase');
    expect(await screen.findByText('Enviado para a nuvem ✓')).toBeTruthy();
  });

  it('avisa quando a nuvem falha, sem perder o que foi digitado', async () => {
    const user = userEvent.setup();
    const onSaveNow = vi.fn().mockRejectedValue(new Error('offline'));
    render(
      <EditorScreen
        note={note()}
        onSave={() => {}}
        onSaveNow={onSaveNow}
        onBack={() => {}}
        onDelete={() => {}}
      />,
    );

    await user.type(screen.getByPlaceholderText('Escreva aqui o texto do diário…'), 'x');
    await user.click(screen.getByRole('button', { name: 'Salvar agora' }));

    expect(await screen.findByText(/Salvo no aparelho/)).toBeTruthy();
  });

  it('continua funcionando sem nuvem (só grava no aparelho)', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<EditorScreen note={note()} onSave={onSave} onBack={() => {}} onDelete={() => {}} />);

    await user.type(screen.getByPlaceholderText('Escreva aqui o texto do diário…'), 'y');
    await user.click(screen.getByRole('button', { name: 'Salvar agora' }));
    expect(onSave).toHaveBeenCalled();
  });
});
