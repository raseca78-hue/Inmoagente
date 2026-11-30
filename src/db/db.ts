import Dexie, { type EntityTable } from 'dexie';
import type { AgentSettings, Attachment, Buyer, Photo, Property, RemoteRequest, SignedDocument } from '../lib/types';

export class InmoDB extends Dexie {
  settings!: EntityTable<AgentSettings, 'id'>;
  properties!: EntityTable<Property, 'id'>;
  photos!: EntityTable<Photo, 'id'>;
  buyers!: EntityTable<Buyer, 'id'>;
  documents!: EntityTable<SignedDocument, 'id'>;
  attachments!: EntityTable<Attachment, 'id'>;
  solicitudes!: EntityTable<RemoteRequest, 'id'>;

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
  }
}

export const db = new InmoDB();

export const SCHEMA_VERSION = 3;
