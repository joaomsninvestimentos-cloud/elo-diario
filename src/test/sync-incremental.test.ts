import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAll, getAllAttachments, getAllNotes, saveSyncMeta, putAttachment, putNote } from '../lib/db';
import { emptyAttachment, emptyNote, type Note } from '../lib/types';

const state = vi.hoisted(() => ({
  tables: { notes: [] as Record<string, any>[], attachments: [] as Record<string, any>[] },
  queries: [] as { table: string; since: string | null; from: number; to: number }[],
  suppressStatusChanges: false,
}));

vi.mock('../lib/supabase', () => ({
  TABLE: 'notes',
  isCloudConfigured: () => true,
  getSupabase: () => ({
    from: (table: 'notes' | 'attachments') => ({
      select: () => {
        let since: string | null = null;
        const builder: any = {
          eq: () => builder,
          gte: (_column: string, value: string) => { since = value; return builder; },
          order: () => builder,
          range: async (from: number, to: number) => {
            state.queries.push({ table, since, from, to });
            const rows = state.tables[table]
              .filter((row) => !since || row.updated_at >= since)
              .sort((a, b) => a.id.localeCompare(b.id));
            return { data: rows.slice(from, to + 1), error: null };
          },
        };
        return builder;
      },
      upsert: (rows: Record<string, any>[]) => {
        const changed: Record<string, any>[] = [];
        for (const row of rows) {
          const list = state.tables[table];
          const index = list.findIndex((item) => item.id === row.id);
          if (index >= 0) {
            const existing = list[index];
            const next = { ...existing, ...row };
            if (table === 'notes' && state.suppressStatusChanges && row.deleted !== existing.deleted &&
                Date.parse(String(row.deleted_state_at)) <= Date.parse(String(existing.deleted_state_at))) {
              next.deleted = existing.deleted;
              next.deleted_state_at = existing.deleted_state_at;
            }
            list[index] = next;
            changed.push(next);
          } else {
            list.push(row);
            changed.push(row);
          }
        }
        if (table === 'notes') {
          return { select: async () => ({ data: changed, error: null }) };
        }
        return Promise.resolve({ error: null });
      },
    }),
  }),
}));

const { syncNow } = await import('../lib/sync');
const USER = 'u-test';
const iso = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

const remoteNote = (id: string, updatedAt: string, over: Record<string, unknown> = {}) => ({
  id,
  user_id: USER,
  title: `Página ${id}`,
  body: `texto ${id}`,
  ink: [],
  created_at: updatedAt,
  updated_at: updatedAt,
  title_at: updatedAt,
  body_at: updatedAt,
  ink_at: null,
  deleted: false,
  deleted_state_at: updatedAt,
  ...over,
});

const localNote = (id: string, updatedAt: string): Note => ({
  ...emptyNote('local'),
  id,
  body: 'local',
  createdAt: updatedAt,
  updatedAt,
  titleAt: updatedAt,
  bodyAt: updatedAt,
  deletedStateAt: updatedAt,
  dirty: false,
  serverUpdatedAt: updatedAt,
});

const incrementalMeta = async () => {
  await saveSyncMeta({
    lastPulledAt: new Date(Date.now() - 5_000).toISOString(),
    lastSyncedAt: null,
    lastError: null,
    deviceId: 'device-test',
  });
};

