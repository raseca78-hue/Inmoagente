/** Lo que se publica en la web del agente. Lo usan la app y el servidor de webs (carpeta webs). */
export const COLORES_WEB = ['verde', 'azul', 'granate', 'grafito'] as const;
export type ColorWeb = (typeof COLORES_WEB)[number];

export const CERTIFICADOS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'En trámite', 'Exento'] as const;
export type Certificado = (typeof CERTIFICADOS)[number];

export const ESTADOS_WEB = ['disponible', 'reservado', 'cerrado'] as const;
export type EstadoWeb = (typeof ESTADOS_WEB)[number];

/** Datos de la inmobiliaria. El titular y el NIF solo salen en el aviso legal y la privacidad, porque la ley lo pide. */
export interface WebConfig {
  nombre: string;
  titular: string;
  nif: string;
  direccion: string;
  localidad: string;
  telefono: string;
  email: string;
  lema: string;
  intro: string;
  sobre: string;
  gastos: string;
  color: ColorWeb;
  /** Huella del logo, si lo hay. */
  logo?: string;
  /** Enlace al formulario «manda tu piso» de la app. */
  captar?: string;
}

/** Un inmueble tal como sale en la web: sin dirección, referencia catastral ni datos del propietario. */
export interface WebPiso {
  id: string;
  titulo: string;
  tipo: string;
  operacion: 'venta' | 'alquiler';
  localidad: string;
  descripcion: string;
  certificado: Certificado;
  estado: EstadoWeb;
  desde: string;
  precioCents?: number;
  m2?: number;
  habitaciones?: number;
  banos?: number;
  amueblado?: boolean;
  ref?: string;
  /** Huellas de las fotos, en orden. */
  fotos: string[];
}

export const MAX_FOTOS_WEB = 20;
export const MAX_PISOS_WEB = 200;
const RESERVADOS = new Set(['api', 'estatico', 'robots', 'favicon', 'admin', 'www', 'inmoagente', 'soporte', 'privacidad']);

/** «Bajo con jardín» → «bajo-con-jardin». */
export function aSlug(s: string, max = 40): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, max).replace(/^-+|-+$/g, '');
}
export function slugValido(s: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(s) && !RESERVADOS.has(s);
}
/** Página de un inmueble. Manda el final (su identificador): si cambia el título, los enlaces enviados siguen valiendo. */
export function rutaPiso(p: Pick<WebPiso, 'id' | 'titulo'>): string {
  return [aSlug(p.titulo, 50), p.id.slice(0, 8)].filter(Boolean).join('-');
}
