import type { InmoDB } from './db';
import { RepoError } from './repo';
import { validateTestigo } from '../lib/valoracion';
import type { Valoracion } from '../lib/types';

export async function getValoracion(db: InmoDB, propertyId: string): Promise<Valoracion | undefined> {
  return db.valoraciones.where('propertyId').equals(propertyId).first();
}

export type ValoracionInput = Pick<Valoracion, 'operacion' | 'm2' | 'testigos' | 'descuentoPct' | 'notas'>;

/** Guarda (o sustituye) la valoración del piso. */
export async function saveValoracion(db: InmoDB, propertyId: string, v: ValoracionInput): Promise<string> {
  if (!(await db.properties.get(propertyId))) throw new RepoError('El piso ya no existe.');
  if (!(v.m2 > 0)) throw new RepoError('Indica los metros del piso.');
  if (!(v.descuentoPct >= 0 && v.descuentoPct <= 50)) throw new RepoError('La rebaja por negociación debe estar entre 0 y 50 %.');
  if (v.testigos.length > 30) throw new RepoError('Máximo 30 testigos.');
  for (const t of v.testigos) {
    const e = validateTestigo(t);
    if (e) throw new RepoError(e);
  }
  const t = new Date().toISOString();
  return db.transaction('rw', db.valoraciones, async () => {
    const prev = await getValoracion(db, propertyId);
    const row: Valoracion = { ...v, id: prev?.id ?? crypto.randomUUID(), propertyId, notas: v.notas.trim().slice(0, 2000), createdAt: prev?.createdAt ?? t, updatedAt: t };
    await db.valoraciones.put(row);
    return row.id;
  });
}
