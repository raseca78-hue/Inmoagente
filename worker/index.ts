import { equipo } from './equipo';
import { ia } from './ia';
export { Agencia } from './equipo';
/**
 * Servidor de InmoAgente (Cloudflare Worker). Sirve también la versión web (carpeta dist).
 *
 * Los PDF van a KV. Las firmas y los topes diarios, a objetos (clase Buzon): KV puede tardar un minuto en enseñar
 * un cambio a quien ya había mirado, y la app del agente mira el buzón antes de que llegue la firma.
 *
 * Solo guarda datos CIFRADOS en el móvil de quien los envía; la clave viaja en el enlace, detrás del «#»,
 * y nunca llega aquí. Todo caduca solo.
 *
 * - POST   /pdf         (Authorization: Bearer <clave del móvil>)  PDF cifrado → { id }
 * - GET    /pdf/:id     → PDF cifrado
 * - DELETE /pdf/:id     (Authorization: la misma clave que lo subió)
 * - PUT    /buzon/:id   firma cifrada que devuelve quien firma (una sola vez)
 * - GET    /buzon/:id   → firma cifrada, o 204 si aún no ha llegado
 * - DELETE /buzon/:id   → la app del agente lo borra al guardar la firma
 * - GET    /estado      → { ok }
 * - /equipo/…            modo equipo (ver worker/equipo.ts)
 * - POST /ia/respuesta   respuesta a un cliente preparada con IA (ver worker/ia.ts)
 */
export interface Env {
  DATOS: KVNamespace;
  BUZON: DurableObjectNamespace;
  /** Una por agencia (modo equipo): miembros, invitaciones y los datos cifrados de la agencia. */
  AGENCIA: DurableObjectNamespace;
  ASSETS: Fetcher;
  /** Identificador de la app de iPhone (equipo.paquete), para que los enlaces de firma se abran en ella. */
  APP_ID: string;
  /** Respuestas con IA: servicio compatible con «chat/completions», modelo y clave (secreto). Sin clave, no están activadas. */
  IA_URL?: string;
  IA_MODELO?: string;
  IA_CLAVE?: string;
}

const DIA = 86_400;
const TTL = 120 * DIA;
const MAX_PDF = 20 * 1024 * 1024;
const MAX_FIRMA = 200 * 1024;
/** Tope diario por conexión: de sobra para un agente y suficiente para frenar abusos. */
const LIMITE = { pdf: 40, buzon: 100, agencia: 5, unirse: 30, ia: 40 } as const;

