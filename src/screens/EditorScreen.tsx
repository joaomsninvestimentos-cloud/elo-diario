import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Clock from '../components/Clock';
import ImageAttachments from '../components/ImageAttachments';
import HistorySheet from '../components/HistorySheet';
import { BUTTONS, type FormatAction } from '../lib/formatting';
import {
  caretOffset,
  htmlToMarkup,
  markupToHtml,
  scrollToOffset,
  scrollToOffsetReliable,
  resumeAtOffset,
  setCaretAtOffset,
  toggleSelectionFormat,
} from '../lib/htmlMarkup';
import InkCanvas from '../components/InkCanvas';
import {
  HIGHLIGHT_LABEL,
  HIGHLIGHT_NAMES,
  HIGHLIGHT_SWATCH,
  loadHighlightColor,
  saveHighlightColor,
  type HighlightColor,
} from '../lib/highlight';
import type { Note, Stroke } from '../lib/types';
import {
  clearBookmark,
  loadBookmarks,
  noteLabel,
  previewAt,
  resumeOffset,
  savePosition,
  setBookmark,
} from '../lib/types';
import { PEN_COLORS, PEN_SIZES, SMOOTHING_LABEL, inkToDataUrl, type Smoothing } from '../lib/ink';
import { extractText } from '../lib/ocr';
import { MAX_ATTACHMENTS_PER_NOTE, imageFromItems, prepareImage } from '../lib/images';
import type { Attachment } from '../lib/types';

interface Props {
  note: Note;
  onSave: (note: Note) => void;
  onBack: () => void;
  onDelete: (id: string) => void;
  /** grava e envia para a nuvem agora */
  onSaveNow?: (note: Note) => Promise<void>;
  /** devolve o texto de uma versão anterior */
  onRestoreVersion?: (title: string, body: string) => void;
}

type Tab = 'text' | 'ink';

