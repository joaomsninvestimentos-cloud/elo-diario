import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { AuthProvider } from '../lib/auth';
import { clearCloudConfig } from '../lib/supabase';

describe('conectar a nuvem pelo app', () => {
  it('sai do modo local e mostra o login quando a nuvem é configurada', async () => {
    await clearCloudConfig();
    const user = userEvent.setup();
    render(
      <AuthProvider>
        <App />
      </AuthProvider>,
    );

    // começa em modo local, com o convite para conectar
    expect(await screen.findByText(/Modo local/)).toBeTruthy();
    await user.click(screen.getByLabelText('Ajustes'));
    await user.click(await screen.findByText('Conectar'));

    await user.type(screen.getByPlaceholderText('https://seuprojeto.supabase.co'), 'https://teste123.supabase.co');
    // chave publicável do formato novo, para cobrir o caso mais recente
    await user.type(
      screen.getByPlaceholderText('eyJhbGciOi…'),
      `sb_publishable_${'A1b2C3d4E5'.repeat(3)}`,
    );
    await user.click(screen.getByText('Conectar'));

    // tela de login aparece
    expect(await screen.findByLabelText('E-mail')).toBeTruthy();
  });
});
