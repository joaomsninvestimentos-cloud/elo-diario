import { formatBytes } from './images';
import type { Attachment } from './types';

/**
 * O Supabase recusa requisições muito grandes (o limite do projeto é ~1 MB no
 * envio). Imagens antigas ou fotos não reduzidas passam disso e ficavam
 * eternamente "esperando envio" — e a imagem não chegava no outro aparelho.
 */
export const CLOUD_PAYLOAD_LIMIT = 900 * 1024;

/** estima o tamanho que o anexo ocupa no envio para a nuvem */
export const attachmentBytes = (attachment: Attachment): number => attachment.dataUrl.length;

export interface AttachmentSizeReport {
  ok: Attachment[];
  tooBig: Attachment[];
  totalBytes: number;
  warning: string | null;
}

export const inspectAttachments = (attachments: Attachment[]): AttachmentSizeReport => {
  const alive = attachments.filter((attachment) => !attachment.deleted);
  const ok: Attachment[] = [];
  const tooBig: Attachment[] = [];
  let totalBytes = 0;
  for (const attachment of alive) {
    const bytes = attachmentBytes(attachment);
    totalBytes += bytes;
    if (bytes > CLOUD_PAYLOAD_LIMIT) tooBig.push(attachment);
    else ok.push(attachment);
  }
  const warning = tooBig.length
    ? `${tooBig.length} imagem(ns) grande(s) demais para a nuvem (${tooBig
        .map((attachment) => formatBytes(attachmentBytes(attachment)))
        .slice(0, 3)
        .join(', ')}). Elas ficam neste aparelho, mas não chegam aos outros.`
    : null;
  return { ok, tooBig, totalBytes, warning };
};

/**
 * O envio tem de caber numa requisição. As páginas vão primeiro; as imagens
 * entram enquanto couberem, e o que sobra fica para a próxima sincronização
 * (em vez de a requisição inteira ser recusada e a imagem nunca subir).
 */
export const packForUpload = <T>(
  items: T[],
  sizeOf: (item: T) => number,
  limit = CLOUD_PAYLOAD_LIMIT,
) => {
  const included: T[] = [];
  const remaining: T[] = [];
  let used = 0;
  for (const item of items) {
    const size = sizeOf(item);
    if (included.length === 0 || used + size <= limit) {
      included.push(item);
      used += size;
    } else {
      remaining.push(item);
    }
  }
  return { included, remaining, used };
};
