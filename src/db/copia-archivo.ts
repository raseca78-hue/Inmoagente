import { db } from './db';
import { exportAll } from './backup';
import { registrarCopia } from './copia';
import { shareOrDownload } from '../lib/browser';
import { todayMadrid } from '../lib/dates';

/** Crea la copia y abre el menú de compartir (o la descarga). Devuelve false si se cancela. */
export async function hacerCopia(): Promise<boolean> {
  const data = await exportAll(db);
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const r = await shareOrDownload(blob, `inmoagente-copia-${todayMadrid()}.json`, 'Copia de seguridad de InmoAgente');
  if (r === 'cancelled') return false;
  await registrarCopia(db, data);
  return true;
}
