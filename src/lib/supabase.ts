import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  forgetConfig,
  migrateConfigFromDb,
  readStoredConfig,
  registerCloudReader,
  writeConfigProblem,
  writeStoredConfig,
  type CloudConfig,
} from './cloudConfig';

export type { CloudConfig } from './cloudConfig';

/**
 * Credenciais da nuvem.
 *
 * Duas origens, nesta ordem de prioridade:
 * 1. Variáveis de build (`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`) — usadas quando
 *    o projeto é publicado com os secrets do GitHub.
 * 2. Cadastro pelo próprio app (Ajustes → Nuvem), guardado só neste aparelho. Assim o
 *    app funciona em qualquer hospedagem sem depender de configuração de build.
 */
const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';
const envConfigured = Boolean(envUrl && envKey);

export const TABLE = 'notes';

let runtimeConfig: CloudConfig | null = null;
let client: SupabaseClient | null = null;
let clientUrl = '';

const normalize = (config: CloudConfig): CloudConfig => ({
  url: config.url.trim().replace(/\/+$/, ''),
  anonKey: config.anonKey.trim(),
});

/**
 * A chave pode vir em dois formatos:
 * - legada: JWT começando com "eyJ" (a mais comum)
 * - nova: "sb_publishable_..." (projetos criados a partir de 2025)
 * Ambas são públicas e servem para o app; só a "service_role"/"sb_secret_" é recusada.
 */
const isPublishableKey = (key: string): boolean =>
  /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key) || /^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key);

export const validateCloudConfig = (config: CloudConfig): string | null => {
  const { url, anonKey } = normalize(config);
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
    return 'A URL deve ser algo como https://seuprojeto.supabase.co';
  }
  if (/^sb_secret_/i.test(anonKey)) {
    return 'Essa é a chave secreta (secret key). Use a chave publicável (anon public / publishable).';
  }
  if (!isPublishableKey(anonKey)) {
    return 'A chave parece incompleta. Copie a "anon public" (eyJ…) ou a "publishable" (sb_publishable_…).';
  }
  // JWT com "service_role" no corpo é a chave administrativa: nunca no app
  if (anonKey.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(atob(anonKey.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload?.role && payload.role !== 'anon') {
        return `Essa chave tem papel "${payload.role}". Use a chave anon (papel "anon").`;
      }
    } catch {
      return 'Não consegui ler essa chave. Copie novamente a "anon public".';
    }
  }
  return null;
};

/** lê a configuração salva no aparelho (chamar uma vez na inicialização) */
export const initCloud = async (): Promise<void> => {
  // credenciais salvas neste aparelho (localStorage: leitura imediata, sem
  // depender do banco do navegador, que pode estar travado)
  const stored = readStoredConfig();
  if (stored) runtimeConfig = normalize(stored);
  registerCloudReader(() => {
    const next = readStoredConfig();
    runtimeConfig = next ? normalize(next) : null;
    client = null;
    clientUrl = '';
  });
  // versão anterior guardava no IndexedDB: migra sem segurar a abertura
  migrateConfigFromDb().catch(() => {});
};

export const saveCloudConfig = async (config: CloudConfig): Promise<void> => {
  const normalized = normalize(config);
  const problem = validateCloudConfig(normalized);
  if (problem) throw new Error(problem);
  // gravação síncrona: funciona mesmo com o banco do navegador travado
  writeStoredConfig(normalized);
  runtimeConfig = normalized;
  writeConfigProblem(null);
  // força a criação de um cliente novo com as credenciais novas
  client = null;
  clientUrl = '';
};

export const clearCloudConfig = async (): Promise<void> => {
  runtimeConfig = null;
  client = null;
  clientUrl = '';
  await forgetConfig();
};

export const getCloudConfig = (): CloudConfig | null => {
  if (runtimeConfig) return runtimeConfig;
  if (envConfigured) return { url: envUrl, anonKey: envKey };
  return null;
};

/** true quando já existe alguma nuvem configurada (build ou aparelho) */
export const isCloudConfigured = (): boolean => Boolean(getCloudConfig());

/** true quando veio das variáveis de build — nesse caso não dá para trocar pelo app */
export const isCloudFromEnv = (): boolean => !runtimeConfig && envConfigured;

export const getSupabase = (): SupabaseClient | null => {
  const config = getCloudConfig();
  if (!config) return null;
  if (client && clientUrl === config.url) return client;
  client = createClient(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  clientUrl = config.url;
  return client;
};
