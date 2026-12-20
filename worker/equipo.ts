/**
 * Modo equipo: una agencia con varios agentes que comparten pisos, clientes, agenda y documentos.
 *
 * Todo lo que se guarda de la agencia va CIFRADO con la clave de la agencia, que solo tienen los móviles de sus
 * miembros (viaja en el enlace de invitación, detrás del «#»). Este servidor no puede leer ni los datos ni los
 * archivos, ni los nombres de la agencia y de sus miembros (también van cifrados): solo sabe cuántos miembros hay,
 * qué cambió y en qué orden.
 *
 * Cada móvil se identifica con su token (Authorization: Bearer <token>), que recibe al crear la agencia o al unirse.
 *
 * - POST   /equipo                                  { nombre }              → { agencia, token, miembro }
 * - POST   /equipo/:ag/unirse                       { codigo, nombre }      → { token, miembro, rol }
 * - GET    /equipo/:ag                              → { agencia, yo, miembros, invitaciones }
 * - POST   /equipo/:ag/invitaciones   (director)    { codigoHash, rol }     → { id, expira }
 * - DELETE /equipo/:ag/invitaciones/:id (director)
 * - PATCH  /equipo/:ag/miembros/:id   (director)    { rol }
 * - DELETE /equipo/:ag/miembros/:id   (director, o uno mismo para salir)
 * - DELETE /equipo/:ag                (director)    borra la agencia y todos sus datos
 * - POST   /equipo/:ag/cambios                      { desde, cambios: [{ t, k, v?, d? }] } → { hasta, cambios, mas }
 * - PUT    /equipo/:ag/archivos/:sha                archivo cifrado (se guarda una sola vez)
 * - GET    /equipo/:ag/archivos/:sha                → archivo cifrado
 */
import { binario, cuerpo, dentroDelLimite, json, sha256Hex, vacio, type Env } from './index';

export type Rol = 'director' | 'agente';
interface Miembro { id: string; nombre: string; rol: Rol; token: string; alta: string }
interface Invitacion { id: string; rol: Rol; expira: number; por: string }
interface Cambio { s: number; t: string; k: string; v?: string; d?: true; a: string; f: string }
interface Info { nombre: string; creada: string; seq: number }

export const MAX_MIEMBROS = 25;
const MAX_CAMBIO = 256 * 1024;
const MAX_LOTE = 4 * 1024 * 1024;
const MAX_ARCHIVO = 25 * 1024 * 1024;
/** Trozos de archivo: caben en cualquier tipo de almacenamiento de objetos. */
const TROZO = 120 * 1024;
const POR_PAGINA = 300;
const DIAS_INVITACION = 7;
const TABLAS = /^[a-z]{3,20}$/;
const CLAVE = /^[\w.:-]{1,80}$/;
const SHA = /^[a-f0-9]{64}$/;
const ID_AGENCIA = /^[a-f0-9]{32}$/;
const ID = /^[a-f0-9]{16}$/;

