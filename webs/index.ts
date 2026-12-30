/**
 * Webs de las inmobiliarias (Cloudflare Worker «inmoweb»). Va aparte de worker/ (otra dirección) a propósito:
 * las páginas públicas no comparten origen, almacenamiento ni caché con la app.
 *
 * Aquí todo es PÚBLICO: la app solo manda lo que se ve en la web (ver WebPiso en src/lib/web-tipos.ts).
 *
 * App → servidor (Authorization: Bearer <clave de la web>, que solo tiene el móvil que la creó):
 * - GET    /api/:web/libre        → { libre }
 * - GET    /api/:web              → { config, pisos: { id: huella } }
 * - PUT    /api/:web              { huella, config }   crea la web o cambia sus datos
 * - PUT    /api/:web/fotos/:sha   foto (JPEG, PNG o WebP)
 * - PUT    /api/:web/pisos/:id    { huella, piso }     → { faltan } si no están sus fotos (no se guarda)
 * - DELETE /api/:web/pisos/:id
 * - DELETE /api/:web
 *
 * Páginas: /:web, /:web/:piso, /:web/aviso-legal, /:web/privacidad y /:web/foto/:sha
 */
import { CERTIFICADOS, COLORES_WEB, ESTADOS_WEB, MAX_FOTOS_WEB, MAX_PISOS_WEB, slugValido, type WebConfig, type WebPiso } from '../src/lib/web-tipos';
import { avisoLegal, noEncontrada, paginaPiso, portada, privacidad, type Sitio } from './pagina';
import { portadaRsc, SLUG_RSC } from './rsc';

export interface Env {
  WEB: DurableObjectNamespace;
  /** Dominios propios: {"rscinmobiliaria.es":"rsc-inmobiliaria"} */
  DOMINIOS?: string;
}

const MAX_FOTO = 6 * 1024 * 1024;
const MAX_JSON = 64 * 1024;
const TROZO = 120 * 1024;
const LIMITE = { crear: 5, foto: 800, cambio: 1500 } as const;
const SHA = /^[a-f0-9]{64}$/;
const ID = /^[a-z0-9-]{8,64}$/;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { ...CORS, 'Cache-Control': 'no-store' } });
const error = (e: string, status: number) => json({ error: e }, status);
const vacio = (status = 204) => new Response(null, { status, headers: CORS });

async function sha256(b: ArrayBuffer | string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', typeof b === 'string' ? new TextEncoder().encode(b) : b);
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}

/** Tipo de imagen por su contenido, no por lo que diga quien la sube. */
export function tipoFoto(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  const t = (i: number) => String.fromCharCode(...b.subarray(i, i + 4));
  return t(0) === 'RIFF' && t(8) === 'WEBP' ? 'image/webp' : null;
}

const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined);

/** Se queda solo con los campos conocidos, aunque manden otros. */
export function leerConfig(v: unknown): WebConfig | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const c: WebConfig = {
    nombre: txt(o.nombre, 80), titular: txt(o.titular, 120), nif: txt(o.nif, 20), direccion: txt(o.direccion, 160), localidad: txt(o.localidad, 80),
    telefono: txt(o.telefono, 25), email: txt(o.email, 120), lema: txt(o.lema, 80), intro: txt(o.intro, 300), sobre: txt(o.sobre, 1500), gastos: txt(o.gastos, 300),
    color: COLORES_WEB.find((x) => x === o.color) ?? 'verde',
  };
  if (typeof o.logo === 'string' && SHA.test(o.logo)) c.logo = o.logo;
  if (typeof o.captar === 'string' && o.captar.length < 4000 && /^https?:\/\/[^\s"'<>]+$/.test(o.captar)) c.captar = o.captar;
  return c.nombre && c.titular && c.nif && c.telefono && c.email ? c : null;
}

export function leerPiso(id: string, v: unknown): WebPiso | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const certificado = CERTIFICADOS.find((x) => x === o.certificado);
  const estado = ESTADOS_WEB.find((x) => x === o.estado);
  if (!certificado || !estado || (o.operacion !== 'venta' && o.operacion !== 'alquiler') || !Array.isArray(o.fotos)) return null;
  if (o.fotos.length > MAX_FOTOS_WEB || !o.fotos.every((f) => typeof f === 'string' && SHA.test(f))) return null;
  const p: WebPiso = {
    id, titulo: txt(o.titulo, 120), tipo: txt(o.tipo, 30), operacion: o.operacion, localidad: txt(o.localidad, 80), descripcion: txt(o.descripcion, 5000),
    certificado, estado, desde: txt(o.desde, 30), precioCents: num(o.precioCents, 1e12), m2: num(o.m2, 1e7), habitaciones: num(o.habitaciones, 200), banos: num(o.banos, 200),
    ref: txt(o.ref, 40) || undefined, fotos: o.fotos as string[],
  };
  if (typeof o.amueblado === 'boolean') p.amueblado = o.amueblado;
  return p.titulo && p.tipo ? p : null;
}

