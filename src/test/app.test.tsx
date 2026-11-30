import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { AuthProvider } from '../lib/auth';
import { dailyNoteId, dayTitle } from '../lib/daily';

const renderApp = () =>
  render(
    <AuthProvider>
      <App />
    </AuthProvider>,
  );

describe('App sem nuvem configurada (modo local)', () => {
  it('abre direto no diário e não pede login', async () => {
    renderApp();
    expect(await screen.findByText('Elo Diário')).toBeTruthy();
    expect(screen.queryByLabelText('E-mail')).toBeNull();
  });

  it('cria uma página, aceita texto e guarda para sincronizar depois', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByText('Nova página'));

    // editor aberto
    const title = await screen.findByLabelText('Título da página');
    await user.type(title, 'Primeiro dia');
    expect((title as HTMLInputElement).value).toBe('Primeiro dia');

    // digitar vem primeiro: a página já abre na aba de texto
    const body = screen.getByPlaceholderText('Escreva aqui o texto do diário…');
    await user.type(body, 'Hoje comecei o diário.');
    expect((body as HTMLTextAreaElement).value).toBe('Hoje comecei o diário.');

    // volta para a lista e a página aparece salva
    await user.click(screen.getByLabelText('Voltar'));
    expect(await screen.findByText('Primeiro dia')).toBeTruthy();
  });

  it('mostra o aviso de modo local quando a nuvem não está configurada', async () => {
    renderApp();
    expect(await screen.findByText(/Modo local/)).toBeTruthy();
  });
});

describe('bloqueio por PIN', () => {
  it('pede o PIN antes de mostrar o diário e libera com o PIN certo', async () => {
    const { createLock } = await import('../lib/lock');
    await createLock('1357', 5);
    const user = userEvent.setup();
    renderApp();

    // a lista só aparece depois do PIN
    expect(await screen.findByText(/Digite seu PIN/)).toBeTruthy();
    expect(screen.queryByText('Nova página')).toBeNull();

    for (const digit of ['1', '3', '5', '7']) {
      await user.click(screen.getByRole('button', { name: digit }));
    }
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Nova página')).toBeTruthy();
  });

  it('não libera com o PIN errado', async () => {
    const { createLock } = await import('../lib/lock');
    await createLock('2468', 5);
    const user = userEvent.setup();
    renderApp();

    await screen.findByText(/Digite seu PIN/);
    for (const digit of ['9', '9', '9', '9']) {
      await user.click(screen.getByRole('button', { name: digit }));
    }
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('PIN incorreto.')).toBeTruthy();
    expect(screen.queryByText('Nova página')).toBeNull();
  });

  it('sem bloqueio configurado abre direto no diário', async () => {
    const { disableLock } = await import('../lib/lock');
    await disableLock();
    renderApp();
    expect(await screen.findByText('Nova página')).toBeTruthy();
    expect(screen.queryByText(/Digite seu PIN/)).toBeNull();
  });
});

describe('ordem das abas do editor', () => {
  it('abre na aba Texto, com digitar antes de escrever à mão', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByText('Nova página'));

    const textarea = await screen.findByPlaceholderText('Escreva aqui o texto do diário…');
    expect(textarea).toBeTruthy();

    const tabs = screen.getAllByRole('button').filter((button) =>
      ['Texto', 'Escrever à mão'].includes(button.textContent ?? ''),
    );
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Texto', 'Escrever à mão']);
    // a aba de texto é a ativa
    expect(tabs[0].className).toContain('active');
  });

  it('leva para a escrita à mão quando o texto está vazio', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByText('Nova página'));

    await user.click(await screen.findByText('Prefiro escrever à mão nesta página'));
    expect(screen.getByText('Travar dedo com caneta')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Escreva aqui o texto do diário…')).toBeNull();
  });
});

describe('página do dia', () => {
  it('abre o app já com a página de hoje criada, sem abrir o editor', async () => {
    renderApp();
    const title = dayTitle();
    const card = await screen.findByText(title);
    expect(card).toBeTruthy();
    // continua na tela inicial (o editor não abre sozinho)
    expect(screen.queryByPlaceholderText('Escreva aqui o texto do diário…')).toBeNull();
  });

  it('não cria uma segunda página do dia', async () => {
    const { unmount } = renderApp();
    await screen.findByText(dayTitle());
    unmount();
    renderApp();
    await screen.findByText(dayTitle());
    expect(screen.getAllByText(dayTitle())).toHaveLength(1);
  });
});

describe('página do dia — sem duplicar', () => {
  it('ao abrir e fechar o app várias vezes, só existe uma página do dia', async () => {
    const first = renderApp();
    await screen.findByText(dayTitle());
    first.unmount();

    const second = renderApp();
    await screen.findByText(dayTitle());
    second.unmount();

    renderApp();
    await screen.findByText(dayTitle());

    const cards = screen.getAllByText(dayTitle());
    expect(cards).toHaveLength(1);
  });

  it('a página do dia usa id determinístico (mesma id em qualquer aparelho)', async () => {
    renderApp();
    const card = await screen.findByText(dayTitle());
    const id = card.closest('button')?.getAttribute('data-note-id');
    expect(id).toBe(dailyNoteId('local'));
  });
});
