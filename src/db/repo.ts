import type { InmoDB } from './db';
import { addMonths, documentHash } from '../lib/audit';
import { buildEncargo } from '../lib/documents';
import { textHash, type ReturnLinkData } from '../lib/remote';
import { borrarBuzon, crearBuzon } from '../lib/buzon';
import { randomKey } from '../lib/cloud';
import { caducidad, diasFirma, firmadaTarde } from '../lib/envios';
import type { AgentSettings, AgentSnapshot, Attachment, AttachmentType, Buyer, Photo, Property, RemoteRequest, SignedDocument, Seguimiento } from '../lib/types';

export const EMPTY_SETTINGS: AgentSettings = {
  id: 'agent',
  nombreComercial: '',
  titular: '',
  nif: '',
  direccion: '',
  localidad: '',
  telefono: '',
  email: '',
  textosRevisados: false,
};

export class RepoError extends Error {}

const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();

export async function getSettings(db: InmoDB): Promise<AgentSettings> {
  return (await db.settings.get('agent')) ?? EMPTY_SETTINGS;
}

export async function saveSettings(db: InmoDB, s: Omit<AgentSettings, 'id'>): Promise<void> {
  await db.settings.put({ ...s, id: 'agent' });
}

/** Clave de este móvil en el servidor de firma a distancia. Se crea la primera vez que hace falta. */
export async function getClaveMovil(db: InmoDB): Promise<string> {
  return db.transaction('rw', db.settings, async () => {
    const s = await getSettings(db);
    if (s.claveMovil) return s.claveMovil;
    const claveMovil = randomKey();
    await db.settings.put({ ...s, claveMovil });
    return claveMovil;
  });
}

export function agentReady(s: AgentSettings): boolean {
  return s.titular.trim() !== '' && s.nombreComercial.trim() !== '';
}

/** Copia de los datos del agente que se guarda dentro de cada documento firmado. */
export function agentSnapshot(s: AgentSettings): AgentSnapshot {
  return {
    nombreComercial: s.nombreComercial.trim(), titular: s.titular.trim(), nif: s.nif.trim().toUpperCase(),
    direccion: s.direccion.trim(), localidad: s.localidad.trim(), telefono: s.telefono.trim(), email: s.email.trim(),
  };
}

export type PropertyInput = Omit<Property, 'id' | 'createdAt' | 'updatedAt'>;

export async function saveProperty(db: InmoDB, input: PropertyInput, id?: string): Promise<string> {
  const t = now();
  if (id) {
    const existing = await db.properties.get(id);
    if (!existing) throw new RepoError('El piso ya no existe.');
    await db.properties.put({ ...existing, ...input, id, createdAt: existing.createdAt, updatedAt: t });
    return id;
  }
  const newId = uuid();
  await db.properties.add({ ...input, id: newId, createdAt: t, updatedAt: t });
  return newId;
}

export async function deleteProperty(db: InmoDB, id: string): Promise<void> {
  await db.transaction('rw', [db.properties, db.photos, db.documents, db.attachments, db.contratos, db.actividades, db.valoraciones, db.archivos, db.citas, db.subidos], async () => {
    const prop = await db.properties.get(id);
    const docs = await db.documents.where('propertyId').equals(id).count();
    const contratos = (await db.contratos.where('propertyId').equals(id).toArray()).filter((c) => c.firmas.length > 0).length;
    const subidos = await db.subidos.where('propertyId').equals(id).count();
    if (docs + contratos + subidos > 0) throw new RepoError('Este piso tiene documentos firmados y no se puede borrar: hay que conservarlos como prueba.');
    await db.photos.where('propertyId').equals(id).delete();
    await db.attachments.where('propertyId').equals(id).delete();
    await db.actividades.where('propertyId').equals(id).delete();
    await db.valoraciones.where('propertyId').equals(id).delete();
    const shas = (await db.contratos.where('propertyId').equals(id).toArray()).flatMap((c) => (c.pdf ? [c.pdf.sha256] : []));
    await db.contratos.where('propertyId').equals(id).delete();
    for (const sha of shas) if (!(await db.contratos.filter((x) => x.pdf?.sha256 === sha).count())) await db.archivos.delete(sha);
    await soltarCitas(db, 'propertyId', id, prop?.titulo ?? '');
    await db.properties.delete(id);
  });
}

/** Al borrar un piso o un cliente, sus citas se quedan en la agenda con el nombre escrito. */
async function soltarCitas(db: InmoDB, campo: 'propertyId' | 'buyerId', id: string, nombre: string): Promise<void> {
  await db.citas.where(campo).equals(id).modify((c) => {
    c.titulo = [c.titulo, nombre].filter(Boolean).join(' · ');
    delete c[campo];
  });
}

