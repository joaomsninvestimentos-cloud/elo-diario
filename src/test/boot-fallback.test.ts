import { describe, expect, it } from 'vitest';
// @ts-expect-error — módulos do Node não têm tipos neste projeto (só este teste usa)
import { readFileSync, existsSync } from 'node:fs';

const html = existsSync('index.html') ? readFileSync('index.html', 'utf8') : '';
const viteConfig = existsSync('vite.config.ts') ? readFileSync('vite.config.ts', 'utf8') : '';

describe('tela de abertura sem JavaScript', () => {
  it('o HTML tem a tela de abertura escrita nele', () => {
    expect(html).toContain('boot-fallback');
    expect(html).toContain('Carregando o diário');
  });

  it('tem botão de recarregar que limpa o cache', () => {
    expect(html).toContain('boot-fallback-reload');
    expect(html).toContain('caches.delete');
    expect(html).toContain('unregister');
  });

  it('a tela de socorro aparece depois de um tempo', () => {
    expect(html).toMatch(/setTimeout/);
    expect(html).toContain('12000');
  });

  it('o service worker não guarda o index.html em cache', () => {
    expect(viteConfig).not.toContain("**/*.{js,css,html");
    expect(viteConfig).toContain('cleanupOutdatedCaches');
  });
});
