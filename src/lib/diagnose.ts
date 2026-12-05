/**
 * Diagnóstico do aparelho — obrigatório para entender por que uma página
 * não chegou no outro aparelho. Tudo local, nada é enviado.
 */
import { checkDb, getAllNotes, loadSyncMeta } from './db';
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
  const [notes, meta] = await Promise.all([getAllNotes(), loadSyncMeta()]);
  const dbProblem = await checkDb();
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
      label: 'Banco do navegador',
      value: dbProblem ? `com problema: ${dbProblem}` : 'ok',
      bad: Boolean(dbProblem),
    },
    { label: 'Páginas no aparelho', value: String(alive.length) },
    {
      label: 'Esperando envio',
      value: pending.length ? `${pending.length} página(s)` : 'nenhuma',
      bad: pending.length > 0,
    },
    { label: 'Última sincronização', value: date(meta.lastSyncedAt), bad: !meta.lastSyncedAt },
    { label: 'Último erro', value: meta.lastError ?? 'nenhum', bad: Boolean(meta.lastError) },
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
