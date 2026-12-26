import { describe, expect, it } from 'vitest';
import { errorMessage, friendlySyncError } from './errors';

describe('errorMessage', () => {
  it('lê a mensagem de objetos de erro do Supabase', () => {
    expect(errorMessage({ message: 'boom', code: '42501' })).toBe('boom');
    expect(errorMessage({ message: 'a', details: 'b', hint: 'c' })).toBe('a · b · c');
  });

  it('nunca devolve [object Object]', () => {
    expect(errorMessage({})).toBe('Erro desconhecido.');
    expect(errorMessage({ code: 'XX000' })).toBe('Erro XX000');
    expect(errorMessage(null)).toBe('Erro desconhecido.');
    expect(errorMessage(undefined)).toBe('Erro desconhecido.');
  });

  it('aceita Error e string', () => {
    expect(errorMessage(new Error('falhou'))).toBe('falhou');
    expect(errorMessage('texto')).toBe('texto');
  });
});

describe('friendlySyncError', () => {
  it('explica tabela ausente', () => {
    expect(friendlySyncError({ code: '42P01', message: 'relation "public.notes" does not exist' }))
      .toMatch(/schema\.sql/);
  });

  it('explica permissão de RLS', () => {
    expect(friendlySyncError({ code: '42501', message: 'permission denied for table notes' }))
      .toMatch(/RLS/);
  });

  it('explica chave inválida', () => {
    expect(friendlySyncError({ message: 'Invalid API key' })).toMatch(/Chave da nuvem inválida/);
  });

  it('explica falta de internet', () => {
    expect(friendlySyncError({ message: 'TypeError: Failed to fetch' })).toMatch(/Sem conexão/);
  });

  it('mantém erros desconhecidos legíveis', () => {
    expect(friendlySyncError({ message: 'algo estranho' })).toBe('algo estranho');
  });
});

describe('migração necessária para status da lixeira', () => {
  it('orienta a rodar a migração em vez de mostrar erro técnico da coluna', () => {
    const message = friendlySyncError({ message: "Could not find the 'deleted_state_at' column of 'notes' in the schema cache" });
    expect(message).toContain('supabase/migrations/20261127_deleted_state.sql');
  });
});

describe('quando o projeto do Supabase está pausado', () => {
  it('explica em português e tranquiliza sobre os dados do aparelho', () => {
    const message = friendlySyncError({ message: 'Service Unavailable', code: '503' });
    expect(message).toContain('pausada ou fora do ar');
    expect(message).toContain('continuam neste aparelho');
  });

  it('não confunde erro de rede comum com projeto pausado', () => {
    expect(friendlySyncError({ message: 'Failed to fetch' })).toContain('Sem conexão');
  });
});