interface Guardada { huella: string; config: WebConfig }
interface GuardadoPiso { huella: string; piso: WebPiso }

/** Un objeto por web (y por contador diario). Siempre enseña lo último guardado. */
export class Web {
  private readonly s: DurableObjectStorage;
  constructor(state: DurableObjectState) {
    this.s = state.storage;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const ruta = url.pathname;
    if (ruta === '/contar') {
      const n = (await this.s.get<number>('n')) ?? 0;
      if (n >= Number(url.searchParams.get('max'))) return vacio(429);
      if (n === 0) await this.s.setAlarm(Date.now() + 2 * 86_400_000);
      await this.s.put('n', n + 1);
      return vacio();
    }
    const web = await this.s.get<Guardada>('web');
    if (ruta === '/sitio') {
      if (!web) return vacio(404);
      const pisos = [...(await this.s.list<GuardadoPiso>({ prefix: 'p:' })).values()].map((x) => x.piso);
      return Response.json({ config: web.config, pisos });
    }
    let m = /^\/foto\/([a-f0-9]{64})$/.exec(ruta);
    if (m) return this.foto(m[1]);

    const duenio = await this.s.get<string>('duenio');
    if (ruta === '/libre') return json({ libre: !duenio });
    const c = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get('Authorization') ?? '');
    if (!c) return error('Falta la clave de la web.', 401);
    const yo = await sha256(c[1]);
    if (duenio && duenio !== yo) return error('Esa dirección ya la usa otra inmobiliaria.', 403);

