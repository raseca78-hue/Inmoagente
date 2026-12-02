export interface AgentSettings {
  id: 'agent';
  nombreComercial: string;
  titular: string;
  nif: string;
  direccion: string;
  localidad: string;
  telefono: string;
  email: string;
  /** El agente confirma que un abogado ha revisado los textos de los documentos. */
  textosRevisados: boolean;
  /** Firma del agente guardada una vez; se añade a los documentos nuevos. */
  firmaAgentePng?: string;
}

export interface Owner {
  nombre: string;
  dni: string;
  telefono: string;
  email: string;
}

export type PropertyType = 'Piso' | 'Apartamento' | 'Casa' | 'Chalet' | 'Ático' | 'Local' | 'Parcela' | 'Otro';
export const PROPERTY_TYPES: PropertyType[] = ['Piso', 'Apartamento', 'Casa', 'Chalet', 'Ático', 'Local', 'Parcela', 'Otro'];

export type Operation = 'venta' | 'alquiler';

export interface Property {
  id: string;
  /** Venta o alquiler. Los pisos guardados antes de existir este campo son de venta. */
  operacion?: Operation;
  /** Referencia catastral (20 caracteres; la parcela son los 14 primeros). */
  refCatastral?: string;
  /** Solo alquiler. */
  fianzaCents?: number;
  amueblado?: boolean;
  disponibleDesde?: string;
  titulo: string;
  tipo: PropertyType;
  direccion: string;
  localidad: string;
  precioCents?: number;
  m2?: number;
  habitaciones?: number;
  banos?: number;
  descripcion: string;
  propietario: Owner;
  createdAt: string;
  updatedAt: string;
}

export interface Photo {
  id: string;
  propertyId: string;
  blob: Blob;
  orden: number;
  createdAt: string;
}

export interface Buyer {
  id: string;
  /** Qué busca: comprar («venta») o alquilar. Los compradores anteriores a este campo buscan comprar. */
  operacion?: Operation;
  /** Enlace o referencia del anuncio por el que preguntó (p. ej. Idealista). */
  anuncio?: string;
  nombre: string;
  dni: string;
  telefono: string;
  email: string;
  zonas: string;
  habMin?: number;
  presupuestoMaxCents?: number;
  notas: string;
  createdAt: string;
  updatedAt: string;
}

export type EventKind = 'visita' | 'llamada' | 'firma' | 'otro';
export const EVENT_KINDS: EventKind[] = ['visita', 'llamada', 'firma', 'otro'];

/** Cita de la agenda. Las visitas firmadas y los vencimientos de encargo salen de los documentos y no se guardan aquí. */
export interface AgendaEvent {
  id: string;
  titulo: string;
  tipo: EventKind;
  startsAt: string;
  notas: string;
  propertyId?: string;
  buyerId?: string;
  createdAt: string;
  updatedAt: string;
}

export type DocumentKind = 'encargo' | 'visita';

/** Datos del agente congelados en el momento de la firma. */
export type AgentSnapshot = Omit<AgentSettings, 'id' | 'textosRevisados' | 'firmaAgentePng'>;

export interface SignedDocument {
  id: string;
  kind: DocumentKind;
  propertyId: string;
  buyerId?: string;
  titulo: string;
  parrafos: string[];
  firmante: { nombre: string; dni: string };
  agente: AgentSnapshot;
  borrador: boolean;
  firmaPng: string;
  consentimiento: true;
  signedAt: string;
  visitAt?: string;
  /** Fin del encargo (solo nota de encargo). */
  venceAt?: string;
  /** Firma del agente en el momento de firmar, si la tenía guardada. */
  firmaAgentePng?: string;
  /** SHA-256 del contenido firmado (ver lib/audit.ts). */
  huella?: string;
  /** Navegador y sistema del dispositivo en el que se firmó. */
  dispositivo?: string;
  /** Firmado a distancia, en el móvil del firmante, con un enlace enviado por el agente. */
  remota?: boolean;
  /** Solicitud de firma a distancia de la que viene (para no guardarla dos veces). */
  solicitudId?: string;
  notaPrivada: string;
}

/** Datos del inmueble que necesita el texto de la nota de encargo. */
export interface EncargoProperty {
  titulo: string;
  direccion: string;
  localidad: string;
  propietario: { nombre: string; dni: string };
}

/**
 * Nota de encargo enviada por WhatsApp para que el propietario la firme en su móvil.
 * Se guarda en el móvil del agente hasta que llega la firma: así se comprueba que el texto firmado es el enviado.
 */
export interface RemoteRequest {
  id: string;
  kind: 'encargo';
  propertyId: string;
  agente: AgentSnapshot;
  inmueble: EncargoProperty;
  condiciones: {
    precioSalidaCents: number;
    honorarios: Exclude<Fees, { tipo: 'ninguno' }>;
    exclusiva: boolean;
    meses: number;
    operacion?: Operation;
  };
  borrador: boolean;
  /** Teléfono del propietario al que se envió. */
  telefono: string;
  createdAt: string;
}

export type Fees =
  | { tipo: 'porcentaje'; porcentaje: number }
  | { tipo: 'fijo'; importeCents: number }
  | { tipo: 'ninguno' };

export const ATTACHMENT_TYPES = [
  'Nota simple',
  'Certificado energético',
  'Recibo de IBI',
  'Escritura',
  'Recibo de comunidad',
  'Certificado de deuda con la comunidad',
  'Cédula de habitabilidad / primera ocupación',
  'Plano',
  'DNI del propietario',
  'Otro',
] as const;
export type AttachmentType = (typeof ATTACHMENT_TYPES)[number];

/** Documentos que conviene tener antes de anunciar o vender un piso. */
export const REQUIRED_ATTACHMENTS: AttachmentType[] = ['Nota simple', 'Certificado energético', 'Recibo de IBI', 'Escritura'];

export interface Attachment {
  id: string;
  propertyId: string;
  tipo: AttachmentType;
  nombre: string;
  blob: Blob;
  nota: string;
  createdAt: string;
}
