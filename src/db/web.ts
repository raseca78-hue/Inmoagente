/**
 * Mantiene la web del agente igual que la app. Se compara la huella de cada piso con la que tiene el servidor:
 * se manda lo que ha cambiado y se quita lo que ya no está. Si falla la conexión, lo arregla la siguiente vez.
 */
import { dataUrlToBlob } from './backup';
import type { InmoDB } from './db';
import { enAgencia } from './limites';
import { agentSnapshot, getSettings, listPhotos, RepoError } from './repo';
import { randomKey } from '../lib/cloud';
import { sha256 } from '../lib/equipo-cripto';
import { comprobarPro } from '../lib/pro';
import type { AgentSettings, Property, PropertyWeb, WebAjustes } from '../lib/types';
import { configPublica, faltaParaWeb, huellaDe, pisoPublico, WEBS_URL } from '../lib/web';
import { MAX_FOTOS_WEB, slugValido } from '../lib/web-tipos';

export class WebError extends RepoError {
  readonly status: number;
  constructor(m: string, status = 0) {
    super(m);
    this.status = status;
  }
}

async function llamar(ruta: string, init: RequestInit & { clave?: string } = {}): Promise<Response> {
  const { clave, ...resto } = init;
  let r: Response;
  try {
    r = await fetch(`${WEBS_URL}/api/${ruta}`, { ...resto, headers: clave ? { Authorization: `Bearer ${clave}` } : {} });
  } catch {
    throw new WebError('No hay conexión con tu web. Los cambios se enviarán cuando vuelva internet.');
  }
  if (r.ok) return r;
  const b = (await r.json().catch(() => ({}))) as { error?: string };
  throw new WebError(b.error ?? `Tu web no responde (${r.status}). Inténtalo más tarde.`, r.status);
}

/** Manda datos y, si el servidor no tiene alguna foto, la sube y repite. */
async function poner(ruta: string, web: WebAjustes, cuerpo: unknown, blobs: Map<string, Blob>): Promise<void> {
  /** Devuelve las fotos que le faltan al servidor; vacío si se ha guardado. */
  const enviar = async (): Promise<string[]> => {
    const r = await llamar(ruta, { method: 'PUT', body: JSON.stringify(cuerpo), clave: web.clave });
    return r.status === 204 ? [] : ((await r.json()) as { faltan: string[] }).faltan;
  };
  const faltan = await enviar();
  if (!faltan.length) return;
  for (const sha of faltan) {
    const b = blobs.get(sha);
    if (b) await llamar(`${web.slug}/fotos/${sha}`, { method: 'PUT', body: await b.arrayBuffer(), clave: web.clave });
  }
  if ((await enviar()).length) throw new WebError('No se han podido subir las fotos.');
}

/** Las fotos no cambian: su huella se calcula una vez. */
const huellas = new Map<string, string>();
async function fotosDe(db: InmoDB, id: string): Promise<{ shas: string[]; blobs: Map<string, Blob> }> {
  const blobs = new Map<string, Blob>();
  const shas: string[] = [];
  for (const f of (await listPhotos(db, id)).slice(0, MAX_FOTOS_WEB)) {
    let h = huellas.get(f.id);
    if (!h) huellas.set(f.id, (h = await sha256(new Uint8Array(await f.blob.arrayBuffer()))));
    if (!blobs.has(h)) shas.push(h);
    blobs.set(h, f.blob);
  }
  return { shas, blobs };
}

async function ponerConfig(s: AgentSettings, remota?: string): Promise<void> {
  const web = s.web!;
  const blobs = new Map<string, Blob>();
  let logo: string | undefined;
  if (s.logoPng) {
    const b = dataUrlToBlob(s.logoPng);
    logo = await sha256(new Uint8Array(await b.arrayBuffer()));
    blobs.set(logo, b);
  }
  const config = await configPublica(s, agentSnapshot(s), logo);
  const huella = await huellaDe(config);
  if (huella !== remota) await poner(web.slug, web, { huella, config }, blobs);
}

export type TextosWeb = Pick<WebAjustes, 'lema' | 'intro' | 'sobre' | 'gastos' | 'color'>;

export async function crearWeb(db: InmoDB, slug: string, textos: TextosWeb): Promise<void> {
  const s = await getSettings(db);
  if (s.web) throw new WebError('Ya tienes una web.');
  if (!slugValido(slug)) throw new WebError('La dirección tiene que tener entre 3 y 40 letras, números o guiones.');
  const faltan = faltaParaWeb(s);
  if (faltan.length) throw new WebError(`Antes completa en Ajustes: ${faltan.join(', ')}.`);
  if (!(await comprobarPro()).pro && !(await enAgencia(db))) throw new WebError('Tu web propia va incluida en InmoAgente Pro.');
  // La clave se guarda antes de llamar: si se corta la conexión a medias, se puede seguir con la misma.
  const meta = await db.meta.get('web');
  const clave = meta?.clave ?? randomKey();
  await db.meta.put({ id: 'web', clave });
  const web: WebAjustes = { ...textos, slug, clave };
  try {
    await ponerConfig({ ...s, web });
  } catch (e) {
    if (e instanceof WebError && e.status === 403) throw new WebError('Esa dirección ya la usa otra inmobiliaria. Prueba con otra.', 403);
    throw e;
  }
  await db.settings.update('agent', { web });
}

