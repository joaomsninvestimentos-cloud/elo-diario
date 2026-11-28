import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearCloudConfig,
  getCloudConfig,
  isCloudConfigured,
  saveCloudConfig,
  validateCloudConfig,
} from './supabase';

const valid = { url: 'https://abcxyz.supabase.co', anonKey: 'a'.repeat(60) };

describe('configuração da nuvem', () => {
  beforeEach(async () => {
    await clearCloudConfig();
  });

  it('rejeita URL que não é de projeto Supabase', () => {
    expect(validateCloudConfig({ ...valid, url: 'http://abc.supabase.co' })).toMatch(/URL/);
    expect(validateCloudConfig({ ...valid, url: 'https://meusite.com' })).toMatch(/URL/);
    expect(validateCloudConfig({ ...valid, url: '' })).toMatch(/URL/);
  });

  it('rejeita chave curta ou a chave secreta', () => {
    expect(validateCloudConfig({ ...valid, anonKey: 'curta' })).toMatch(/incompleta/);
    expect(
      validateCloudConfig({ ...valid, anonKey: `sb_secret_${'x'.repeat(50)}` }),
    ).toMatch(/service_role/);
  });

  it('aceita configuração válida e normaliza a URL', async () => {
    expect(validateCloudConfig(valid)).toBeNull();
    await saveCloudConfig({ url: 'https://abcxyz.supabase.co/', anonKey: ` ${'a'.repeat(60)} ` });
    expect(getCloudConfig()?.url).toBe('https://abcxyz.supabase.co');
    expect(isCloudConfigured()).toBe(true);
  });

  it('não guarda a configuração quando é inválida', async () => {
    await expect(saveCloudConfig({ ...valid, url: 'https://errado.com' })).rejects.toThrow();
    expect(getCloudConfig()).toBeNull();
  });

  it('remove a configuração', async () => {
    await saveCloudConfig(valid);
    await clearCloudConfig();
    expect(getCloudConfig()).toBeNull();
    expect(isCloudConfigured()).toBe(false);
  });
});
