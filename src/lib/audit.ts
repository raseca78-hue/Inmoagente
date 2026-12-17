/**
 * Huella de integridad de un documento firmado (idea tomada de los registros de firma de OpenSign y DocuSeal).
 * Es un SHA-256 del texto exacto, los firmantes, las fechas y las firmas: si algo cambia, la huella deja de coincidir.
 */
import type { SignedDocument } from './types';

type HashInput = Pick<SignedDocument, 'kind' | 'titulo' | 'parrafos' | 'firmante' | 'agente' | 'firmaPng' | 'signedAt'> &
  Partial<Pick<SignedDocument, 'visitAt' | 'firmaAgentePng' | 'venceAt' | 'enviadoA' | 'enviadoAt'>>;

function canonical(d: HashInput): string {
  const base: unknown[] = [
    d.kind, d.titulo, d.parrafos, d.firmante.nombre, d.firmante.dni,
    d.agente.nombreComercial, d.agente.titular, d.agente.nif, d.agente.direccion, d.agente.localidad, d.agente.telefono, d.agente.email,
    d.signedAt, d.visitAt ?? null, d.venceAt ?? null, d.firmaPng, d.firmaAgentePng ?? null,
  ];
  // Datos del envío a distancia: solo se añaden si existen, para que las huellas de documentos anteriores sigan valiendo.
  if (d.enviadoA !== undefined || d.enviadoAt !== undefined) base.push(['envio', d.enviadoA ?? null, d.enviadoAt ?? null]);
  return JSON.stringify(base);
}

export async function documentHash(d: HashInput): Promise<string> {
  const bytes = new TextEncoder().encode(canonical(d));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** true si la huella guardada coincide con el contenido; null si el documento no tiene huella (antiguo). */
export async function verifyDocument(d: SignedDocument): Promise<boolean | null> {
  if (!d.huella) return null;
  return (await documentHash(d)) === d.huella;
}

/** Huella en grupos de 4 para leerla en voz alta o compararla a simple vista. */
export function formatHash(h: string): string {
  return h.match(/.{1,4}/g)?.join(' ') ?? h;
}

/** Suma meses de calendario a una fecha ISO (31 ene + 1 mes = 28/29 feb). */
export function addMonths(iso: string, months: number): string {
  const d = new Date(iso);
  const day = d.getUTCDate();
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString();
}

type Encargo = Pick<SignedDocument, 'id' | 'kind' | 'propertyId' | 'signedAt' | 'venceAt' | 'firmante'>;

export interface ExpiringEncargo {
  doc: Encargo;
  diasRestantes: number;
}

/**
 * Último encargo de cada piso que vence en los próximos `dias` días o ya ha vencido (hasta 90 días atrás).
 * Ordenados del más urgente al menos.
 */
export function expiringEncargos(docs: Encargo[], nowIso: string, dias = 30): ExpiringEncargo[] {
  const latest = new Map<string, Encargo>();
  for (const d of docs) {
    if (d.kind !== 'encargo' || !d.venceAt) continue;
    const prev = latest.get(d.propertyId);
    if (!prev || prev.signedAt < d.signedAt) latest.set(d.propertyId, d);
  }
  const now = Date.parse(nowIso);
  const DAY = 86_400_000;
  return [...latest.values()]
    .map((doc) => ({ doc, diasRestantes: Math.ceil((Date.parse(doc.venceAt!) - now) / DAY) }))
    .filter((e) => e.diasRestantes <= dias && e.diasRestantes >= -90)
    .sort((a, b) => a.diasRestantes - b.diasRestantes);
}
