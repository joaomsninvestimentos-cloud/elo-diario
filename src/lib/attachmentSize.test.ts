import { describe, expect, it } from 'vitest';
import { CLOUD_PAYLOAD_LIMIT, inspectAttachments, packForUpload } from './attachmentSize';
import { emptyAttachment } from './types';

const image = (id: string, chars: number) => ({
  ...emptyAttachment('n1', 'data:image/jpeg;base64,' + 'A'.repeat(chars), 100, 100),
  id,
});

describe('imagens e o limite da nuvem', () => {
  it('aponta a imagem grande demais em vez de tentar enviar para sempre', () => {
    const report = inspectAttachments([image('ok', 1000), image('grande', CLOUD_PAYLOAD_LIMIT + 10)]);
    expect(report.ok.map((item) => item.id)).toEqual(['ok']);
    expect(report.tooBig.map((item) => item.id)).toEqual(['grande']);
    expect(report.warning).toContain('grande(s) demais');
  });

  it('sem imagem grande, nenhum aviso', () => {
    const report = inspectAttachments([image('a', 500)]);
    expect(report.warning).toBeNull();
  });

  it('empacota o envio para caber numa requisição', () => {
    const items = [image('1', 400_000), image('2', 400_000), image('3', 400_000)];
    const { included, remaining } = packForUpload(items, (item) => item.dataUrl.length, 900_000);
    expect(included.length).toBe(2);
    expect(remaining.map((item) => item.id)).toEqual(['3']);
  });
});
