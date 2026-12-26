import { getSupabase, isCloudConfigured, TABLE } from './supabase';
import { friendlySyncError } from './errors';
import { inspectAttachments, packForUpload } from './attachmentSize';
import {
  getAllAttachments,
  getAllNotes,
  putAttachments,
  putNotes,
  loadSyncMeta,
  saveSyncMeta,
} from './db';
import type { Attachment, Note } from './types';

interface RemoteNote {
  id: string;
  user_id: string;
  title: string;
  body: string;
  ink: Note['ink'];
  created_at: string;
  updated_at: string;
  title_at: string;
  body_at: string;
  ink_at: string | null;
  deleted: boolean;
  deleted_state_at: string | null;
}

/** Postgres recusa string vazia em coluna timestamp: normaliza para null. */
const stamp = (value: string | null | undefined): string | null => {
  if (!value) return null;
  return Number.isNaN(new Date(value).getTime()) ? null : value;
};

const newest = (...dates: (string | null)[]): string =>
  dates.filter(Boolean).sort().at(-1) as string;

const toRemote = (note: Note, userId: string) => {
  const uploadedAt = new Date().toISOString();
  return {
    id: note.id,
    user_id: userId,
    title: note.title,
    body: note.body,
    ink: note.ink,
    created_at: stamp(note.createdAt) ?? uploadedAt,
    // A alteração pode ter sido feita offline há horas/dias: atualizamos o
    // carimbo de linha no envio para que os outros aparelhos a encontrem no delta.
    updated_at: newest(
      stamp(note.updatedAt), stamp(note.titleAt), stamp(note.bodyAt),
      stamp(note.inkAt), stamp(note.deletedStateAt), uploadedAt,
    ),
    title_at: stamp(note.titleAt) ?? stamp(note.updatedAt) ?? uploadedAt,
    body_at: stamp(note.bodyAt) ?? stamp(note.updatedAt) ?? uploadedAt,
    ink_at: stamp(note.inkAt),
    deleted: note.deleted,
    deleted_state_at: stamp(note.deletedStateAt) ?? stamp(note.updatedAt) ?? uploadedAt,
  };
};

const fromRemote = (row: RemoteNote): Note => ({
  id: row.id,
  title: row.title ?? '',
  body: row.body ?? '',
  ink: Array.isArray(row.ink) ? row.ink : [],
  createdAt: stamp(row.created_at) ?? new Date().toISOString(),
  updatedAt: stamp(row.updated_at) ?? new Date().toISOString(),
  titleAt: stamp(row.title_at) ?? stamp(row.updated_at) ?? new Date().toISOString(),
  bodyAt: stamp(row.body_at) ?? stamp(row.updated_at) ?? new Date().toISOString(),
  inkAt: stamp(row.ink_at),
  deleted: Boolean(row.deleted),
  deletedStateAt: stamp(row.deleted_state_at) ?? stamp(row.updated_at),
  dirty: false,
  serverUpdatedAt: stamp(row.updated_at),
});

/** comparação estrutural do desenho (arrays vindos do banco nunca têm a mesma referência) */
const sameInk = (a: Note['ink'], b: Note['ink']): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Mescla local + remoto campo a campo.
 * O campo com carimbo mais recente vence — assim, editar o texto no celular
 * e desenhar no tablet no mesmo minuto não perde nenhum dos dois.
 */
