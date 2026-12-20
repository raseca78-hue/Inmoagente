import { vigilarCambios } from './equipo';
import Dexie, { type EntityTable, type Table } from 'dexie';
import { citaDeEvento } from '../lib/agenda';
import type { ConexionEquipo, Sincro } from '../lib/equipo-tipos';
import type { Actividad, AgendaEvent, AgentSettings, Archivo, Attachment, Buyer, Cita, Contrato, DocSubido, MetaCopia, Photo, Property, RemoteRequest, SignedDocument, Valoracion } from '../lib/types';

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
  subidos!: EntityTable<DocSubido, 'id'>;
  equipo!: EntityTable<ConexionEquipo, 'id'>;
  sincro!: Table<Sincro, [string, string]>;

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
    // `eventos` es la agenda de la primera app de iPhone, que también usó el número 4: hay que declararla aquí
    // para que Dexie no la borre antes de pasarla a `citas` (v9).
    this.version(4).stores({
      eventos: 'id, startsAt, propertyId, buyerId',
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
    // v9: une la primera app de iPhone con la versión web: sus citas pasan a la agenda nueva.
    this.version(9).stores({}).upgrade(async (tx) => {
      const eventos = (await tx.table('eventos').toArray()) as AgendaEvent[];
      if (eventos.length) await tx.table('citas').bulkPut(eventos.map(citaDeEvento));
      await tx.table('eventos').clear();
    });
    // v10: documentos ya firmados que se suben (PDF). No cambia los datos existentes.
    this.version(10).stores({
      subidos: 'id, clase, propertyId, buyerId, firmadoEl, sha256',
    });
    // v11: modo equipo (agencia compartida): la conexión de este móvil y lo último sincronizado. No cambia los datos existentes.
    this.version(11).stores({
      equipo: 'id',
      sincro: '[t+k], t',
    });
  }
}

export const db = new InmoDB();
vigilarCambios(db);

export const SCHEMA_VERSION = 11;
