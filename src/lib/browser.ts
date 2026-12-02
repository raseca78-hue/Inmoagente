/** Utilidades que dependen del navegador (no se prueban con Vitest; se cubren en E2E). */
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** En la app nativa no hay «descargas»: se guarda en caché y se abre la hoja de compartir/guardar de iOS. */
async function shareNative(blob: Blob, fileName: string): Promise<void> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const { uri } = await Filesystem.writeFile({ path: fileName, data: btoa(bin), directory: Directory.Cache });
  try {
    await Share.share({ title: fileName, url: uri });
  } catch {
    // El usuario cerró el menú sin elegir nada.
  }
}

/** Reduce una foto a `maxSide` px de lado máximo (1600 por defecto) y la guarda como JPEG. */
export async function resizeImage(file: Blob, maxSide = 1600): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('No se ha podido leer la imagen. Prueba con otra foto (JPG o PNG).');
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no permite procesar imágenes.');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
  if (!blob) throw new Error('No se ha podido guardar la imagen.');
  return blob;
}

export function downloadBlob(blob: Blob, fileName: string) {
  if (Capacitor.isNativePlatform()) {
    void shareNative(blob, fileName);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Abre el menú de compartir del móvil (WhatsApp, correo…). Si no se puede, descarga el archivo. */
export async function shareOrDownload(blob: Blob, fileName: string, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], fileName, { type: blob.type });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  downloadBlob(blob, fileName);
  return 'downloaded';
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Sin soporte: los datos siguen guardándose, solo que el navegador podría liberarlos si falta espacio.
  }
}

/** Abre un archivo (PDF o imagen) en una pestaña nueva para verlo. */
export function openBlob(blob: Blob) {
  if (Capacitor.isNativePlatform()) {
    void shareNative(blob, blob.type === 'application/pdf' ? 'documento.pdf' : 'archivo');
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}
