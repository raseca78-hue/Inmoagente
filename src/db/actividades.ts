import type { InmoDB } from './db';
import { RepoError } from './repo';
import { addDays, todayMadrid } from '../lib/dates';
import type { Actividad, TipoActividad } from '../lib/types';

const now = () => new Date().toISOString();

export interface ActividadInput {
  tipo: TipoActividad;
  texto: string;
  fecha?: string;
  buyerId?: string;
  propertyId?: string;
  recordarEl?: string;
  siguiente?: string;
}

export function validateActividad(a: ActividadInput): string | null {
  if (!a.buyerId && !a.propertyId) return 'La actividad debe ser de un cliente o de un piso.';
  if (!a.texto.trim() && !a.siguiente?.trim()) return 'Escribe qué ha pasado o qué hay que hacer.';
  if (a.texto.length > 2000 || (a.siguiente ?? '').length > 300) return 'El texto es demasiado largo.';
  if (a.recordarEl && !/^\d{4}-\d{2}-\d{2}$/.test(a.recordarEl)) return 'Fecha de recordatorio no válida.';
  if (a.fecha && Number.isNaN(Date.parse(a.fecha))) return 'Fecha no válida.';
  return null;
}

export async function addActividad(db: InmoDB, a: ActividadInput): Promise<string> {
  const err = validateActividad(a);
  if (err) throw new RepoError(err);
  if (a.buyerId && !(await db.buyers.get(a.buyerId))) throw new RepoError('El cliente ya no existe.');
  if (a.propertyId && !(await db.properties.get(a.propertyId))) throw new RepoError('El piso ya no existe.');
  const row: Actividad = {
    id: crypto.randomUUID(), tipo: a.tipo, fecha: a.fecha ?? now(), texto: a.texto.trim(),
    ...(a.buyerId ? { buyerId: a.buyerId } : {}), ...(a.propertyId ? { propertyId: a.propertyId } : {}),
    ...(a.recordarEl ? { recordarEl: a.recordarEl, siguiente: a.siguiente?.trim() ?? '' } : {}),
    hecho: 0, createdAt: now(),
  };
  await db.actividades.add(row);
  return row.id;
}

export async function marcarHecho(db: InmoDB, id: string): Promise<void> {
  if ((await db.actividades.update(id, { hecho: 1 })) === 0) throw new RepoError('La actividad ya no existe.');
}

/** Pasa el recordatorio a otro día (por defecto, mañana). */
export async function posponer(db: InmoDB, id: string, dias = 1, hoy = todayMadrid()): Promise<void> {
  if ((await db.actividades.update(id, { recordarEl: addDays(hoy, dias), hecho: 0 })) === 0) throw new RepoError('La actividad ya no existe.');
}

export async function deleteActividad(db: InmoDB, id: string): Promise<void> {
  await db.actividades.delete(id);
}

/** Recordatorios sin hacer de hoy o atrasados, del más antiguo al más reciente. */
export async function recordatoriosPendientes(db: InmoDB, hoy = todayMadrid()): Promise<Actividad[]> {
  return db.actividades.where('[hecho+recordarEl]').between([0, ''], [0, hoy], true, true).toArray();
}

/** Próximos recordatorios (después de hoy). */
export async function proximosRecordatorios(db: InmoDB, hoy = todayMadrid(), limit = 5): Promise<Actividad[]> {
  return db.actividades.where('[hecho+recordarEl]').between([0, addDays(hoy, 1)], [0, '9999-12-31'], true, true).limit(limit).toArray();
}

export async function actividadesDe(db: InmoDB, ref: { buyerId?: string; propertyId?: string }): Promise<Actividad[]> {
  const list = ref.buyerId ? await db.actividades.where('buyerId').equals(ref.buyerId).toArray() : ref.propertyId ? await db.actividades.where('propertyId').equals(ref.propertyId).toArray() : [];
  return list.sort((a, b) => b.fecha.localeCompare(a.fecha));
}
