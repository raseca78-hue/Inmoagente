/** Guarda las firmas que llegan: por el enlace de WhatsApp o solas, desde el buzón del servidor. */
import type { InmoDB } from './db';
import { importarFirmaContrato } from './contratos';
import { getSettings, importRemoteSignature, RepoError } from './repo';
import { borrarBuzon, mirarBuzon, type Buzon } from '../lib/buzon';
import { readContratoReturnLink } from '../lib/contrato-remote';
import { readReturnLink, RemoteError } from '../lib/remote';
import type { Point } from '../lib/signature';

export interface FirmaGuardada {
  /** Pantalla donde verla. */
  ruta: string;
  nombre: string;
}

type Dibujar = (strokes: Point[][]) => string | null;

/** Comprueba y guarda la firma de un enlace de vuelta (solo la parte «d=»). */
export async function guardarFirma(db: InmoDB, d: string, dibujar: Dibujar): Promise<FirmaGuardada> {
  const vacia = () => new RemoteError('La firma recibida está vacía o es demasiado corta.');
  const contrato = await readContratoReturnLink(d);
  if (contrato) {
    const png = dibujar(contrato.strokes);
    if (!png) throw vacia();
    const r = await importarFirmaContrato(db, contrato, png);
    return { ruta: `/contratos/${r.contratoId}?firma=${encodeURIComponent(r.nombre)}`, nombre: r.nombre };
  }
  const ret = await readReturnLink(d);
  const png = dibujar(ret.strokes);
  if (!png) throw vacia();
  const id = await importRemoteSignature(db, ret, png, (await getSettings(db)).firmaAgentePng);
  return { ruta: `/documentos/${id}?nuevo=1`, nombre: (await db.documents.get(id))?.firmante.nombre ?? '' };
}

/** Buzones de los que se espera una firma. */
export async function buzonesPendientes(db: InmoDB): Promise<Buzon[]> {
  const [solicitudes, contratos] = await Promise.all([db.solicitudes.toArray(), db.contratos.where('estado').equals('firmando').toArray()]);
  return [...solicitudes.map((s) => s.buzon), ...contratos.flatMap((c) => c.envios.map((e) => e.buzon))].filter((b): b is Buzon => !!b);
}

export interface Recogida {
  firmas: FirmaGuardada[];
  errores: string[];
}

/** Mira todos los buzones y guarda las firmas que hayan llegado. Sin conexión no hace nada. */
export async function recogerFirmas(db: InmoDB, dibujar: Dibujar): Promise<Recogida> {
  const out: Recogida = { firmas: [], errores: [] };
  for (const b of await buzonesPendientes(db)) {
    let d: string | null;
    try {
      d = await mirarBuzon(b);
    } catch {
      continue;
    }
    if (!d) continue;
    try {
      out.firmas.push(await guardarFirma(db, d, dibujar));
      await borrarBuzon(b);
    } catch (e) {
      // Se queda en el buzón: no se pierde. Se avisa una vez por sesión.
      out.errores.push(e instanceof RepoError || e instanceof RemoteError ? e.message : 'Ha llegado una firma, pero no se ha podido guardar.');
    }
  }
  return out;
}
