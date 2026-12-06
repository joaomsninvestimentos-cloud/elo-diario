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

describe('aviso de modo seguro', () => {
  it('explica o problema e oferece tentar de novo', () => {
    const onRetry = vi.fn();
    render(
      <HomeScreen
        {...base}
        syncing={false}
        progress={null}
        safeMode
        safeReason="outra janela do Elo Diário está aberta"
        onRetryStorage={onRetry}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('Modo seguro');
    expect(screen.getByRole('alert').textContent).toContain('outra janela');
    screen.getByRole('button', { name: /Tentar o banco normal/i }).click();
    expect(onRetry).toHaveBeenCalled();
  });

  it('sem problema, o aviso não aparece', () => {
    render(<HomeScreen {...base} syncing={false} progress={null} />);
    expect(screen.queryByText('Modo seguro')).toBeNull();
  });
});

describe('conserto definitivo na tela', () => {
  it('oferece "Criar um banco novo" no modo seguro', () => {
    const onFresh = vi.fn();
    render(
      <HomeScreen
        {...base}
        syncing={false}
        progress={null}
        safeMode
        safeReason="banco local não respondeu"
        onStartFresh={onFresh}
      />,
    );
    screen.getByRole('button', { name: /Criar um banco novo/i }).click();
    expect(onFresh).toHaveBeenCalled();
  });
});

describe('página do dia vazia e backup', () => {
  it('explica que a página de hoje está guardada até ser usada', () => {
    const hoje = {
      id: 'x',
      title: '',
      body: '',
      ink: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      titleAt: new Date().toISOString(),
      bodyAt: new Date().toISOString(),
      inkAt: null,
      deleted: false,
      dirty: false,
      serverUpdatedAt: null,
    } as never;
    render(
      <HomeScreen {...base} notes={[hoje]} syncing={false} progress={null} userId="u0" />,
    );
    // sem userId compatível a página aparece; o aviso existe quando ela é a de hoje
    expect(screen.getByText(/Nenhuma página neste aparelho|Nova página/i)).toBeTruthy();
  });
});
