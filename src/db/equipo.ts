/**
 * Modo equipo: comparte pisos, clientes, agenda y documentos entre los móviles de una agencia.
 *
 * - Todo viaja cifrado con la clave de la agencia (lib/equipo-cripto.ts).
 * - Cada sincronización sube lo que ha cambiado en este móvil y baja lo que han cambiado los demás.
 * - Para saber qué ha cambiado aquí se compara cada registro con la huella guardada la última vez (tabla sincro).
 * - Si dos personas cambian lo mismo a la vez, se queda el último cambio que llega al servidor.
 * - Las fotos y los PDF se suben una sola vez, por su huella.
 */
import { SERVIDOR } from '../lib/cloud';
import { pedir } from '../lib/servidores';
import { aBase64url, aleatorio, cifrarBytes, cifrarJson, claveNueva, deBase64url, descifrarBytes, descifrarJson, sha256 } from '../lib/equipo-cripto';
import type { ConexionEquipo, DatosInvitacion, ResumenEquipo, RolEquipo, Sincro } from '../lib/equipo-tipos';
import type { InmoDB } from './db';

/** Tablas que comparte la agencia y su clave. Los ajustes (datos y firma de cada agente) son de cada móvil. */
export const COMPARTIDAS: Record<string, string> = {
  properties: 'id',
  photos: 'id',
  buyers: 'id',
  documents: 'id',
  attachments: 'id',
  solicitudes: 'id',
  contratos: 'id',
  actividades: 'id',
  valoraciones: 'id',
  archivos: 'sha256',
  citas: 'id',
  subidos: 'id',
};
const ARCHIVO = '$archivo';
const MAX_LOTE_BYTES = 1_500_000;
const MAX_LOTE = 200;

export class EquipoError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}
interface Respuesta { hasta: number; mas: boolean; cambios: { t: string; k: string; v?: string; d?: boolean }[] }

type Fetch = typeof fetch;
let red: Fetch = (u, init) => pedir(String(u), init);
/** Para las pruebas: otra forma de llegar al servidor. */
export function usarRed(f: Fetch): void {
  red = f;
}

async function llamar<T>(url: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const { token, ...resto } = init;
  let r: Response;
  try {
    r = await red(url, { ...resto, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(resto.body && typeof resto.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...(resto.headers ?? {}) } });
  } catch {
    throw new EquipoError('Sin conexión con el servidor. Se sincronizará cuando vuelva la conexión.');
  }
  if (!r.ok) {
    let msg = 'Error del servidor.';
    try {
      msg = ((await r.json()) as { error?: string }).error ?? msg;
    } catch {
      // Respuesta sin texto.
    }
    throw new EquipoError(msg, r.status);
  }
  if (r.status === 204) return undefined as T;
  const tipo = r.headers.get('Content-Type') ?? '';
  return (tipo.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer())) as T;
}

export async function conexion(db: InmoDB): Promise<ConexionEquipo | undefined> {
  return db.equipo.get('conexion');
}

const base = (c: Pick<ConexionEquipo, 'servidor' | 'agencia'>) => `${c.servidor}/equipo/${c.agencia}`;

// ---------- Huellas: qué ha cambiado ----------

/** Huella rápida de un registro: no lee las fotos, solo su tamaño y tipo. */
async function huella(fila: Record<string, unknown>): Promise<string> {
  const { blob, ...resto } = fila;
  const extra = blob instanceof Blob ? `|${blob.size}:${blob.type}` : '';
  return sha256(JSON.stringify(resto) + extra);
}

interface CambioLocal { t: string; k: string; v?: string; d?: true; h?: string }

async function cambiosLocales(db: InmoDB, c: ConexionEquipo): Promise<CambioLocal[]> {
  const out: CambioLocal[] = [];
  for (const [t, pk] of Object.entries(COMPARTIDAS)) {
    const filas = (await db.table(t).toArray()) as Record<string, unknown>[];
    const antes = new Map(((await db.sincro.where('t').equals(t).toArray()) as Sincro[]).map((s) => [s.k, s.h]));
    for (const f of filas) {
      const k = String(f[pk]);
      const h = await huella(f);
      const anterior = antes.get(k);
      antes.delete(k);
      if (anterior === h) continue;
      out.push({ t, k, h, v: await empaquetar(db, c, f) });
    }
    for (const k of antes.keys()) out.push({ t, k, d: true });
  }
  return out;
}

