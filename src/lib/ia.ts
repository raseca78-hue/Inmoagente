/** Respuestas preparadas con IA: qué se manda (sin datos personales) y cómo se completa lo que vuelve. */
import { CloudError } from './cloud';
import { pedir, SERVIDOR } from './servidores';
import { HUECO_AGENTE, HUECO_NOMBRE, MAX_INDICACIONES, MAX_INMUEBLE, MAX_MENSAJE, sinContactos, type PeticionIA } from './ia-tipos';
import { precioPiso, formatCents } from './money';
import type { Actividad, Buyer, Property } from './types';
import { calle, tituloWeb } from './web';

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Nombre de pila para saludar. Vacío si lo apuntado no es un nombre («Sin nombre», un teléfono…). */
export function nombreDePila(nombre: string): string {
  const n = nombre.replace(/\(.*?\)/g, '').trim();
  if (!n || /^(?:sin nombre|_+|desconocid|interesad|llamada)/i.test(n) || /\d/.test(n)) return '';
  const p = n.split(/\s+/)[0];
  return p.length < 3 && n.includes(' ') ? n : p.charAt(0).toUpperCase() + p.slice(1);
}

/** Quita contactos y los nombres de las personas dadas (con mayúscula, para no borrar palabras corrientes). */
export function sinDatos(texto: string, personas: string[]): string {
  let t = sinContactos(texto);
  const partes = new Set(personas.flatMap((n) => n.replace(/[()]/g, ' ').split(/\s+/)).filter((p) => p.length >= 3 && !/^(?:sin|nombre|del|los|las|van|von)$/i.test(p)));
  for (const p of partes) {
    const may = p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
    for (const v of new Set([p, may, p.toUpperCase()])) {
      if (v === v.toLowerCase()) continue;
      t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapar(v)}(?![\\p{L}\\p{N}])`, 'gu'), '[nombre]');
    }
  }
  return t;
}

/** Lo último que se sabe del cliente: su consulta de un portal o, si no hay, la última anotación. */
export function ultimaConsulta(acts: Actividad[], propertyId?: string): Actividad | undefined {
  const orden = [...acts].filter((a) => a.texto.trim()).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const delPiso = propertyId ? orden.filter((a) => a.propertyId === propertyId) : [];
  const esConsulta = (a: Actividad) => /^(?:Consulta|Chat) de /.test(a.texto);
  return delPiso.find(esConsulta) ?? orden.find(esConsulta) ?? delPiso[0] ?? orden[0];
}
/** Sin la cabecera que pone la app. */
export const textoDeConsulta = (a?: Pick<Actividad, 'texto'>): string => (a?.texto ?? '').replace(/^(?:Consulta|Chat) de [^\n]*\n/, '').trim();

/** Quita la calle (con su número) de un texto, aunque no lleve las mismas mayúsculas o tildes. */
function sinCalle(texto: string, direccion: string): string {
  const c = calle(direccion);
  if (!c) return texto;
  const letras: Record<string, string> = { a: 'aáàä', e: 'eéèë', i: 'iíìï', o: 'oóòö', u: 'uúùü', n: 'nñ' };
  const re = c.split(' ').map((w) => [...w].map((l) => (letras[l] ? `[${letras[l]}]` : l)).join('')).join('[^\\p{L}\\p{N}]+');
  return texto.replace(new RegExp(`(?:\\b(?:calle|c/|avenida|avda\\.?|plaza|paseo|camino|urbanizaci[oó]n)\\s+(?:de(?:l| la)?\\s+)?)?(?<![\\p{L}\\p{N}])${re}(?![\\p{L}\\p{N}])(?:,?\\s*(?:n[ºo.]*\\s*)?\\d+)?`, 'giu'), '[calle]');
}

/** Lo que se cuenta del inmueble: lo mismo que en un anuncio. Nunca la dirección exacta ni el propietario. */
export function datosInmueble(p: Property): string {
  const alquiler = p.operacion === 'alquiler';
  const filas: [string, string | undefined][] = [
    ['Título', p.web?.titulo || tituloWeb(p)], ['Tipo', p.tipo], ['Operación', alquiler ? 'alquiler' : 'venta'], ['Localidad', p.localidad],
    ['Precio', precioPiso(p) || undefined], ['Fianza', alquiler && p.fianzaCents !== undefined ? formatCents(p.fianzaCents) : undefined],
    ['Superficie', p.m2 !== undefined ? `${String(p.m2).replace('.', ',')} m²` : undefined],
    ['Habitaciones', p.habitaciones?.toString()], ['Baños', p.banos?.toString()],
    ['Amueblado', alquiler && p.amueblado !== undefined ? (p.amueblado ? 'sí' : 'no') : undefined],
    ['Certificado energético', p.web?.certificado], ['Estado', p.web?.estado], ['Descripción', sinCalle(p.descripcion, p.direccion)],
  ];
  return sinDatos(filas.filter(([, v]) => v?.trim()).map(([k, v]) => `${k}: ${v!.trim()}`).join('\n'), [p.propietario.nombre]).slice(0, MAX_INMUEBLE);
}

export function peticionIA(o: { mensaje: string; indicaciones: string; piso?: Property; cliente: Buyer }): PeticionIA {
  const personas = [o.cliente.nombre, o.piso?.propietario.nombre ?? ''];
  return {
    mensaje: sinDatos(o.mensaje.trim(), personas).slice(0, MAX_MENSAJE),
    indicaciones: sinDatos(o.indicaciones.trim(), personas).slice(0, MAX_INDICACIONES),
    inmueble: o.piso ? datosInmueble(o.piso) : '',
  };
}

/** Pone los nombres de verdad en la respuesta. */
export function completar(texto: string, nombre: string, agente: string): string {
  const pila = nombreDePila(nombre);
  return texto
    .replaceAll(` ${HUECO_NOMBRE}`, pila ? ` ${pila}` : '').replaceAll(HUECO_NOMBRE, pila)
    .replaceAll(HUECO_AGENTE, agente || 'tu agente inmobiliario').trim();
}

/** Algo más de lo que espera el servidor a la IA. */
const ESPERA = 60_000;

export async function pedirRespuesta(claveMovil: string, p: PeticionIA, cancelar?: AbortSignal): Promise<string> {
  let r: Response;
  try {
    r = await pedir(`${SERVIDOR}/ia/respuesta`, { method: 'POST', headers: { Authorization: `Bearer ${claveMovil}`, 'Content-Type': 'application/json' }, body: JSON.stringify(p) }, ESPERA, cancelar);
  } catch (e) {
    if (e instanceof CloudError) throw e;
    throw new CloudError('Se ha cortado la conexión mientras escribía. Vuelve a intentarlo.');
  }
  const b = (await r.json().catch(() => ({}))) as { texto?: string; error?: string };
  if (!r.ok || !b.texto) throw new CloudError(b.error ?? 'No se ha podido preparar la respuesta. Inténtalo otra vez.');
  return b.texto;
}