/** Un objeto por buzón (y por contador diario). Atiende de uno en uno y siempre da lo último guardado. */
export class Buzon {
  private readonly s: DurableObjectStorage;
  constructor(state: DurableObjectState) {
    this.s = state.storage;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/contar') {
      const n = (await this.s.get<number>('n')) ?? 0;
      if (n >= Number(url.searchParams.get('max'))) return vacio(429);
      if (n === 0) await this.s.setAlarm(Date.now() + 2 * DIA * 1000);
      await this.s.put('n', n + 1);
      return vacio();
    }
    if (req.method === 'PUT') {
      const b = await req.arrayBuffer();
      if (await this.s.get('firma')) return json({ error: 'La firma ya se había enviado.' }, 409);
      await this.s.put('firma', b);
      await this.s.setAlarm(Date.now() + TTL * 1000);
      return vacio(201);
    }
    if (req.method === 'DELETE') {
      await this.alarm();
      return vacio();
    }
    const b = await this.s.get<ArrayBuffer>('firma');
    return b ? binario(b) : vacio();
  }

  /** Caduca: no queda nada guardado. */
  async alarm(): Promise<void> {
    await this.s.deleteAlarm();
    await this.s.deleteAll();
  }
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
export const binario = (b: ArrayBuffer) => new Response(b, { headers: { ...CORS, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' } });
export const objeto = (env: Env, nombre: string) => env.BUZON.get(env.BUZON.idFromName(nombre));
export const vacio = (status = 204) => new Response(null, { status, headers: CORS });

export async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Huella de la clave del móvil, o null si no trae una válida. */
export async function movil(req: Request): Promise<string | null> {
  const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get('Authorization') ?? '');
  return m ? sha256Hex(m[1]) : null;
}

/** Cuenta los envíos del día de cada conexión (guarda solo una huella de la IP, que caduca a los dos días). */
export async function dentroDelLimite(req: Request, env: Env, tipo: keyof typeof LIMITE): Promise<boolean> {
  const dia = new Date().toISOString().slice(0, 10);
  const clave = `uso:${tipo}:${dia}:${(await sha256Hex(`${dia}|${req.headers.get('CF-Connecting-IP') ?? ''}`)).slice(0, 24)}`;
  return (await objeto(env, clave).fetch(`https://buzon/contar?max=${LIMITE[tipo]}`, { method: 'POST' })).ok;
}

/** Lee el cuerpo sin pasarse del tamaño máximo. */
export async function cuerpo(req: Request, max: number): Promise<ArrayBuffer | Response> {
  if (Number(req.headers.get('Content-Length') ?? '0') > max) return json({ error: 'Demasiado grande.' }, 413);
  const b = await req.arrayBuffer();
  if (b.byteLength > max) return json({ error: 'Demasiado grande.' }, 413);
  if (b.byteLength < 29) return json({ error: 'Vacío.' }, 400);
  return b;
}

async function api(req: Request, env: Env, path: string): Promise<Response | null> {
  if (path === '/estado') return json({ ok: true });
  if (path === '/equipo' || path.startsWith('/equipo/')) return equipo(req, env, path);

  if (path.startsWith('/ia/')) return ia(req, env, path);

  if (path === '/pdf' && req.method === 'POST') {
    const dueno = await movil(req);
    if (!dueno) return json({ error: 'Falta la clave del móvil.' }, 401);
    const b = await cuerpo(req, MAX_PDF);
    if (b instanceof Response) return b;
    if (!(await dentroDelLimite(req, env, 'pdf'))) return json({ error: 'Demasiados envíos hoy.' }, 429);
    const id = Array.from(crypto.getRandomValues(new Uint8Array(20)), (x) => x.toString(16).padStart(2, '0')).join('');
    await env.DATOS.put(`pdf:${id}`, b, { expirationTtl: TTL, metadata: { dueno } });
    return json({ id }, 201);
  }

  const m = /^\/(pdf|buzon)\/([a-f0-9]{40})$/.exec(path);
  if (!m) return path === '/pdf' || /^\/(pdf|buzon)(\/|$)/.test(path) ? json({ error: 'No encontrado.' }, 404) : null;
  const [, tipo, id] = m;
  const key = `${tipo}:${id}`;

  if (tipo === 'buzon') {
    const o = objeto(env, key);
    if (req.method === 'GET' || req.method === 'DELETE') return o.fetch('https://buzon/', { method: req.method });
    if (req.method !== 'PUT') return json({ error: 'Método no permitido.' }, 405);
    const b = await cuerpo(req, MAX_FIRMA);
    if (b instanceof Response) return b;
    if (!(await dentroDelLimite(req, env, 'buzon'))) return json({ error: 'Demasiados envíos hoy.' }, 429);
    return o.fetch('https://buzon/', { method: 'PUT', body: b });
  }

  if (req.method === 'GET') {
    const data = await env.DATOS.get(key, 'arrayBuffer');
    return data ? binario(data) : json({ error: 'No encontrado o caducado.' }, 404);
  }
  if (req.method === 'DELETE') {
    const { metadata } = await env.DATOS.getWithMetadata<{ dueno: string }>(key, 'stream');
    if (!metadata) return vacio();
    if (metadata.dueno !== (await movil(req))) return json({ error: 'Solo puede borrarlo el móvil que lo subió.' }, 401);
    await env.DATOS.delete(key);
    return vacio();
  }
  return json({ error: 'Método no permitido.' }, 405);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return vacio();
    const path = new URL(req.url).pathname.replace(/\/+$/, '') || '/';
    if (path === '/.well-known/apple-app-site-association') {
      return Response.json({
        applinks: { details: [{ appIDs: [env.APP_ID], components: [{ '/': '/', '#': '/recibir*', comment: 'Firmas y pisos recibidos: se abren en la app del agente' }, { '/': '/', '#': '/equipo/unirse*', comment: 'Invitaciones a una agencia' }] }] },
      });
    }
    try {
      return (await api(req, env, path)) ?? env.ASSETS.fetch(req);
    } catch {
      return json({ error: 'Error del servidor.' }, 500);
    }
  },
};