/** Cifra un registro. Su foto o PDF se sube aparte (una sola vez) y en el registro queda su huella. */
async function empaquetar(db: InmoDB, c: ConexionEquipo, f: Record<string, unknown>): Promise<string> {
  const { blob, ...resto } = f;
  if (!(blob instanceof Blob)) return cifrarJson(c.clave, resto);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const sha = await sha256(bytes);
  if (!(await db.sincro.get([ARCHIVO, sha]))) {
    await llamar(`${base(c)}/archivos/${sha}`, { method: 'PUT', token: c.token, body: (await cifrarBytes(c.clave, bytes)) as BodyInit, headers: { 'Content-Type': 'application/octet-stream' } });
    await db.sincro.put({ t: ARCHIVO, k: sha, h: '' });
  }
  return cifrarJson(c.clave, { ...resto, blob: { $archivo: sha, tipo: blob.type } });
}

async function desempaquetar(db: InmoDB, c: ConexionEquipo, v: string): Promise<Record<string, unknown>> {
  const f = await descifrarJson<Record<string, unknown>>(c.clave, v);
  const b = f.blob as { $archivo?: string; tipo?: string } | undefined;
  if (b && typeof b.$archivo === 'string') {
    const cifrado = await llamar<Uint8Array>(`${base(c)}/archivos/${b.$archivo}`, { token: c.token });
    f.blob = new Blob([(await descifrarBytes(c.clave, cifrado)) as BlobPart], { type: b.tipo ?? '' });
    await db.sincro.put({ t: ARCHIVO, k: b.$archivo, h: '' });
  }
  return f;
}

// ---------- Sincronizar ----------

let aplicando = false;
/** Verdadero mientras se guardan cambios que vienen de otros móviles (no hay que volver a subirlos). */
export const aplicandoCambiosDelEquipo = () => aplicando;

export interface ResultadoSincro { subidos: number; bajados: number }

let enCurso: Promise<ResultadoSincro> | null = null;

/** Sube lo de este móvil y baja lo de los demás. Si ya está sincronizando, espera a que acabe. */
export function sincronizar(db: InmoDB): Promise<ResultadoSincro> {
  enCurso ??= hacerSincro(db).finally(() => {
    enCurso = null;
  });
  return enCurso;
}

async function hacerSincro(db: InmoDB): Promise<ResultadoSincro> {
  let c = await conexion(db);
  if (!c || c.estado !== 'activa') return { subidos: 0, bajados: 0 };
  let subidos = 0;
  let bajados = 0;
  try {
    const locales = await cambiosLocales(db, c);
    // Lotes que no pasen de un tamaño razonable.
    const lotes: CambioLocal[][] = [[]];
    let peso = 0;
    for (const l of locales) {
      const p = (l.v?.length ?? 0) + 100;
      if (lotes[lotes.length - 1].length >= MAX_LOTE || (peso + p > MAX_LOTE_BYTES && lotes[lotes.length - 1].length)) {
        lotes.push([]);
        peso = 0;
      }
      lotes[lotes.length - 1].push(l);
      peso += p;
    }
    for (let i = 0; ; i++) {
      const lote = lotes[i] ?? [];
      const r: Respuesta = await llamar<Respuesta>(`${base(c)}/cambios`, {
        method: 'POST',
        token: c.token,
        body: JSON.stringify({ desde: c.cursor, cambios: lote.map(({ t, k, v, d }) => ({ t, k, ...(d ? { d } : { v }) })) }),
      });
      for (const l of lote) {
        if (l.d) await db.sincro.delete([l.t, l.k]);
        else await db.sincro.put({ t: l.t, k: l.k, h: l.h as string });
      }
      subidos += lote.length;
      bajados += await aplicar(db, c, r.cambios);
      c = { ...c, cursor: r.hasta };
      await db.equipo.update('conexion', { cursor: r.hasta });
      if (i + 1 >= lotes.length && !r.mas) break;
    }
    await db.equipo.update('conexion', { ultimaSincro: new Date().toISOString(), error: undefined });
  } catch (e) {
    const err = e instanceof EquipoError ? e : new EquipoError('No se ha podido sincronizar.');
    if (err.status === 403 || err.status === 410) await db.equipo.update('conexion', { estado: 'fuera', error: err.message });
    else await db.equipo.update('conexion', { error: err.message });
    throw err;
  }
  return { subidos, bajados };
}

async function aplicar(db: InmoDB, c: ConexionEquipo, cambios: { t: string; k: string; v?: string; d?: boolean }[]): Promise<number> {
  let n = 0;
  for (const x of cambios) {
    const pk = COMPARTIDAS[x.t];
    if (!pk) continue; // Tabla de una versión más nueva de la app.
    if (x.d) {
      aplicando = true;
      try {
        await db.transaction('rw', db.table(x.t), db.sincro, async () => {
          await db.table(x.t).delete(x.k);
          await db.sincro.delete([x.t, x.k]);
        });
      } finally {
        aplicando = false;
      }
      n++;
      continue;
    }
    if (!x.v) continue;
    let fila: Record<string, unknown>;
    try {
      fila = await desempaquetar(db, c, x.v);
    } catch (e) {
      if (e instanceof EquipoError) throw e;
      continue; // No se puede leer (dañado): se ignora en vez de bloquear la sincronización.
    }
    const h = await huella(fila);
    aplicando = true;
    try {
      await db.transaction('rw', db.table(x.t), db.sincro, async () => {
        await db.table(x.t).put(fila);
        await db.sincro.put({ t: x.t, k: x.k, h });
      });
    } finally {
      aplicando = false;
    }
    n++;
  }
  return n;
}

