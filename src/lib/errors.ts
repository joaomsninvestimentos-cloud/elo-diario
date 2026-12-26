/**
 * Erros do Supabase/rede não são instâncias de Error: são objetos com
 * { message, details, hint, code }. Sem isso, a interface mostrava "[object Object]".
 */
export const errorMessage = (error: unknown): string => {
  if (!error) return 'Erro desconhecido.';
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (typeof error === 'object') {
    const { message, details, hint, code } = error as Record<string, unknown>;
    const parts = [message, details, hint].filter(
      (part): part is string => typeof part === 'string' && part.trim().length > 0,
    );
    if (parts.length) return parts.join(' · ');
    if (typeof code === 'string') return `Erro ${code}`;
    return 'Erro desconhecido.';
  }
  return String(error);
};

/** traduz os erros mais comuns do Postgres/Supabase para o usuário */
export const friendlySyncError = (error: unknown): string => {
  const raw = errorMessage(error);
  const code = (error as { code?: string } | null)?.code;

  if (/deleted_state_at/i.test(raw) && /column|schema cache|does not exist|could not find/i.test(raw)) {
    return 'A nuvem ainda não recebeu a migração da lixeira. No Supabase → SQL Editor, rode o arquivo supabase/migrations/20261127_deleted_state.sql e tente sincronizar de novo.';
  }
  if (code === '42P01' || /relation .* does not exist/i.test(raw)) {
    return 'A tabela "notes" não existe no banco. Rode o supabase/schema.sql no SQL Editor.';
  }
  if (code === '42501' || /row-level security|permission denied/i.test(raw)) {
    return 'Sem permissão no banco. Confira se o schema.sql foi executado por completo (RLS).';
  }
  if (/jwt|invalid api key|apikey/i.test(raw)) {
    return 'Chave da nuvem inválida. Copie de novo a chave "default" em API Keys.';
  }
  if (/payload too large|entity too large|413/i.test(raw)) {
    return 'Uma imagem é grande demais para a nuvem. Tire a foto de novo pelo botão 📷 Foto (ela é reduzida) ou remova e anexe outra.';
  }
  if (/failed to fetch|network|load failed/i.test(raw)) {
    return 'Sem conexão com a nuvem. Verifique a internet e tente de novo.';
  }
  if (/52[0-9]|50[0-9]|service unavailable|bad gateway|paused|inactive/i.test(raw)) {
    return 'A nuvem do diário parece pausada ou fora do ar. Abra dashboard.supabase.com, reative o projeto e sincronize de novo. Suas páginas continuam neste aparelho.';
  }
  return raw;
};
