/** Utilidades que dependen del navegador (no se prueban con Vitest; se cubren en E2E). */
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { esNativa } from './nativo';

/** En la app de iPhone no hay «descargas»: el archivo se abre en el menú de compartir de iOS (ver, imprimir, guardar, enviar). */
async function shareNative(blob: Blob, fileName: string, title: string): Promise<'shared' | 'cancelled'> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const path = fileName.replace(/[/\\:]+/g, '-');
  const { uri } = await Filesystem.writeFile({ path, data: btoa(bin), directory: Directory.Cache });
  try {
    await Share.share({ title, files: [uri] });
    return 'shared';
  } catch {
    return 'cancelled';
  } finally {
    // No se dejan copias de documentos de clientes en la caché.
    await Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => undefined);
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

/** Prepara el logo para los PDF: PNG (con su transparencia) de 600×300 px como mucho. */
export async function logoToPng(file: Blob): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('No se ha podido leer el logo. Usa una imagen PNG o JPG.');
  }
  const scale = Math.min(1, 600 / bitmap.width, 300 / bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no permite procesar imágenes.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/png');
}

export function downloadBlob(blob: Blob, fileName: string) {
  if (esNativa()) {
    void shareNative(blob, fileName, fileName);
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
  if (esNativa()) return shareNative(blob, fileName, title);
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
  if (esNativa()) {
    const ext = blob.type === 'application/pdf' ? 'pdf' : blob.type === 'image/png' ? 'png' : 'jpg';
    void shareNative(blob, `documento.${ext}`, 'Documento');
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
