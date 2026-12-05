import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// banco do navegador travado: nada no IndexedDB responde
vi.mock('../lib/db', () => ({
  getMeta: () => new Promise(() => {}),
  setMeta: () => new Promise(() => {}),
  openDbSafe: async () => {
    throw new Error('tempo esgotado ao abrir o banco local');
  },
  checkDb: async () => 'tempo esgotado ao abrir o banco local',
  getAllNotes: async () => [],
  loadSyncMeta: () => new Promise(() => {}),
}));

import CloudSetup from '../components/CloudSetup';
import { clearCloudConfig, getCloudConfig } from '../lib/supabase';

describe('conectar a nuvem com o banco do navegador travado', () => {
  it('conecta na hora, sem depender do banco local', async () => {
    await clearCloudConfig();
    const user = userEvent.setup();
    const onChanged = vi.fn();
    render(<CloudSetup onChanged={onChanged} connectTimeoutMs={800} />);
    await user.type(screen.getByLabelText(/Project URL/i), 'https://teste123.supabase.co');
    await user.type(
      screen.getByLabelText(/Chave anon/i),
      `sb_publishable_${'A1b2C3d4E5'.repeat(3)}`,
    );
    await user.click(screen.getByRole('button', { name: /^Conectar$/ }));
    expect(onChanged).toHaveBeenCalled();
    expect(getCloudConfig()?.url).toBe('https://teste123.supabase.co');
    expect(screen.queryByText('Conectando…')).toBeNull();
  });
});
