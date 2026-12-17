/** Documentos ya firmados fuera de este móvil (PDF o foto) que se guardan junto a los demás. */
import type { InmoDB } from './db';
import { RepoError, saveBuyer, saveProperty } from './repo';
import { addMonths } from '../lib/audit';
import { inspectPdf, PdfError } from '../lib/pdfdoc';
import { normalizeNif } from '../lib/nif';
import { ladoDe, normalizar } from '../lib/reconocer';
import type { Buyer, ClaseSubido, DocSubido, PersonaSubida, SignedDocument } from '../lib/types';

const now = () => new Date().toISOString();
/** Tipos de documento firmado que se pueden subir. */
export const CLASES: { clase: ClaseSubido; nombre: string }[] = [
  { clase: 'contrato', nombre: 'Contrato (alquiler, arras, reserva…)' },
  { clase: 'encargo', nombre: 'Nota de encargo' },
  { clase: 'visita', nombre: 'Hoja de visita' },
];
/** Valor del desplegable para dar de alta el piso o el cliente que falta. */
export const CREAR = '+';

export const MAX_SUBIDO = 20 * 1024 * 1024;

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Comprueba el archivo antes de enseñar el formulario. */
export async function comprobarArchivo(bytes: Uint8Array<ArrayBuffer>, tipoMime: string): Promise<{ sha256: string; paginas?: number }> {
  if (bytes.length > MAX_SUBIDO) throw new RepoError('El archivo pesa más de 20 MB.');
  if (tipoMime !== 'application/pdf') return { sha256: await sha256Hex(bytes) };
  try {
    return { paginas: (await inspectPdf(bytes)).paginas, sha256: await sha256Hex(bytes) };
  } catch (e) {
    throw new RepoError(e instanceof PdfError ? e.message : 'No se puede leer el PDF.');
  }
}

export interface DatosSubido {
  clase: DocSubido['clase'];
  titulo: string;
  firmadoEl: string;
  venceEl?: string;
  personas: PersonaSubida[];
  propertyId?: string;
  buyerId?: string;
}

/** Errores por campo. Vacío = se puede guardar. */
export function validarSubido(d: DatosSubido, hoy: string): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.titulo.trim()) e.titulo = 'Ponle un título.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.firmadoEl) || Number.isNaN(Date.parse(d.firmadoEl))) e.firmadoEl = 'Indica cuándo se firmó.';
  else if (d.firmadoEl > hoy) e.firmadoEl = 'La fecha de la firma no puede ser posterior a hoy.';
  if (d.venceEl && d.venceEl < d.firmadoEl) e.venceEl = 'No puede vencer antes de firmarse.';
  if (!d.personas.some((p) => p.nombre.trim())) e.personas = 'Escribe quién lo firma.';
  if (d.clase === 'encargo' && !d.propertyId) e.piso = 'Elige el piso de este encargo.';
  return e;
}

function limpio(d: DatosSubido): DatosSubido {
  return {
    clase: d.clase, titulo: d.titulo.trim().slice(0, 160), firmadoEl: d.firmadoEl,
    ...(d.clase === 'encargo' && d.venceEl ? { venceEl: d.venceEl } : {}),
    personas: d.personas.filter((p) => p.nombre.trim()).map((p) => ({ rol: p.rol.trim(), nombre: p.nombre.trim(), dni: normalizeNif(p.dni) })),
    ...(d.propertyId ? { propertyId: d.propertyId } : {}), ...(d.buyerId ? { buyerId: d.buyerId } : {}),
  };
}

export interface NuevoPiso { titulo: string; direccion: string; localidad: string; refCatastral: string; alquiler: boolean }

/**
 * Guarda el documento y, si se pide, da de alta el piso y el cliente que faltan, todo a la vez:
 * si algo falla, no queda nada a medias.
 */
