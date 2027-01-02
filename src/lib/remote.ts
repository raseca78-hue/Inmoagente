/**
 * Firma a distancia sin servidor.
 *
 * 1. El agente envía por WhatsApp un enlace con la nota de encargo (comprimida dentro del propio enlace).
 * 2. El propietario lo abre, la lee y firma con el dedo en su móvil.
 * 3. Su móvil genera un enlace de vuelta con la firma (los trazos) y una huella del texto que ha visto.
 * 4. El agente abre ese enlace: su app rehace el texto con la solicitud que guardó, comprueba que la huella
 *    coincide y guarda el documento firmado.
 *
 * Los datos van después del «#» del enlace, así que nunca llegan al servidor de la web.
 */
import type { Buzon } from './buzon';
import { esNativa, PUENTE_URL } from './nativo';
import type { Point } from './signature';
import { leerCaducidad } from './envios';
import type { AgentSnapshot, EncargoProperty, RemoteRequest } from './types';
import type { DocumentText } from './documents';

const VERSION = 1;

// ---------- base64url + compresión ----------

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function packJson(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return bytesToBase64Url(await pipe(bytes, new CompressionStream('deflate-raw')));
}

export async function unpackJson(s: string): Promise<unknown> {
  const bytes = await pipe(base64UrlToBytes(s), new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(bytes));
}

// ---------- trazos de la firma ----------

/**
 * Trazos → enteros en medios píxeles, cada trazo como [x0, y0, dx1, dy1, …].
 * Se saltan los puntos a menos de 1 px del anterior: la firma se ve igual y el enlace es mucho más corto.
 */
export function encodeStrokes(strokes: Point[][]): number[][] {
  return strokes.filter((s) => s.length > 0).map((s) => {
    const out: number[] = [];
    let px = 0;
    let py = 0;
    let lastKept: Point | null = null;
    s.forEach((p, i) => {
      const isLast = i === s.length - 1;
      if (lastKept && !isLast && Math.hypot(p.x - lastKept.x, p.y - lastKept.y) < 1) return;
      lastKept = p;
      const x = Math.round(p.x * 2);
      const y = Math.round(p.y * 2);
      out.push(x - px, y - py);
      px = x;
      py = y;
    });
    return out;
  });
}

export function decodeStrokes(enc: unknown): Point[][] {
  if (!Array.isArray(enc)) throw new RemoteError('La firma del enlace está dañada.');
  return enc.map((s) => {
    if (!Array.isArray(s) || s.length < 2 || s.length % 2 !== 0 || !s.every((n) => Number.isInteger(n)))
      throw new RemoteError('La firma del enlace está dañada.');
    const pts: Point[] = [];
    let x = 0;
    let y = 0;
    for (let i = 0; i < s.length; i += 2) {
      x += s[i] as number;
      y += s[i + 1] as number;
      pts.push({ x: x / 2, y: y / 2 });
    }
    return pts;
  });
}

// ---------- huella del texto ----------

