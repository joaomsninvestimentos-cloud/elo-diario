/**
 * Página do dia — criada uma única vez por dia, em todos os aparelhos.
 *
 * O id é derivado do dono + data (uuid v5), então celular, tablet e PC
 * geram exatamente o mesmo id para o mesmo dia: a sincronização junta
 * as cópias em vez de criar duplicatas.
 */
import type { Note } from './types';
import { emptyNote } from './types';

/** Título da página do dia: "Segunda-feira, 30 de novembro" */
export const dayTitle = (date = new Date()): string => {
  const text = date.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Chave estável do dia no fuso local: "2026-11-30" */
export const dayKey = (date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/** uuid v5 determinístico (SHA-1 do nome + namespace do aparelho). */
const NAMESPACE = '6f1c6f0e-9a2f-4f6e-9f2b-6f1c6f0e9a2f';

const hexToBytes = (hex: string) =>
  Uint8Array.from(hex.match(/.{2}/g) ?? [], (byte) => parseInt(byte, 16));

/** Implementação mínima de SHA-1 (usada só para derivar o id). */
const sha1 = (bytes: Uint8Array): Uint8Array => {
  const bitLength = bytes.length * 8;
  const withOne = new Uint8Array((((bytes.length + 8) >> 6) + 1) * 64);
  withOne.set(bytes);
  withOne[bytes.length] = 0x80;
  const view = new DataView(withOne.buffer);
  view.setUint32(withOne.length - 4, bitLength >>> 0, false);
  view.setUint32(withOne.length - 8, Math.floor(bitLength / 2 ** 32), false);

  const words = new Uint32Array(80);
  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  for (let chunk = 0; chunk < withOne.length; chunk += 64) {
    for (let i = 0; i < 16; i += 1) words[i] = view.getUint32(chunk + i * 4, false);
    for (let i = 16; i < 80; i += 1) {
      const value = words[i - 3] ^ words[i - 8] ^ words[i - 14] ^ words[i - 16];
      words[i] = (value << 1) | (value >>> 31);
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let i = 0; i < 80; i += 1) {
      let f: number;
      let k: number;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (((a << 5) | (a >>> 27)) + f + e + k + words[i]) >>> 0;
      e = d;
      d = c;
      c = (b << 30) | (b >>> 2);
      b = a;
      a = temp;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const out = new Uint8Array(20);
  const outView = new DataView(out.buffer);
  [h0, h1, h2, h3, h4].forEach((word, index) => outView.setUint32(index * 4, word, false));
  return out;
};

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * Id determinístico da página do dia.
 * Mesmo usuário + mesmo dia → mesmo id em qualquer aparelho.
 */
export const dailyNoteId = (userId: string, key = dayKey()): string => {
  const name = new TextEncoder().encode(`${userId}:${key}`);
  const namespace = hexToBytes(NAMESPACE.replace(/-/g, ''));
  const input = new Uint8Array(namespace.length + name.length);
  input.set(namespace);
  input.set(name, namespace.length);
  const hash = sha1(input);
  const hex = toHex(hash).slice(0, 32).split('');
  hex[12] = '5'; // versão 5
  const variant = (parseInt(hex[16], 16) & 0x3) | 0x8;
  hex[16] = variant.toString(16);
  const value = hex.join('');
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
};

/** A página do dia, nova (ainda não salva). */
export const dailyNote = (userId: string, date = new Date()): Note => ({
  ...emptyNote(dayTitle(date)),
  id: dailyNoteId(userId, dayKey(date)),
});

/** É a página de hoje? (comparação pelo id, não pelo título) */
export const isTodayPage = (note: Note, userId: string, date = new Date()) =>
  note.id === dailyNoteId(userId, dayKey(date));

/** É uma página criada automaticamente (título = data)? */
export const looksAutoTitled = (note: Note, date = new Date()) =>
  note.title.trim() === dayTitle(date);

const DAILY_TITLE =
  /^(segunda|terça|quarta|quinta|sexta|sábado|domingo)(-feira)?,? \d{1,2} de [a-zçãéêíóôú]+$/i;

export const looksLikeDailyTitle = (title: string) => DAILY_TITLE.test(title.trim());

/**
 * Repara duplicatas da página do dia criadas antes desta correção.
 *
 * Junta o conteúdo de todas as cópias na página canônica do dia e marca
 * as outras como apagadas — assim a limpeza se espalha para os outros
 * aparelhos pela sincronização.
 */
export const dedupeDailyPages = (
  notes: Note[],
  userId: string,
  now = new Date().toISOString(),
  /** página do dia que veio da nuvem e deve ser mantida */
  preferredId?: string,
): { notes: Note[]; changed: Note[] } => {
  const groups = new Map<string, Note[]>();

  for (const note of notes) {
    if (note.deleted || !looksLikeDailyTitle(note.title)) continue;
    const date = new Date(note.createdAt);
    const key = dayKey(Number.isNaN(date.getTime()) ? new Date() : date);
    const id = dailyNoteId(userId, key);
    groups.set(id, [...(groups.get(id) ?? []), note]);
  }

  const removed = new Set<string>();
  const merged: Note[] = [];
  const changed: Note[] = [];

  for (const [canonicalId, group] of groups) {
    if (group.length < 2) continue;
    /**
     * Só age quando uma das páginas é a do PRÓPRIO APP (id derivado da data).
     * Várias páginas datadas escritas à mão — porque a pessoa gosta de datar
     * o que escreve — não são juntadas nem apagadas por aqui.
     */
    if (!group.some((note) => note.id === canonicalId)) continue;
    const sorted = [...group].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    // fica com a página canônica (ou a que já existe na nuvem), para não
    // apagar no servidor o que os outros aparelhos estão usando
    const keep =
      sorted.find((note) => note.id === canonicalId) ??
      (preferredId ? sorted.find((note) => note.id === preferredId) : undefined) ??
      sorted[0];
    // junta o texto das OUTRAS cópias (nunca duplica o da que fica)
    const extraBodies = sorted
      .filter((note) => note.id !== keep.id)
      .map((note) => note.body.trim())
      .filter(Boolean);

    const body = [keep.body.trim(), ...extraBodies].filter(Boolean).join('\n\n');
    const keeper: Note = {
      ...keep,
      body,
      bodyAt: extraBodies.length ? now : keep.bodyAt,
      updatedAt: now,
      dirty: true,
    };
    merged.push(keeper);
    removed.add(keep.id);
    changed.push(keeper);

    for (const duplicate of sorted) {
      if (duplicate.id === keep.id) continue;
      removed.add(duplicate.id);
      const previousStateAt = Date.parse(duplicate.deletedStateAt || duplicate.updatedAt);
      const deletedStateAt = new Date(
        Math.max(Date.parse(now), Number.isFinite(previousStateAt) ? previousStateAt + 1 : 0),
      ).toISOString();
      changed.push({ ...duplicate, deleted: true, deletedStateAt, dirty: true, updatedAt: deletedStateAt });
    }
  }

  if (!changed.length) return { notes, changed };

  // a página canônica sai da lista antiga e entra uma única vez, já mesclada
  const result = notes
    .filter((note) => !removed.has(note.id) && !merged.some((keeper) => keeper.id === note.id))
    .map((note) => merged.find((item) => item.id === note.id) ?? note);

  for (const keeper of merged) {
    if (!result.some((note) => note.id === keeper.id)) result.push(keeper);
  }

  const seen = new Set<string>();
  const unique = result.filter((note) => {
    if (seen.has(note.id)) return false;
    seen.add(note.id);
    return true;
  });

  return { notes: unique, changed };
};
