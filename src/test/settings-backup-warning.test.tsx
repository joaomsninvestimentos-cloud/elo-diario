import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AuthProvider } from '../lib/auth';
import { AUTO_BACKUP_KEY } from '../lib/backup';
import SettingsSheet from '../components/SettingsSheet';

describe('aviso de backup automático incompleto nos Ajustes', () => {
  beforeEach(() => localStorage.clear());

  it('informa páginas excluídas e aponta para a exportação manual completa', () => {
    localStorage.setItem(AUTO_BACKUP_KEY, JSON.stringify([{
      savedAt: new Date().toISOString(),
      day: '2026-11-27',
      count: 2,
      excludedCount: 3,
      notes: [{ id: 'n1', title: 'Página', body: 'texto' }, { id: 'n2', title: 'Outra', body: 'mais' }],
    }]));
    render(
      <AuthProvider>
        <SettingsSheet
          open
          onClose={() => {}}
          meta={null}
          syncing={false}
          onSync={() => {}}
          onReload={() => {}}
          lock={null}
          onLockChange={() => {}}
        />
      </AuthProvider>,
    );
    expect(screen.getByRole('alert').textContent).toContain('3 página(s) ficaram fora');
    expect(screen.getByRole('alert').textContent).toContain('incluindo imagens');
  });
});
