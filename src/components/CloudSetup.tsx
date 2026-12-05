import { useState } from 'react';
import {
  clearCloudConfig,
  getCloudConfig,
  isCloudFromEnv,
  saveCloudConfig,
  validateCloudConfig,
} from '../lib/supabase';

interface Props {
  /** chamado depois de conectar ou remover a nuvem */
  onChanged: () => void;
  /** prazo para salvar as credenciais no aparelho (testes usam valor curto) */
  connectTimeoutMs?: number;
}

export default function CloudSetup({ onChanged, connectTimeoutMs = 8000 }: Props) {
  const current = getCloudConfig();
  const fromBuild = isCloudFromEnv();
  const [open, setOpen] = useState(!current);
  const [url, setUrl] = useState(current?.url ?? '');
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const connect = async () => {
    setError(null);
    const problem = validateCloudConfig({ url, anonKey: key });
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      // o salvamento é local (IndexedDB). Se o banco do navegador estiver
      // travado, avisa em 8 s em vez de ficar "Conectando…" para sempre.
      await Promise.race([
        saveCloudConfig({ url, anonKey: key }),
        new Promise<never>((_, reject) =>
          window.setTimeout(
            () =>
              reject(
                new Error(
                  'O navegador não respondeu. Feche outras janelas do Elo Diário e toque em Conectar de novo.',
                ),
              ),
            connectTimeoutMs,
          ),
        ),
      ]);
      setKey('');
      setOpen(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (
      !window.confirm(
        'Remover a nuvem deste aparelho? As páginas continuam salvas aqui, mas param de sincronizar.',
      )
    ) {
      return;
    }
    await clearCloudConfig();
    setUrl('');
    setKey('');
    onChanged();
  };

  return (
    <section className="sheet-section">
      <h3>Nuvem (sincronização)</h3>

      {current && !open ? (
        <>
          <p className="muted small">
            Conectado a <strong>{current.url.replace('https://', '')}</strong>
            {fromBuild ? ' (definida na publicação)' : ''}.
          </p>
          {!fromBuild && (
            <div className="row-buttons">
              <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>
                Trocar projeto
              </button>
              <button type="button" className="btn btn-ghost" onClick={disconnect}>
                Remover
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="muted small">
            Cole a <strong>Project URL</strong> e a chave <strong>anon public</strong> do seu
            projeto Supabase (Project Settings → API). Elas ficam só neste aparelho.
          </p>
          <label className="cloud-field">
            Project URL
            <input
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://seuprojeto.supabase.co"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
          </label>
          <label className="cloud-field">
            Chave anon public
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="eyJhbGciOi…"
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
          </label>
          <p className="muted tiny">
            A chave anon é pública por design; quem protege as páginas é o RLS do banco.
            Nunca cole aqui a chave <code>service_role</code>.
          </p>
          {error && <p className="form-error small">{error}</p>}
          <div className="row-buttons">
            <button type="button" className="btn btn-primary" onClick={connect} disabled={busy}>
              {busy ? 'Conectando…' : 'Conectar'}
            </button>
            {current && (
              <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
                Cancelar
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
