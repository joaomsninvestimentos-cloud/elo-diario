import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AuthProvider } from './lib/auth';
import { initCloud } from './lib/supabase';
import './styles.css';

const start = async () => {
  // as credenciais podem ter sido cadastradas pelo próprio app neste aparelho
  await initCloud();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AuthProvider>
        <App />
      </AuthProvider>
    </StrictMode>,
  );
};

start();
