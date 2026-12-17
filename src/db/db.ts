import Dexie, { type EntityTable } from 'dexie';
import type { Actividad, AgentSettings, Archivo, Attachment, Buyer, Cita, Contrato, MetaCopia, Photo, Property, RemoteRequest, SignedDocument, Valoracion } from '../lib/types';

export class InmoDB extends Dexie {
  settings!: EntityTable<AgentSettings, 'id'>;
  properties!: EntityTable<Property, 'id'>;
  photos!: EntityTable<Photo, 'id'>;
  buyers!: EntityTable<Buyer, 'id'>;
  documents!: EntityTable<SignedDocument, 'id'>;
  attachments!: EntityTable<Attachment, 'id'>;
  solicitudes!: EntityTable<RemoteRequest, 'id'>;
  contratos!: EntityTable<Contrato, 'id'>;
  actividades!: EntityTable<Actividad, 'id'>;
  valoraciones!: EntityTable<Valoracion, 'id'>;
  archivos!: EntityTable<Archivo, 'sha256'>;
  citas!: EntityTable<Cita, 'id'>;
  meta!: EntityTable<MetaCopia, 'id'>;

  constructor(name = 'inmoagente') {
    super(name);
    this.version(1).stores({
      settings: 'id',
      properties: 'id, updatedAt',
      photos: 'id, propertyId, [propertyId+orden]',
      buyers: 'id, nombre, updatedAt',
      documents: 'id, kind, propertyId, buyerId, signedAt, visitAt',
    });
    // v2: documentación adjunta de cada piso (nota simple, certificado energético…). No cambia los datos existentes.
    this.version(2).stores({
      attachments: 'id, propertyId, [propertyId+tipo]',
    });
    // v3: notas de encargo enviadas por WhatsApp que esperan la firma del propietario.
    this.version(3).stores({
      solicitudes: 'id, propertyId, createdAt',
      documents: 'id, kind, propertyId, buyerId, signedAt, visitAt, solicitudId',
    });
    // v4: contratos (alquiler, arras, reserva) firmados por varias partes. No cambia los datos existentes.
    this.version(4).stores({
      contratos: 'id, kind, propertyId, estado, updatedAt',
    });
    // v5: seguimiento de contactos (llamadas, visitas, ofertas…) con recordatorios. No cambia los datos existentes.
    this.version(5).stores({
      actividades: 'id, buyerId, propertyId, fecha, [hecho+recordarEl]',
    });
    // v6: valoración por testigos de cada piso. No cambia los datos existentes.
    this.version(6).stores({
      valoraciones: 'id, &propertyId, updatedAt',
    });
    // v7: PDF de contratos redactados fuera de la app (guardados por su huella). No cambia los datos existentes.
    this.version(7).stores({
      archivos: 'sha256',
    });
    // v8: agenda de citas y fecha de la última copia de seguridad. No cambia los datos existentes.
    this.version(8).stores({
      citas: 'id, inicio, propertyId, buyerId, updatedAt',
      meta: 'id',
    });
  }
}

export const db = new InmoDB();

export const SCHEMA_VERSION = 8;
