export interface StrokePoint {
  /** posição normalizada 0..1 em relação à largura/altura da página */
  x: number;
  y: number;
  /** pressão da caneta 0..1 */
  p: number;
}

export interface Stroke {
  id: string;
  color: string;
  /** espessura base em px de página (largura de referência de 800px) */
  size: number;
  points: StrokePoint[];
}

export type Ink = Stroke[];

/** imagem anexada a uma página (fica na tabela separada `attachments`) */
export interface Attachment {
  id: string;
  noteId: string;
  /** data URL já reduzida (JPEG) */
  dataUrl: string;
  width: number;
  height: number;
  /** legenda opcional */
  caption: string;
  createdAt: string;
  updatedAt: string;
  captionAt: string;
  deleted: boolean;
  dirty: boolean;
  serverUpdatedAt: string | null;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  ink: Ink;
  createdAt: string;
  updatedAt: string;
  /** carimbos por campo: permitem mesclar edições de aparelhos diferentes */
  titleAt: string;
  bodyAt: string;
  inkAt: string | null;
  deleted: boolean;
  /** horário da última ação de apagar/restaurar (independente do conteúdo) */
  deletedStateAt?: string | null;
  /** precisa ser enviado para a nuvem */
  dirty: boolean;
  /** última versão conhecida vinda do servidor (ISO) */
  serverUpdatedAt: string | null;
}

export interface SyncMeta {
  lastPulledAt: string | null;
  deviceId: string;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export const emptyAttachment = (noteId: string, dataUrl: string, width: number, height: number): Attachment => {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    noteId,
    dataUrl,
    width,
    height,
    caption: '',
    createdAt: now,
    updatedAt: now,
    captionAt: now,
    deleted: false,
    dirty: true,
    serverUpdatedAt: null,
  };
};

export const emptyNote = (title = ''): Note => {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title,
    body: '',
    ink: [],
    createdAt: now,
    updatedAt: now,
    titleAt: now,
    bodyAt: now,
    inkAt: null,
    deleted: false,
    // criar/editar conteúdo não é uma ação de lixeira
    deletedStateAt: null,
    dirty: true,
    serverUpdatedAt: null,
  };
};

export const noteLabel = (note: Note): string => {
  const title = note.title.trim();
  if (title) return title;
  const body = note.body.trim().replace(/\s+/g, ' ');
  if (body) return body.slice(0, 60);
  return note.ink.length ? 'Página escrita à mão' : 'Página em branco';
};

export const notePreview = (note: Note): string => {
  if (note.title.trim() && note.body.trim()) return note.body.trim().replace(/\s+/g, ' ').slice(0, 90);
  if (!note.title.trim() && note.body.trim()) return '';
  return note.ink.length ? `${note.ink.length} traço${note.ink.length > 1 ? 's' : ''}` : '';
};

/**
 * Onde o usuário parou de escrever em cada página.
 * Guardado só no aparelho (abaixo do texto na nuvem), porque posição de
 * cursor não é conteúdo — mas evita reabrir sempre no começo.
 */
export type ReadingPositions = Record<string, number>;

const POSITIONS_KEY = 'elo:positions';

export const loadPositions = (): ReadingPositions => {
  try {
    const raw = localStorage.getItem(POSITIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return typeof parsed === 'object' && parsed ? parsed : {};
  } catch {
    return {};
  }
};

/**
 * Guarda onde o usuário parou.
 *
 * A posição 0 é ignorada de propósito: é o valor "sem informação" e era
 * ela que sobrescrevia o ponto real (ao tocar em "Começo" ou ao rolar
 * por código). Zero e negativo nunca são gravados.
 */
export const savePosition = (noteId: string, offset: number): void => {
  if (!Number.isFinite(offset) || offset <= 0) return;
  try {
    const all = loadPositions();
    const previous = all[noteId] ?? 0;
    // não regride por engano: só grava se andou para frente ou mudou de fato
    if (offset === previous) return;
    all[noteId] = Math.round(offset);
    localStorage.setItem(POSITIONS_KEY, JSON.stringify(all));
  } catch {
    // sem espaço ou modo privado: seguir sem lembrar a posição
  }
};

export const clearPosition = (noteId: string): void => {
  const all = loadPositions();
  delete all[noteId];
  try {
    localStorage.setItem(POSITIONS_KEY, JSON.stringify(all));
  } catch {
    // ignora
  }
};

/** marcador "continuar daqui" — uma posição escolhida a dedo por página */
export type Bookmarks = Record<string, { offset: number; preview: string; at: string }>;

const BOOKMARKS_KEY = 'elo:bookmarks';

export const loadBookmarks = (): Bookmarks => {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return typeof parsed === 'object' && parsed ? parsed : {};
  } catch {
    return {};
  }
};

export const setBookmark = (noteId: string, offset: number, preview: string): void => {
  try {
    const all = loadBookmarks();
    all[noteId] = { offset, preview: preview.slice(0, 90), at: new Date().toISOString() };
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(all));
  } catch {
    // modo privado: segue sem marcador
  }
};

export const clearBookmark = (noteId: string): void => {
  const all = loadBookmarks();
  delete all[noteId];
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(all));
  } catch {
    // ignora
  }
};

/** trecho de texto em volta da posição, para identificar o marcador */
export const previewAt = (text: string, offset: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  const approx = Math.round((offset / Math.max(1, text.length)) * flat.length);
  const start = Math.max(0, approx - 30);
  return flat.slice(start, start + 90).trim();
};

/** posição válida para retomar (0 e lixo são descartados) */
export const resumeOffset = (noteId: string, textLength: number): number => {
  const saved = loadPositions()[noteId];
  if (typeof saved === 'number' && Number.isFinite(saved) && saved > 0) {
    return Math.min(saved, Math.max(0, textLength - 1));
  }
  const bookmarked = loadBookmarks()[noteId];
  if (bookmarked && bookmarked.offset > 0) return Math.min(bookmarked.offset, Math.max(0, textLength - 1));
  // sem nada guardado: fim do texto, que é onde a escrita parou
  return Math.max(0, textLength - 1);
};