    if (ruta === '/' && req.method === 'PUT') {
      const b = (await req.json()) as { huella?: unknown; config?: unknown };
      const config = leerConfig(b.config);
      if (!config || typeof b.huella !== 'string' || !SHA.test(b.huella)) return error('Faltan datos de la inmobiliaria.', 400);
      if (config.logo && !(await this.s.get(`f:${config.logo}`))) {
        // La web tiene que existir para poder subir su logo: se apunta el dueño y la app lo sube y repite.
        if (!duenio) await this.s.put('duenio', yo);
        return json({ faltan: [config.logo] });
      }
      await this.s.put({ duenio: yo, web: { huella: b.huella, config } satisfies Guardada });
      await this.limpiar();
      return vacio();
    }
    m = /^\/fotos\/([a-f0-9]{64})$/.exec(ruta);
    if (m && req.method === 'PUT' && duenio) return this.guardarFoto(m[1], await req.arrayBuffer());
    if (!web) return error('Esta web ya no existe.', 404);
    if (ruta === '/' && req.method === 'GET') {
      const pisos = [...(await this.s.list<GuardadoPiso>({ prefix: 'p:' })).values()];
      return json({ config: web.huella, pisos: Object.fromEntries(pisos.map((x) => [x.piso.id, x.huella])) });
    }
    if (ruta === '/' && req.method === 'DELETE') {
      await this.s.deleteAll();
      // La dirección queda reservada a quien la creó: nadie puede quedarse con los enlaces ya enviados.
      await this.s.put('duenio', yo);
      return vacio();
    }
    m = /^\/pisos\/([a-z0-9-]{8,64})$/.exec(ruta);
    if (m && req.method === 'DELETE') {
      await this.s.delete(`p:${m[1]}`);
      await this.limpiar();
      return vacio();
    }
    if (m && req.method === 'PUT') {
      const b = (await req.json()) as { huella?: unknown; piso?: unknown };
      const piso = leerPiso(m[1], b.piso);
      if (!piso || typeof b.huella !== 'string' || !SHA.test(b.huella)) return error('Datos del piso no válidos.', 400);
      const faltan: string[] = [];
      for (const f of new Set(piso.fotos)) if (!(await this.s.get(`f:${f}`))) faltan.push(f);
      if (faltan.length) return json({ faltan });
      if (!(await this.s.get(`p:${m[1]}`)) && (await this.s.list({ prefix: 'p:' })).size >= MAX_PISOS_WEB) return error(`La web admite ${MAX_PISOS_WEB} pisos.`, 409);
      await this.s.put(`p:${m[1]}`, { huella: b.huella, piso } satisfies GuardadoPiso);
      await this.limpiar();
      return vacio();
    }
    return error('No encontrado.', 404);
  }

  private async guardarFoto(sha: string, b: ArrayBuffer): Promise<Response> {
    const bytes = new Uint8Array(b);
    const tipo = tipoFoto(bytes);
    if (!tipo) return error('No es una foto válida.', 400);
    if ((await sha256(b)) !== sha) return error('La foto ha llegado mal.', 400);
    const partes = Math.ceil(bytes.length / TROZO);
    for (let i = 0; i < partes; i++) await this.s.put(`t:${sha}:${i}`, bytes.slice(i * TROZO, (i + 1) * TROZO).buffer);
    await this.s.put(`f:${sha}`, { partes, tipo });
    return vacio(201);
  }

  private async foto(sha: string): Promise<Response> {
    const f = await this.s.get<{ partes: number; tipo: string }>(`f:${sha}`);
    if (!f) return vacio(404);
    const trozos: Uint8Array[] = [];
    for (let i = 0; i < f.partes; i++) trozos.push(new Uint8Array((await this.s.get<ArrayBuffer>(`t:${sha}:${i}`))!));
    const out = new Uint8Array(trozos.reduce((n, t) => n + t.length, 0));
    let o = 0;
    for (const t of trozos) {
      out.set(t, o);
      o += t.length;
    }
    return new Response(out, { headers: { 'Content-Type': f.tipo } });
  }

  /** Borra las fotos que ya no usa ningún piso. */
  private async limpiar(): Promise<void> {
    const usadas = new Set([...(await this.s.list<GuardadoPiso>({ prefix: 'p:' })).values()].flatMap((x) => x.piso.fotos));
    const logo = (await this.s.get<Guardada>('web'))?.config.logo;
    if (logo) usadas.add(logo);
    for (const [k, f] of await this.s.list<{ partes: number }>({ prefix: 'f:' })) {
      const sha = k.slice(2);
      if (usadas.has(sha)) continue;
      await this.s.delete(k);
      for (let i = 0; i < f.partes; i++) await this.s.delete(`t:${sha}:${i}`);
    }
  }

  async alarm(): Promise<void> {
    await this.s.deleteAll();
  }
}

const objeto = (env: Env, nombre: string) => env.WEB.get(env.WEB.idFromName(nombre));

async function cabe(req: Request, env: Env, tipo: keyof typeof LIMITE): Promise<boolean> {
  const dia = new Date().toISOString().slice(0, 10);
  const quien = (await sha256(`${dia}|${req.headers.get('CF-Connecting-IP') ?? ''}`)).slice(0, 24);
  return (await objeto(env, `uso:${tipo}:${dia}:${quien}`).fetch(`https://web/contar?max=${LIMITE[tipo]}`, { method: 'POST' })).ok;
}

