import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearCloudConfig,
  getCloudConfig,
  isCloudConfigured,
  saveCloudConfig,
  validateCloudConfig,
} from './supabase';

// JWT "anon" de mentira, só para validar o formato (não é credencial real)
const fakeAnon = (() => {
  const b64 = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: 'supabase', ref: 'abcxyz', role: 'anon' })}.assinatura`;
})();

const valid = { url: 'https://abcxyz.supabase.co', anonKey: fakeAnon };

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
    ).toMatch(/secreta/);
  });

  it('rejeita JWT com papel administrativo (service_role)', () => {
    const b64 = (obj: unknown) =>
      btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const serviceKey = `${b64({ alg: 'HS256' })}.${b64({ role: 'service_role' })}.abc`;
    expect(validateCloudConfig({ ...valid, anonKey: serviceKey })).toMatch(/service_role/);
  });

  it('aceita a chave publicável no formato novo (sb_publishable_...)', () => {
    const publishable = `sb_publishable_${'A1b2C3d4E5'.repeat(3)}`;
    expect(validateCloudConfig({ ...valid, anonKey: publishable })).toBeNull();
  });

  it('aceita a chave anon no formato JWT', () => {
    expect(validateCloudConfig(valid)).toBeNull();
  });

  it('aceita configuração válida e normaliza a URL', async () => {
    expect(validateCloudConfig(valid)).toBeNull();
    await saveCloudConfig({ url: 'https://abcxyz.supabase.co/', anonKey: ` ${fakeAnon} ` });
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
