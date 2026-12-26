import { beforeEach, describe, expect, it } from 'vitest';
import { clearAll, exportAll, getAllAttachments, getAllNotes, importAll, putAttachment, putNote } from '../lib/db';
import { emptyAttachment, emptyNote } from '../lib/types';

describe('backup manual JSON', () => {
  beforeEach(async () => clearAll());

  it('exporta e importa páginas e imagens anexadas', async () => {
    const note = { ...emptyNote('Página com foto'), id: 'manual-note', body: 'texto' };
    const image = {
      ...emptyAttachment(note.id, 'data:image/jpeg;base64,ABC', 20, 30),
      id: 'manual-image', caption: 'Legenda completa',
    };
    await putNote(note);
    await putAttachment(image);

    const backup = await exportAll();
    expect(backup.notes).toHaveLength(1);
    expect(backup.attachments).toHaveLength(1);
    expect(backup.attachments[0].dataUrl).toContain('ABC');

    await clearAll();
    await importAll(backup);
    expect((await getAllNotes())[0].body).toBe('texto');
    expect((await getAllAttachments())[0].caption).toBe('Legenda completa');
  });

  it('continua aceitando arquivos antigos sem propriedade attachments', async () => {
    const note = { ...emptyNote('Backup antigo'), id: 'old-manual-note' };
    expect(await importAll({ app: 'elo-diario', version: 1, notes: [note] })).toBe(1);
    expect(await getAllAttachments()).toHaveLength(0);
  });
});