describe('sincronização incremental com margem e conferência paginada', () => {
  beforeEach(async () => {
    state.tables.notes.length = 0;
    state.tables.attachments.length = 0;
    state.queries.length = 0;
    state.suppressStatusChanges = false;
    await clearAll();
    await saveSyncMeta({ lastPulledAt: null, lastSyncedAt: null, lastError: null, deviceId: 'device-test' });
  });

  it('não baixa páginas antigas sem mudança e consulta com sobreposição temporal', async () => {
    await incrementalMeta();
    state.tables.notes.push(remoteNote('old', iso(20)));
    const result = await syncNow(USER);
    expect(result.pulled).toBe(0);
    const query = state.queries.find((item) => item.table === 'notes')!;
    expect(query.since).not.toBeNull();
    expect(Date.parse(query.since!)).toBeLessThan(Date.now() - 5_000);
    expect(Date.parse(query.since!)).toBeGreaterThan(Date.now() - 130_000);
  });

  it('marca atualizações offline com o instante do envio para outros aparelhos capturarem no delta', async () => {
    await incrementalMeta();
    const old = iso(40);
    await putNote({ ...localNote('offline-edit', old), body: 'editado sem conexão', dirty: true });
    const result = await syncNow(USER);
    expect(result.pushed).toBe(1);
    const row = state.tables.notes.find((item) => item.id === 'offline-edit')!;
    expect(Date.parse(row.updated_at)).toBeGreaterThan(Date.now() - 5_000);
    expect(row.body).toBe('editado sem conexão');
  });

  it('recebe página nova criada em outro aparelho', async () => {
    await incrementalMeta();
    state.tables.notes.push(remoteNote('new', iso(1)));
    const result = await syncNow(USER);
    expect(result.pulled).toBe(1);
    expect((await getAllNotes()).map((note) => note.id)).toContain('new');
  });

  it('recebe apagamento como mudança incremental', async () => {
    const old = iso(10);
    await putNote(localNote('note-delete', old));
    await incrementalMeta();
    state.tables.notes.push(remoteNote('note-delete', iso(1), {
      deleted: true,
      deleted_state_at: iso(1),
    }));
    await syncNow(USER);
    expect((await getAllNotes()).find((note) => note.id === 'note-delete')?.deleted).toBe(true);
  });

  it('recebe imagem nova sem baixar imagens não alteradas', async () => {
    await incrementalMeta();
    const fresh = iso(1);
    state.tables.attachments.push(
      {
        id: 'img-old', user_id: USER, note_id: 'n1', data_url: 'data:image/jpeg;base64,OLD',
        width: 10, height: 10, caption: 'antiga', created_at: iso(20), updated_at: iso(20),
        caption_at: iso(20), deleted: false,
      },
      {
        id: 'img-new', user_id: USER, note_id: 'n1', data_url: 'data:image/jpeg;base64,AA',
        width: 10, height: 10, caption: 'imagem', created_at: fresh, updated_at: fresh,
        caption_at: fresh, deleted: false,
      },
    );
    const result = await syncNow(USER);
    expect(result.incoming).toBe(1);
    expect((await getAllAttachments()).map((item) => item.id)).toEqual(['img-new']);
    expect(state.queries.find((item) => item.table === 'attachments')?.since).not.toBeNull();
  });

  it('reconcilia tudo periodicamente para cobrir divergência de relógio prolongada', async () => {
    await saveSyncMeta({
      lastPulledAt: new Date(Date.now() - 8 * 24 * 60 * 60_000).toISOString(),
      lastSyncedAt: null,
      lastError: null,
      deviceId: 'device-test',
    });
    state.tables.notes.push(remoteNote('reconcile-old', iso(60 * 24)));
    await syncNow(USER);
    expect(state.queries.find((item) => item.table === 'notes')?.since).toBeNull();
    expect((await getAllNotes()).map((note) => note.id)).toContain('reconcile-old');
  });

  it('mantém estado da nuvem e avisa quando uma ação de lixeira local é mais antiga', async () => {
    const known = iso(20);
    const deletedAtCloud = iso(1);
    await putNote({
      ...localNote('trash-conflict', known),
      deleted: false,
      deletedStateAt: iso(2),
      dirty: true,
    });
    await incrementalMeta();
    state.tables.notes.push(remoteNote('trash-conflict', iso(10), {
      deleted: true,
      deleted_state_at: deletedAtCloud,
    }));
    state.suppressStatusChanges = true;
    const result = await syncNow(USER);
    expect(result.trashConflicts).toBe(1);
    const stored = (await getAllNotes()).find((note) => note.id === 'trash-conflict');
    expect(stored?.deleted).toBe(true);
    expect(stored?.deletedStateAt).toBe(deletedAtCloud);
  });

  it('publica anexo criado offline com updated_at atual para entrar no próximo delta', async () => {
    await incrementalMeta();
    const old = iso(40);
    await putAttachment({
      ...emptyAttachment('n1', 'data:image/jpeg;base64,AA', 10, 10),
      id: 'offline-image',
      createdAt: old,
      updatedAt: old,
      captionAt: old,
      dirty: true,
      serverUpdatedAt: old,
    });
    await syncNow(USER);
    const row = state.tables.attachments.find((item) => item.id === 'offline-image')!;
    expect(Date.parse(row.updated_at)).toBeGreaterThan(Date.now() - 5_000);
  });

  it('faz primeira leitura em páginas de 200 e não para no limite padrão do PostgREST', async () => {
    for (let index = 0; index < 205; index += 1) {
      state.tables.notes.push(remoteNote(`n-${String(index).padStart(3, '0')}`, iso(10)));
    }
    const result = await syncNow(USER);
    expect(result.pulled).toBe(205);
    expect((await getAllNotes())).toHaveLength(205);
    expect(state.queries.filter((item) => item.table === 'notes').map((item) => item.from)).toEqual([0, 200]);
  });
});