const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => x.toString(16).padStart(2, '0')).join('');
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pad = (n: number) => String(n).padStart(12, '0');
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Objeto de cada agencia. Atiende de uno en uno, así que el orden de los cambios es siempre el mismo para todos. */
export class Agencia {
  private readonly s: DurableObjectStorage;
  constructor(state: DurableObjectState) {
    this.s = state.storage;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const ruta = url.pathname;
    try {
      if (ruta === '/crear') return await this.crear(await req.json());
      if (ruta === '/unirse') return await this.unirse(await req.json());
      const info = await this.s.get<Info>('agencia');
      if (!info) return json({ error: 'Esta agencia ya no existe.' }, 410);
      const yo = await this.quien(req);
      if (!yo) return json({ error: 'Este móvil ya no forma parte de la agencia.' }, 403);
      const director = yo.rol === 'director';

      if (ruta === '/' && req.method === 'GET') return json(await this.resumen(info, yo));
      if (ruta === '/' && req.method === 'DELETE') {
        if (!director) return json({ error: 'Solo el director puede borrar la agencia.' }, 403);
        await this.s.deleteAll();
        return vacio();
      }
      if (ruta === '/cambios' && req.method === 'POST') return await this.cambios(req, info, yo);

      let m = /^\/archivos\/([a-f0-9]{64})$/.exec(ruta);
      if (m) return await this.archivo(req, m[1]);

      if (ruta === '/invitaciones' && req.method === 'POST') {
        if (!director) return json({ error: 'Solo el director puede invitar.' }, 403);
        const b = (await req.json()) as { codigoHash?: unknown; rol?: unknown };
        if (typeof b.codigoHash !== 'string' || !SHA.test(b.codigoHash)) return json({ error: 'Invitación no válida.' }, 400);
        const inv: Invitacion = { id: hex(8), rol: b.rol === 'director' ? 'director' : 'agente', expira: Date.now() + DIAS_INVITACION * 86_400_000, por: yo.id };
        await this.s.put(`inv:${b.codigoHash}`, inv);
        return json({ id: inv.id, expira: new Date(inv.expira).toISOString() }, 201);
      }
      m = /^\/invitaciones\/([a-f0-9]{16})$/.exec(ruta);
      if (m && req.method === 'DELETE') {
        if (!director) return json({ error: 'Solo el director puede anular invitaciones.' }, 403);
        for (const [k, inv] of await this.s.list<Invitacion>({ prefix: 'inv:' })) if (inv.id === m[1]) await this.s.delete(k);
        return vacio();
      }
      m = /^\/miembros\/([a-f0-9]{16})$/.exec(ruta);
      if (m) {
        const otro = await this.s.get<Miembro>(`m:${m[1]}`);
        if (!otro) return vacio();
        const miembros = [...(await this.s.list<Miembro>({ prefix: 'm:' })).values()];
        const directores = miembros.filter((x) => x.rol === 'director').length;
        if (req.method === 'PATCH') {
          if (!director) return json({ error: 'Solo el director puede cambiar los permisos.' }, 403);
          const { rol } = (await req.json()) as { rol?: unknown };
          const nuevo: Rol = rol === 'director' ? 'director' : 'agente';
          if (otro.rol === 'director' && nuevo === 'agente' && directores === 1) return json({ error: 'La agencia necesita al menos un director.' }, 409);
          await this.s.put(`m:${otro.id}`, { ...otro, rol: nuevo });
          return vacio();
        }
        if (req.method === 'DELETE') {
          if (!director && otro.id !== yo.id) return json({ error: 'Solo el director puede quitar a alguien.' }, 403);
          if (otro.rol === 'director' && directores === 1 && miembros.length > 1) {
            return json({ error: 'Antes de salir, nombra director a otra persona o borra la agencia.' }, 409);
          }
          await this.s.delete([`m:${otro.id}`, `tok:${otro.token}`]);
          if (miembros.length === 1) await this.s.deleteAll();
          return vacio();
        }
      }
      return json({ error: 'No encontrado.' }, 404);
    } catch {
      return json({ error: 'Petición no válida.' }, 400);
    }
  }

  private async crear(b: { nombre?: unknown; miembro?: unknown }): Promise<Response> {
    if (await this.s.get('agencia')) return json({ error: 'Ya existe.' }, 409);
    const info: Info = { nombre: texto(b.nombre, 400), creada: new Date().toISOString(), seq: 0 };
    await this.s.put('agencia', info);
    const { token, miembro } = await this.alta(texto(b.miembro, 400), 'director');
    return json({ token, miembro: miembro.id, rol: miembro.rol }, 201);
  }

