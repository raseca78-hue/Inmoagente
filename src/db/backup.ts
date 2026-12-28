import type { InmoDB } from './db';
import { SCHEMA_VERSION } from './db';
import { EMPTY_SETTINGS } from './repo';
import { conteosDe } from './copia';
import { citaDeEvento } from '../lib/agenda';
import type { Actividad, AgendaEvent, AgentSettings, Archivo, Attachment, Buyer, Cita, Contrato, DocSubido, Photo, Property, RemoteRequest, SignedDocument, Valoracion } from '../lib/types';

interface PhotoJson extends Omit<Photo, 'blob'> {
  dataUrl: string;
}

interface AttachmentJson extends Omit<Attachment, 'blob'> {
  dataUrl: string;
}

interface ArchivoJson extends Omit<Archivo, 'blob'> {
  dataUrl: string;
}

interface SubidoJson extends Omit<DocSubido, 'blob'> {
  dataUrl: string;
}

export interface BackupFile {
  app: 'inmoagente';
  schema: number;
  exportedAt: string;
  settings: AgentSettings | null;
  properties: Property[];
  buyers: Buyer[];
  documents: SignedDocument[];
  photos: PhotoJson[];
  /** Desde la versión 2 de los datos; las copias antiguas no lo traen. */
  attachments?: AttachmentJson[];
  /** Desde la versión 4. */
  contratos?: Contrato[];
  /** Desde la versión 5. */
  actividades?: Actividad[];
  /** Desde la versión 6. */
  valoraciones?: Valoracion[];
  /** Desde la versión 7: PDF de los contratos redactados fuera. */
  archivos?: ArchivoJson[];
  /** Desde la versión 8: notas de encargo enviadas que esperan la firma del propietario. */
  solicitudes?: RemoteRequest[];
  /** Desde la versión 8. */
  citas?: Cita[];
  /** Citas de la primera app de iPhone. */
  eventos?: AgendaEvent[];
  /** Desde la versión 10: documentos ya firmados que se subieron. */
  subidos?: SubidoJson[];
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(bin)}`;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl);
  if (!m) throw new Error('Foto con formato no válido en la copia.');
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

export async function exportAll(db: InmoDB): Promise<BackupFile> {
  const [settings, properties, buyers, documents, photos, attachments, contratos, actividades, valoraciones, archivos, solicitudes, citas, subidos] = await Promise.all([
    db.settings.get('agent'),
    db.properties.toArray(),
    db.buyers.toArray(),
    db.documents.toArray(),
    db.photos.toArray(),
    db.attachments.toArray(),
    db.contratos.toArray(),
    db.actividades.toArray(),
    db.valoraciones.toArray(),
    db.archivos.toArray(),
    db.solicitudes.toArray(),
    db.citas.toArray(),
    db.subidos.toArray(),
  ]);
  return {
    app: 'inmoagente',
    schema: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings: settings ?? null,
    properties,
    buyers,
    documents,
    photos: await Promise.all(photos.map(async ({ blob, ...rest }) => ({ ...rest, dataUrl: await blobToDataUrl(blob) }))),
    attachments: await Promise.all(attachments.map(async ({ blob, ...rest }) => ({ ...rest, dataUrl: await blobToDataUrl(blob) }))),
    contratos,
    actividades,
    valoraciones,
    archivos: await Promise.all(archivos.map(async ({ blob, ...rest }) => ({ ...rest, dataUrl: await blobToDataUrl(blob) }))),
    solicitudes,
    citas,
    subidos: await Promise.all(subidos.map(async ({ blob, ...rest }) => ({ ...rest, dataUrl: await blobToDataUrl(blob) }))),
  };
}

export class BackupError extends Error {}

export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('El archivo no es una copia de seguridad válida.');
  }
  const d = data as Partial<BackupFile>;
  if (!d || d.app !== 'inmoagente') throw new BackupError('Este archivo no es una copia de InmoAgente.');
  if (typeof d.schema !== 'number' || d.schema > SCHEMA_VERSION)
    throw new BackupError('La copia es de una versión más nueva de la app. Actualiza la app antes de importarla.');
  for (const key of ['properties', 'buyers', 'documents', 'photos'] as const) {
    if (!Array.isArray(d[key])) throw new BackupError('La copia está incompleta o dañada.');
  }
  if (d.attachments !== undefined && !Array.isArray(d.attachments)) throw new BackupError('La copia está incompleta o dañada.');
  if (d.contratos !== undefined && (!Array.isArray(d.contratos) || !d.contratos.every((c) => c && typeof c.id === 'string' && Array.isArray(c.partes) && Array.isArray(c.firmas))))
    throw new BackupError('La copia está incompleta o dañada.');
  if (d.valoraciones !== undefined && (!Array.isArray(d.valoraciones) || !d.valoraciones.every((v) => v && typeof v.id === 'string' && typeof v.propertyId === 'string' && Array.isArray(v.testigos))))
    throw new BackupError('La copia está incompleta o dañada.');
  if (d.archivos !== undefined && (!Array.isArray(d.archivos) || !d.archivos.every((a) => a && typeof a.sha256 === 'string' && typeof a.dataUrl === 'string')))
    throw new BackupError('La copia está incompleta o dañada.');
  if (d.actividades !== undefined && (!Array.isArray(d.actividades) || !d.actividades.every((a) => a && typeof a.id === 'string' && typeof a.fecha === 'string')))
    throw new BackupError('La copia está incompleta o dañada.');
  if (d.solicitudes !== undefined && (!Array.isArray(d.solicitudes) || !d.solicitudes.every((s) => s && typeof s.id === 'string' && typeof s.propertyId === 'string' && !!s.condiciones)))
    throw new BackupError('La copia está incompleta o dañada.');
  if (d.citas !== undefined && (!Array.isArray(d.citas) || !d.citas.every((c) => c && typeof c.id === 'string' && !Number.isNaN(Date.parse(c.inicio)))))
    throw new BackupError('La copia está incompleta o dañada.');
  if (d.eventos !== undefined && (!Array.isArray(d.eventos) || !d.eventos.every((e) => e && typeof e.id === 'string' && !Number.isNaN(Date.parse(e.startsAt)))))
    throw new BackupError('La copia está incompleta o dañada.');
  if (d.subidos !== undefined && (!Array.isArray(d.subidos) || !d.subidos.every((s) => s && typeof s.id === 'string' && typeof s.dataUrl === 'string' && typeof s.firmadoEl === 'string' && Array.isArray(s.personas))))
    throw new BackupError('La copia está incompleta o dañada.');
  return d as BackupFile;
}

/** Sustituye todos los datos por los de la copia, en una sola transacción. */
export async function importAll(db: InmoDB, backup: BackupFile): Promise<void> {
  const photos: Photo[] = backup.photos.map(({ dataUrl, ...rest }) => ({ ...rest, blob: dataUrlToBlob(dataUrl) }));
  const attachments: Attachment[] = (backup.attachments ?? []).map(({ dataUrl, ...rest }) => ({ ...rest, blob: dataUrlToBlob(dataUrl) }));
  const archivos: Archivo[] = (backup.archivos ?? []).map(({ dataUrl, ...rest }) => ({ ...rest, blob: dataUrlToBlob(dataUrl) }));
  const subidos: DocSubido[] = (backup.subidos ?? []).map(({ dataUrl, ...rest }) => ({ ...rest, blob: dataUrlToBlob(dataUrl) }));
  await db.transaction('rw', [db.subidos, db.settings, db.properties, db.photos, db.buyers, db.documents, db.attachments, db.contratos, db.actividades, db.valoraciones, db.archivos, db.solicitudes, db.citas, db.meta], async () => {
    const web = (await db.settings.get('agent'))?.web;
    await Promise.all([db.settings.clear(), db.properties.clear(), db.photos.clear(), db.buyers.clear(), db.documents.clear(), db.attachments.clear(), db.contratos.clear(), db.actividades.clear(), db.valoraciones.clear(), db.archivos.clear(), db.citas.clear(), db.subidos.clear()]);
    // Una copia anterior a la web no la conoce: se conserva la de este móvil para poder seguir cambiándola.
    const ajustes = backup.settings ?? (web ? { ...EMPTY_SETTINGS } : null);
    if (ajustes) await db.settings.put(web && !ajustes.web ? { ...ajustes, web } : ajustes);
    await db.properties.bulkPut(backup.properties);
    await db.buyers.bulkPut(backup.buyers);
    await db.documents.bulkPut(backup.documents);
    await db.photos.bulkPut(photos);
    await db.attachments.bulkPut(attachments);
    await db.contratos.bulkPut(backup.contratos ?? []);
    await db.actividades.bulkPut(backup.actividades ?? []);
    await db.valoraciones.bulkPut(backup.valoraciones ?? []);
    await db.archivos.bulkPut(archivos);
    await db.subidos.bulkPut(subidos);
    await db.citas.bulkPut([...(backup.eventos ?? []).map(citaDeEvento), ...(backup.citas ?? [])]);
    // Las copias anteriores a la 0.10 no traen las notas pendientes de firma: en ese caso se dejan las que haya en el móvil.
    if (backup.solicitudes) {
      await db.solicitudes.clear();
      await db.solicitudes.bulkPut(backup.solicitudes);
    }
    await db.meta.put({ id: 'copia', at: backup.exportedAt, conteos: conteosDe(backup) });
  });
}
