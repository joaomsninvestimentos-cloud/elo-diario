import { beforeEach, describe, expect, it } from 'vitest';
import { formatBytes, imageFromClipboard, imageFromItems, MAX_ATTACHMENTS_PER_NOTE } from '../lib/images';
import { emptyAttachment } from '../lib/types';
import { clearAll, getAttachmentsForNote, putAttachment } from '../lib/db';

const unique = () => `data:image/jpeg;base64,${Math.random().toString(36).slice(2)}`;

const fakeFile = (type: string) => new File(['x'], 'f', { type });

describe('preparo de imagens', () => {
  it('reconhece imagem colada em data.files (Ctrl+V do Windows)', () => {
    const data = { files: [fakeFile('image/png')], items: [] } as unknown as DataTransfer;
    expect(imageFromClipboard(data)).toBeTruthy();
  });

  it('ignora colagem que não é imagem', () => {
    const data = { files: [fakeFile('text/plain')], items: [] } as unknown as DataTransfer;
    expect(imageFromClipboard(data)).toBeNull();
  });

  it('acha imagem em itens (print do Windows vem assim)', () => {
    const file = fakeFile('image/png');
    const items = {
      length: 1,
      0: { kind: 'file', type: 'image/png', getAsFile: () => file },
      [Symbol.iterator]: function* () {
        yield { kind: 'file', type: 'image/png', getAsFile: () => file };
      },
    } as unknown as DataTransferItemList;
    expect(imageFromItems(items)).toBe(file);
  });

  it('não confunde texto com imagem', () => {
    const items = {
      [Symbol.iterator]: function* () {
        yield { kind: 'string', type: 'text/plain', getAsFile: () => null };
      },
    } as unknown as DataTransferItemList;
    expect(imageFromItems(items)).toBeNull();
  });

  it('formata tamanho legível', () => {
    expect(formatBytes(900)).toBe('1 KB');
    expect(formatBytes(2_500_000)).toBe('2.4 MB');
  });

  it('limita quantas imagens por página', () => {
    expect(MAX_ATTACHMENTS_PER_NOTE).toBeGreaterThan(0);
    expect(MAX_ATTACHMENTS_PER_NOTE).toBeLessThanOrEqual(10);
  });
});

describe('anexos guardados no aparelho', () => {
  beforeEach(async () => {
    await clearAll();
  });

  it('guarda a imagem ligada à página', async () => {
    const attachment = emptyAttachment('n1', unique(), 800, 600);
    await putAttachment(attachment);
    const stored = await getAttachmentsForNote('n1');
    expect(stored).toHaveLength(1);
    expect(stored[0].dataUrl).toContain('base64');
    expect(stored[0].width).toBe(800);
  });

  it('não mistura imagens de páginas diferentes', async () => {
    await putAttachment(emptyAttachment('n1', unique(), 1, 1));
    await putAttachment(emptyAttachment('n2', unique(), 1, 1));
    expect(await getAttachmentsForNote('n1')).toHaveLength(1);
    expect(await getAttachmentsForNote('n2')).toHaveLength(1);
  });

  it('imagem removida não aparece mais', async () => {
    const attachment = emptyAttachment('n1', unique(), 1, 1);
    await putAttachment({ ...attachment, deleted: true });
    expect(await getAttachmentsForNote('n1')).toHaveLength(0);
  });

  it('legenda faz parte da imagem', async () => {
    const attachment = emptyAttachment('n1', unique(), 1, 1);
    await putAttachment({ ...attachment, caption: 'Meus depósitos' });
    expect((await getAttachmentsForNote('n1'))[0].caption).toBe('Meus depósitos');
  });
});