  private async unirse(b: { codigo?: unknown; nombre?: unknown }): Promise<Response> {
    if (!(await this.s.get('agencia'))) return json({ error: 'Esta agencia ya no existe.' }, 410);
    if (typeof b.codigo !== 'string' || b.codigo.length < 20 || b.codigo.length > 80) return json({ error: 'Invitación no válida.' }, 400);
    const clave = `inv:${await sha256Hex(b.codigo)}`;
    const inv = await this.s.get<Invitacion>(clave);
    if (!inv) return json({ error: 'Esta invitación ya se ha usado o la han anulado. Pide otra.' }, 404);
    await this.s.delete(clave);
    if (inv.expira < Date.now()) return json({ error: 'Esta invitación ha caducado. Pide otra.' }, 410);
    if ((await this.s.list({ prefix: 'm:' })).size >= MAX_MIEMBROS) return json({ error: `La agencia ya tiene ${MAX_MIEMBROS} personas.` }, 409);
    const { token, miembro } = await this.alta(texto(b.nombre, 400), inv.rol);
    return json({ token, miembro: miembro.id, rol: miembro.rol }, 201);
  }

  private async alta(nombre: string, rol: Rol): Promise<{ token: string; miembro: Miembro }> {
    const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const miembro: Miembro = { id: hex(8), nombre, rol, token: await sha256Hex(token), alta: new Date().toISOString() };
    await this.s.put({ [`m:${miembro.id}`]: miembro, [`tok:${miembro.token}`]: miembro.id });
    return { token, miembro };
  }

  private async quien(req: Request): Promise<Miembro | null> {
    const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get('Authorization') ?? '');
    if (!m) return null;
    const id = await this.s.get<string>(`tok:${await sha256Hex(m[1])}`);
    return id ? ((await this.s.get<Miembro>(`m:${id}`)) ?? null) : null;
  }

  private async resumen(info: Info, yo: Miembro) {
    const miembros = [...(await this.s.list<Miembro>({ prefix: 'm:' })).values()].map(({ id, nombre, rol, alta }) => ({ id, nombre, rol, alta }));
    const ahora = Date.now();
    const invitaciones = yo.rol === 'director'
      ? [...(await this.s.list<Invitacion>({ prefix: 'inv:' })).values()].filter((i) => i.expira > ahora).map((i) => ({ id: i.id, rol: i.rol, expira: new Date(i.expira).toISOString() }))
      : [];
    return { agencia: { nombre: info.nombre, creada: info.creada, maxMiembros: MAX_MIEMBROS }, yo: { id: yo.id, nombre: yo.nombre, rol: yo.rol }, miembros, invitaciones };
  }

  /** Recibe los cambios de un móvil y le devuelve los de los demás desde la última vez. */
  private async cambios(req: Request, info: Info, yo: Miembro): Promise<Response> {
    const b = await req.arrayBuffer();
    if (b.byteLength > MAX_LOTE) return json({ error: 'Demasiado grande.' }, 413);
    const { desde, cambios } = JSON.parse(new TextDecoder().decode(b)) as { desde?: unknown; cambios?: unknown };
    const inicio = typeof desde === 'number' && desde >= 0 ? Math.floor(desde) : 0;
    if (!Array.isArray(cambios) || cambios.length > 500) return json({ error: 'Lote no válido.' }, 400);
    const ahora = new Date().toISOString();
    const recibidos: number[] = [];
    for (const c of cambios as { t?: unknown; k?: unknown; v?: unknown; d?: unknown }[]) {
      if (typeof c.t !== 'string' || !TABLAS.test(c.t) || typeof c.k !== 'string' || !CLAVE.test(c.k)) return json({ error: 'Cambio no válido.' }, 400);
      const borrar = c.d === true;
      if (!borrar && (typeof c.v !== 'string' || c.v.length > MAX_CAMBIO)) return json({ error: 'Cambio no válido.' }, 400);
      const s = ++info.seq;
      const reg = `r:${c.t}:${c.k}`;
      const antes = await this.s.get<number>(reg);
      const nuevo: Cambio = { s, t: c.t, k: c.k, a: yo.id, f: ahora, ...(borrar ? { d: true as const } : { v: c.v as string }) };
      if (antes) await this.s.delete(`c:${pad(antes)}`);
      await this.s.put({ [`c:${pad(s)}`]: nuevo, [reg]: s, agencia: info });
      recibidos.push(s);
    }
    // Lo nuevo de los demás (lo propio que acaba de llegar ya lo tiene el móvil).
    const propios = new Set(recibidos);
    const lista = await this.s.list<Cambio>({ prefix: 'c:', start: `c:${pad(inicio + 1)}`, limit: POR_PAGINA + 1 });
    const todos = [...lista.values()];
    const mas = todos.length > POR_PAGINA;
    const pagina = todos.slice(0, POR_PAGINA);
    const hasta = mas ? pagina[pagina.length - 1].s : info.seq;
    return json({ hasta, mas, cambios: pagina.filter((c) => !propios.has(c.s)).map(({ s, t, k, v, d, a, f }) => ({ s, t, k, v, d, a, f })) });
  }

  private async archivo(req: Request, sha: string): Promise<Response> {
    const meta = await this.s.get<{ partes: number }>(`b:${sha}`);
    if (req.method === 'GET') {
      if (!meta) return json({ error: 'No encontrado.' }, 404);
      const partes = await this.s.get<ArrayBuffer>(Array.from({ length: meta.partes }, (_, i) => `bp:${sha}:${i}`));
      const total = [...partes.values()].reduce((n, p) => n + p.byteLength, 0);
      const out = new Uint8Array(total);
      let o = 0;
      for (let i = 0; i < meta.partes; i++) {
        const p = partes.get(`bp:${sha}:${i}`);
        if (!p) return json({ error: 'Archivo incompleto.' }, 500);
        out.set(new Uint8Array(p), o);
        o += p.byteLength;
      }
      return binario(out.buffer);
    }
    if (req.method !== 'PUT') return json({ error: 'Método no permitido.' }, 405);
    if (meta) return vacio();
    const b = await cuerpo(req, MAX_ARCHIVO);
    if (b instanceof Response) return b;
    const bytes = new Uint8Array(b);
    const partes = Math.ceil(bytes.length / TROZO);
    for (let i = 0; i < partes; i++) await this.s.put(`bp:${sha}:${i}`, bytes.slice(i * TROZO, (i + 1) * TROZO).buffer);
    await this.s.put(`b:${sha}`, { partes });
    return vacio(201);
  }
}

