import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TrashSheet from '../components/TrashSheet';
import HistorySheet from '../components/HistorySheet';
import { rememberVersion } from '../lib/history';
import type { Note } from '../lib/types';

const trashNote = (over: Partial<Note> = {}): Note =>
  ({
    id: 't1',
    title: 'Página apagada',
    body: 'texto que estava lá',
    ink: [],
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
    titleAt: '2026-12-05T10:00:00.000Z',
    bodyAt: '2026-12-05T10:00:00.000Z',
    inkAt: null,
    deleted: true,
    dirty: true,
    serverUpdatedAt: null,
    ...over,
  }) as Note;

describe('lixeira', () => {
  it('mostra a página apagada e restaura ao toque', async () => {
    const user = userEvent.setup();
    const onRestore = vi.fn();
    render(<TrashSheet notes={[trashNote()]} onRestore={onRestore} onClose={() => {}} />);
    expect(screen.getByText('Página apagada')).toBeTruthy();
    expect(screen.getByText('texto que estava lá')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Restaurar' }));
    expect(onRestore).toHaveBeenCalledWith('t1');
  });

  it('avisa quando está vazia', () => {
    render(<TrashSheet notes={[]} onRestore={() => {}} onClose={() => {}} />);
    expect(screen.getByText('Nada na lixeira.')).toBeTruthy();
  });
});

describe('histórico na tela', () => {
  it('lista as versões e devolve ao tocar em voltar', async () => {
    localStorage.clear();
    rememberVersion({ id: 'h1', title: 'Título antigo', body: 'texto antigo' });
    const user = userEvent.setup();
    const onRestore = vi.fn();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<HistorySheet note={trashNote({ id: 'h1' })} onRestore={onRestore} onClose={() => {}} />);
    expect(screen.getByText('Título antigo')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar para esta' }));
    expect(onRestore).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Título antigo', body: 'texto antigo' }),
    );
    confirm.mockRestore();
  });

  it('explica quando ainda não há versões', () => {
    localStorage.clear();
    render(<HistorySheet note={trashNote({ id: 'sem-historico' })} onRestore={() => {}} onClose={() => {}} />);
    expect(screen.getByText(/Ainda não há versões anteriores/)).toBeTruthy();
  });
});
