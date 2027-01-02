import type { Buzon } from './buzon';
import type { Certificado, ColorWeb, EstadoWeb } from './web-tipos';
import type { ContractKind, DatosContrato, Parte } from './contratos';

export interface AgentSettings {
  id: 'agent';
  nombreComercial: string;
  titular: string;
  nif: string;
  direccion: string;
  localidad: string;
  telefono: string;
  email: string;
  /** El agente confirma que un abogado ha revisado los textos de la nota de encargo y la hoja de visita. */
  textosRevisados: boolean;
  /** Lo mismo para los contratos (alquiler, arras, reserva). Aparte, porque son textos distintos. */
  contratosRevisados?: boolean;
  /** Logo del agente (PNG, data URL) para la cabecera de los PDF. */
  logoPng?: string;
  /** Firma del agente guardada una vez; se añade a los documentos nuevos. */
  firmaAgentePng?: string;
  /** Días que valen los enlaces de firma (15 si no se elige). */
  diasFirma?: number;
  /** Clave de este móvil en el servidor de InmoAgente (se crea sola): solo él puede borrar lo que sube. */
  claveMovil?: string;
  /** Hasta la 0.10: clave de PresuFirma. Solo se usa para borrar los PDF que se subieron allí. */
  clavePdf?: string;
  /** Web propia con los pisos publicados. */
  web?: WebAjustes;
}

/** Web del agente: su dirección, la clave para cambiarla (solo la tiene este móvil) y sus textos. */
export interface WebAjustes {
  slug: string;
  clave: string;
  lema: string;
  intro: string;
  sobre: string;
  gastos: string;
  color: ColorWeb;
}

/** Un piso publicado en la web. */
export interface PropertyWeb {
  /** Web en la que está (en una agencia puede ser la de otra persona). */
  slug: string;
  titulo: string;
  certificado: Certificado;
  estado: EstadoWeb;
  desde: string;
}

/** Qué ha pasado con un enlace de firma desde que se envió (ver lib/envios.ts). */
export interface Seguimiento {
  /** Hasta cuándo se puede firmar. Los enviados antes de la 1.1 no caducan. */
  caducaAt?: string;
  /** Última vez que se le volvió a mandar. */
  recordadoAt?: string;
  /** No está de acuerdo y por qué. Si cambia de opinión, puede firmar con el mismo enlace. */
  rechazo?: { at: string; motivo: string };
}

/** PDF cifrado en el servidor: dónde está y la clave para leerlo (solo viaja en el enlace). */
export interface Remoto {
  server: string;
  fileId: string;
  key: string;
}

/** Un PDF guardado en el móvil (por su huella, para no repetirlo). */
export interface Archivo {
  sha256: string;
  nombre: string;
  blob: Blob;
  createdAt: string;
}

