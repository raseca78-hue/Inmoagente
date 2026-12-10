import { PDFDocument } from 'pdf-lib';

/** A4 en puntos PDF. */
export const A4 = { w: 595.28, h: 841.89 } as const;
const MARGEN = 18;
/** Lado mayor de cada foto en píxeles: se lee bien al ampliar y el PDF no pesa demasiado. */
export const LADO_MAX = 2000;
export const MAX_FOTOS = 30;

export class FotosError extends Error {}

/** Tamaño en el que cabe una imagen de `w`×`h` dentro de un máximo, sin deformarla ni ampliarla. */
export function encajar(w: number, h: number, maxW: number, maxH: number): { w: number; h: number } {
  if (w <= 0 || h <= 0) throw new FotosError('Una de las fotos está vacía.');
  const k = Math.min(1, maxW / w, maxH / h);
  return { w: Math.round(w * k * 100) / 100, h: Math.round(h * k * 100) / 100 };
}

/** Orientación de la página según la foto: apaisada si la foto es más ancha que alta. */
export function paginaPara(w: number, h: number): [number, number] {
  return w > h ? [A4.h, A4.w] : [A4.w, A4.h];
}

/** Une varias imágenes JPEG (ya reducidas) en un PDF A4, una por página, centradas. */
export async function jpegsAPdf(jpegs: Uint8Array[], titulo = 'Contrato'): Promise<Uint8Array<ArrayBuffer>> {
  if (jpegs.length === 0) throw new FotosError('Elige al menos una foto.');
  if (jpegs.length > MAX_FOTOS) throw new FotosError(`Como mucho ${MAX_FOTOS} fotos por contrato.`);
  const doc = await PDFDocument.create();
  doc.setTitle(titulo);
  doc.setCreator('InmoAgente');
  for (const bytes of jpegs) {
    const img = await doc.embedJpg(bytes);
    const [pw, ph] = paginaPara(img.width, img.height);
    const page = doc.addPage([pw, ph]);
    const t = encajar(img.width, img.height, pw - MARGEN * 2, ph - MARGEN * 2);
    page.drawImage(img, { x: (pw - t.w) / 2, y: (ph - t.h) / 2, width: t.w, height: t.h });
  }
  const out = await doc.save();
  return new Uint8Array(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer);
}

/** Lee una foto (de la cámara o la galería), la endereza según su EXIF, la reduce y la devuelve en JPEG. */
export async function fotoAJpeg(file: Blob): Promise<Uint8Array> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new FotosError('Una de las fotos no se puede leer. Usa JPG, PNG o HEIC.');
  }
  const t = encajar(bmp.width, bmp.height, LADO_MAX, LADO_MAX);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(t.w);
  canvas.height = Math.round(t.h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new FotosError('Este navegador no puede preparar las fotos.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
  if (!blob) throw new FotosError('No se ha podido preparar una de las fotos.');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Fotos del contrato en papel → un PDF listo para firmar, en el orden en que se eligieron. */
export async function fotosAPdf(files: Blob[], titulo?: string): Promise<Uint8Array<ArrayBuffer>> {
  if (files.length === 0) throw new FotosError('Elige al menos una foto.');
  if (files.length > MAX_FOTOS) throw new FotosError(`Como mucho ${MAX_FOTOS} fotos por contrato.`);
  const jpegs: Uint8Array[] = [];
  for (const f of files) jpegs.push(await fotoAJpeg(f));
  return jpegsAPdf(jpegs, titulo);
}
