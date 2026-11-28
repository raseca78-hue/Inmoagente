import Dexie, { type EntityTable } from 'dexie';
import type { AgentSettings, Buyer, Photo, Property, SignedDocument } from '../lib/types';

export class InmoDB extends Dexie {
  settings!: EntityTable<AgentSettings, 'id'>;
  properties!: EntityTable<Property, 'id'>;
  photos!: EntityTable<Photo, 'id'>;
  buyers!: EntityTable<Buyer, 'id'>;
  documents!: EntityTable<SignedDocument, 'id'>;

  constructor(name = 'inmoagente') {
    super(name);
    this.version(1).stores({
      settings: 'id',
      properties: 'id, updatedAt',
      photos: 'id, propertyId, [propertyId+orden]',
      buyers: 'id, nombre, updatedAt',
      documents: 'id, kind, propertyId, buyerId, signedAt, visitAt',
    });
  }
}

export const db = new InmoDB();

export const SCHEMA_VERSION = 1;