/** PDF de un contrato redactado fuera de la app. */
export interface PdfContrato {
  sha256: string;
  nombre: string;
  paginas: number;
  bytes: number;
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
  /** Piso que mandó el propio propietario con el enlace de captación (para no darlo de alta dos veces). */
  captacionId?: string;
  /** Enlace del anuncio en un portal (Idealista, Fotocasa…). */
  anuncio?: string;
  /** Referencia de la agencia en el portal. */
  refAgencia?: string;
  /** Piso de un particular que se quiere captar: todavía no es de la cartera. */
  paraCaptar?: boolean;
  /** Publicado en la web del agente. */
  web?: PropertyWeb;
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

/** Cita tal como la guardaba la primera app de iPhone (2/12/2026). Se convierte en `Cita` al actualizar. */
export interface AgendaEvent {
  id: string;
  titulo: string;
  tipo: 'visita' | 'llamada' | 'firma' | 'otro';
  startsAt: string;
  notas: string;
  propertyId?: string;
  buyerId?: string;
  createdAt: string;
  updatedAt: string;
}

export type DocumentKind = 'encargo' | 'visita';

/** Datos del agente congelados en el momento de la firma. */
export type AgentSnapshot = Omit<AgentSettings, 'id' | 'textosRevisados' | 'contratosRevisados' | 'firmaAgentePng' | 'logoPng' | 'clavePdf' | 'claveMovil' | 'web'>;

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
  /** Firma a distancia: teléfono al que el agente envió el enlace por WhatsApp. */
  enviadoA?: string;
  /** Firma a distancia: cuándo se envió el enlace. */
  enviadoAt?: string;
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
export interface RemoteRequest extends Seguimiento {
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
  /** Dónde dejará su firma (cifrada) para que llegue sola. */
  buzon?: Buzon;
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

// ---------- Documentos ya firmados que se suben (v1.2) ----------
export type ClaseSubido = 'contrato' | 'encargo' | 'visita';
export interface PersonaSubida {
  rol: string;
  nombre: string;
  dni: string;
}

/** Documento firmado en papel, en otra app o en otro móvil. Se guarda el archivo tal cual. */
export interface DocSubido {
  id: string;
  clase: ClaseSubido;
  titulo: string;
  /** Día de la firma (AAAA-MM-DD). */
  firmadoEl: string;
  /** Solo nota de encargo: día en que vence (AAAA-MM-DD). */
  venceEl?: string;
  personas: PersonaSubida[];
  propertyId?: string;
  buyerId?: string;
  /** Archivo: nombre, contenido, huella y páginas. */
  nombre: string;
  blob: Blob;
  sha256: string;
  paginas?: number;
  createdAt: string;
  updatedAt: string;
}

// ---------- Contratos (v0.5) ----------

/** Quién firma, tal como queda en el contrato preparado para firmar. */
export interface ParteFinal {
  id: string;
  rol: string;
  nombre: string;
  dni: string;
}

/** Contenido congelado al preparar el contrato para firmar: es exactamente lo que firman todas las partes. */
export interface ContratoFinal {
  titulo: string;
  parrafos: string[];
  /** Contrato en PDF redactado fuera: lo que se firma es este archivo (por su huella). */
  pdf?: { sha256: string; nombre: string; paginas: number };
  partes: ParteFinal[];
  agente: AgentSnapshot;
  borrador: boolean;
  preparadoAt: string;
  /** SHA-256 de todo lo anterior (ver lib/contrato-hash.ts). */
  huella: string;
}

export interface FirmaParte {
  parteId: string;
  rol: string;
  nombre: string;
  dni: string;
  signedAt: string;
  firmaPng: string;
  dispositivo: string;
  consentimiento: true;
  /** Firmado a distancia, en el móvil de la parte, con su propio enlace. */
  remota: boolean;
  envioId?: string;
  enviadoAt?: string;
  enviadoA?: string;
  /** Huella del contrato firmado (la de `final`). */
  huellaContrato: string;
  /** SHA-256 de esta firma. */
  huella: string;
}

/** Enlace enviado a una parte para que firme a distancia. */
export interface EnvioParte extends Seguimiento {
  /** Dónde dejará su firma (cifrada) para que llegue sola. */
  buzon?: Buzon;
  id: string;
  parteId: string;
  at: string;
  telefono: string;
}

export type EstadoContrato = 'borrador' | 'firmando' | 'firmado';

export interface Contrato {
  id: string;
  kind: ContractKind;
  propertyId?: string;
  datos: DatosContrato;
  partes: Parte[];
  /** Texto que se puede retocar mientras es borrador. */
  titulo: string;
  parrafos: string[];
  /** El texto se ha cambiado a mano (regenerarlo perdería esos cambios). */
  textoEditado: boolean;
  estado: EstadoContrato;
  /** Contrato en PDF redactado fuera de la app (tipo «pdf»). */
  pdf?: PdfContrato;
  /** El PDF subido cifrado para que lo lean quienes firman a distancia. */
  remoto?: Remoto;
  final?: ContratoFinal;
  firmas: FirmaParte[];
  envios: EnvioParte[];
  notaPrivada: string;
  createdAt: string;
  updatedAt: string;
}

// ---------- Seguimiento de contactos (v0.6) ----------
export type TipoActividad = 'llamada' | 'whatsapp' | 'visita' | 'reunion' | 'oferta' | 'nota';
export const TIPOS_ACTIVIDAD: { tipo: TipoActividad; nombre: string }[] = [
  { tipo: 'llamada', nombre: 'Llamada' },
  { tipo: 'whatsapp', nombre: 'WhatsApp' },
  { tipo: 'visita', nombre: 'Visita' },
  { tipo: 'reunion', nombre: 'Reunión' },
  { tipo: 'oferta', nombre: 'Oferta' },
  { tipo: 'nota', nombre: 'Nota' },
];

/** Algo que ha pasado con un cliente o un piso, con un recordatorio opcional para la siguiente acción. */
export interface Actividad {
  id: string;
  tipo: TipoActividad;
  /** Cuándo pasó (ISO). */
  fecha: string;
  texto: string;
  buyerId?: string;
  propertyId?: string;
  /** Día en que hay que volver a contactar (AAAA-MM-DD, hora de Madrid). */
  recordarEl?: string;
  /** Qué hay que hacer ese día. */
  siguiente?: string;
  /** El recordatorio ya se ha hecho. 0/1 para poder indexarlo. */
  hecho: 0 | 1;
  createdAt: string;
}

// ---------- Valoración (v0.7) ----------
/** Un inmueble parecido con su precio, para comparar. */
export interface Testigo {
  id: string;
  /** Dónde se ha visto: enlace del anuncio o texto («Idealista, calle Real 3»). */
  origen: string;
  precioCents: number;
  m2: number;
  habitaciones?: number;
  /** Cómo es frente al piso que se valora: si es mejor, su precio se ajusta a la baja, y al revés. */
  comparado: 'peor' | 'similar' | 'mejor';
  /** Uno de los pisos de la propia cartera. */
  propertyId?: string;
}

export interface Valoracion {
  id: string;
  propertyId: string;
  operacion: 'venta' | 'alquiler';
  m2: number;
  testigos: Testigo[];
  /** Rebaja sobre los precios de anuncio (lo que suele bajar al negociar), en %. */
  descuentoPct: number;
  notas: string;
  createdAt: string;
  updatedAt: string;
}

// ---------- Agenda (v0.10) ----------
export type TipoCita = 'visita' | 'captacion' | 'firma' | 'llamada' | 'otra';
export const TIPOS_CITA: { tipo: TipoCita; nombre: string }[] = [
  { tipo: 'visita', nombre: 'Visita' },
  { tipo: 'captacion', nombre: 'Captación' },
  { tipo: 'firma', nombre: 'Firma' },
  { tipo: 'llamada', nombre: 'Llamada' },
  { tipo: 'otra', nombre: 'Otra' },
];

export interface Cita {
  id: string;
  tipo: TipoCita;
  /** Título escrito a mano; si está vacío se compone con el tipo, el piso y el cliente. */
  titulo: string;
  /** Inicio (ISO, UTC). */
  inicio: string;
  duracionMin: number;
  lugar: string;
  notas: string;
  propertyId?: string;
  buyerId?: string;
  hecha: 0 | 1;
  createdAt: string;
  updatedAt: string;
}

/** Cuántas filas había en cada tabla al hacer la copia de seguridad, para saber si hay algo nuevo sin copiar. */
export type ConteosCopia = Record<string, number>;

/** Datos de este móvil que no van en la copia de seguridad. */
export interface MetaCopia {
  /** «ia»: cuándo se aceptó usar las respuestas con IA (en «at»). */
  id: 'copia' | 'web' | 'ia';
  /** Solo «web»: clave de la web que se está creando. */
  clave?: string;
  /** Cuándo se hizo la última copia (ISO). */
  at?: string;
  conteos?: ConteosCopia;
  /** «Ahora no»: no volver a avisar hasta esta fecha (ISO). */
  posponerHasta?: string;
}
