/**
 * Diagnóstico do aparelho — obrigatório para entender por que uma página
 * não chegou no outro aparelho. Tudo local, nada é enviado.
 */
import {
  checkDb,
  getAllAttachments,
  getAllNotes,
  getDbProblem,
  isStorageFallback,
  loadSyncMeta,
} from './db';
import { dailyNoteId, dayKey } from './daily';
import type { Note } from './types';
import { isCloudConfigured } from './supabase';

export interface DiagnoseReport {
  lines: { label: string; value: string; bad?: boolean }[];
  summary: string;
}

const date = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('pt-BR') : 'nunca';

export const localDiagnose = async (userId: string | null): Promise<DiagnoseReport> => {
  const [notes, meta, attachments] = await Promise.all([
    getAllNotes(),
    loadSyncMeta(),
    getAllAttachments().catch(() => []),
  ]);
  const pendingImages = attachments.filter((item) => item.dirty && !item.deleted).length;
  const dbProblem = await checkDb();
  const dbDetail = getDbProblem();
  const stale = (iso: string | undefined) =>
    iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000)) : null;
  const alive = notes.filter((note) => !note.deleted);
  const pending = notes.filter((note) => note.dirty);
  const todayId = userId ? dailyNoteId(userId, dayKey()) : null;
  const today = todayId ? notes.find((note) => note.id === todayId) : undefined;
  const noStamp = notes.filter(
    (note) => !note.createdAt || !note.updatedAt || !note.titleAt || !note.bodyAt,
  );

  const lines: DiagnoseReport['lines'] = [
    { label: 'Aparelho', value: navigator.userAgent.includes('Android') ? 'Android' : navigator.platform },
    { label: 'Conta', value: userId ? `${userId.slice(0, 8)}…` : 'sem login (modo local)', bad: !userId },
    { label: 'Nuvem', value: isCloudConfigured() ? 'configurada' : 'não configurada', bad: !isCloudConfigured() },
    {
      label: 'Imagens neste aparelho',
      value: attachments.length
        ? `${attachments.filter((item) => !item.deleted).length} guardada(s)` +
          (pendingImages ? ` · ${pendingImages} esperando envio` : '')
        : 'nenhuma',
      bad: pendingImages > 0,
    },
    {
      label: 'Modo de armazenamento',
      value: isStorageFallback() ? 'modo seguro (sem imagens permanentes)' : 'normal',
      bad: isStorageFallback(),
    },
    {
      label: 'Banco do navegador',
      value: dbProblem ? `com problema: ${dbProblem}` : 'ok',
      bad: Boolean(dbProblem),
    },
    {
      label: 'Sincronização travada?',
      value: (() => {
        if (!pending.length) return 'nada esperando envio';
        const ages = pending
          .map((note) => stale(note.updatedAt))
          .filter((minutes): minutes is number => minutes !== null);
        const worst = ages.length ? Math.max(...ages) : 0;
        return worst >= 2 ? `sim — ${pending.length} página(s) parada(s) há ${worst} min` : 'não';
      })(),
      bad:
        pending.length > 0 &&
        Math.max(
          0,
          ...pending
            .map((note) => stale(note.updatedAt))
            .filter((minutes): minutes is number => minutes !== null),
        ) >= 2,
    },
    { label: 'Páginas no aparelho', value: String(alive.length) },
    {
      label: 'Esperando envio',
      value: pending.length ? `${pending.length} página(s)` : 'nenhuma',
      bad: pending.length > 0,
    },
    { label: 'Última sincronização', value: date(meta.lastSyncedAt), bad: !meta.lastSyncedAt },
    {
      label: 'Último erro',
      value: meta.lastError ?? dbDetail ?? 'nenhum',
      bad: Boolean(meta.lastError ?? dbDetail),
    },
    {
      label: 'Página de hoje',
      value: today ? `existe (${today.id.slice(0, 8)}…)` : 'não existe neste aparelho',
      bad: !today,
    },
    { label: 'Carimbos inválidos', value: noStamp.length ? `${noStamp.length} página(s)` : 'nenhum', bad: noStamp.length > 0 },
    {
      label: 'Enviadas por último',
      value: (() => {
        const sent = notes.filter((note) => !note.dirty && note.serverUpdatedAt);
        if (!sent.length) return 'nenhuma ainda';
        const latest = sent.map((note) => note.serverUpdatedAt!).sort().at(-1)!;
        const minutes = Math.floor((Date.now() - new Date(latest).getTime()) / 60_000);
        return minutes < 1 ? 'agora mesmo' : `há ${minutes} min`;
      })(),
      bad: pending.length > 0 && notes.some((note) => note.dirty && note.updatedAt < new Date(Date.now() - 15 * 60_000).toISOString()),
    },
  ];

  const problems = lines.filter((line) => line.bad).length;
  const summary = problems
    ? `${problems} ponto(s) para olhar — veja abaixo.`
    : 'Nada errado neste aparelho.';

  return { lines, summary };
};

/** Texto para colar numa mensagem quando for pedir ajuda. */
export const reportToText = (report: DiagnoseReport, notes: Note[]) => {
  const alive = notes.filter((note) => !note.deleted);
  const rows = alive
    .map((note) => `- ${note.updatedAt.slice(0, 16)} | ${note.title || '(sem título)'} | ${note.dirty ? 'pendente' : 'enviada'}`)
    .join('\n');
  return [
    'Diagnóstico Elo Diário',
    ...report.lines.map((line) => `${line.label}: ${line.value}`),
    '',
    'Páginas:',
    rows,
  ].join('\n');
};