/** SHA-256 del texto exacto que ve el firmante (título, párrafos y quién firma). */
export async function textHash(t: DocumentText): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify([t.titulo, t.parrafos, t.firmante.nombre, t.firmante.dni]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- enlaces ----------

export class RemoteError extends Error {}

/** Lo que viaja al propietario: lo justo para mostrarle la nota y que la firme. */
export interface SignLinkData {
  id: string;
  kind: 'encargo';
  agente: AgentSnapshot;
  inmueble: EncargoProperty;
  condiciones: RemoteRequest['condiciones'];
  borrador: boolean;
  /** Dónde dejar la firma para que le llegue sola al agente. */
  buzon?: Buzon;
  caducaAt?: string;
}

/** Lo que vuelve al agente. */
export interface ReturnLinkData {
  id: string;
  signedAt: string;
  hash: string;
  strokes: Point[][];
  dispositivo: string;
}

/** Dirección de la app (sin «#»). En la app de iPhone es la de la versión web: ahí firman los clientes. */
export function appBaseUrl(): string {
  if (esNativa()) return `${PUENTE_URL}/`;
  return location.origin + location.pathname;
}

export async function makeSignLink(r: RemoteRequest, base = appBaseUrl()): Promise<string> {
  const d = await packJson({ v: VERSION, i: r.id, k: r.kind, a: r.agente, p: r.inmueble, c: r.condiciones, b: r.borrador, ...(r.buzon ? { z: [r.buzon.id, r.buzon.key] } : {}), ...(r.caducaAt ? { x: r.caducaAt } : {}) });
  return `${base}#/firmar?d=${d}`;
}

/** Buzón que viaja en un enlace: [id, clave]. Los enlaces antiguos no lo llevan. */
export function leerBuzon(z: unknown): { buzon?: Buzon } {
  if (!Array.isArray(z) || !/^[a-f0-9]{40}$/.test(String(z[0])) || !/^[A-Za-z0-9_-]{43}$/.test(String(z[1]))) return {};
  return { buzon: { id: z[0] as string, key: z[1] as string } };
}

export async function readSignLink(d: string): Promise<SignLinkData> {
  let raw: Record<string, unknown>;
  try {
    raw = (await unpackJson(d)) as Record<string, unknown>;
  } catch {
    throw new RemoteError('El enlace está incompleto o dañado. Pide al agente que te lo vuelva a enviar.');
  }
  if (!raw || raw.v !== VERSION || raw.k !== 'encargo' || typeof raw.i !== 'string' || !raw.a || !raw.p || !raw.c)
    throw new RemoteError('El enlace no es válido. Pide al agente que te lo vuelva a enviar.');
  return {
    id: raw.i,
    kind: 'encargo',
    agente: raw.a as AgentSnapshot,
    inmueble: raw.p as EncargoProperty,
    condiciones: raw.c as RemoteRequest['condiciones'],
    borrador: raw.b === true,
    ...leerBuzon(raw.z),
    ...leerCaducidad(raw.x),
  };
}

export async function makeReturnLink(r: ReturnLinkData, base = appBaseUrl()): Promise<string> {
  const d = await packJson({ v: VERSION, i: r.id, s: r.signedAt, h: r.hash, k: encodeStrokes(r.strokes), u: r.dispositivo.slice(0, 200) });
  return `${base}#/recibir?d=${d}`;
}

export async function readReturnLink(d: string): Promise<ReturnLinkData> {
  let raw: Record<string, unknown>;
  try {
    raw = (await unpackJson(d)) as Record<string, unknown>;
  } catch {
    throw new RemoteError('El enlace de la firma está incompleto o dañado.');
  }
  if (!raw || raw.v !== VERSION || typeof raw.i !== 'string' || typeof raw.s !== 'string' || Number.isNaN(Date.parse(raw.s))
    || typeof raw.h !== 'string' || !/^[0-9a-f]{64}$/.test(raw.h))
    throw new RemoteError('El enlace de la firma no es válido.');
  return { id: raw.i, signedAt: raw.s, hash: raw.h, strokes: decodeStrokes(raw.k), dispositivo: typeof raw.u === 'string' ? raw.u : '' };
}

/** Saca el parámetro «d» de un enlace pegado (o devuelve el texto tal cual si ya es el dato). */
export type LinkRoute = 'firmar' | 'firmar-contrato' | 'recibir' | 'recibir-piso' | 'captar';

export function extractLinkData(text: string): { route: LinkRoute | null; d: string } | null {
  const t = text.trim();
  const m = /#\/(firmar-contrato|firmar|recibir-piso|recibir|captar)\?(?:[^\s#]*&)?d=([A-Za-z0-9_-]+)/.exec(t);
  if (m) return { route: m[1] as LinkRoute, d: m[2] };
  if (/^[A-Za-z0-9_-]{40,}$/.test(t)) return { route: null, d: t };
  return null;
}

// ---------- WhatsApp ----------

/** Teléfono español o internacional → solo dígitos con prefijo de país, como pide wa.me. */
export function waPhone(tel: string): string {
  let d = tel.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  d = d.replace(/\D/g, '');
  if (/^[6789]\d{8}$/.test(d)) d = '34' + d;
  return d;
}

/** Enlace que abre WhatsApp con el mensaje escrito (y el chat de ese teléfono, si lo hay). */
export function waUrl(tel: string, text: string): string {
  const phone = waPhone(tel);
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