export const mergeNotes = (local: Note | undefined, remote: Note | undefined): Note => {
  if (!local) return remote!;
  if (!remote) return local;

  const isEmptyField = (value: Note['title'] | Note['body'] | Note['ink']) =>
    Array.isArray(value) ? value.length === 0 : String(value ?? '').trim().length === 0;

  /**
   * Um aparelho que acabou de criar a página do dia tem título e texto
   * VAZIOS com carimbo novo. Se isso vencesse a nuvem, o texto escrito em
   * outro aparelho seria apagado para todos. Por isso, num registro que este
   * aparelho nunca sincronizou, um campo vazio **nunca** ganha de um campo
   * com conteúdo vindo da nuvem.
   */
  const neverSynced = local.serverUpdatedAt == null;

  const pickField = <K extends 'title' | 'body' | 'ink'>(
    field: K,
    atField: 'titleAt' | 'bodyAt' | 'inkAt',
  ) => {
    const localAt = local[atField] ?? '';
    const remoteAt = remote[atField] ?? '';
    const protectRemote =
      neverSynced && isEmptyField(local[field]) && !isEmptyField(remote[field]);
    const source = protectRemote || remoteAt > localAt ? remote : local;
    return { value: source[field] as Note[K], at: (source[atField] ?? '') as string };
  };

  const title = pickField('title', 'titleAt');
  const body = pickField('body', 'bodyAt');
  const ink = pickField('ink', 'inkAt');

  // `differsFromRemote` é o único motivo para reenviar: se o resultado da mescla
  // já é o que está na nuvem, não há nada a empurrar (evita pingue-pongue entre aparelhos).
  // Ação da lixeira tem seu próprio carimbo. Em registros legados sem esse
  // campo, o servidor é a referência; nunca inferimos uma restauração a partir
  // de uma cópia local antiga e não sincronizada.
  const remoteStateAt = stamp(remote.deletedStateAt) ?? stamp(remote.serverUpdatedAt) ?? stamp(remote.updatedAt);
  const localStateAt = stamp(local.deletedStateAt) ??
    (local.serverUpdatedAt === remote.serverUpdatedAt ? remoteStateAt : null);
  const localWinsState = Boolean(localStateAt && remoteStateAt && localStateAt > remoteStateAt);
  // Timestamps at equal precision are ambiguous; the server is the tie-breaker.
  // New actions are made strictly newer than the last known state stamp.
  const deleted = localWinsState ? local.deleted : remote.deleted;
  const deletedStateAt = localWinsState ? localStateAt : remoteStateAt ?? localStateAt;

  const differsFromRemote =
    title.value !== remote.title ||
    body.value !== remote.body ||
    !sameInk(ink.value, remote.ink) ||
    deleted !== remote.deleted ||
    deletedStateAt !== remoteStateAt;

  return {
    id: local.id,
    title: title.value,
    body: body.value,
    ink: ink.value,
    createdAt: local.createdAt < remote.createdAt ? local.createdAt : remote.createdAt,
    updatedAt: newest(title.at, body.at, ink.at, local.updatedAt, remote.updatedAt),
    titleAt: title.at,
    bodyAt: body.at,
    inkAt: ink.at,
    deleted,
    deletedStateAt,
    dirty: differsFromRemote,
    serverUpdatedAt: remote.updatedAt,
  };
};

export interface PushPlan {
  /** vai para a nuvem */
  push: Note[];
  /** ficou igual à nuvem depois da mescla: só precisa sair de "pendente" aqui */
  settle: Note[];
}

/**
 * Decide o que enviar para a nuvem:
 * - páginas mescladas que divergem do servidor (campo mais novo de cada lado);
 * - páginas que só existem neste aparelho (inclusive excluídas offline, para a
 *   exclusão chegar aos outros aparelhos).
 *
 * `settle` existe para outra coisa: uma página recém-criada neste aparelho já
 * existe na nuvem com o **mesmo id** (a página do dia tem id derivado da data).
 * Se o aparelho a descartasse, ela ficaria "pendente" para sempre e voltaria a
 * brigar com a nuvem a cada sincronização.
 */
export const planPushDetailed = (
  locals: Note[],
  merged: Note[],
  remoteIds: Set<string>,
): PushPlan => {
  const changedRemote = new Map(merged.map((note) => [note.id, note]));
  const pushById = new Map<string, Note>();

  // linhas mescladas que vieram da nuvem e ficaram divergentes
  merged.filter((note) => note.dirty).forEach((note) => pushById.set(note.id, note));
  // alterações locais em páginas já conhecidas, mas que não mudaram na nuvem
  locals
    .filter((note) => note.dirty && remoteIds.has(note.id) && !changedRemote.has(note.id))
    .forEach((note) => pushById.set(note.id, note));
  // páginas exclusivamente locais (inclusive as apagadas offline)
  locals
    .filter((note) => note.dirty && !remoteIds.has(note.id))
    .forEach((note) => pushById.set(note.id, note));

  const push = [...pushById.values()];
  const pushIds = new Set(push.map((note) => note.id));
  const settle = locals
    .filter((note) => remoteIds.has(note.id) && !pushIds.has(note.id))
    .map((note) => changedRemote.get(note.id) ?? note)
    .filter((note) => {
      const original = locals.find((item) => item.id === note.id);
      return Boolean(original?.dirty || original?.serverUpdatedAt == null);
    });
  return { push, settle };
};

