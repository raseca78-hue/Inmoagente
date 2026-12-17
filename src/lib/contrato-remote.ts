/**
 * Firma de contratos a distancia, sin servidor (igual que la nota de encargo):
 * el enlace lleva el contrato congelado y a quién le toca firmar; el enlace de vuelta, la firma y su huella.
 * Los datos van después del «#»: nunca llegan al servidor de la web.
 */
import { contenidoHash } from './contrato-hash';
import type { Buzon } from './buzon';
import { leerCaducidad } from './envios';
import { decodeStrokes, encodeStrokes, leerBuzon, packJson, RemoteError, unpackJson, appBaseUrl } from './remote';
import type { Point } from './signature';
import type { AgentSnapshot, ContratoFinal, ParteFinal, Remoto } from './types';

const VERSION = 1;

export interface ContratoLinkData {
  envioId: string;
  parteId: string;
  final: ContratoFinal;
  /** Quién ha firmado ya (para enseñarlo). */
  firmados: { rol: string; nombre: string; signedAt: string }[];
  /** Contrato en PDF: dónde está cifrado y la clave para abrirlo. */
  remoto?: Remoto;
  /** Dónde dejar la firma para que le llegue sola al agente. */
  buzon?: Buzon;
  caducaAt?: string;
}

export interface ContratoReturnData {
  envioId: string;
  signedAt: string;
  hash: string;
  strokes: Point[][];
  dispositivo: string;
}

const isStr = (v: unknown): v is string => typeof v === 'string';

function validAgente(a: unknown): a is AgentSnapshot {
  const o = a as Record<string, unknown> | null;
  return !!o && ['nombreComercial', 'titular', 'nif', 'direccion', 'localidad', 'telefono', 'email'].every((k) => isStr(o[k]));
}

function validFinal(f: unknown): f is ContratoFinal {
  const o = f as Record<string, unknown> | null;
  return !!o && isStr(o.titulo) && Array.isArray(o.parrafos) && o.parrafos.every(isStr) && o.parrafos.length > 0
    && Array.isArray(o.partes) && o.partes.length > 0
    && o.partes.every((p: Record<string, unknown>) => p && isStr(p.id) && isStr(p.rol) && isStr(p.nombre) && isStr(p.dni))
    && validAgente(o.agente) && typeof o.borrador === 'boolean' && isStr(o.preparadoAt) && isStr(o.huella) && /^[0-9a-f]{64}$/.test(o.huella)
    && (o.pdf === undefined || validPdf(o.pdf));
}

function validPdf(p: unknown): boolean {
  const o = p as Record<string, unknown> | null;
  return !!o && isStr(o.sha256) && /^[0-9a-f]{64}$/.test(o.sha256) && isStr(o.nombre) && Number.isInteger(o.paginas) && (o.paginas as number) > 0;
}

function readRemoto(r: unknown): Remoto | undefined {
  const o = r as Record<string, unknown> | null;
  if (!o || !isStr(o.u) || !isStr(o.i) || !isStr(o.k)) return undefined;
  return { server: o.u, fileId: o.i, key: o.k };
}

export async function makeContratoSignLink(d: ContratoLinkData, base = appBaseUrl()): Promise<string> {
  if (d.final.pdf && !d.remoto) throw new RemoteError('Falta subir el PDF para enviarlo.');
  const r = d.remoto ? { u: d.remoto.server, i: d.remoto.fileId, k: d.remoto.key } : undefined;
  return `${base}#/firmar-contrato?d=${await packJson({ v: VERSION, t: 'k', i: d.envioId, p: d.parteId, c: d.final, f: d.firmados, ...(r ? { r } : {}), ...(d.buzon ? { z: [d.buzon.id, d.buzon.key] } : {}), ...(d.caducaAt ? { x: d.caducaAt } : {}) })}`;
}

/** Lee el enlace y comprueba que el contrato no se ha alterado por el camino (su huella). */
export async function readContratoSignLink(d: string): Promise<ContratoLinkData & { parte: ParteFinal }> {
  let raw: Record<string, unknown>;
  try {
    raw = (await unpackJson(d)) as Record<string, unknown>;
  } catch {
    throw new RemoteError('El enlace está incompleto o dañado. Pida que se lo vuelvan a enviar.');
  }
  if (!raw || raw.v !== VERSION || raw.t !== 'k' || !isStr(raw.i) || !isStr(raw.p) || !validFinal(raw.c))
    throw new RemoteError('El enlace no es válido. Pida que se lo vuelvan a enviar.');
  const { huella, ...rest } = raw.c;
  if ((await contenidoHash(rest)) !== huella) throw new RemoteError('El contrato del enlace no coincide con su huella. Pida que se lo vuelvan a enviar.');
  const parte = raw.c.partes.find((p) => p.id === raw.p);
  if (!parte) throw new RemoteError('El enlace no es válido. Pida que se lo vuelvan a enviar.');
  const firmados = Array.isArray(raw.f)
    ? (raw.f as Record<string, unknown>[]).filter((x) => x && isStr(x.rol) && isStr(x.nombre) && isStr(x.signedAt)).map((x) => ({ rol: x.rol as string, nombre: x.nombre as string, signedAt: x.signedAt as string }))
    : [];
  const remoto = readRemoto(raw.r);
  if (raw.c.pdf && !remoto) throw new RemoteError('El enlace está incompleto (falta el PDF). Pida que se lo vuelvan a enviar.');
  return { envioId: raw.i, parteId: raw.p, final: raw.c, firmados, parte, ...(raw.c.pdf && remoto ? { remoto } : {}), ...leerBuzon(raw.z), ...leerCaducidad(raw.x) };
}

export async function makeContratoReturnLink(r: ContratoReturnData, base = appBaseUrl()): Promise<string> {
  const d = await packJson({ v: VERSION, t: 'k', i: r.envioId, s: r.signedAt, h: r.hash, k: encodeStrokes(r.strokes), u: r.dispositivo.slice(0, 200) });
  return `${base}#/recibir?d=${d}`;
}

/** Devuelve los datos si el enlace de vuelta es de un contrato; null si es de otro tipo (nota de encargo). */
export async function readContratoReturnLink(d: string): Promise<ContratoReturnData | null> {
  let raw: Record<string, unknown>;
  try {
    raw = (await unpackJson(d)) as Record<string, unknown>;
  } catch {
    throw new RemoteError('El enlace de la firma está incompleto o dañado.');
  }
  if (!raw || raw.t !== 'k') return null;
  if (raw.v !== VERSION || !isStr(raw.i) || !isStr(raw.s) || Number.isNaN(Date.parse(raw.s)) || !isStr(raw.h) || !/^[0-9a-f]{64}$/.test(raw.h))
    throw new RemoteError('El enlace de la firma no es válido.');
  return { envioId: raw.i, signedAt: raw.s, hash: raw.h, strokes: decodeStrokes(raw.k), dispositivo: isStr(raw.u) ? raw.u : '' };
}
