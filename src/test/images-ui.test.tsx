import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import EditorScreen from '../screens/EditorScreen';
import type { Note } from '../lib/types';

const note: Note = {
  id: 'n1',
  title: 'T',
  body: 'texto',
  ink: [],
  createdAt: '2026-11-30T10:00:00.000Z',
  updatedAt: '2026-11-30T10:00:00.000Z',
  titleAt: '2026-11-30T10:00:00.000Z',
  bodyAt: '2026-11-30T10:00:00.000Z',
  inkAt: null,
  deleted: false,
  dirty: false,
  serverUpdatedAt: null,
};

describe('imagens no editor', () => {
  it('oferece Imagem, Foto e a dica do Ctrl+V', async () => {
    render(<EditorScreen note={note} onSave={() => {}} onBack={() => {}} onDelete={() => {}} />);
    expect(await screen.findByRole('button', { name: /Imagem/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Foto/ })).toBeTruthy();
    expect(screen.getByText(/Ctrl\+V/)).toBeTruthy();
  });
});