// ---------- Sincronizar sola ----------

let temporizador: ReturnType<typeof setTimeout> | undefined;
/** Programa una sincronización dentro de un momento (si este móvil está en una agencia). */
export function sincronizarPronto(db: InmoDB, ms = 2500): void {
  if (temporizador) clearTimeout(temporizador);
  temporizador = setTimeout(() => {
    temporizador = undefined;
    void sincronizar(db).catch(() => undefined);
  }, ms);
}

/** Vigila los cambios hechos en este móvil y sincroniza poco después. Se llama una vez al arrancar. */
export function vigilarCambios(db: InmoDB): void {
  db.use({
    stack: 'dbcore',
    name: 'equipo',
    create(down) {
      return {
        ...down,
        table(nombre) {
          const t = down.table(nombre);
          if (!(nombre in COMPARTIDAS)) return t;
          return {
            ...t,
            async mutate(req) {
              const r = await t.mutate(req);
              // Sin tocar la base de datos aquí: se está dentro de la transacción de quien guarda.
              if (!aplicando) sincronizarPronto(db);
              return r;
            },
          };
        },
      };
    },
  });
}

// ---------- Crear, invitar, unirse, salir ----------

export async function crearAgencia(db: InmoDB, nombreAgencia: string, miNombre: string, servidor = SERVIDOR): Promise<ConexionEquipo> {
  if (await conexion(db)) throw new EquipoError('Este móvil ya está en una agencia.');
  const nombre = nombreAgencia.trim();
  if (!nombre) throw new EquipoError('Pon el nombre de la agencia.');
  if (!miNombre.trim()) throw new EquipoError('Pon tu nombre.');
  const clave = claveNueva();
  const r = await llamar<{ agencia: string; token: string; miembro: string; rol: RolEquipo }>(`${servidor}/equipo`, {
    method: 'POST',
    body: JSON.stringify({ nombre: await cifrarJson(clave, nombre), miembro: await cifrarJson(clave, miNombre.trim()) }),
  });
  const c: ConexionEquipo = { id: 'conexion', servidor, agencia: r.agencia, nombreAgencia: nombre, token: r.token, clave, miembro: r.miembro, nombre: miNombre.trim(), rol: r.rol, cursor: 0, estado: 'activa', unidoEl: new Date().toISOString() };
  await db.sincro.clear();
  await db.equipo.put(c);
  return c;
}

export async function resumen(db: InmoDB): Promise<ResumenEquipo> {
  const c = await conexion(db);
  if (!c) throw new EquipoError('Este móvil no está en ninguna agencia.');
  try {
    const r = await llamar<ResumenEquipo>(base(c), { token: c.token });
    // Los nombres van cifrados: el servidor no los conoce.
    const leer = async (x: string) => {
      try {
        return await descifrarJson<string>(c.clave, x);
      } catch {
        return '—';
      }
    };
    r.agencia.nombre = await leer(r.agencia.nombre);
    r.yo.nombre = await leer(r.yo.nombre);
    for (const m of r.miembros) m.nombre = await leer(m.nombre);
    const cambio = r.yo.rol !== c.rol || r.agencia.nombre !== c.nombreAgencia;
    if (cambio) await db.equipo.update('conexion', { rol: r.yo.rol, nombreAgencia: r.agencia.nombre });
    return r;
  } catch (e) {
    if (e instanceof EquipoError && (e.status === 403 || e.status === 410)) await db.equipo.update('conexion', { estado: 'fuera', error: e.message });
    throw e;
  }
}

export const RUTA_UNIRSE = '/equipo/unirse';

/** Crea una invitación de un solo uso (caduca a los 7 días) y devuelve el enlace para mandarlo. */
export async function invitar(db: InmoDB, rol: RolEquipo, appBase: string): Promise<{ enlace: string; expira: string }> {
  const c = await conexion(db);
  if (!c || c.estado !== 'activa') throw new EquipoError('Este móvil no está en ninguna agencia.');
  const codigo = aleatorio(24);
  const r = await llamar<{ id: string; expira: string }>(`${base(c)}/invitaciones`, { method: 'POST', token: c.token, body: JSON.stringify({ codigoHash: await sha256(codigo), rol }) });
  const datos: DatosInvitacion = { s: c.servidor, a: c.agencia, c: codigo, k: c.clave, n: c.nombreAgencia, r: rol };
  const d = aBase64url(new TextEncoder().encode(JSON.stringify(datos)));
  return { enlace: `${appBase}#${RUTA_UNIRSE}?d=${d}`, expira: r.expira };
}

