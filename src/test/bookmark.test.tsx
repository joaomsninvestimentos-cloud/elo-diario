import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EditorScreen from '../screens/EditorScreen';
import { clearBookmark, loadBookmarks, previewAt, setBookmark } from '../lib/types';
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

describe('marcador "continuar daqui"', () => {
  beforeEach(() => {
    localStorage.clear();
    clearBookmark('n1');
  });

  it('guarda posição e trecho de referência', () => {
    setBookmark('n1', 120, 'aqui eu parei de escrever sobre o trabalho');
    const saved = loadBookmarks().n1;
    expect(saved.offset).toBe(120);
    expect(saved.preview).toContain('trabalho');
  });

  it('resume o trecho em volta da posição', () => {
    const text = 'primeira parte. segunda parte. terceira parte.';
    expect(previewAt(text, 20)).toContain('segunda');
  });

  it('remover apaga só aquele marcador', () => {
    setBookmark('n1', 10, 'a');
    setBookmark('n2', 20, 'b');
    clearBookmark('n1');
    expect(loadBookmarks().n1).toBeUndefined();
    expect(loadBookmarks().n2.offset).toBe(20);
  });

  it('o editor mostra o botão Marcar', () => {
    render(<EditorScreen note={note('texto')} onSave={() => {}} onBack={() => {}} onDelete={() => {}} />);
    expect(screen.getByRole('button', { name: /Marcar/ })).toBeTruthy();
  });

  it('marcar troca por "Continuar daqui" e mostra o trecho', async () => {
    const user = userEvent.setup();
    render(<EditorScreen note={note('texto que eu quero marcar')} onSave={() => {}} onBack={() => {}} onDelete={() => {}} />);
    await user.click(screen.getByRole('button', { name: /Marcar/ }));
    expect(screen.getByRole('button', { name: /Continuar daqui/ })).toBeTruthy();
    expect(screen.getByText(/Marcado:/)).toBeTruthy();
    expect(loadBookmarks().n1).toBeTruthy();
  });
});