export async function guardarSubido(
  db: InmoDB, datos: DatosSubido, archivo: { nombre: string; blob: Blob; sha256: string; paginas?: number },
  crear: { piso?: NuevoPiso; cliente?: boolean } = {},
): Promise<string> {
  return db.transaction('rw', db.subidos, db.properties, db.buyers, async () => {
    const igual = await db.subidos.where('sha256').equals(archivo.sha256).first();
    if (igual) throw new RepoError('Ese mismo archivo ya está guardado.');
    const d = limpio(datos);
    if (crear.piso) {
      const dueno = d.personas.find((p) => ladoDe(p.rol) === 0);
      d.propertyId = await saveProperty(db, {
        titulo: crear.piso.titulo.trim() || crear.piso.direccion.trim(), tipo: 'Otro', direccion: crear.piso.direccion.trim(), localidad: crear.piso.localidad.trim(), descripcion: '',
        ...(crear.piso.refCatastral ? { refCatastral: crear.piso.refCatastral } : {}), operacion: crear.piso.alquiler ? 'alquiler' : 'venta',
        propietario: { nombre: dueno?.nombre ?? '', dni: dueno?.dni ?? '', telefono: '', email: '' },
      });
    }
    const c = crear.cliente ? clienteDe(d.personas) : undefined;
    if (c) d.buyerId = await saveBuyer(db, { nombre: c.nombre, dni: c.dni, telefono: '', email: '', zonas: '', notas: '', operacion: crear.piso?.alquiler ? 'alquiler' : 'venta' });
    const id = crypto.randomUUID();
    const t = now();
    await db.subidos.add({ ...d, id, nombre: archivo.nombre, blob: archivo.blob, sha256: archivo.sha256, ...(archivo.paginas ? { paginas: archivo.paginas } : {}), createdAt: t, updatedAt: t });
    return id;
  });
}

/** La persona que será «cliente»: arrendatario, comprador o visitante. */
export const clienteDe = (personas: PersonaSubida[]): PersonaSubida | undefined => personas.find((p) => ladoDe(p.rol) === 1 && p.nombre.trim());

export async function cambiarSubido(db: InmoDB, id: string, datos: DatosSubido): Promise<void> {
  await db.transaction('rw', db.subidos, async () => {
    const s = await db.subidos.get(id);
    if (!s) throw new RepoError('El documento ya no existe.');
    const { venceEl: _v, propertyId: _p, buyerId: _b, ...resto } = s;
    await db.subidos.put({ ...resto, ...limpio(datos), updatedAt: now() });
  });
}

export const borrarSubido = (db: InmoDB, id: string): Promise<void> => db.subidos.delete(id);

export async function subidosDePiso(db: InmoDB, propertyId: string): Promise<DocSubido[]> {
  return (await db.subidos.where('propertyId').equals(propertyId).sortBy('firmadoEl')).reverse();
}

/** Los de un cliente: los suyos y aquellos en los que aparece con su DNI (o, sin DNI, con su nombre). */
export async function subidosDeCliente(db: InmoDB, b: Pick<Buyer, 'id' | 'nombre' | 'dni'>): Promise<DocSubido[]> {
  const dni = normalizeNif(b.dni);
  const nombre = normalizar(b.nombre);
  return (await db.subidos.orderBy('firmadoEl').reverse().toArray())
    .filter((s) => s.buyerId === b.id || s.personas.some((p) => (dni && p.dni ? p.dni === dni : !!nombre && normalizar(p.nombre) === nombre)));
}

export const venceElDe = (firmadoEl: string, meses: number): string => addMonths(`${firmadoEl}T12:00:00.000Z`, meses).slice(0, 10);

/** Lo que hace falta de una nota de encargo para saber si un piso la tiene y cuándo vence. */
export type EncargoFirmado = Pick<SignedDocument, 'id' | 'kind' | 'propertyId' | 'signedAt' | 'venceAt' | 'firmante'>;

/** Notas de encargo firmadas en la app y subidas en PDF. */
export async function encargosFirmados(db: InmoDB): Promise<EncargoFirmado[]> {
  const [docs, subidos] = await Promise.all([db.documents.where('kind').equals('encargo').toArray(), db.subidos.where('clase').equals('encargo').toArray()]);
  return [...docs, ...subidos.filter((s) => s.propertyId).map((s): EncargoFirmado => ({
    id: s.id, kind: 'encargo', propertyId: s.propertyId!, signedAt: `${s.firmadoEl}T10:00:00.000Z`, firmante: { nombre: s.personas[0]?.nombre ?? '', dni: s.personas[0]?.dni ?? '' },
    ...(s.venceEl ? { venceAt: `${s.venceEl}T10:00:00.000Z` } : {}),
  }))];
}
