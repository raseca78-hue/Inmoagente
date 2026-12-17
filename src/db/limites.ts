import { comprobarPro, LIMITE, textoLimite, type TipoLimite } from '../lib/pro';
import type { InmoDB } from './db';
import { RepoError } from './repo';

/** Lo que cuenta para el límite gratis. Los borradores y los PDF subidos no cuentan. */
export async function contarUso(db: InmoDB): Promise<Record<TipoLimite, number>> {
  const [piso, documentos, esperando, contratos] = await Promise.all([
    db.properties.count(),
    db.documents.count(),
    db.solicitudes.count(),
    db.contratos.where('estado').notEqual('borrador').count(),
  ]);
  return { piso, firma: documentos + esperando + contratos };
}

/** Error que se arregla con Pro: la pantalla ofrece la suscripción. */
export class LimiteError extends RepoError {
  readonly tipo: TipoLimite;
  constructor(tipo: TipoLimite) {
    super(`${textoLimite(tipo)} Con InmoAgente Pro no hay límite.`);
    this.tipo = tipo;
  }
}

export async function cabe(db: InmoDB, tipo: TipoLimite): Promise<boolean> {
  return (await comprobarPro()).pro || (await contarUso(db))[tipo] < LIMITE[tipo];
}

/** Lanza LimiteError si no cabe uno más. */
export async function exigirHueco(db: InmoDB, tipo: TipoLimite): Promise<void> {
  if (!(await cabe(db, tipo))) throw new LimiteError(tipo);
}
