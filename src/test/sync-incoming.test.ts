import { describe, expect, it, vi, beforeEach } from 'vitest';
import { getAllNotes, putNote, clearAll, saveSyncMeta } from '../lib/db';
import type { Note } from '../lib/types';

const rows: Record<string, unknown>[] = [];

vi.mock('../lib/supabase', () => ({
  TABLE: 'notes',
  isCloudConfigured: () => true,
  getSupabase: () => ({
    from: (table: string) => ({
      select: () => {
        let since: string | null = null;
        const builder = {
          eq: () => builder,
          gte: (_column: string, value: string) => { since = value; return builder; },
          order: () => builder,
          range: async (from: number, to: number) => {
            const source = table === 'attachments' ? [] : rows;
            const filtered = since ? source.filter((row) => String(row.updated_at) >= since!) : source;
            return { data: filtered.slice(from, to + 1), error: null };
          },
        };
        return builder;
      },
      upsert: () => ({ select: async () => ({ data: null, error: null }) }),
    }),
  }),
}));

const { syncNow } = await import('../lib/sync');

const USER = 'u-1';

const remote = (id: string, updatedAt: string, body: string) => ({
  id,
  user_id: USER,
  title: 'Do telefone',
  body,
  ink: [],
  created_at: updatedAt,
  updated_at: updatedAt,
  title_at: updatedAt,
  body_at: updatedAt,
  ink_at: null,
  deleted: false,
});

const localNote = (id: string, updatedAt: string): Note => ({
  id,
  title: 'Do tablet',
  body: 'texto',
  ink: [],
  createdAt: updatedAt,
  updatedAt,
  titleAt: updatedAt,
  bodyAt: updatedAt,
  inkAt: null,
  deleted: false,
  dirty: false,
  serverUpdatedAt: updatedAt,
});

describe('sync conta novidades vindas de outro aparelho', () => {
  beforeEach(async () => {
    rows.length = 0;
    await clearAll();
    await saveSyncMeta({ lastSyncedAt: null, lastPulledAt: null, lastError: null, deviceId: 'teste' });
  });

  it('conta a página que chegou de outro aparelho', async () => {
    rows.push(remote('n1', '2026-11-30T20:00:00.000Z', 'escrito no celular'));
    const result = await syncNow(USER);
    expect(result.incoming).toBe(1);
    const stored = await getAllNotes();
    expect(stored[0].body).toBe('escrito no celular');
  });

  it('não conta novidade quando o aparelho já está igual', async () => {
    rows.push(remote('n1', '2026-11-30T20:00:00.000Z', 'igual'));
    await syncNow(USER);
    const second = await syncNow(USER);
    expect(second.incoming).toBe(0);
  });

  it('conta novidade quando o outro aparelho tem alteração mais nova', async () => {
    await putNote(localNote('n1', '2026-11-30T19:00:00.000Z'));
    rows.push(remote('n1', '2026-11-30T21:00:00.000Z', 'editado depois'));
    const result = await syncNow(USER);
    expect(result.incoming).toBe(1);
    expect((await getAllNotes())[0].body).toBe('editado depois');
  });
});