export default function EditorScreen({
  note,
  onSave,
  onBack,
  onDelete,
  onSaveNow,
  onRestoreVersion,
}: Props) {
  const [draft, setDraft] = useState<Note>(note);
  const [tab, setTab] = useState<Tab>('text');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [highlightColor, setHighlightColor] = useState<HighlightColor>(() => loadHighlightColor());
  const [colorsOpen, setColorsOpen] = useState(false);
  // a caneta capacitiva chega como "touch"; travar o dedo por padrão deixava a tela sem resposta
  const [penOnly, setPenOnly] = useState(false);
  const [color, setColor] = useState(PEN_COLORS[0]);
  const [size, setSize] = useState(PEN_SIZES[1]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastHtml = useRef('');
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
  const [smoothing, setSmoothing] = useState<Smoothing>(() => {
    const saved = localStorage.getItem('elo:smoothing');
    return saved === 'off' || saved === 'light' || saved === 'strong' ? saved : 'light';
  });

  const chooseSmoothing = (value: Smoothing) => {
    setSmoothing(value);
    localStorage.setItem('elo:smoothing', value);
  };
  const [title, setTitle] = useState(note.title);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrMessage, setOcrMessage] = useState<string | null>(null);
  const draftRef = useRef(draft);
  const titleRef = useRef(title);
  const onSaveRef = useRef(onSave);
  const pendingRef = useRef(false);
  const savedAtRef = useRef(Date.now());
  const savedTimerRef = useRef<number | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const addImageRef = useRef<((file: File) => void) | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [savingNow, setSavingNow] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  draftRef.current = draft;
  titleRef.current = title;
  onSaveRef.current = onSave;

  /** grava o rascunho no aparelho (e um pouco depois na nuvem) se algo mudou */
  const flush = useCallback(() => {
    if (!pendingRef.current) return;
    pendingRef.current = false;
    const current = draftRef.current;
    onSaveRef.current({ ...current, title: titleRef.current, dirty: true });
    savedAtRef.current = Date.now();
    setSavedFlash(true);
    if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setSavedFlash(false), 1400);
  }, []);

  const touch = useCallback(() => {
    pendingRef.current = true;
  }, []);

  /**
   * "Salvar agora": grava no aparelho e já envia para a nuvem,
   * sem esperar o ciclo automático (útil quando quer ver no outro aparelho).
   */
  const saveNow = useCallback(async () => {
    const current = { ...draftRef.current, title: titleRef.current, dirty: true };
    pendingRef.current = false;
    onSaveRef.current(current);
    setSavedFlash(true);
    if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setSavedFlash(false), 1400);
    if (!onSaveNow) return;
    setSavingNow(true);
    setSaveMessage(null);
    try {
      await onSaveNow(current);
      setSaveMessage('Enviado para a nuvem ✓');
    } catch {
      setSaveMessage('Salvo no aparelho (a nuvem falhou, tento de novo)');
    } finally {
      setSavingNow(false);
      window.setTimeout(() => setSaveMessage(null), 4000);
    }
  }, [onSaveNow]);

  // salva ao sair da tela (voltar, trocar de aba do Android, fechar)
  useEffect(
    () => () => {
      if (pendingRef.current) {
        pendingRef.current = false;
        onSaveRef.current({ ...draftRef.current, title: titleRef.current, dirty: true });
      }
    },
    [],
  );

  // salva 700 ms depois da última alteração
  useEffect(() => {
    if (!pendingRef.current) return;
    const timer = window.setTimeout(flush, 700);
    return () => window.clearTimeout(timer);
  }, [draft, title, flush]);

  // aproveita a saída do app para gravar o que estiver pendente
  useEffect(() => {
    const onHide = () => flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
    };
  }, [flush]);

  const updateInk = (ink: Stroke[]) => {
    const now = new Date().toISOString();
    touch();
    setDraft((prev) => ({ ...prev, ink, inkAt: now, updatedAt: now, dirty: true }));
  };

  const undo = () => {
    const ink = draft.ink.slice(0, -1);
    updateInk(ink);
  };

  const clearPage = () => {
    if (!draft.ink.length) return;
    if (!window.confirm('Apagar todo o desenho desta página?')) return;
    updateInk([]);
  };

  const runOcr = async () => {
    if (!draft.ink.length) return;
    setOcrBusy(true);
    setOcrProgress(0);
    setOcrMessage(null);
    try {
      const text = await extractText(draft.ink, setOcrProgress);
      const now = new Date().toISOString();
      touch();
      setDraft((prev) => {
        const body = prev.body.trim() ? `${prev.body.trim()}\n\n${text}` : text;
        return { ...prev, body, bodyAt: now, updatedAt: now, dirty: true };
      });
      setTab('text');
      setOcrMessage(text ? 'Texto reconhecido e adicionado ao diário.' : 'Não encontrei texto legível.');
    } catch (error) {
      setOcrMessage(
        error instanceof Error
          ? `Falha ao reconhecer: ${error.message}`
          : 'Falha ao reconhecer o texto.',
      );
    } finally {
      setOcrBusy(false);
    }
  };

  const header = useMemo(() => noteLabel({ ...draft, title }), [draft, title]);

  // Ctrl+V fora do texto também anexa imagem (print da tela inteira)
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      // dentro do texto o handler do editor já cuida
      if (target?.closest?.('[contenteditable="true"]')) return;
      const file = imageFromItems(event.clipboardData?.items ?? null);
      if (!file) return;
      event.preventDefault();
      addImageRef.current?.(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // carrega as imagens da página ao abrir
  useEffect(() => {
    let active = true;
    import('../lib/db').then((db) =>
      db.getAttachmentsForNote(note.id).then((rows) => {
        if (active) setAttachments(rows);
      }),
    );
    return () => {
      active = false;
    };
  }, [note.id]);

  /** guarda (ou atualiza) uma imagem desta página */
  const storeAttachment = async (attachment: Attachment) => {
    const { putAttachment } = await import('../lib/db');
    await putAttachment(attachment);
    setAttachments((prev) => {
      const rest = prev.filter((item) => item.id !== attachment.id);
      return [...rest, attachment].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    });
  };

  /** recebe imagem do botão, da câmera ou do Ctrl+V */
  const addImage = async (file: File) => {
    setImageError(null);
    if (attachments.length >= MAX_ATTACHMENTS_PER_NOTE) {
      setImageError(`Esta página já tem ${MAX_ATTACHMENTS_PER_NOTE} imagens. Remova alguma para adicionar outra.`);
      return;
    }
    setImageBusy(true);
    try {
      const prepared = await prepareImage(file);
      const { emptyAttachment } = await import('../lib/types');
      await storeAttachment(
        emptyAttachment(note.id, prepared.dataUrl, prepared.width, prepared.height),
      );
    } catch (error) {
      setImageError(error instanceof Error ? error.message : 'Não consegui adicionar a imagem.');
    } finally {
      setImageBusy(false);
    }
  };

  addImageRef.current = addImage;

  const removeImage = async (id: string) => {
    const target = attachments.find((item) => item.id === id);
    if (!target) return;
    const now = new Date().toISOString();
    await storeAttachment({ ...target, deleted: true, dirty: true, updatedAt: now });
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const captionImage = async (id: string, caption: string) => {
    const target = attachments.find((item) => item.id === id);
    if (!target) return;
    const now = new Date().toISOString();
    await storeAttachment({ ...target, caption, captionAt: now, updatedAt: now, dirty: true });
  };

  /** aplica negrito/itálico/marcador na seleção — o texto muda na hora */
  const format = (action: FormatAction) => {
    const editor = bodyRef.current;
    if (!editor) return;
    const changed = toggleSelectionFormat(action, highlightColor);
    if (!changed) {
      editor.focus();
      return;
    }
    const now = new Date().toISOString();
    const html = editor.innerHTML;
    lastHtml.current = html;
    const body = htmlToMarkup(html);
    touch();
    setDraft((prev) => ({ ...prev, body, bodyAt: now, updatedAt: now, dirty: true }));
    editor.focus();
  };

  const openedRef = useRef(false);
  const [showResume, setShowResume] = useState(false);
  const [jumpMessage, setJumpMessage] = useState<string | null>(null);
  const [bookmark, setBookmarkState] = useState<{ offset: number; preview: string; at: string } | null>(
    () => loadBookmarks()[note.id] ?? null,
  );

  /**
   * Ao abrir uma página já escrita: rola até onde você parou.
   * O começo continua acessível — é só subir.
   */
  useEffect(() => {
    const editor = bodyRef.current;
    if (!editor || openedRef.current) return;
    if (!draft.body.trim()) return;
    openedRef.current = true;

    const offset = resumeOffset(note.id, draft.body.length);
    if (offset <= 0) return;

    const frame = requestAnimationFrame(() => {
      if (scrollToOffset(editor, offset)) setShowResume(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [draft.body, note.id]);

  // guarda o lugar onde parou (ao digitar, sair da tela ou voltar)
  useEffect(() => {
    const editor = bodyRef.current;
    if (!editor) return;
    const remember = () => {
      const offset = caretOffset(editor);
      if (offset >= 0) savePosition(note.id, offset);
    };
    // apenas a posição do cursor conta; rolagem programática não
    const onSelection = () => remember();
    document.addEventListener('selectionchange', onSelection);
    return () => {
      document.removeEventListener('selectionchange', onSelection);
      remember();
    };
  }, [note.id]);

  const flashJump = (message: string) => {
    setJumpMessage(message);
    window.setTimeout(() => setJumpMessage(null), 2600);
  };

  /**
   * "Quem rola até o fim" — em vez de calcular geometria (que falha no
   * celular), percorre todos os pais roláveis e leva cada um ao fim.
   * É o que o botão do fim do texto usa, porque é o que a pessoa quer.
   */
  const scrollAllToEnd = () => {
    const editor = bodyRef.current;
    if (!editor) return;
    // fecha o teclado: com ele aberto, o navegador realinha a tela e desfaz
    editor.blur();
    const scrollers: HTMLElement[] = [editor];
    let node: HTMLElement | null = editor.parentElement;
    while (node) {
      const style = window.getComputedStyle(node);
      if (/(auto|scroll|overlay)/.test(style.overflowY)) scrollers.push(node);
      node = node.parentElement;
    }
    const toEnd = () => {
      scrollers.forEach((element) => {
        try {
          element.scrollTop = element.scrollHeight;
        } catch {
          /* ignora */
        }
      });
      // garante que o fim do texto fique visível quando o layout é real
      const last = editor.lastElementChild as HTMLElement | null;
      if (last && typeof last.scrollIntoView === 'function') {
        try {
          last.scrollIntoView({ block: 'end' });
        } catch {
          /* ignora */
        }
      }
    };
    toEnd();
    [50, 150, 350, 700].forEach((delay) => window.setTimeout(toEnd, delay));
    // e o cursor vai para o fim: é de onde a escrita continua
    const end = editor.textContent?.length ?? 0;
    setCaretAtOffset(editor, end);
  };

  /** botão "Ir para onde parei" */
  const goToLastPosition = () => {
    const editor = bodyRef.current;
    if (!editor) return;
    // lê a posição guardada ANTES de qualquer movimento da tela
    const offset = resumeOffset(note.id, draft.body.length);
    const ok = resumeAtOffset(editor, offset);
    setShowResume(false);
    const atEnd = offset >= draft.body.length - 1;
    flashJump(
      !ok
        ? 'Não achei a posição salva — use 🔖 Marcar para cravar o ponto'
        : atEnd
          ? 'Você parou no fim do texto — é aqui que a escrita continua'
          : `Fui para o ponto salvo (${offset} de ${draft.body.length} caracteres)`,
    );
  };

  /** crava o marcador "continuar daqui" na posição do cursor */
  const markHere = () => {
    const editor = bodyRef.current;
    if (!editor) return;
    const offset = caretOffset(editor);
    const position = offset >= 0 ? offset : Math.max(0, draft.body.length - 1);
    setBookmark(note.id, position, previewAt(draft.body, position));
    setBookmarkState(loadBookmarks()[note.id] ?? null);
    savePosition(note.id, position);
  };

  const removeBookmark = () => {
    clearBookmark(note.id);
    setBookmarkState(null);
  };

  const jumpToBookmark = () => {
    const editor = bodyRef.current;
    if (!editor || !bookmark) return;
    editor.focus();
    setCaretAtOffset(editor, bookmark.offset);
    scrollToOffsetReliable(editor, bookmark.offset);
    flashJump('Fui para o marcador 🔖');
  };

  /** botão "Começo do texto" */
  const goToTop = () => {
    const editor = bodyRef.current;
    if (!editor) return;
    editor.scrollTo({ top: 0, behavior: 'smooth' });
    editor.scrollTop = 0;
    editor.focus();
    setCaretAtOffset(editor, 0);
    setShowResume(false);
    flashJump('No começo do texto — “↩ Ir para onde parei” volta');
  };

  // preenche o editor visual quando a página muda (ou o OCR traz texto)
  useEffect(() => {
    const editor = bodyRef.current;
    if (!editor) return;
    if (document.activeElement === editor) return;
    const html = markupToHtml(draft.body);
    if (editor.innerHTML !== html) {
      editor.innerHTML = html;
      lastHtml.current = html;
    }
  }, [draft.body, note.id]);

  /** o editor visual avisa o que foi digitado; guarda como marcação */
  const onBodyInput = () => {
    const editor = bodyRef.current;
    if (!editor) return;
    // tira o marcador de rolagem antes de comparar: ele não é conteúdo
    const clean = editor.innerHTML.replace(/<span[^>]*data-scroll-marker[^>]*>[^<]*<\/span>/g, '');
    if (clean === lastHtml.current.replace(/\u200b/g, '')) return;
    lastHtml.current = editor.innerHTML;
    const now = new Date().toISOString();
    const body = htmlToMarkup(editor.innerHTML);
    touch();
    setDraft((prev) => ({ ...prev, body, bodyAt: now, updatedAt: now, dirty: true }));
  };

  return (
    <div className="editor">
      <header className="editor-header">
        <button
          type="button"
          className="icon-button"
          onClick={() => {
            flush();
            onBack();
          }}
          aria-label="Voltar"
        >
          ←
        </button>
        <div className="editor-title-wrap">
          <input
            className="editor-title"
            value={title}
            onChange={(event) => {
              touch();
              setTitle(event.target.value);
            }}
            placeholder={header === 'Página em branco' ? 'Título da página' : 'Título'}
            aria-label="Título da página"
          />
          <span className={savedFlash ? 'editor-sub saved' : 'editor-sub'}>
            {savedFlash
              ? 'salvo'
              : new Date(draft.updatedAt).toLocaleString('pt-BR', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-save"
          onClick={saveNow}
          disabled={savingNow}
          aria-label="Salvar agora"
        >
          {savingNow ? 'Salvando…' : 'Salvar'}
        </button>
        <Clock className="clock clock-editor" />
        {onRestoreVersion && (
          <button
            type="button"
            className="icon-button"
            onClick={() => setHistoryOpen(true)}
            aria-label="Histórico desta página"
            title="Histórico desta página"
          >
            🕘
          </button>
        )}
        <button
          type="button"
          className="icon-button"
          onClick={() => {
            if (
              window.confirm(
                'Mover esta página para a lixeira?\n\nEla não se perde: fica na Lixeira (na tela inicial) e pode ser restaurada. As versões anteriores do texto também ficam no Histórico.',
              )
            )
              onDelete(draft.id);
          }}
          aria-label="Excluir"
        >
          🗑
        </button>
      </header>

      {saveMessage && <p className="save-message">{saveMessage}</p>}

      <div className="tabs">
        <button
          type="button"
          className={tab === 'text' ? 'tab active' : 'tab'}
          onClick={() => setTab('text')}
        >
          Texto
        </button>
        <button
          type="button"
          className={tab === 'ink' ? 'tab active' : 'tab'}
          onClick={() => setTab('ink')}
        >
          Escrever à mão
        </button>
      </div>

      {tab === 'ink' ? (
        <div className="ink-layout">
          <div className="canvas-wrap">
            <InkCanvas
              ink={draft.ink}
              onChange={updateInk}
              color={color}
              size={tool === 'eraser' ? 12 : size}
              tool={tool}
              penOnly={penOnly}
              smoothing={smoothing}
            />
            <div className="page-lines" aria-hidden />
            {!draft.ink.length && (
              <p className="canvas-hint">
                Escreva com a caneta ou com o dedo — o traço sai mais grosso onde você aperta
              </p>
            )}
          </div>

          <div className="pen-bar">
            <div className="pen-group">
              {PEN_COLORS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={color === option ? 'swatch active' : 'swatch'}
                  style={{ background: option }}
                  onClick={() => {
                    setColor(option);
                    setTool('pen');
                  }}
                  aria-label={`Cor ${option}`}
                />
              ))}
            </div>
            <div className="pen-group">
              {PEN_SIZES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={size === option && tool === 'pen' ? 'size-pill active' : 'size-pill'}
                  onClick={() => {
                    setSize(option);
                    setTool('pen');
                  }}
                  aria-label={`Espessura ${option}`}
                >
                  <span style={{ width: option * 2 + 2, height: option * 2 + 2 }} />
                </button>
              ))}
            </div>
            <div className="pen-group pen-actions">
              <button
                type="button"
                className={tool === 'eraser' ? 'tool-button active' : 'tool-button'}
                onClick={() => setTool(tool === 'eraser' ? 'pen' : 'eraser')}
              >
                Borracha
              </button>
              <button type="button" className="tool-button" onClick={undo} disabled={!draft.ink.length}>
                Desfazer
              </button>
              <button type="button" className="tool-button" onClick={clearPage} disabled={!draft.ink.length}>
                Limpar
              </button>
              <button
                type="button"
                className={smoothing === 'off' ? 'tool-button' : 'tool-button active'}
                onClick={() =>
                  chooseSmoothing(
                    smoothing === 'off' ? 'light' : smoothing === 'light' ? 'strong' : 'off',
                  )
                }
                title="Suaviza o tremor da mão e arredonda as curvas"
              >
                {smoothing === 'off' ? 'Sem suavizar' : `Traço ${SMOOTHING_LABEL[smoothing].toLowerCase()}`}
              </button>
              <button
                type="button"
                className={penOnly ? 'tool-button active' : 'tool-button'}
                onClick={() => setPenOnly((value) => !value)}
                title="Ignora o toque do dedo enquanto você usa a caneta (evita marcas da mão)"
              >
                Travar dedo com caneta
              </button>
              <button
                type="button"
                className="tool-button tool-ocr"
                onClick={runOcr}
                disabled={ocrBusy || !draft.ink.length}
              >
                {ocrBusy ? `${Math.round(ocrProgress * 100)}%` : 'Virar texto'}
              </button>
            </div>
          </div>
          {ocrMessage && <p className="ocr-message">{ocrMessage}</p>}
        </div>
      ) : (
        <div className="text-wrap">
          <div className="format-bar" role="toolbar" aria-label="Formatação do texto">
            {BUTTONS.map((button) => (
              <button
                key={button.action}
                type="button"
                className={`format-button format-${button.action}`}
                title={button.title}
                aria-label={button.title}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (button.action === 'highlight') {
                    format('highlight');
                    setColorsOpen(true);
                  } else {
                    format(button.action);
                  }
                }}
              >
                {button.label}
                {button.action === 'highlight' && (
                  <span
                    className="format-color-dot"
                    style={{ background: HIGHLIGHT_SWATCH[highlightColor] }}
                    aria-hidden="true"
                  />
                )}
              </button>
            ))}
            <span className="format-hint">selecione o texto e toque</span>
          </div>

          {colorsOpen && (
            <div className="color-bar" role="group" aria-label="Cor do destaque">
              <span className="color-bar-label">Cor do destaque:</span>
              {HIGHLIGHT_NAMES.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={color === highlightColor ? 'color-dot chosen' : 'color-dot'}
                  style={{ background: HIGHLIGHT_SWATCH[color] }}
                  title={HIGHLIGHT_LABEL[color]}
                  aria-label={`Destaque ${HIGHLIGHT_LABEL[color]}`}
                  aria-pressed={color === highlightColor}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setHighlightColor(color);
                    saveHighlightColor(color);
                  }}
                />
              ))}
              <button
                type="button"
                className="color-bar-close"
                onClick={() => setColorsOpen(false)}
                aria-label="Fechar cores"
              >
                ×
              </button>
            </div>
          )}
          <div className="resume-banner">
            <button type="button" className="resume-button" onClick={goToTop}>
              ↑ Começo
            </button>
            <button type="button" className="resume-button primary" onClick={goToLastPosition}>
              {showResume ? '↩ Onde parei' : '↩ Ir para onde parei'}
            </button>
            <button
              type="button"
              className="resume-button end"
              onClick={() => {
                if (!bodyRef.current) return;
                scrollAllToEnd();
                flashJump('Fui para o fim do texto — escreva a partir daqui');
              }}
              title="Ir para o fim do texto"
            >
              ↓ Fim
            </button>
            {bookmark ? (
              <>
                <button type="button" className="resume-button bookmark" onClick={jumpToBookmark}>
                  🔖 Continuar daqui
                </button>
                <button
                  type="button"
                  className="resume-button"
                  onClick={removeBookmark}
                  aria-label="Remover marcador"
                  title="Remover marcador"
                >
                  ×
                </button>
              </>
            ) : (
              <button type="button" className="resume-button" onClick={markHere}>
                🔖 Marcar
              </button>
            )}
          </div>
          {jumpMessage && <p className="jump-message">{jumpMessage}</p>}
          {bookmark && (
            <p className="bookmark-preview">
              Marcado: “{bookmark.preview || 'início do texto'}”
            </p>
          )}
          <div
            ref={bodyRef}
            className="body-input body-editor"
            contentEditable
            role="textbox"
            aria-multiline="true"
            aria-label="Texto da página"
            data-placeholder="Escreva aqui o texto do diário…"
            onInput={onBodyInput}
            onPaste={(event) => {
              const image = imageFromItems(event.clipboardData?.items ?? null);
              if (image) {
                // print colado com Ctrl+V vira imagem da página
                event.preventDefault();
                addImage(image);
                return;
              }
              // texto cola como texto puro: nada de HTML vindo de fora
              event.preventDefault();
              const text = event.clipboardData.getData('text/plain');
              document.execCommand('insertText', false, text);
            }}
          />
          {draft.ink.length > 0 ? (
            <button type="button" className="btn btn-ghost ocr-inline" onClick={runOcr} disabled={ocrBusy}>
              {ocrBusy
                ? `Reconhecendo escrita… ${Math.round(ocrProgress * 100)}%`
                : 'Passar a escrita à mão desta página para texto'}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-ghost ocr-inline"
              onClick={() => setTab('ink')}
            >
              Prefiro escrever à mão nesta página
            </button>
          )}
          <ImageAttachments
            attachments={attachments}
            busy={imageBusy}
            error={imageError}
            onPick={addImage}
            onRemove={removeImage}
            onCaption={captionImage}
          />
          {ocrMessage && <p className="ocr-message">{ocrMessage}</p>}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              const url = inkToDataUrl(draft.ink, 1200, 1600);
              if (!url) return;
              const link = document.createElement('a');
              link.href = url;
              link.download = `pagina-${draft.id.slice(0, 8)}.png`;
              link.click();
            }}
            disabled={!draft.ink.length}
          >
            Salvar desenho como imagem
          </button>
        </div>
      )}
      {historyOpen && onRestoreVersion && (
        <HistorySheet
          note={draft}
          onClose={() => setHistoryOpen(false)}
          onRestore={(entry) => {
            onRestoreVersion(entry.title, entry.body);
            setDraft((current) => ({
              ...current,
              title: entry.title,
              body: entry.body,
              titleAt: new Date().toISOString(),
              bodyAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            }));
            setHistoryOpen(false);
          }}
        />
      )}
    </div>
  );
}
