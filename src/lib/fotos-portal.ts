import { CapacitorHttp } from '@capacitor/core';
import { esNativa } from './nativo';
import { esFotoDePortal } from './importar';

const MAX_BYTES = 8_000_000;

function base64ABlob(b64: string, tipo: string): Blob {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: tipo });
}

const tipoDe = (h: Record<string, string> | undefined, url: string): string => {
  const ct = Object.entries(h ?? {}).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? '';
  if (/^image\/(jpeg|png|webp)/i.test(ct)) return ct.split(';')[0].toLowerCase();
  return /\.png$/i.test(url) ? 'image/png' : /\.webp$/i.test(url) ? 'image/webp' : 'image/jpeg';
};

/** Descarga una foto de un anuncio. En la app de iPhone y Android va por la conexión nativa (los portales no dejan descargarlas desde una web). */
export async function descargarFoto(url: string): Promise<Blob> {
  if (!esFotoDePortal(url)) throw new Error('Dirección de foto no válida.');
  let blob: Blob;
  if (esNativa()) {
    const r = await CapacitorHttp.get({ url, responseType: 'blob', connectTimeout: 15000, readTimeout: 30000 });
    if (r.status < 200 || r.status >= 300 || typeof r.data !== 'string') throw new Error(`HTTP ${r.status}`);
    blob = base64ABlob(r.data, tipoDe(r.headers, url));
  } else {
    const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    blob = await r.blob();
  }
  if (!blob.type.startsWith('image/') || blob.size < 200 || blob.size > MAX_BYTES) throw new Error('No es una foto.');
  return blob;
}

/** Descarga varias fotos (de 3 en 3) y devuelve las que han llegado, en su orden. */
export async function descargarFotos(urls: string[], progreso?: (hechas: number) => void): Promise<{ blobs: Blob[]; fallos: number }> {
  const res: (Blob | null)[] = new Array(urls.length).fill(null);
  let i = 0;
  let hechas = 0;
  const trabajador = async () => {
    while (i < urls.length) {
      const n = i++;
      try { res[n] = await descargarFoto(urls[n]); } catch { res[n] = null; }
      progreso?.(++hechas);
    }
  };
  await Promise.all([trabajador(), trabajador(), trabajador()]);
  const blobs = res.filter((b): b is Blob => b !== null);
  return { blobs, fallos: urls.length - blobs.length };
}
