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
}

/** Postgres recusa string vazia em coluna timestamp: normaliza para null. */
const stamp = (value: string | null | undefined): string | null => {
  if (!value) return null;
  return Number.isNaN(new Date(value).getTime()) ? null : value;
};

const toRemote = (note: Note, userId: string) => ({
  id: note.id,
  user_id: userId,
  title: note.title,
  body: note.body,
  ink: note.ink,
  created_at: stamp(note.createdAt) ?? new Date().toISOString(),
  updated_at: stamp(note.updatedAt) ?? new Date().toISOString(),
  title_at: stamp(note.titleAt) ?? stamp(note.updatedAt) ?? new Date().toISOString(),
  body_at: stamp(note.bodyAt) ?? stamp(note.updatedAt) ?? new Date().toISOString(),
  ink_at: stamp(note.inkAt),
  deleted: note.deleted,
});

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
  dirty: false,
  serverUpdatedAt: stamp(row.updated_at),
});

/** maior carimbo entre dois campos (usado para o updated_at do registro) */
const newest = (...dates: (string | null)[]): string =>
  dates.filter(Boolean).sort().at(-1) as string;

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
  const neverSynced = local.serverUpdatedAt === null;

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
  const differsFromRemote =
    title.value !== remote.title ||
    body.value !== remote.body ||
    !sameInk(ink.value, remote.ink) ||
    local.deleted !== remote.deleted;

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
    deleted: local.deleted || remote.deleted,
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
  const onlyLocal = locals.filter((note) => !remoteIds.has(note.id) && note.dirty);
  const toPush = merged.filter((note) => note.dirty);
  const pushIdsAll = new Set([...toPush, ...onlyLocal].map((note) => note.id));
  const settle = locals
    .filter((note) => remoteIds.has(note.id) && !pushIdsAll.has(note.id))
    .map((note) => merged.find((item) => item.id === note.id) ?? note)
    .filter((note) => {
      const original = locals.find((item) => item.id === note.id);
      // estava pendente aqui e a nuvem já tem o mesmo conteúdo: só falta
      // marcar como sincronizada, senão o aparelho reabre a briga a cada volta
      return Boolean(original?.dirty || original?.serverUpdatedAt === null);
    });
  return { push: [...toPush, ...onlyLocal], settle };
};

export const planPush = (locals: Note[], merged: Note[], remoteIds: Set<string>): Note[] =>
  planPushDetailed(locals, merged, remoteIds).push;

const ATTACH_TABLE = 'attachments';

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

const attachmentToRemote = (item: Attachment, userId: string) => ({
  id: item.id,
  user_id: userId,
  note_id: item.noteId,
  data_url: item.dataUrl,
  width: item.width,
  height: item.height,
  caption: item.caption,
  created_at: stamp(item.createdAt) ?? new Date().toISOString(),
  updated_at: stamp(item.updatedAt) ?? new Date().toISOString(),
  caption_at: stamp(item.captionAt) ?? stamp(item.updatedAt) ?? new Date().toISOString(),
  deleted: item.deleted,
});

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
const syncAttachments = async (supabase: NonNullable<ReturnType<typeof getSupabase>>, userId: string) => {
  const locals = await getAllAttachments();
  const { data, error } = await supabase.from(ATTACH_TABLE).select('*').eq('user_id', userId);
  if (error) throw error;

  const remoteRows = (data ?? []) as RemoteAttachment[];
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

  const toPush = locals.filter(
    (item) =>
      item.dirty || (item.serverUpdatedAt === null && !remoteIds.has(item.id)) || !remoteIds.has(item.id),
  );
  // imagem grande demais nunca sobe: fica no aparelho e é avisada no Diagnóstico
  const { tooBig } = inspectAttachments(toPush);
  const tooBigIds = new Set(tooBig.map((item) => item.id));
  const allowed = toPush.filter((item) => !tooBigIds.has(item.id));
  // e o envio precisa caber numa requisição: o que sobrar vai na próxima
  const { included } = packForUpload(allowed, (item) => item.dataUrl.length);
  let oversize = tooBig.length;
  if (included.length) {
    const { error: pushError } = await supabase
      .from(ATTACH_TABLE)
      .upsert(included.map((item) => attachmentToRemote(item, userId)), { onConflict: 'id' });
    if (pushError) throw pushError;
    await putAttachments(
      included.map((item) => ({ ...item, dirty: false, serverUpdatedAt: item.updatedAt })),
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
  try {
    report('notes', 0.1);
    const locals = await getAllNotes();

    const { data, error: pullError } = await supabase.from(TABLE).select('*').eq('user_id', userId);
    if (pullError) throw pullError;

    report('notes', 0.35);
    const remoteRows = (data ?? []) as RemoteNote[];
    const localMap = new Map(locals.map((note) => [note.id, note]));
    const remoteIds = new Set(remoteRows.map((row) => row.id));

    let incoming = 0;
    const merged: Note[] = remoteRows.map((row) => {
      const local = localMap.get(row.id);
      const result = mergeNotes(local, fromRemote(row));
      if (!local || local.updatedAt !== result.updatedAt) incoming += 1;
      return result;
    });
    if (merged.length) await putNotes(merged);
    report('notes', 0.55, incoming);

    const plan = planPushDetailed(locals, merged, remoteIds);
    const toPush = plan.push;
    report('push', 0.7, incoming);
    if (toPush.length) {
      const rows = toPush.map((note) => toRemote(note, userId));
      const { error } = await supabase.from(TABLE).upsert(rows, { onConflict: 'id' });
      if (error) throw error;
      // grava o que a nuvem tem AGORA (o carimbo é do servidor): sem isso o
      // aparelho não consegue distinguir "nunca enviado" de "já sincronizado"
      const savedAt = new Map(rows.map((row) => [row.id, row.updated_at]));
      const pushed = toPush.map((note) => ({
        ...note,
        dirty: false,
        serverUpdatedAt: savedAt.get(note.id) ?? note.updatedAt,
      }));
      await putNotes([...pushed, ...plan.settle]);
    } else if (plan.settle.length) {
      await putNotes(plan.settle);
    }

    // imagens: tentativa própria, para uma falha de anexo não travar as páginas
    let attachmentsIncoming = 0;
    let oversize = 0;
    report('images', 0.85, incoming);
    try {
      const attachmentResult = await syncAttachments(supabase, userId);
      attachmentsIncoming = attachmentResult.incoming;
      oversize = attachmentResult.oversize;
    } catch {
      // tabela pode não existir ainda (usuário não rodou o SQL): segue sem imagens
    }

    report('images', 0.95, incoming);
    const now = new Date().toISOString();
    await saveSyncMeta({ ...meta, lastPulledAt: now, lastSyncedAt: now, lastError: null });
    report('done', 1, incoming + attachmentsIncoming);
    return {
      pushed: toPush.length,
      pulled: merged.length,
      skipped: false,
      incoming: incoming + attachmentsIncoming,
      oversize,
    };
  } catch (error) {
    const message = friendlySyncError(error);
    await saveSyncMeta({ ...meta, lastError: message });
    return { pushed: 0, pulled: 0, skipped: false, error: message };
  }
};

/** exportado apenas para teste: garante que nada vazio vai para o banco */
export const toRemoteForTest = toRemote;