/** Rutas /equipo/… : comprueba lo básico y pasa la petición al objeto de su agencia. */
export async function equipo(req: Request, env: Env, path: string): Promise<Response> {
  const agencia = (id: string) => env.AGENCIA.get(env.AGENCIA.idFromName(`agencia:${id}`));
  if (path === '/equipo') {
    if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
    if (!(await dentroDelLimite(req, env, 'agencia'))) return json({ error: 'Demasiadas agencias nuevas hoy.' }, 429);
    const id = hex(16);
    const r = await agencia(id).fetch('https://agencia/crear', { method: 'POST', body: await req.text() });
    if (!r.ok) return r;
    return json({ agencia: id, ...((await r.json()) as object) }, 201);
  }
  const m = /^\/equipo\/([a-f0-9]+)(\/.*)?$/.exec(path);
  if (!m || !ID_AGENCIA.test(m[1])) return json({ error: 'No encontrado.' }, 404);
  const resto = m[2] ?? '/';
  if (resto === '/unirse') {
    if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
    if (!(await dentroDelLimite(req, env, 'unirse'))) return json({ error: 'Demasiados intentos hoy.' }, 429);
  }
  if (/^\/(miembros|invitaciones)\/(.+)$/.test(resto) && !ID.test(resto.split('/')[2])) return json({ error: 'No encontrado.' }, 404);
  return agencia(m[1]).fetch(`https://agencia${resto}`, {
    method: req.method,
    headers: { Authorization: req.headers.get('Authorization') ?? '', 'Content-Length': req.headers.get('Content-Length') ?? '' },
    body: req.method === 'GET' || req.method === 'DELETE' ? undefined : await req.arrayBuffer(),
  });
}
