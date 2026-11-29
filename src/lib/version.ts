declare const __BUILD_ID__: string;

/** identificador do build, mostrado em Ajustes para conferir se o aparelho atualizou */
export const BUILD_ID = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';

/** força baixar a versão nova: limpa caches do service worker e recarrega */
export const hardRefresh = async (): Promise<void> => {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
    const registrations = await navigator.serviceWorker?.getRegistrations?.();
    await Promise.all((registrations ?? []).map((registration) => registration.unregister()));
  } catch {
    // se algo falhar, o reload abaixo ainda resolve na maioria dos casos
  }
  window.location.reload();
};
