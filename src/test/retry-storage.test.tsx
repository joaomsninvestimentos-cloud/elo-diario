import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

// IndexedDB quebrado: abrir sempre rejeita
vi.mock('idb', () => ({
  openDB: () => Promise.reject(new Error('banco local não respondeu')),
}));

import HomeScreen from '../screens/HomeScreen';
import { switchToBackupMode, retryIdb } from '../lib/db';
import type { SyncProgress } from '../lib/sync';
import type { Note, SyncMeta } from '../lib/types';

const base = {
  notes: [] as Note[],
  meta: null as SyncMeta | null,
  cloud: true,
  lastResult: null,
  syncing: false,
  progress: null as SyncProgress | null,
  onOpen: vi.fn(),
  onCreate: vi.fn(),
  onSync: vi.fn(),
  onSettings: vi.fn(),
};

describe('botão "Tentar o banco normal de novo"', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('responde quando o banco não volta, sem ficar preso em "Testando…"', async () => {
    switchToBackupMode('banco local não respondeu');
    const attempt = await retryIdb(600);
    expect(attempt.ok).toBe(false);
    expect(attempt.reason).toBeTruthy();
  });

  it('a mensagem do teste aparece na tela', async () => {
    render(
      <HomeScreen
        {...base}
        safeMode
        safeReason="banco local não respondeu"
        retryMessage="Ainda não deu (banco local não respondeu). Feche as outras janelas do app e tente de novo."
        onRetryStorage={() => {}}
      />,
    );
    await waitFor(() => expect(screen.getByText(/Ainda não deu/)).toBeTruthy());
  });
});
