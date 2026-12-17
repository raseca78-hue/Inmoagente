import type { InmoDB } from './db';
import { RepoError } from './repo';
import { TIPOS_CITA, type Cita } from '../lib/types';

export type CitaInput = Pick<Cita, 'tipo' | 'titulo' | 'inicio' | 'duracionMin' | 'lugar' | 'notas'> & { propertyId?: string; buyerId?: string };

export function validateCita(c: CitaInput): string | null {
  if (!TIPOS_CITA.some((t) => t.tipo === c.tipo)) return 'Elige el tipo de cita.';
  if (Number.isNaN(Date.parse(c.inicio))) return 'Indica el día y la hora.';
  if (!Number.isInteger(c.duracionMin) || c.duracionMin < 5 || c.duracionMin > 1440) return 'La duración no es válida.';
  if (!c.titulo.trim() && !c.propertyId && !c.buyerId) return 'Elige un piso o un cliente, o escribe un título.';
  if (c.titulo.length > 200 || c.lugar.length > 300 || c.notas.length > 2000) return 'El texto es demasiado largo.';
  return null;
}

export async function saveCita(db: InmoDB, input: CitaInput, id?: string): Promise<string> {
  const err = validateCita(input);
  if (err) throw new RepoError(err);
  return db.transaction('rw', [db.citas, db.properties, db.buyers], async () => {
    if (input.propertyId && !(await db.properties.get(input.propertyId))) throw new RepoError('El piso ya no existe.');
    if (input.buyerId && !(await db.buyers.get(input.buyerId))) throw new RepoError('El cliente ya no existe.');
    const prev = id ? await db.citas.get(id) : undefined;
    if (id && !prev) throw new RepoError('La cita ya no existe.');
    const t = new Date().toISOString();
    const row: Cita = {
      id: id ?? crypto.randomUUID(), tipo: input.tipo, titulo: input.titulo.trim(), inicio: new Date(input.inicio).toISOString(),
      duracionMin: input.duracionMin, lugar: input.lugar.trim(), notas: input.notas.trim(),
      ...(input.propertyId ? { propertyId: input.propertyId } : {}), ...(input.buyerId ? { buyerId: input.buyerId } : {}),
      hecha: prev?.hecha ?? 0, createdAt: prev?.createdAt ?? t, updatedAt: t,
    };
    await db.citas.put(row);
    return row.id;
  });
}

export async function marcarCita(db: InmoDB, id: string, hecha: boolean): Promise<void> {
  if ((await db.citas.update(id, { hecha: hecha ? 1 : 0, updatedAt: new Date().toISOString() })) === 0) throw new RepoError('La cita ya no existe.');
}

export async function deleteCita(db: InmoDB, id: string): Promise<void> {
  await db.citas.delete(id);
}
