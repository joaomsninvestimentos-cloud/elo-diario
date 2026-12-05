/**
 * Credenciais da nuvem guardadas no aparelho.
 *
 * Ficam em `localStorage` de propósito: é uma gravação **síncrona**, à prova de
 * banco do navegador (IndexedDB) travado. A chave é pública por design (o que
 * protege as páginas é o RLS do Supabase); mesmo assim não vai para o repositório.
 */
import { getMeta, setMeta } from './db';

const CONFIG_KEY = 'supabase-config';
const PROBLEM_KEY = 'supabase-config-problem';

export interface CloudConfig {
  url: string;
  anonKey: string;
}

const listeners = new Set<() => void>();

export const subscribeCloud = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const notifyCloudChange = (): void => {
  readers.forEach((read) => read());
  listeners.forEach((listener) => listener());
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('elo:cloud-change'));
};

const readers = new Set<() => void>();

export const registerCloudReader = (read: () => void): void => {
  readers.add(read);
};

const storage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

export const readStoredConfig = (): CloudConfig | null => {
  const raw = storage()?.getItem(CONFIG_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CloudConfig;
    return parsed?.url && parsed?.anonKey ? parsed : null;
  } catch {
    return null;
  }
};

/** motivo pelo qual a última tentativa de salvar não deu certo (mostrado em Ajustes) */
export const readConfigProblem = (): string | null => storage()?.getItem(PROBLEM_KEY) ?? null;

export const writeConfigProblem = (problem: string | null): void => {
  const store = storage();
  if (!store) return;
  if (problem) store.setItem(PROBLEM_KEY, problem);
  else store.removeItem(PROBLEM_KEY);
};

export const writeStoredConfig = (config: CloudConfig | null): void => {
  const store = storage();
  if (!store) return;
  if (config) {
    store.setItem(CONFIG_KEY, JSON.stringify(config));
    store.removeItem(PROBLEM_KEY);
  } else {
    store.removeItem(CONFIG_KEY);
  }
  notifyCloudChange();
};

/**
 * Traz a configuração da versão anterior (guardada no IndexedDB) para o
 * localStorage, sem nunca ficar preso esperando o banco.
 */
export const migrateConfigFromDb = async (timeoutMs = 2500): Promise<void> => {
  if (readStoredConfig()) return;
  const attempt = getMeta<CloudConfig | null>(CONFIG_KEY, null);
  let stored: CloudConfig | null = null;
  try {
    stored = await Promise.race([
      attempt,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch {
    return;
  }
  if (!stored?.url || !stored?.anonKey) return;
  writeStoredConfig(stored);
};

/** Apaga a configuração salva (localStorage + possível cópia antiga no banco). */
export const forgetConfig = async (): Promise<void> => {
  writeStoredConfig(null);
  writeConfigProblem(null);
  // a limpeza no IndexedDB é secundária: não pode segurar a tela
  setMeta(CONFIG_KEY, null).catch(() => {});
};
