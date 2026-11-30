/**
 * Sinais de cuidado — análise 100% local, sem enviar nada para fora.
 *
 * Por que local: o diário guarda o que é mais íntimo. Nenhuma palavra sai
 * do aparelho. A análise lê todas as páginas já escritas e continua
 * acompanhando as novas, sempre que você abrir o painel.
 */
import type { Note } from './types';
import { stripMarkup } from './markup';

export type SignalLevel = 'care' | 'attention' | 'good';

export interface SignalHit {
  noteId: string;
  noteTitle: string;
  date: string;
  /** trecho curto, sem o resto do texto */
  excerpt: string;
  words: string[];
}

export interface SignalReport {
  level: SignalLevel;
  headline: string;
  detail: string;
  hits: SignalHit[];
  pagesRead: number;
  wordsRead: number;
  /** dias desde a última página escrita */
  daysSinceLast: number | null;
}

/** Expressões que pedem atenção — escritas em minúsculas, sem acento. */
const CARE_TERMS = [
  'nao quero mais viver',
  'nao quero viver',
  'quero morrer',
  'vontade de morrer',
  'pensando em morrer',
  'melhor morrer',
  'nao vale a pena viver',
  'nao vejo saida',
  'acabar com tudo',
  'me matar',
  'me cortar',
  'sumir para sempre',
  'ninguem sentiria falta',
  'seria melhor sem mim',
];

const ATTENTION_TERMS = [
  'desespero',
  'desesperanc',
  'sem forcas',
  'nao aguento mais',
  'exausto',
  'exausta',
  'cansado demais',
  'cansada demais',
  'ansiedade',
  'crise de ansiedade',
  'panico',
  'tristeza',
  'muito triste',
  'sozinho',
  'sozinha',
  'solidao',
  'insonia',
  'nao durmo',
  'humilh',
  'medo',
  'culpa',
  'fracasso',
  'inutil',
  'raiva',
  'briga',
  'gritou comigo',
];

const GOOD_TERMS = [
  'gratidao',
  'grato',
  'grata',
  'feliz',
  'alegria',
  'consegui',
  'orgulho',
  'tranquilo',
  'tranquila',
  'esperanca',
  'melhor',
  'leve',
  'amor',
  'abraco',
  'conquista',
  'venci',
];

/** tira acento e normaliza para comparar palavras */
export const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const countTerm = (haystack: string, term: string) => {
  let count = 0;
  let index = haystack.indexOf(term);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(term, index + term.length);
  }
  return count;
};

const excerptAround = (text: string, term: string) => {
  const flat = text.replace(/\s+/g, ' ');
  const index = normalize(flat).indexOf(term);
  if (index === -1) return flat.slice(0, 90);
  const start = Math.max(0, index - 38);
  const cut = flat.slice(start, Math.min(flat.length, index + term.length + 46)).trim();
  return `${start > 0 ? '…' : ''}${cut}${index + term.length + 46 < flat.length ? '…' : ''}`;
};

/** Todos os textos das páginas, com o id e a data de cada uma. */
const readPages = (notes: Note[]) =>
  notes
    .filter((note) => !note.deleted)
    .map((note) => {
      const text = stripMarkup(`${note.title}\n${note.body}`);
      return {
        id: note.id,
        title: note.title.trim() || 'Página sem título',
        date: note.updatedAt,
        text,
        flat: normalize(text),
        words: text.trim() ? text.trim().split(/\s+/).length : 0,
      };
    });

const daysBetween = (iso: string, now: number) => {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  return Math.max(0, Math.floor((now - then) / 86_400_000));
};

export const analyzeJournal = (notes: Note[], now = Date.now()): SignalReport => {
  const pages = readPages(notes);
  const wordsRead = pages.reduce((sum, page) => sum + page.words, 0);

  const hits: SignalHit[] = [];
  let careCount = 0;
  let attentionCount = 0;
  let goodCount = 0;

  for (const page of pages) {
    const care = CARE_TERMS.filter((term) => page.flat.includes(term));
    const attention = ATTENTION_TERMS.filter((term) => page.flat.includes(term));
    const good = GOOD_TERMS.filter((term) => page.flat.includes(term));

    careCount += care.reduce((sum, term) => sum + countTerm(page.flat, term), 0);
    attentionCount += attention.reduce((sum, term) => sum + countTerm(page.flat, term), 0);
    goodCount += good.reduce((sum, term) => sum + countTerm(page.flat, term), 0);

    const words = [...care, ...attention, ...good];
    if (care.length || attention.length >= 2) {
      hits.push({
        noteId: page.id,
        noteTitle: page.title,
        date: page.date,
        excerpt: excerptAround(page.text, care[0] ?? attention[0]),
        words,
      });
    }
  }

  hits.sort((a, b) => b.date.localeCompare(a.date));
  const lastDate = pages.map((page) => page.date).sort().at(-1) ?? null;
  const daysSinceLast = lastDate ? daysBetween(lastDate, now) : null;

  if (!pages.length) {
    return {
      level: 'good',
      headline: 'Nada escrito ainda',
      detail: 'Quando você começar a escrever, o acompanhamento aparece aqui.',
      hits: [],
      pagesRead: 0,
      wordsRead: 0,
      daysSinceLast: null,
    };
  }

  if (careCount > 0) {
    return {
      level: 'care',
      headline: 'Um trecho seu pede cuidado',
      detail:
        'Encontrei palavras de sofrimento muito forte em uma das páginas. Você não precisa passar por isso sozinho: o CVV atende de graça, 24 horas, no 188 (ligação ou chat em cvv.org.br).',
      hits: hits.slice(0, 5),
      pagesRead: pages.length,
      wordsRead,
      daysSinceLast,
    };
  }

  if (attentionCount > goodCount) {
    return {
      level: 'attention',
      headline: 'O tom das suas páginas tem pesado',
      detail:
        'Mais palavras de cansaço e preocupação do que de leveza ultimamente. Vale olhar com carinho para o que está ocupando mais espaço na sua cabeça — e, se fizer sentido, conversar com alguém de confiança.',
      hits: hits.slice(0, 5),
      pagesRead: pages.length,
      wordsRead,
      daysSinceLast,
    };
  }

  if (daysSinceLast !== null && daysSinceLast >= 7) {
    return {
      level: 'attention',
      headline: `Faz ${daysSinceLast} dias desde a última página`,
      detail:
        'A escrita no diário costuma ajudar a organizar a cabeça. Que tal cinco minutos hoje? Não precisa ser bonito — só seu.',
      hits: [],
      pagesRead: pages.length,
      wordsRead,
      daysSinceLast,
    };
  }

  return {
    level: 'good',
    headline: 'Seu diário está em dia',
    detail: `Li ${pages.length} ${pages.length === 1 ? 'página' : 'páginas'} suas: o tom está equilibrado e você está escrevendo com constância.`,
    hits: hits.slice(0, 5),
    pagesRead: pages.length,
    wordsRead,
    daysSinceLast,
  };
};

export const SIGNAL_LABEL: Record<SignalLevel, string> = {
  care: 'Pedir ajuda agora',
  attention: 'Vale atenção',
  good: 'Em dia',
};
