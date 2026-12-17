/**
 * Qué pasa con cada enlace de firma enviado: caduca, se puede rechazar con un motivo y la app recuerda a quién
 * le falta firmar. (Ideas de OpenSign y DocuSeal; el código es propio.)
 */
import { addDays, formatDate, todayMadrid } from './dates';
import { packJson, RemoteError, unpackJson, appBaseUrl } from './remote';
import type { Seguimiento } from './types';

const DIA = 86_400_000;
/** Margen por si el reloj del otro móvil va mal. */
const MARGEN = 5 * 60_000;

/** Días que vale un enlace de firma. El servidor guarda los datos 120 días, así que todos caben. */
export const DIAS_FIRMA = [7, 15, 30, 60] as const;
export const DIAS_FIRMA_DEFECTO = 15;
/** Días sin firmar a partir de los que la app propone recordárselo. */
export const DIAS_RECORDAR = 3;
export const MAX_MOTIVO = 500;

export function diasFirma(n: number | undefined): number {
  return (DIAS_FIRMA as readonly number[]).includes(n ?? 0) ? n! : DIAS_FIRMA_DEFECTO;
}

export const caducidad = (dias: number, now = Date.now()): string => new Date(now + dias * DIA).toISOString();
export const haCaducado = (caducaAt: string | undefined, now = Date.now()): boolean => !!caducaAt && Date.parse(caducaAt) <= now;
/** La firma se hizo cuando el enlace ya no valía. */
export const firmadaTarde = (caducaAt: string | undefined, signedAt: string): boolean => !!caducaAt && Date.parse(signedAt) > Date.parse(caducaAt) + MARGEN;

export type EstadoEnvio = 'rechazado' | 'caducado' | 'recordar' | 'esperando';

/** `enviadoAt`: cuándo se mandó por primera vez. */
export function estadoEnvio(s: Seguimiento, enviadoAt: string, now = Date.now()): EstadoEnvio {
  if (s.rechazo) return 'rechazado';
  if (haCaducado(s.caducaAt, now)) return 'caducado';
  return diasSinFirmar(s, enviadoAt, now) >= DIAS_RECORDAR ? 'recordar' : 'esperando';
}

/** Días (de calendario) desde el último mensaje que se le mandó. */
export function diasSinFirmar(s: Seguimiento, enviadoAt: string, now = Date.now()): number {
  const desde = todayMadrid(new Date(s.recordadoAt ?? enviadoAt));
  return Math.round((Date.parse(todayMadrid(new Date(now))) - Date.parse(desde)) / DIA);
}

/** Día en que toca recordárselo (AAAA-MM-DD), o null si ya no tiene sentido. */
export function diaDeRecordar(s: Seguimiento, enviadoAt: string): string | null {
  if (s.rechazo) return null;
  const dia = addDays(todayMadrid(new Date(s.recordadoAt ?? enviadoAt)), DIAS_RECORDAR);
  return s.caducaAt && dia >= todayMadrid(new Date(s.caducaAt)) ? null : dia;
}

export const textoCaduca = (caducaAt: string | undefined): string => (caducaAt ? `Puedes firmarlo hasta el ${formatDate(caducaAt)}.` : '');

/** Fecha de caducidad que viaja en un enlace. Los enlaces antiguos no la llevan. */
export function leerCaducidad(x: unknown): { caducaAt?: string } {
  return typeof x === 'string' && !Number.isNaN(Date.parse(x)) ? { caducaAt: x } : {};
}

// ---------- «No estoy de acuerdo» ----------

export interface RechazoData {
  /** El identificador del envío (contrato) o de la solicitud (nota de encargo). */
  id: string;
  at: string;
  motivo: string;
}

export async function makeRechazoLink(r: RechazoData, base = appBaseUrl()): Promise<string> {
  return `${base}#/recibir?d=${await packJson({ v: 1, t: 'r', i: r.id, s: r.at, m: r.motivo.trim().slice(0, MAX_MOTIVO) })}`;
}

/** Devuelve el rechazo si el enlace de vuelta lo es; null si es una firma. */
export async function readRechazoLink(d: string): Promise<RechazoData | null> {
  let raw: Record<string, unknown>;
  try {
    raw = (await unpackJson(d)) as Record<string, unknown>;
  } catch {
    throw new RemoteError('El enlace recibido está incompleto o dañado.');
  }
  if (!raw || raw.t !== 'r') return null;
  if (raw.v !== 1 || typeof raw.i !== 'string' || typeof raw.s !== 'string' || Number.isNaN(Date.parse(raw.s)) || typeof raw.m !== 'string' || !raw.m.trim())
    throw new RemoteError('El enlace recibido no es válido.');
  return { id: raw.i, at: raw.s, motivo: raw.m.trim().slice(0, MAX_MOTIVO) };
}