export async function addPhotos(db: InmoDB, propertyId: string, blobs: Blob[]): Promise<void> {
  await db.transaction('rw', db.photos, async () => {
    const existing = await db.photos.where('propertyId').equals(propertyId).toArray();
    let orden = existing.reduce((m, p) => Math.max(m, p.orden), -1) + 1;
    const rows: Photo[] = blobs.map((blob) => ({ id: uuid(), propertyId, blob, orden: orden++, createdAt: now() }));
    await db.photos.bulkAdd(rows);
  });
}

export async function listPhotos(db: InmoDB, propertyId: string): Promise<Photo[]> {
  return db.photos.where('[propertyId+orden]').between([propertyId, -Infinity], [propertyId, Infinity]).toArray();
}

export async function deletePhoto(db: InmoDB, id: string): Promise<void> {
  await db.photos.delete(id);
}

/** Tamaño máximo de un documento adjunto. */
export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
const ATTACHMENT_MIME = /^(application\/pdf|image\/(jpeg|png|webp|heic|heif))$/;

export function checkAttachmentFile(file: { type: string; size: number; name: string }): string | null {
  if (!ATTACHMENT_MIME.test(file.type) && !/\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(file.name))
    return `«${file.name}» no es un PDF ni una foto.`;
  if (file.size === 0) return `«${file.name}» está vacío.`;
  if (file.size > MAX_ATTACHMENT_BYTES) return `«${file.name}» pesa más de 15 MB.`;
  return null;
}

export async function addAttachment(
  db: InmoDB,
  a: { propertyId: string; tipo: AttachmentType; nombre: string; blob: Blob; nota?: string },
): Promise<string> {
  const err = checkAttachmentFile({ type: a.blob.type, size: a.blob.size, name: a.nombre });
  if (err) throw new RepoError(err);
  if (!(await db.properties.get(a.propertyId))) throw new RepoError('El piso ya no existe.');
  const id = uuid();
  await db.attachments.add({ id, propertyId: a.propertyId, tipo: a.tipo, nombre: a.nombre.trim() || a.tipo, blob: a.blob, nota: a.nota?.trim() ?? '', createdAt: now() });
  return id;
}

export async function listAttachments(db: InmoDB, propertyId: string): Promise<Attachment[]> {
  return (await db.attachments.where('propertyId').equals(propertyId).sortBy('createdAt')).reverse();
}

export async function deleteAttachment(db: InmoDB, id: string): Promise<void> {
  await db.attachments.delete(id);
}

/** Qué documentos imprescindibles faltan, a partir de los adjuntos de un piso. */
export function missingRequired(attachments: Pick<Attachment, 'tipo'>[], required: AttachmentType[]): AttachmentType[] {
  const have = new Set(attachments.map((a) => a.tipo));
  return required.filter((t) => !have.has(t));
}

export type BuyerInput = Omit<Buyer, 'id' | 'createdAt' | 'updatedAt'>;

export async function saveBuyer(db: InmoDB, input: BuyerInput, id?: string): Promise<string> {
  const t = now();
  if (id) {
    const existing = await db.buyers.get(id);
    if (!existing) throw new RepoError('El comprador ya no existe.');
    await db.buyers.put({ ...input, id, createdAt: existing.createdAt, updatedAt: t });
    return id;
  }
  const newId = uuid();
  await db.buyers.add({ ...input, id: newId, createdAt: t, updatedAt: t });
  return newId;
}

export async function deleteBuyer(db: InmoDB, id: string): Promise<void> {
  await db.transaction('rw', db.buyers, db.documents, db.actividades, db.citas, db.subidos, async () => {
    const buyer = await db.buyers.get(id);
    const docs = await db.documents.where('buyerId').equals(id).count();
    if (docs + (await db.subidos.where('buyerId').equals(id).count()) > 0) throw new RepoError('Este cliente tiene documentos firmados y no se puede borrar: hay que conservarlas como prueba.');
    await db.actividades.where('buyerId').equals(id).delete();
    await soltarCitas(db, 'buyerId', id, buyer?.nombre ?? '');
    await db.buyers.delete(id);
  });
}

export type NewDocument = Omit<SignedDocument, 'id' | 'notaPrivada' | 'consentimiento' | 'huella'> & { consentimiento: boolean };

export async function createSignedDocument(db: InmoDB, d: NewDocument): Promise<string> {
  if (!d.consentimiento) throw new RepoError('Falta la aceptación del tratamiento de datos.');
  if (!d.firmaPng.startsWith('data:image/png;base64,')) throw new RepoError('Falta la firma.');
  if (!d.firmante.nombre.trim()) throw new RepoError('Falta el nombre de quien firma.');
  const id = uuid();
  const huella = await documentHash(d);
  await db.documents.add({ ...d, consentimiento: true, id, huella, notaPrivada: '' });
  return id;
}

/** Lo único que se puede cambiar de un documento firmado: la nota privada del agente. */
export async function updateNotaPrivada(db: InmoDB, id: string, nota: string): Promise<void> {
  const n = await db.documents.update(id, { notaPrivada: nota });
  if (n === 0) throw new RepoError('El documento ya no existe.');
}

