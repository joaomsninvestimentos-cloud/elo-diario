import { useMemo } from 'react';
import type { Note } from '../lib/types';
import { noteLabel, notePreview } from '../lib/types';
import { inkToDataUrl } from '../lib/ink';
import { stripMarkup } from '../lib/markup';
import { searchExcerpt } from '../lib/search';

interface Props {
  note: Note;
  captions?: string[];
  searchQuery?: string;
  onClick: () => void;
}

const formatDate = (iso: string) => {
  const date = new Date(iso);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
};

const Excerpt = ({ text, query }: { text: string; query: string }) => {
  const excerpt = searchExcerpt(text, query);
  if (!excerpt) return <>{text}</>;
  return (
    <>
      {excerpt.before}
      <mark className="search-hit">{excerpt.match}</mark>
      {excerpt.after}
    </>
  );
};

export default function NoteCard({ note, captions = [], searchQuery = '', onClick }: Props) {
  const thumbnail = useMemo(() => inkToDataUrl(note.ink, 240, 320), [note.ink]);
  const query = searchQuery.trim();
  const title = stripMarkup(noteLabel(note));
  const body = stripMarkup(note.body);
  const bodyExcerpt = query ? searchExcerpt(body, query) : null;
  const captionMatch = query
    ? captions.map((caption) => ({ caption, excerpt: searchExcerpt(caption, query) })).find((item) => item.excerpt)
    : undefined;
  const titleMatch = query ? searchExcerpt(title, query) : null;
  const preview = query
    ? bodyExcerpt
      ? body
      : captionMatch
        ? `Legenda da imagem: ${captionMatch.caption}`
        : titleMatch
          ? title
          : stripMarkup(notePreview(note))
    : stripMarkup(notePreview(note));
  const previewIsCaption = Boolean(query && !bodyExcerpt && captionMatch);
  const previewIsTitle = Boolean(query && !bodyExcerpt && !captionMatch && titleMatch);

  return (
    <button type="button" className="note-card" data-note-id={note.id} onClick={onClick}>
      <div className="note-card-head">
        <span className="note-date">{formatDate(note.updatedAt)}</span>
        {note.dirty && <span className="dot-dirty" title="Ainda não sincronizado" />}
      </div>
      <h3 className="note-title">
        {query && titleMatch ? <Excerpt text={title} query={query} /> : title}
      </h3>
      {preview && (
        <p className="note-preview">
          {previewIsCaption ? (
            <>Legenda da imagem: <Excerpt text={captionMatch!.caption} query={query} /></>
          ) : previewIsTitle ? (
            <Excerpt text={title} query={query} />
          ) : bodyExcerpt ? (
            <Excerpt text={body} query={query} />
          ) : (
            preview
          )}
        </p>
      )}
      {thumbnail && <img className="note-thumb" src={thumbnail} alt="" loading="lazy" />}
    </button>
  );
}
