import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// banco do navegador travado: a gravação nunca termina
vi.mock('../lib/db', () => ({
  getMeta: async () => null,
  setMeta: () => new Promise(() => {}),
  openDbSafe: async () => {
    throw new Error('travado');
  },
  checkDb: async () => 'travado',
}));

import CloudSetup from '../components/CloudSetup';

describe('conectar a nuvem com o banco do navegador travado', () => {
  it('avisa em vez de ficar preso em "Conectando…"', async () => {
    const user = userEvent.setup();
    render(<CloudSetup onChanged={() => {}} connectTimeoutMs={120} />);
    await user.type(screen.getByLabelText(/Project URL/i), 'https://teste123.supabase.co');
    await user.type(
      screen.getByLabelText(/Chave anon/i),
      `sb_publishable_${'A1b2C3d4E5'.repeat(3)}`,
    );
    await user.click(screen.getByRole('button', { name: /^Conectar$/ }));
    expect(await screen.findByText(/não respondeu/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Conectar$/ })).toBeTruthy();
  });
});