export async function guardarTextosWeb(db: InmoDB, textos: TextosWeb): Promise<void> {
  const s = await getSettings(db);
  if (!s.web) throw new WebError('Todavía no tienes web.');
  await db.settings.update('agent', { web: { ...s.web, ...textos } });
}

/** Quita la web de internet. Los pisos siguen en la app. */
export async function borrarWeb(db: InmoDB): Promise<void> {
  const { web } = await getSettings(db);
  if (!web) return;
  await llamar(web.slug, { method: 'DELETE', clave: web.clave }).catch((e) => {
    if (!(e instanceof WebError && e.status === 404)) throw e;
  });
  await db.transaction('rw', db.settings, db.properties, async () => {
    await db.settings.where('id').equals('agent').modify((s) => void delete s.web);
    await db.properties.filter((p) => p.web?.slug === web.slug).modify((p) => void delete p.web);
  });
}

export async function publicarPiso(db: InmoDB, id: string, datos: Pick<PropertyWeb, 'titulo' | 'certificado' | 'estado'>): Promise<void> {
  const { web } = await getSettings(db);
  const p = await db.properties.get(id);
  if (!web) throw new WebError('Todavía no tienes web.');
  if (!p) throw new WebError('El piso ya no existe.');
  if (p.web && p.web.slug !== web.slug) throw new WebError('Este piso ya está en la web de otra persona de tu equipo.');
  if (p.paraCaptar) throw new WebError('Este piso es de un particular y todavía no es de tu cartera.');
  if (!(await db.photos.where('propertyId').equals(id).count())) throw new WebError('Añade al menos una foto antes de publicarlo.');
  await db.properties.update(id, { web: { ...datos, titulo: datos.titulo.trim(), slug: web.slug, desde: p.web?.desde ?? new Date().toISOString() } });
  await sincronizarWeb(db);
}

export async function quitarDeWeb(db: InmoDB, id: string): Promise<void> {
  await db.properties.where('id').equals(id).modify((p) => void delete p.web);
  await sincronizarWeb(db);
}

const deEstaWeb = (slug: string) => (p: Property) => p.web?.slug === slug && !p.paraCaptar;
/** Cambia cuando hay algo que podría haber que mandar a la web. */
export async function marcaWeb(db: InmoDB): Promise<string> {
  const s = await getSettings(db);
  if (!s.web) return '';
  const pisos = await db.properties.filter(deEstaWeb(s.web.slug)).toArray();
  const fotos = await Promise.all(pisos.map((p) => db.photos.where('propertyId').equals(p.id).primaryKeys()));
  return JSON.stringify([s.web, s.logoPng, agentSnapshot(s), pisos, fotos]);
}

async function hacer(db: InmoDB): Promise<void> {
  const s = await getSettings(db);
  if (!s.web) return;
  const web = s.web;
  const remoto = (await (await llamar(web.slug, { clave: web.clave })).json()) as { config: string; pisos: Record<string, string> };
  await ponerConfig(s, remoto.config);
  const pisos = await db.properties.filter(deEstaWeb(web.slug)).toArray();
  for (const p of pisos) {
    const { shas, blobs } = await fotosDe(db, p.id);
    const piso = pisoPublico(p, shas);
    const huella = await huellaDe(piso);
    if (remoto.pisos[p.id] !== huella) await poner(`${web.slug}/pisos/${p.id}`, web, { huella, piso }, blobs);
  }
  const quedan = new Set(pisos.map((p) => p.id));
  for (const id of Object.keys(remoto.pisos)) if (!quedan.has(id)) await llamar(`${web.slug}/pisos/${id}`, { method: 'DELETE', clave: web.clave });
}

export interface EstadoSincroWeb { ocupada: boolean; error: string | null; hecha: string | null }
let estado: EstadoSincroWeb = { ocupada: false, error: null, hecha: null };
const oyentes = new Set<() => void>();
const avisar = (e: Partial<EstadoSincroWeb>) => {
  estado = { ...estado, ...e };
  for (const f of oyentes) f();
};
export const estadoWeb = (): EstadoSincroWeb => estado;
export const oirWeb = (f: () => void): (() => void) => {
  oyentes.add(f);
  return () => oyentes.delete(f);
};

let cola: Promise<void> = Promise.resolve();
/** De una en una. Lanza WebError si no se ha podido. */
export function sincronizarWeb(db: InmoDB): Promise<void> {
  const esta = cola.then(async () => {
    avisar({ ocupada: true });
    try {
      await hacer(db);
      avisar({ ocupada: false, error: null, hecha: new Date().toISOString() });
    } catch (e) {
      const x = e instanceof WebError ? e : new WebError('No se ha podido actualizar tu web.');
      avisar({ ocupada: false, error: x.message });
      throw x;
    }
  });
  cola = esta.catch(() => undefined);
  return esta;
}