export function leerInvitacion(d: string): DatosInvitacion {
  try {
    const x = JSON.parse(new TextDecoder().decode(deBase64url(d))) as DatosInvitacion;
    if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(x.s) || !/^[a-f0-9]{32}$/.test(x.a) || typeof x.c !== 'string' || typeof x.k !== 'string' || deBase64url(x.k).length !== 32) throw new Error();
    return { ...x, n: String(x.n ?? '').slice(0, 80), r: x.r === 'director' ? 'director' : 'agente' };
  } catch {
    throw new EquipoError('El enlace de invitación no es válido. Pide que te lo manden otra vez.');
  }
}

/**
 * Entra en la agencia del enlace. Con «empezarVacio», antes se borran de este móvil los pisos, clientes y documentos
 * (solo se debe ofrecer tras avisar); si no, lo que ya había aquí se junta con lo de la agencia.
 */
export async function unirse(db: InmoDB, inv: DatosInvitacion, miNombre: string, empezarVacio: boolean): Promise<ConexionEquipo> {
  if ((await conexion(db))?.estado === 'activa') throw new EquipoError('Este móvil ya está en una agencia. Sal de ella antes de entrar en otra.');
  if (!miNombre.trim()) throw new EquipoError('Pon tu nombre.');
  const r = await llamar<{ token: string; miembro: string; rol: RolEquipo }>(`${inv.s}/equipo/${inv.a}/unirse`, { method: 'POST', body: JSON.stringify({ codigo: inv.c, nombre: await cifrarJson(inv.k, miNombre.trim()) }) });
  if (empezarVacio) await borrarDatosCompartidos(db);
  const c: ConexionEquipo = { id: 'conexion', servidor: inv.s, agencia: inv.a, nombreAgencia: inv.n, token: r.token, clave: inv.k, miembro: r.miembro, nombre: miNombre.trim(), rol: r.rol, cursor: 0, estado: 'activa', unidoEl: new Date().toISOString() };
  await db.sincro.clear();
  await db.equipo.put(c);
  return c;
}

export async function borrarDatosCompartidos(db: InmoDB): Promise<void> {
  aplicando = true;
  try {
    await db.transaction('rw', [...Object.keys(COMPARTIDAS).map((t) => db.table(t)), db.sincro], async () => {
      for (const t of Object.keys(COMPARTIDAS)) await db.table(t).clear();
      await db.sincro.clear();
    });
  } finally {
    aplicando = false;
  }
}

/** Sale de la agencia. Con «borrarDatos» quita también de este móvil lo de la agencia. */
export async function salir(db: InmoDB, borrarDatos: boolean): Promise<void> {
  const c = await conexion(db);
  if (!c) return;
  if (c.estado === 'activa') {
    try {
      await sincronizar(db);
    } catch {
      // Se sale igualmente.
    }
    try {
      await llamar(`${base(c)}/miembros/${c.miembro}`, { method: 'DELETE', token: c.token });
    } catch (e) {
      if (!(e instanceof EquipoError) || (e.status !== 403 && e.status !== 410)) throw e;
    }
  }
  if (borrarDatos) await borrarDatosCompartidos(db);
  await db.equipo.delete('conexion');
  await db.sincro.clear();
}

/** El director borra la agencia y todos sus datos del servidor. Lo de cada móvil se queda en cada móvil. */
export async function borrarAgencia(db: InmoDB): Promise<void> {
  const c = await conexion(db);
  if (!c) return;
  await llamar(base(c), { method: 'DELETE', token: c.token });
  await db.equipo.delete('conexion');
  await db.sincro.clear();
}

export async function quitarMiembro(db: InmoDB, id: string): Promise<void> {
  const c = await conexion(db);
  if (!c) return;
  await llamar(`${base(c)}/miembros/${id}`, { method: 'DELETE', token: c.token });
}

export async function cambiarRol(db: InmoDB, id: string, rol: RolEquipo): Promise<void> {
  const c = await conexion(db);
  if (!c) return;
  await llamar(`${base(c)}/miembros/${id}`, { method: 'PATCH', token: c.token, body: JSON.stringify({ rol }) });
}

export async function anularInvitacion(db: InmoDB, id: string): Promise<void> {
  const c = await conexion(db);
  if (!c) return;
  await llamar(`${base(c)}/invitaciones/${id}`, { method: 'DELETE', token: c.token });
}
