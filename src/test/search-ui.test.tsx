import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import HomeScreen from '../screens/HomeScreen';
import TrashSheet from '../components/TrashSheet';
import type { Note } from '../lib/types';

const note: Note = {
  id: 'n-search',
  title: 'Viagem',
  body: 'anotações sem o termo',
  ink: [],
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  titleAt: '2026-11-20T10:00:00.000Z',
  bodyAt: '2026-11-20T10:00:00.000Z',
  inkAt: null,
  deleted: false,
  deletedStateAt: null,
  dirty: false,
  serverUpdatedAt: '2026-11-20T10:00:00.000Z',
};

const home = (captions: { noteId: string; caption: string; deleted: boolean }[]) => (
  <HomeScreen
    notes={[note]}
    attachmentCaptions={captions}
    meta={null}
    syncing={false}
    progress={null}
    cloud={false}
    lastResult={null}
    onOpen={vi.fn()}
    onCreate={vi.fn()}
    onSync={vi.fn()}
    onSettings={vi.fn()}
  />
);

describe('busca da tela inicial e da lixeira', () => {
  it('inclui legendas de imagem e mostra trecho com o termo destacado', async () => {
    const user = userEvent.setup();
    render(home([{ noteId: note.id, caption: 'Uma oração que está na foto', deleted: false }]));
    await user.type(screen.getByPlaceholderText('Buscar no diário…'), 'oracao');
    expect(screen.getByText('oração').tagName).toBe('MARK');
    expect(screen.getByText(/Legenda da imagem:/)).toBeTruthy();
  });

  it('não encontra legenda de imagem apagada', async () => {
    const user = userEvent.setup();
    render(home([{ noteId: note.id, caption: 'Oração antiga', deleted: true }]));
    await user.type(screen.getByPlaceholderText('Buscar no diário…'), 'oracao');
    expect(screen.queryByRole('button', { name: /Viagem/ })).toBeNull();
  });

  it('a lixeira também encontra sem acento', async () => {
    const user = userEvent.setup();
    render(
      <TrashSheet
        notes={[{ ...note, deleted: true, title: 'Oração antiga' }]}
        onRestore={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await user.type(screen.getByPlaceholderText('Buscar na lixeira…'), 'oracao');
    expect(screen.getByText('Oração antiga')).toBeTruthy();
  });
});
