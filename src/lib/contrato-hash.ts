/**
 * Huellas SHA-256 de los contratos:
 * - contenido: todo lo que se firma (texto, partes, agente, fecha de preparación).
 * - texto de firma: lo que ve y firma cada parte (huella del contenido + quién firma). Viaja en el enlace de vuelta.
 * - firma: el registro completo de cada firma. Si algo cambia, deja de coincidir.
 */
import type { Contrato, ContratoFinal, FirmaParte, ParteFinal } from './types';

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function contenidoHash(f: Omit<ContratoFinal, 'huella'>): Promise<string> {
  const a = f.agente;
  const parts: unknown[] = [
    'contrato', f.titulo, f.parrafos, f.partes.map((p) => [p.id, p.rol, p.nombre, p.dni]),
    [a.nombreComercial, a.titular, a.nif, a.direccion, a.localidad, a.telefono, a.email], f.borrador, f.preparadoAt,
  ];
  // El PDF solo entra si lo hay: los contratos anteriores conservan su huella.
  if (f.pdf) parts.push(['pdf', f.pdf.sha256, f.pdf.nombre, f.pdf.paginas]);
  return sha256(JSON.stringify(parts));
}

/** Huella SHA-256 (hex) de unos bytes: identifica el PDF que se firma. */
export async function sha256Bytes(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function firmaTextHash(huellaContrato: string, p: ParteFinal): Promise<string> {
  return sha256(JSON.stringify(['firma-contrato', huellaContrato, p.id, p.rol, p.nombre, p.dni]));
}

export type FirmaParteInput = Omit<FirmaParte, 'huella'>;

export function firmaParteHash(f: FirmaParteInput): Promise<string> {
  return sha256(JSON.stringify([
    'firma', f.huellaContrato, f.parteId, f.rol, f.nombre, f.dni, f.signedAt, f.firmaPng, f.dispositivo, f.remota,
    f.envioId ?? null, f.enviadoAt ?? null, f.enviadoA ?? null,
  ]));
}

/** true si el contenido y todas las firmas coinciden con sus huellas; null si aún no se ha preparado para firmar. */
export async function verifyContrato(c: Pick<Contrato, 'final' | 'firmas'>): Promise<boolean | null> {
  if (!c.final) return null;
  const { huella, ...rest } = c.final;
  if ((await contenidoHash(rest)) !== huella) return false;
  for (const f of c.firmas) {
    const { huella: h, ...r } = f;
    if (f.huellaContrato !== huella || (await firmaParteHash(r)) !== h) return false;
  }
  return true;
}
