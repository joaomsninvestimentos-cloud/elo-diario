/**
 * Preparo de imagens antes de guardar.
 *
 * A foto/print é reduzida e recomprimida no próprio aparelho: assim cabe no
 * banco, sincroniza rápido e continua legível (1280 px no maior lado).
 */
export const MAX_SIDE = 1280;
export const JPEG_QUALITY = 0.72;
/** limite de segurança: uma página com muitas imagens fica pesada demais */
export const MAX_ATTACHMENTS_PER_NOTE = 8;

export interface PreparedImage {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
}

const loadImage = (blob: Blob): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não consegui abrir esta imagem.'));
    };
    image.src = url;
  });

/** reduz, converte para JPEG e devolve já em data URL */
export const prepareImage = async (file: Blob): Promise<PreparedImage> => {
  if (!file.type.startsWith('image/')) {
    throw new Error('Isso não é uma imagem.');
  }

  const image = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não consegui preparar a imagem.');

  // fundo branco: PNG transparente não vira preto no JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  return { dataUrl, width, height, bytes: Math.round((dataUrl.length * 3) / 4) };
};

/** imagens vindas da área de transferência (Ctrl+V) */
export const imageFromClipboard = (data: DataTransfer | null): File | null => {
  if (!data) return null;
  const fromFiles = Array.from(data.files).find((file) => file.type.startsWith('image/'));
  if (fromFiles) return fromFiles;
  return null;
};

/** procura imagem em qualquer item colado (print do Windows, por exemplo) */
export const imageFromItems = (items: DataTransferItemList | null): File | null => {
  if (!items) return null;
  for (const item of Array.from(items)) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
};

export const formatBytes = (bytes: number) =>
  bytes > 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
