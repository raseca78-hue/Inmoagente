/**
 * PDF de los contratos que se firman a distancia: se cifran en el móvil (AES-GCM 256) y se suben cifrados
 * al servidor de PDF de PresuFirma (Cloudflare), con la misma clave que usa PresuFirma en este móvil.
 * La clave de lectura solo viaja en el enlace, detrás del «#»: ni el servidor ni nadie sin el enlace puede leerlos.
 */
import type { Remoto } from './types';


export class CloudError extends Error {}

/** Servidor publicado en Cloudflare (sirve también la propia app). */
export const DEFAULT_PDF_SERVER = 'https://presufirma.aulavia.workers.dev';

/** Dirección del servidor de PDF: la fijada al compilar (VITE_PDF_SERVER, para pruebas) o la de PresuFirma. */
function resolveServer(): string {
  const env = import.meta.env?.VITE_PDF_SERVER as string | undefined;
  if (env !== undefined) return env.replace(/\/+$/, '');
  return DEFAULT_PDF_SERVER;
}

export const PDF_SERVER: string = resolveServer();

function b64url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomKey(bytes = 32): string {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Cifra: devuelve IV (12 bytes) + datos cifrados, y la clave en base64url. */
export async function encryptBytes(data: Uint8Array<ArrayBuffer>): Promise<{ cipher: Uint8Array<ArrayBuffer>; key: string }> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const cipher = new Uint8Array(12 + ct.length);
  cipher.set(iv, 0);
  cipher.set(ct, 12);
  return { cipher, key: b64url(raw) };
}

export async function decryptBytes(cipher: Uint8Array<ArrayBuffer>, keyB64: string): Promise<Uint8Array<ArrayBuffer>> {
  try {
    const key = await crypto.subtle.importKey('raw', fromB64url(keyB64), 'AES-GCM', false, ['decrypt']);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: cipher.subarray(0, 12) }, key, cipher.subarray(12)));
  } catch {
    throw new CloudError('No se ha podido abrir el PDF: el enlace está incompleto o dañado.');
  }
}

export function validServerUrl(u: string): boolean {
  return /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(u);
}

async function request(url: string, init: RequestInit, what: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new CloudError(`No hay conexión con el servidor. Comprueba que tienes internet y vuelve a intentarlo (${what}).`);
  }
  if (res.ok) return res;
  if (res.status === 401) throw new CloudError('El servidor no reconoce la clave de este móvil. Pega en Ajustes la clave de PresuFirma de este móvil.');
  if (res.status === 404) throw new CloudError('El PDF ya no está en el servidor (caducado o anulado). Pide que te lo vuelvan a enviar.');
  if (res.status === 413) throw new CloudError('El PDF es demasiado grande para enviarlo.');
  throw new CloudError(`El servidor ha fallado (${res.status}). Inténtalo más tarde.`);
}

export async function uploadPdf(server: string, clave: string, data: Uint8Array<ArrayBuffer>): Promise<Remoto> {
  if (!server) throw new CloudError('El envío de PDF a distancia aún no está activado (falta el servidor). Puedes firmarlo en persona.');
  const { cipher, key } = await encryptBytes(data);
  const res = await request(`${server}/pdf`, {
    method: 'POST', body: cipher, headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/octet-stream' },
  }, 'subir el PDF');
  const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
  if (!body || typeof body.id !== 'string') throw new CloudError('Respuesta del servidor no válida.');
  return { server, fileId: body.id, key };
}

export async function downloadPdf(r: Remoto): Promise<Uint8Array<ArrayBuffer>> {
  if (!validServerUrl(r.server) || !/^[a-f0-9]{40}$/.test(r.fileId)) throw new CloudError('El enlace no es válido.');
  const res = await request(`${r.server}/pdf/${r.fileId}`, { method: 'GET' }, 'descargar el PDF');
  return decryptBytes(new Uint8Array(await res.arrayBuffer()), r.key);
}

/** Borra el PDF del servidor. Si falla no pasa nada: caduca solo. */
export async function deleteRemote(r: Remoto, clave: string): Promise<void> {
  try {
    await fetch(`${r.server}/pdf/${r.fileId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${clave}` } });
  } catch {
    // Sin conexión: caducará solo.
  }
}

export async function serverStatus(server: string, clave: string): Promise<{ ok: boolean; reclamado: boolean; tuyo: boolean }> {
  const res = await request(`${server}/estado`, { headers: { Authorization: `Bearer ${clave}` } }, 'comprobar el servidor');
  return (await res.json()) as { ok: boolean; reclamado: boolean; tuyo: boolean };
}
