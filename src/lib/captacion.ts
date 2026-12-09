/**
 * Captación por enlace, sin servidor: el agente comparte un enlace (por WhatsApp, redes o su web); el propietario
 * rellena los datos de su piso en su móvil y se los devuelve al agente con otro enlace por WhatsApp.
 */
import { checkEmail, checkPhone, checkNif } from './validation';
import { packJson, RemoteError, unpackJson, appBaseUrl } from './remote';
import { PROPERTY_TYPES, type AgentSnapshot, type PropertyType } from './types';

const VERSION = 1;

export interface FichaPropietario {
  /** Identificador de este envío (para no darlo de alta dos veces). */
  id: string;
  operacion: 'venta' | 'alquiler';
  nombre: string;
  telefono: string;
  email: string;
  dni: string;
  tipo: PropertyType;
  direccion: string;
  localidad: string;
  m2?: number;
  habitaciones?: number;
  banos?: number;
  precioCents?: number;
  descripcion: string;
  /** Cuándo prefiere que le llamen. */
  horario: string;
  enviadoAt: string;
}

export type FichaErrors = Partial<Record<keyof FichaPropietario | 'consentimiento', string>>;

export function validateFicha(f: Omit<FichaPropietario, 'id' | 'enviadoAt'>, consentimiento: boolean): FichaErrors {
  const e: FichaErrors = {};
  if (!f.nombre.trim()) e.nombre = 'Escriba su nombre.';
  if (!f.telefono.trim()) e.telefono = 'Escriba un teléfono de contacto.';
  else if (checkPhone(f.telefono)) e.telefono = 'Teléfono no válido.';
  if (checkEmail(f.email)) e.email = 'Email no válido.';
  if (checkNif(f.dni)) e.dni = 'DNI/NIE no válido.';
  if (!f.direccion.trim()) e.direccion = 'Escriba la dirección del inmueble.';
  if (!f.localidad.trim()) e.localidad = 'Escriba la localidad.';
  if (!PROPERTY_TYPES.includes(f.tipo)) e.tipo = 'Elija el tipo.';
  if (f.descripcion.length > 2000) e.descripcion = 'Máximo 2.000 caracteres.';
  if (!consentimiento) e.consentimiento = 'Debe aceptar que el agente trate sus datos para contactarle.';
  return e;
}

export async function makeCaptacionLink(a: AgentSnapshot, base = appBaseUrl()): Promise<string> {
  return `${base}#/captar?d=${await packJson({ v: VERSION, t: 'c', a })}`;
}

export async function readCaptacionLink(d: string): Promise<AgentSnapshot> {
  let raw: Record<string, unknown>;
  try {
    raw = (await unpackJson(d)) as Record<string, unknown>;
  } catch {
    throw new RemoteError('El enlace está incompleto o dañado.');
  }
  const a = raw?.a as Record<string, unknown> | undefined;
  if (!raw || raw.v !== VERSION || raw.t !== 'c' || !a || !['nombreComercial', 'titular', 'nif', 'direccion', 'localidad', 'telefono', 'email'].every((k) => typeof a[k] === 'string'))
    throw new RemoteError('El enlace no es válido.');
  if (!String(a.telefono).trim()) throw new RemoteError('Este enlace no tiene el teléfono del agente.');
  return a as unknown as AgentSnapshot;
}

export async function makeFichaReturnLink(f: FichaPropietario, base = appBaseUrl()): Promise<string> {
  return `${base}#/recibir-piso?d=${await packJson({ v: VERSION, t: 'p', f })}`;
}

const isStr = (v: unknown): v is string => typeof v === 'string';
const optNum = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= 0);

export async function readFichaReturnLink(d: string): Promise<FichaPropietario> {
  let raw: Record<string, unknown>;
  try {
    raw = (await unpackJson(d)) as Record<string, unknown>;
  } catch {
    throw new RemoteError('El enlace está incompleto o dañado.');
  }
  const f = raw?.f as Record<string, unknown> | undefined;
  if (!raw || raw.v !== VERSION || raw.t !== 'p' || !f
    || !['id', 'nombre', 'telefono', 'email', 'dni', 'direccion', 'localidad', 'descripcion', 'horario', 'enviadoAt'].every((k) => isStr(f[k]))
    || (f.operacion !== 'venta' && f.operacion !== 'alquiler') || !PROPERTY_TYPES.includes(f.tipo as PropertyType)
    || !optNum(f.m2) || !optNum(f.habitaciones) || !optNum(f.banos) || !(f.precioCents === undefined || Number.isSafeInteger(f.precioCents)))
    throw new RemoteError('El enlace no es válido.');
  return f as unknown as FichaPropietario;
}

/** Título por defecto del piso: «Piso en Facinas (alquiler)». */
export function tituloFicha(f: Pick<FichaPropietario, 'tipo' | 'localidad' | 'operacion'>): string {
  return `${f.tipo} en ${f.localidad.trim()}${f.operacion === 'alquiler' ? ' (alquiler)' : ''}`;
}
