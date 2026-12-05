import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomeScreen from '../screens/HomeScreen';
import type { SyncProgress } from '../lib/sync';
import type { Note, SyncMeta } from '../lib/types';

const base = {
  notes: [] as Note[],
  meta: null as SyncMeta | null,
  cloud: true,
  lastResult: null,
  onOpen: vi.fn(),
  onCreate: vi.fn(),
  onSync: vi.fn(),
  onSettings: vi.fn(),
};

describe('barra de andamento da sincronização', () => {
  it('mostra a etapa e a porcentagem do que está acontecendo', () => {
    const progress: SyncProgress = {
      fraction: 0.55,
      stage: 'notes',
      label: 'Baixando páginas da nuvem',
      pages: 3,
    };
    render(<HomeScreen {...base} syncing progress={progress} />);
    expect(screen.getByRole('status').textContent).toContain('Baixando páginas da nuvem');
  });

  it('termina dizendo quantas páginas foram atualizadas', () => {
    const progress: SyncProgress = { fraction: 1, stage: 'done', label: 'Pronto', pages: 9 };
    render(<HomeScreen {...base} syncing={false} progress={progress} />);
    expect(screen.getByRole('status').textContent).toContain('9 página(s) atualizada(s)');
    expect(screen.getByRole('status').querySelector('.sync-progress-fill.done')).toBeTruthy();
  });

  it('sem sincronização não ocupa espaço na tela', () => {
    render(<HomeScreen {...base} syncing={false} progress={null} />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
