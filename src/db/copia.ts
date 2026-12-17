/** Recordatorio de copia de seguridad: los datos solo están en el móvil, así que hay que avisar cuando falte la copia. */
import type { InmoDB } from './db';
import type { BackupFile } from './backup';
import type { ConteosCopia } from '../lib/types';

const DAY = 86_400_000;
export const DIAS_AVISO_COPIA = 7;

type Contable = Pick<BackupFile, 'properties' | 'buyers' | 'documents' | 'photos'> &
  Partial<Pick<BackupFile, 'attachments' | 'contratos' | 'actividades' | 'valoraciones' | 'archivos' | 'solicitudes' | 'citas' | 'subidos'>>;

/** Cuánto hay de cada cosa en una copia. `firmas` cuenta las firmas de los contratos. */
export function conteosDe(b: Contable): ConteosCopia {
  return {
    properties: b.properties.length, buyers: b.buyers.length, documents: b.documents.length, photos: b.photos.length,
    attachments: b.attachments?.length ?? 0, contratos: b.contratos?.length ?? 0,
    firmas: (b.contratos ?? []).reduce((n, c) => n + c.firmas.length, 0),
    actividades: b.actividades?.length ?? 0, valoraciones: b.valoraciones?.length ?? 0, archivos: b.archivos?.length ?? 0,
    solicitudes: b.solicitudes?.length ?? 0, citas: b.citas?.length ?? 0, subidos: b.subidos?.length ?? 0,
  };
}

/** Apunta que se ha hecho una copia con ese contenido (los cambios posteriores quedan pendientes). */
export async function registrarCopia(db: InmoDB, b: BackupFile): Promise<void> {
  await db.meta.put({ id: 'copia', at: b.exportedAt, conteos: conteosDe(b) });
}

export async function posponerAvisoCopia(db: InmoDB, dias = 1, now = Date.now()): Promise<void> {
  const prev = await db.meta.get('copia');
  await db.meta.put({ ...prev, id: 'copia', posponerHasta: new Date(now + dias * DAY).toISOString() });
}

export interface AvisoCopia {
  /** Documentos y firmas de contratos que aún no están en ninguna copia. */
  firmasSinCopia: number;
  /** Última copia (ISO), si hay alguna. */
  ultima?: string;
}

/**
 * Cuándo avisar: enseguida si hay firmas sin copiar (no se pueden recuperar), o a los 7 días si hay otros cambios.
 * Devuelve null si no hace falta.
 */
export async function avisoCopia(db: InmoDB, now = Date.now()): Promise<AvisoCopia | null> {
  const meta = await db.meta.get('copia');
  if (meta?.posponerHasta && Date.parse(meta.posponerHasta) > now) return null;
  const [properties, buyers, documents, photos, attachments, contratos, actividades, valoraciones, archivos, solicitudes, citas, subidos] = await Promise.all([
    db.properties.count(), db.buyers.count(), db.documents.count(), db.photos.count(), db.attachments.count(), db.contratos.toArray(),
    db.actividades.count(), db.valoraciones.count(), db.archivos.count(), db.solicitudes.count(), db.citas.count(), db.subidos.count(),
  ]);
  const ahora: ConteosCopia = {
    properties, buyers, documents, photos, attachments, contratos: contratos.length, firmas: contratos.reduce((n, c) => n + c.firmas.length, 0),
    actividades, valoraciones, archivos, solicitudes, citas, subidos,
  };
  const antes = meta?.conteos ?? {};
  // Por número de firmas y no por fecha: una firma a distancia puede llegar días después de hacerse.
  const firmasSinCopia = Math.max(0, documents - (antes.documents ?? 0)) + Math.max(0, ahora.firmas - (antes.firmas ?? 0)) + Math.max(0, subidos - (antes.subidos ?? 0));
  const ultima = meta?.at;
  if (firmasSinCopia > 0) return { firmasSinCopia, ultima };

  const editados = async () => {
    const desde = ultima ?? '';
    const n = await Promise.all([db.properties, db.buyers, db.contratos, db.valoraciones, db.citas].map((t) => t.where('updatedAt').above(desde).count()).concat(db.subidos.filter((s) => s.updatedAt > desde).count()));
    return n.some((x) => x > 0);
  };
  const hayCambios = Object.entries(ahora).some(([k, v]) => v !== (antes[k] ?? 0)) || (await editados());
  if (!hayCambios) return null;
  const primero = ultima ?? [
    (await db.properties.orderBy('updatedAt').first())?.updatedAt,
    (await db.buyers.orderBy('updatedAt').first())?.updatedAt,
    (await db.citas.orderBy('updatedAt').first())?.updatedAt,
  ].filter((x): x is string => !!x).sort()[0];
  if (!primero || now - Date.parse(primero) < DIAS_AVISO_COPIA * DAY) return null;
  return { firmasSinCopia: 0, ultima };
}
