import { describe, expect, it } from 'vitest';
import { openDbSafe } from '../lib/db';

describe('abertura do banco local (sem tela preta)', () => {
  it('abre normalmente', async () => {
    const database = await openDbSafe(2000);
    expect(database.name).toBe('elo-diario');
  });

  it('tem uma rede de segurança se a abertura travar', async () => {
    // com tempo zero a primeira tentativa estoura e a segunda é tentada
    const database = await openDbSafe(0);
    expect(database).toBeTruthy();
  });
});
