/** Lo que la app manda al servidor para preparar una respuesta. Sin datos personales: se quitan en el móvil (src/lib/ia.ts). */
export interface PeticionIA {
  /** Qué ha dicho el cliente (y, si hace falta, cómo va la conversación). */
  mensaje: string;
  /** Qué quiere decirle el agente. */
  indicaciones: string;
  inmueble: string;
}
export const MAX_MENSAJE = 2000;
export const MAX_INDICACIONES = 500;
export const MAX_INMUEBLE = 4000;
/** La app los cambia por los nombres de verdad: la IA nunca los ve. */
export const HUECO_NOMBRE = '{nombre}';
export const HUECO_AGENTE = '{agente}';

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Nueve cifras o más seguidas, con espacios, puntos o guiones por medio. Los precios no llegan: llevan puntos de tres en tres y «€». */
const TELEFONO = /(?<![\d.,])(?:\+|00)?\d(?:[\s.()-]{0,2}\d){8,14}(?![\d.,]*\s*€)(?!\d)/g;
const DNI = /\b(?:[XYZ]\d{7}|\d{8})-?[A-Z]\b/gi;

/** Quita emails, teléfonos y DNI. Lo usan la app y, por si acaso, también el servidor. */
export const sinContactos = (s: string): string => s.replace(EMAIL, '[email]').replace(DNI, '[dni]').replace(TELEFONO, '[teléfono]');
