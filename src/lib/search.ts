import { stripMarkup } from './markup';

export const normalizeSearch = (value: string): string =>
  stripMarkup(value)
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR');

interface MatchRange {
  start: number;
  end: number;
}

/** Mapeia índices sem acento de volta aos offsets UTF-16 do texto original. */
export const findSearchMatch = (raw: string, query: string): MatchRange | null => {
  const text = stripMarkup(raw);
  const needle = normalizeSearch(query.trim());
  if (!needle) return null;

  let folded = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  for (const character of text) {
    const normalized = character
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLocaleLowerCase('pt-BR');
    for (let index = 0; index < normalized.length; index += 1) {
      folded += normalized[index];
      starts.push(offset);
      ends.push(offset + character.length);
    }
    offset += character.length;
  }

  const at = folded.indexOf(needle);
  if (at < 0) return null;
  return { start: starts[at], end: ends[at + needle.length - 1] };
};

export const matchesSearch = (raw: string, query: string): boolean =>
  normalizeSearch(query.trim()) === '' || Boolean(findSearchMatch(raw, query));

export interface SearchExcerpt {
  before: string;
  match: string;
  after: string;
}

export const searchExcerpt = (raw: string, query: string, context = 48): SearchExcerpt | null => {
  const text = stripMarkup(raw).replace(/\s+/g, ' ').trim();
  const range = findSearchMatch(text, query);
  if (!range) return null;
  const start = Math.max(0, range.start - context);
  const end = Math.min(text.length, range.end + context);
  return {
    before: `${start > 0 ? '…' : ''}${text.slice(start, range.start)}`,
    match: text.slice(range.start, range.end),
    after: `${text.slice(range.end, end)}${end < text.length ? '…' : ''}`,
  };
};