export type RemoteRequestInput = Omit<RemoteRequest, 'id' | 'createdAt' | 'buzon' | keyof Seguimiento>;

/** Guarda la nota de encargo que se va a enviar por WhatsApp, para comprobar luego la firma que vuelva. */
export async function createRemoteRequest(db: InmoDB, r: RemoteRequestInput): Promise<RemoteRequest> {
  if (!(await db.properties.get(r.propertyId))) throw new RepoError('El piso ya no existe.');
  const { diasFirma: dias } = await getSettings(db);
  const row: RemoteRequest = { ...r, id: uuid(), buzon: crearBuzon(), createdAt: now(), caducaAt: caducidad(diasFirma(dias)) };
  await db.solicitudes.add(row);
  return row;
}

/** Alarga el enlace antes de volver a mandarlo (los días de Ajustes, desde hoy). */
export async function renovarSolicitud(db: InmoDB, id: string): Promise<void> {
  const { diasFirma: dias } = await getSettings(db);
  const n = await db.solicitudes.update(id, { caducaAt: caducidad(diasFirma(dias)) });
  if (n === 0) throw new RepoError('La nota ya no está pendiente de firma.');
}

/** Se le ha vuelto a mandar: se olvida su respuesta anterior y se cuentan los días desde hoy. */
export async function marcarSolicitudEnviada(db: InmoDB, id: string): Promise<void> {
  await db.transaction('rw', db.solicitudes, async () => {
    const s = await db.solicitudes.get(id);
    if (!s) return;
    const { rechazo: _r, ...rest } = s;
    await db.solicitudes.put({ ...rest, recordadoAt: now() });
  });
}

export async function cancelRemoteRequest(db: InmoDB, id: string): Promise<void> {
  const sol = await db.solicitudes.get(id);
  await db.solicitudes.delete(id);
  if (sol?.buzon) void borrarBuzon(sol.buzon);
}

/**
 * Guarda la firma que ha devuelto el propietario. `firmaPng` es la firma dibujada a partir de los trazos del enlace.
 * Rehace el texto con la solicitud guardada y la fecha de firma, y exige que la huella coincida con la que vio el propietario.
 * Devuelve el id del documento (el que ya existía si el enlace se abre dos veces).
 */
export async function importRemoteSignature(
  db: InmoDB,
  ret: Omit<ReturnLinkData, 'strokes'>,
  firmaPng: string,
  firmaAgentePng?: string,
): Promise<string> {
  const existing = await db.documents.where('solicitudId').equals(ret.id).first();
  if (existing) return existing.id;
  const sol = await db.solicitudes.get(ret.id);
  if (!sol) throw new RepoError('NO_REQUEST');
  const text = buildEncargo(sol.agente, sol.inmueble, sol.condiciones, ret.signedAt);
  if ((await textHash(text)) !== ret.hash)
    throw new RepoError('El texto que ha firmado el propietario no coincide con la nota que le enviaste. No se ha guardado. Envíale un enlace nuevo.');
  if (Date.parse(ret.signedAt) < Date.parse(sol.createdAt) - 5 * 60_000)
    throw new RepoError('La fecha de la firma es anterior al envío de la nota. No se ha guardado.');
  if (firmadaTarde(sol.caducaAt, ret.signedAt)) throw new RepoError('El propietario firmó cuando el enlace ya había caducado. No se ha guardado. Envíale uno nuevo.');
  const id = await createSignedDocument(db, {
    kind: 'encargo', propertyId: sol.propertyId, titulo: text.titulo, parrafos: text.parrafos, firmante: text.firmante,
    agente: sol.agente, borrador: sol.borrador, firmaPng, consentimiento: true, signedAt: ret.signedAt,
    venceAt: addMonths(ret.signedAt, sol.condiciones.meses), firmaAgentePng, dispositivo: ret.dispositivo,
    remota: true, solicitudId: sol.id, enviadoAt: sol.createdAt,
    ...(sol.telefono.trim() ? { enviadoA: sol.telefono.trim() } : {}),
  });
  await db.solicitudes.delete(sol.id);
  return id;
}

export async function eraseAll(db: InmoDB): Promise<void> {
  await db.transaction('rw', [db.settings, db.properties, db.photos, db.buyers, db.documents, db.attachments, db.solicitudes, db.contratos, db.actividades, db.valoraciones, db.archivos, db.citas, db.meta, db.subidos], async () => {
    await Promise.all([db.settings.clear(), db.properties.clear(), db.photos.clear(), db.buyers.clear(), db.documents.clear(), db.attachments.clear(), db.solicitudes.clear(), db.contratos.clear(), db.actividades.clear(), db.valoraciones.clear(), db.archivos.clear(), db.citas.clear(), db.meta.clear(), db.subidos.clear()]);
  });
}