export const planPush = (locals: Note[], merged: Note[], remoteIds: Set<string>): Note[] =>
  planPushDetailed(locals, merged, remoteIds).push;

const ATTACH_TABLE = 'attachments';
const PAGE_SIZE = 200;
const FULL_RECONCILE_MS = 7 * 24 * 60 * 60 * 1000;
const SYNC_OVERLAP_MS = 2 * 60 * 1000;

/** Consulta lotes estáveis; o intervalo sobreposto e a conferência completa
 * periódica cobrem alterações concorrentes durante paginação e relógios desalinhados. */
const fetchRowsPaged = async (
  supabase: NonNullable<ReturnType<typeof getSupabase>>,
  table: string,
  userId: string,
  since: string | null,
): Promise<unknown[]> => {
  const rows: unknown[] = [];
  let offset = 0;
  while (true) {
    const columns = table === TABLE ? '*,deleted_state_at' : '*';
    let query = supabase.from(table).select(columns).eq('user_id', userId);
    if (since) query = query.gte('updated_at', since);
    const { data, error } = await query.order('id', { ascending: true }).range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return rows;
};

const pullWindow = (lastPulledAt: string | null, forceFull: boolean): { full: boolean; since: string | null } => {
  const parsed = lastPulledAt ? Date.parse(lastPulledAt) : NaN;
  const now = Date.now();
  const full = forceFull || !Number.isFinite(parsed) || parsed > now + SYNC_OVERLAP_MS || now - parsed >= FULL_RECONCILE_MS;
  return {
    full,
    since: full ? null : new Date(Math.max(0, parsed - SYNC_OVERLAP_MS)).toISOString(),
  };
};

interface RemoteAttachment {
  id: string;
  user_id: string;
  note_id: string;
  data_url: string;
  width: number;
  height: number;
  caption: string;
  created_at: string;
  updated_at: string;
  caption_at: string;
  deleted: boolean;
}

const attachmentToRemote = (item: Attachment, userId: string) => {
  const uploadedAt = new Date().toISOString();
  return {
    id: item.id,
    user_id: userId,
    note_id: item.noteId,
    data_url: item.dataUrl,
    width: item.width,
    height: item.height,
    caption: item.caption,
    created_at: stamp(item.createdAt) ?? uploadedAt,
    updated_at: newest(stamp(item.updatedAt), uploadedAt),
    caption_at: stamp(item.captionAt) ?? stamp(item.updatedAt) ?? uploadedAt,
    deleted: item.deleted,
  };
};

const attachmentFromRemote = (row: RemoteAttachment): Attachment => ({
  id: row.id,
  noteId: row.note_id,
  dataUrl: row.data_url,
  width: row.width,
  height: row.height,
  caption: row.caption ?? '',
  createdAt: stamp(row.created_at) ?? new Date().toISOString(),
  updatedAt: stamp(row.updated_at) ?? new Date().toISOString(),
  captionAt: stamp(row.caption_at) ?? stamp(row.updated_at) ?? new Date().toISOString(),
  deleted: Boolean(row.deleted),
  dirty: false,
  serverUpdatedAt: stamp(row.updated_at),
});

/** anexos: mesma regra de mesclagem por carimbo, só que em tabela separada */
const syncAttachments = async (
  supabase: NonNullable<ReturnType<typeof getSupabase>>,
  userId: string,
  since: string | null,
  full: boolean,
) => {
  const locals = await getAllAttachments();
  const remoteRows = (await fetchRowsPaged(supabase, ATTACH_TABLE, userId, full ? null : since)) as RemoteAttachment[];
  const localMap = new Map(locals.map((item) => [item.id, item]));
  const remoteIds = new Set(remoteRows.map((row) => row.id));

  let incoming = 0;
  const merged = remoteRows.map((row) => {
    const local = localMap.get(row.id);
    const remote = attachmentFromRemote(row);
    if (!local) {
      incoming += 1;
      return remote;
    }
    // fica com a versão mais recente dos metadados, mas nunca perde a imagem local
    if (local.dirty && local.updatedAt >= remote.updatedAt) return local;
    if (local.updatedAt !== remote.updatedAt) incoming += 1;
    return { ...remote, dataUrl: remote.dataUrl || local.dataUrl };
  });
  if (merged.length) await putAttachments(merged);

  const mergedById = new Map(merged.map((item) => [item.id, item]));
  const toPushById = new Map<string, Attachment>();
  // Envio de alterações mescladas ou pendentes; numa conferência completa,
  // também recuperamos anexos locais que não existem mais no servidor.
  for (const item of merged) if (item.dirty) toPushById.set(item.id, item);
  for (const item of locals) {
    if (!remoteIds.has(item.id) && (full || item.dirty || item.serverUpdatedAt == null)) {
      toPushById.set(item.id, mergedById.get(item.id) ?? item);
    }
  }
  const toPush = [...toPushById.values()];
  // imagem grande demais nunca sobe: fica no aparelho e é avisada no Diagnóstico
  const { tooBig } = inspectAttachments(toPush);
  const tooBigIds = new Set(tooBig.map((item) => item.id));
  const allowed = toPush.filter((item) => !tooBigIds.has(item.id));
  // e o envio precisa caber numa requisição: o que sobrar vai na próxima
  const { included } = packForUpload(allowed, (item) => item.dataUrl.length);
  let oversize = tooBig.length;
  if (included.length) {
    const rows = included.map((item) => attachmentToRemote(item, userId));
    const { error: pushError } = await supabase
      .from(ATTACH_TABLE)
      .upsert(rows, { onConflict: 'id' });
    if (pushError) throw pushError;
    const savedAt = new Map(rows.map((row) => [row.id, row.updated_at]));
    await putAttachments(
      included.map((item) => ({
        ...item,
        dirty: false,
        updatedAt: savedAt.get(item.id) ?? item.updatedAt,
        serverUpdatedAt: savedAt.get(item.id) ?? item.updatedAt,
      })),
    );
    oversize += allowed.length - included.length;
  }

  return { incoming, oversize };
};

export interface SyncResult {
  pushed: number;
  pulled: number;
  skipped: boolean;
  error?: string;
  /** alterações que chegaram de outro aparelho */
  incoming?: number;
  /** imagens que ficaram no aparelho por serem grandes demais para a nuvem */
  oversize?: number;
  /** a nuvem rejeitou uma mudança de lixeira mais antiga que a já salva */
  trashConflicts?: number;
}

/** etapas da sincronização, para a barra de andamento */
export type SyncStage = 'notes' | 'push' | 'images' | 'done';

export interface SyncProgress {
  /** 0 a 1 */
  fraction: number;
  stage: SyncStage;
  label: string;
  /** quantas páginas desceram ou subiram nesta rodada */
  pages: number;
}

const STAGE_LABEL: Record<SyncStage, string> = {
  notes: 'Baixando páginas da nuvem',
  push: 'Enviando páginas deste aparelho',
  images: 'Baixando imagens',
  done: 'Pronto',
};

export const syncNow = async (
  userId: string,
  onProgress?: (progress: SyncProgress) => void,
): Promise<SyncResult> => {
  const report = (stage: SyncStage, fraction: number, pages = 0) =>
    onProgress?.({ stage, fraction, label: STAGE_LABEL[stage], pages });
  const supabase = getSupabase();
  if (!isCloudConfigured() || !supabase) {
    return { pushed: 0, pulled: 0, skipped: true, error: 'Nuvem não configurada.' };
  }

  const meta = await loadSyncMeta();
  let pushedCount = 0;
  let pulledCount = 0;
  try {
    report('notes', 0.1);
    const locals = await getAllNotes();
    // Página ainda sem confirmação de existência remota? Primeiro faça uma
    // conferência completa para evitar tratar como nova uma página canônica já na nuvem.
    const window = pullWindow(meta.lastPulledAt, locals.some((note) => note.serverUpdatedAt == null));
    const remoteRows = (await fetchRowsPaged(supabase, TABLE, userId, window.since)) as RemoteNote[];
    report('notes', 0.35);

    const localMap = new Map(locals.map((note) => [note.id, note]));
    const remoteIds = new Set(remoteRows.map((row) => row.id));
    const remoteMerged = remoteRows.map((row) => mergeNotes(localMap.get(row.id), fromRemote(row)));
    let incoming = 0;
    for (const merged of remoteMerged) {
      const local = localMap.get(merged.id);
      if (!local || local.updatedAt !== merged.updatedAt || local.deleted !== merged.deleted) incoming += 1;
    }
    if (remoteMerged.length) await putNotes(remoteMerged);
    pulledCount = remoteMerged.length;
    report('notes', 0.55, incoming);

    // Incremental page only returns changed remote IDs. Locally synced IDs are
    // also known to exist remotely; they must not be mistaken for new pages.
    const knownRemoteIds = new Set(remoteIds);
    locals.forEach((note) => {
      if (note.serverUpdatedAt != null) knownRemoteIds.add(note.id);
    });
    const plan = planPushDetailed(locals, remoteMerged, knownRemoteIds);
    let trashConflicts = 0;
    report('push', 0.7, incoming);
    if (plan.push.length) {
      const rows = plan.push.map((note) => toRemote(note, userId));
      const { data, error } = await supabase
        .from(TABLE)
        .upsert(rows, { onConflict: 'id' })
        .select('id,updated_at,deleted,deleted_state_at');
      if (error) throw error;
      const savedRows = (data ?? []) as { id: string; updated_at: string; deleted: boolean; deleted_state_at: string | null }[];
      const savedAt = new Map(rows.map((row) => [row.id, row.updated_at]));
      const actualById = new Map(savedRows.map((row) => [row.id, row]));
      trashConflicts = plan.push.filter((note) => {
        const actual = actualById.get(note.id);
        return actual && actual.deleted !== note.deleted;
      }).length;
      const pushed = plan.push.map((note) => {
        const actual = actualById.get(note.id);
        const updatedAt = actual?.updated_at ?? savedAt.get(note.id) ?? note.updatedAt;
        return {
          ...note,
          deleted: actual?.deleted ?? note.deleted,
          deletedStateAt: stamp(actual?.deleted_state_at) ?? note.deletedStateAt,
          dirty: false,
          updatedAt,
          serverUpdatedAt: updatedAt,
        };
      });
      pushedCount = pushed.length;
      await putNotes([...pushed, ...plan.settle]);
    } else if (plan.settle.length) {
      await putNotes(plan.settle);
    }

    report('images', 0.85, incoming);
    const attachmentResult = await syncAttachments(supabase, userId, window.since, window.full);
    const now = new Date().toISOString();
    // Só avançamos a marca d'água se as DUAS tabelas completaram a leitura e o envio.
    await saveSyncMeta({ ...meta, lastPulledAt: now, lastSyncedAt: now, lastError: null });
    report('images', 0.95, incoming);
    report('done', 1, incoming + attachmentResult.incoming);
    return {
      pushed: pushedCount,
      pulled: pulledCount,
      skipped: false,
      incoming: incoming + attachmentResult.incoming,
      oversize: attachmentResult.oversize,
      trashConflicts,
    };
  } catch (error) {
    const message = friendlySyncError(error);
    await saveSyncMeta({ ...meta, lastError: message });
    return { pushed: pushedCount, pulled: pulledCount, skipped: false, error: message };
  }
};

/** exportado apenas para teste: garante que nada vazio vai para o banco */
export const toRemoteForTest = toRemote;
