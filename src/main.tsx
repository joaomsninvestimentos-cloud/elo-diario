import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AuthProvider } from './lib/auth';
import { initCloud } from './lib/supabase';
import './styles.css';

/**
 * Tela de socorro: se nada renderizar em alguns segundos, aparece um aviso
 * com o botão de recarregar — melhor que uma tela preta sem explicação.
 */
const showRescue = (reason: string) => {
  const root = document.getElementById('root');
  if (!root) return;
  root.innerHTML = `
    <div style="min-height:100dvh;display:grid;place-items:center;gap:14px;padding:24px;
                font-family:system-ui,sans-serif;text-align:center;background:#0f1419;color:#e4e7eb">
      <div style="font-size:2rem">😕</div>
      <strong style="font-size:1.05rem">O app não conseguiu abrir</strong>
      <p style="max-width:320px;font-size:.85rem;color:#9aa5b1;margin:0">${reason}</p>
      <button onclick="location.reload()"
        style="padding:12px 22px;border:0;border-radius:12px;background:#ff9f68;color:#1a1a1a;
               font-size:.95rem;font-weight:600">Recarregar</button>
    </div>`;
};

const rescueTimer = window.setTimeout(
  () => showRescue('Demorou mais que o esperado para carregar os dados locais.'),
  12000,
);

const start = async () => {
  try {
    // as credenciais podem ter sido cadastradas pelo próprio app neste aparelho
    await initCloud();
  } catch {
    // sem nuvem o app abre em modo local
  }

  // o React assume a tela: o fallback do HTML pode sair de cena
  const fallback = document.getElementById('boot-fallback');
  if (fallback) {
    fallback.dataset.replaced = '1';
    fallback.remove();
  }

  try {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <AuthProvider>
          <App />
        </AuthProvider>
      </StrictMode>,
    );
    window.clearTimeout(rescueTimer);
  } catch (error) {
    window.clearTimeout(rescueTimer);
    showRescue(error instanceof Error ? error.message : 'Erro inesperado ao iniciar.');
  }
};

window.addEventListener('unhandledrejection', (event) => {
  // nunca deixar uma rejeição sem tratamento aparecer como tela parada
  if (document.getElementById('root')?.childElementCount) return;
  window.clearTimeout(rescueTimer);
  showRescue(event.reason instanceof Error ? event.reason.message : 'Erro inesperado ao iniciar.');
});

window.addEventListener('error', (event) => {
  if (document.getElementById('root')?.childElementCount) return;
  window.clearTimeout(rescueTimer);
  showRescue(event.message);
});

start();