async function api(req: Request, env: Env, partes: string[]): Promise<Response> {
  const [slug, seccion, id, sobra] = partes;
  if (!slug || !slugValido(slug) || sobra !== undefined) return error('Dirección no válida.', 400);
  const web = objeto(env, `web:${slug}`);
  if (seccion === 'libre' && req.method === 'GET' && !id) return web.fetch('https://web/libre');
  let ruta = '/';
  let max = MAX_JSON;
  if (seccion === 'fotos' && id && SHA.test(id) && req.method === 'PUT') {
    ruta = `/fotos/${id}`;
    max = MAX_FOTO;
  } else if (seccion === 'pisos' && id && ID.test(id) && (req.method === 'PUT' || req.method === 'DELETE')) ruta = `/pisos/${id}`;
  else if (seccion || !['GET', 'PUT', 'DELETE'].includes(req.method)) return error('No encontrado.', 404);

  let body: ArrayBuffer | undefined;
  if (req.method === 'PUT') {
    if (Number(req.headers.get('Content-Length') ?? '0') > max) return error('Demasiado grande.', 413);
    body = await req.arrayBuffer();
    if (body.byteLength > max) return error('Demasiado grande.', 413);
    const nueva = ruta === '/' && ((await (await web.fetch('https://web/libre')).json()) as { libre: boolean }).libre;
    if (!(await cabe(req, env, nueva ? 'crear' : max === MAX_FOTO ? 'foto' : 'cambio'))) return error('Has llegado al máximo de cambios de hoy.', 429);
  }
  return web.fetch(`https://web${ruta}`, { method: req.method, headers: { Authorization: req.headers.get('Authorization') ?? '' }, body });
}

const CABECERAS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-cache',
  'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};
const html = (h: string, status = 200) => new Response(h, { status, headers: CABECERAS });

async function pagina(url: URL, env: Env, partes: string[]): Promise<Response> {
  let dominios: Record<string, string> = {};
  try {
    dominios = JSON.parse(env.DOMINIOS || '{}');
  } catch {
    // Mal escrito: funcionan las direcciones normales.
  }
  const propio = dominios[url.hostname.replace(/^www\./, '')];
  const slug = propio ?? partes.shift() ?? '';
  const [a, b, sobra] = partes;
  if (!slugValido(slug) || sobra !== undefined) return html(noEncontrada(), 404);
  const web = objeto(env, `web:${slug}`);
  if (a === 'foto' && b) {
    const r = SHA.test(b) ? await web.fetch(`https://web/foto/${b}`) : null;
    if (!r?.ok) return new Response(null, { status: 404 });
    return new Response(r.body, { headers: { 'Content-Type': r.headers.get('Content-Type')!, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } });
  }
  if (b) return html(noEncontrada(), 404);
  const r = await web.fetch('https://web/sitio');
  if (!r.ok) return html(noEncontrada(), 404);
  const s = { ...((await r.json()) as Pick<Sitio, 'config' | 'pisos'>), base: propio ? '' : `/${slug}`, origen: url.origin, rsc: slug === SLUG_RSC } satisfies Sitio;
  if (!a) return html(s.rsc ? portadaRsc(s) : portada(s));
  if (a === 'aviso-legal') return html(avisoLegal(s));
  if (a === 'privacidad') return html(privacidad(s));
  const piso = s.pisos.find((p) => a === p.id.slice(0, 8) || a.endsWith(`-${p.id.slice(0, 8)}`));
  return piso ? html(paginaPiso(s, piso)) : html(noEncontrada(s), 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return vacio();
    const url = new URL(req.url);
    const partes = url.pathname.split('/').filter(Boolean);
    try {
      if (partes[0] === 'api') return await api(req, env, partes.slice(1));
      if (req.method !== 'GET' && req.method !== 'HEAD') return error('Método no permitido.', 405);
      return await pagina(url, env, partes);
    } catch {
      return partes[0] === 'api' ? error('Petición no válida.', 400) : html(noEncontrada(), 500);
    }
  },
};
