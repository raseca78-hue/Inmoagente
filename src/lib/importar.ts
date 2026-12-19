import type { Operation, PropertyType } from './types';

/** Un piso leído de un anuncio de portal (Idealista, Fotocasa…) o de un paquete de varios pisos. */
export interface PisoImportado {
  titulo: string;
  tipo: PropertyType;
  operacion: Operation;
  direccion: string;
  localidad: string;
  precioCents?: number;
  m2?: number;
  habitaciones?: number;
  banos?: number;
  descripcion: string;
  /** Enlace del anuncio en el portal. */
  anuncio?: string;
  /** Referencia de la agencia en el portal («Ref 23»). */
  refAgencia?: string;
  /** Piso de un particular que se quiere captar (no es de la cartera todavía). */
  paraCaptar?: boolean;
  /** Fotos del anuncio (solo direcciones de las fotos de Idealista o Fotocasa). */
  fotos?: string[];
}

export const MAX_FOTOS_PISO = 40;
const HOST_FOTOS = /^https:\/\/(?:img\d*\.idealista\.com|static\d*\.fotocasa\.es|images\.fotocasa\.es)\/[^\s"'<>]+$/i;
export const esFotoDePortal = (u: unknown): u is string => typeof u === 'string' && u.length <= 400 && HOST_FOTOS.test(u);

export const PAQUETE = 'INMOAGENTE-PISOS:1:';
const MAX_PAQUETE = 200;

const PORTALES = /https?:\/\/(?:www\.|m\.)?(?:idealista\.com|idealista\.pt|fotocasa\.es|habitaclia\.com|pisos\.com|milanuncios\.com|yaencontre\.com)[^\s)>\]"']*/i;

const num = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));

/** Precio en céntimos a partir de «305.000 €», «600 €/mes», «1,3 millones»… */
function leerPrecio(t: string): { cents?: number; alquiler: boolean } {
  const mill = /(\d+(?:,\d+)?)\s*millon(?:es)?\s*(?:de\s*)?(?:€|euros?)?/i.exec(t);
  if (mill) return { cents: Math.round(num(mill[1]) * 1_000_000 * 100), alquiler: false };
  const re = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?\s*(?:€|eur\b|euros?)(\s*\/\s*mes|\s*al\s*mes|\s*mensual(?:es)?)?/gi;
  let best: { cents: number; alquiler: boolean } | undefined;
  for (const m of t.matchAll(re)) {
    const v = num(m[1]) + (m[2] ? Number(`0.${m[2]}`) : 0);
    // Se queda con el primer precio razonable (evita «€/m²» y cifras pequeñas de comunidad o IBI).
    const after = t.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 4);
    if (/^\s*\/\s*m/i.test(after) && !m[3]) continue;
    if (v < 100) continue;
    best = { cents: Math.round(v * 100), alquiler: !!m[3] };
    break;
  }
  return best ?? { alquiler: false };
}

function leerTipo(t: string): PropertyType {
  const l = t.toLowerCase();
  if (/\b[aá]tico/.test(l)) return 'Ático';
  if (/\bchalet|\bvilla\b|adosad|pareado/.test(l)) return 'Chalet';
  if (/casa r[uú]stica|cortijo|finca r[uú]stica|\bcasa\b/.test(l)) return 'Casa';
  if (/apartamento|estudio\b/.test(l)) return 'Apartamento';
  if (/\blocal\b|oficina|nave\b|traspaso/.test(l)) return 'Local';
  if (/terreno|parcela|solar\b/.test(l)) return 'Parcela';
  if (/\bpiso\b|d[uú]plex|planta baja/.test(l)) return 'Piso';
  return 'Otro';
}

/** Primera línea que parece el título del anuncio («Piso en venta en Atlanterra B»). */
function leerTitulo(lines: string[]): string {
  return lines.find((l) => /\b(?:en venta|en alquiler|se vende|se alquila)\b|^alquiler de \S+.* en /i.test(l) && l.length <= 140)
    ?? lines.find((l) => /^(?:piso|casa|chalet|[aá]tico|apartamento|d[uú]plex|estudio|local|oficina|terreno|parcela|finca|villa)\b/i.test(l) && l.length <= 140)
    ?? '';
}

/** «Piso en venta en Calle Labradores, 24, Facinas» → dirección y localidad. */
function leerLugar(titulo: string, lines: string[]): { direccion: string; localidad: string } {
  const m = /\ben (?:venta|alquiler) en (.+)$/i.exec(titulo) ?? /\bse (?:vende|alquila)[^,]* en (.+)$/i.exec(titulo) ?? /^alquiler de .+? en (.+)$/i.exec(titulo);
  const lugar = (m?.[1] ?? '').trim();
  // En Idealista, debajo del título va «Barrio, Municipio  Ver mapa».
  const i = titulo ? lines.indexOf(titulo) : -1;
  const sig = i >= 0 ? (lines[i + 1] ?? '').replace(/\s*ver mapa\s*$/i, '').trim() : '';
  if (sig && sig.length <= 90 && !/\d{2,}\s*(?:€|m²)/.test(sig)) {
    const zonas = sig.split(',').map((x) => x.trim()).filter(Boolean);
    const localidad = zonas[zonas.length - 1] ?? '';
    const partes = lugar.split(',').map((x) => x.trim()).filter(Boolean);
    if (partes.length >= 2 && partes[partes.length - 1].toLowerCase() === localidad.toLowerCase()) partes.pop();
    return { direccion: partes.join(', ') || sig, localidad };
  }
  // Línea de ubicación típica de los portales: «Barrio, Municipio» o «Municipio, Cádiz».
  const ubic = lines.find((l) => /,\s*(?:c[aá]diz|m[aá]laga|sevilla|huelva|almer[ií]a|granada|c[oó]rdoba|ja[eé]n)\b/i.test(l) && l.length <= 90) ?? '';
  const partes = lugar.split(',').map((s) => s.trim()).filter(Boolean);
  if (partes.length >= 2) return { direccion: partes.slice(0, -1).join(', '), localidad: partes[partes.length - 1] };
  const loc = ubic.split(',').map((s) => s.trim()).filter((s) => !/^(?:c[aá]diz|m[aá]laga|sevilla|huelva|almer[ií]a|granada|c[oó]rdoba|ja[eé]n)$/i.test(s));
  return { direccion: lugar || loc.slice(0, -1).join(', '), localidad: loc[loc.length - 1] ?? '' };
}

const DESC_INICIO = /^(?:comentario del anunciante|descripci[oó]n|acerca de este inmueble|sobre este inmueble|detalles del anuncio)\s*:?$/i;
const DESC_FIN = /^(?:leer comentario completo|caracter[ií]sticas(?: b[aá]sicas)?|equipamiento|certificado energ[eé]tico|ubicaci[oó]n|precio|ver (?:m[aá]s|menos)|traducir|contactar|anunciante|estad[ií]sticas|referencia del anuncio)\b/i;

function leerDescripcion(lines: string[]): string {
  const i = lines.findIndex((l) => DESC_INICIO.test(l));
  if (i >= 0) {
    const out: string[] = [];
    for (const l of lines.slice(i + 1)) {
      if (DESC_FIN.test(l)) break;
      if (/^disponible en:/i.test(l)) continue;
      out.push(l);
    }
    if (out.length) return out.join('\n').slice(0, 4000);
  }
  // Sin encabezado: el párrafo más largo.
  const largo = [...lines].sort((a, b) => b.length - a.length)[0] ?? '';
  return largo.length >= 120 ? largo.slice(0, 4000) : '';
}

/**
 * Lee el texto de un anuncio copiado de un portal y saca lo que pueda.
 * Lo que no encuentra queda vacío para rellenarlo a mano.
 */
export function parseAnuncio(text: string): PisoImportado {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const titulo = leerTitulo(lines);
  const cabecera = lines.slice(0, 25).join('\n');
  const precio = leerPrecio(cabecera);
  const lower = text.toLowerCase();
  const alquiler = precio.alquiler || /\ben alquiler\b|\bse alquila\b|^alquiler de /.test(titulo.toLowerCase()) || (/\balquiler\b/.test(lower) && !/\bventa\b/.test(lower));
  const m2 = /(\d{1,5}(?:[.,]\d+)?)\s*m(?:²|2|\s*cuadrados)\s*(?:construidos|[uú]tiles)?/i.exec(text);
  const hab = /(\d{1,2})\s*(?:hab(?:itaci[oó]n(?:es)?|s?\.?)\b|dormitorios?|dorm\.?)/i.exec(text);
  const banos = /(\d{1,2})\s*ba[ñn]os?\b/i.exec(text);
  const ref = /(?:\breferencia(?: del anuncio| de la agencia)?|\bref\b\.?)\s*:?\s*([A-Z0-9/-]*\d[\w/-]{0,18})/i.exec(text);
  const lugar = leerLugar(titulo, lines);
  return {
    titulo: titulo.replace(/\s*-\s*(?:idealista|fotocasa).*$/i, '').slice(0, 120),
    tipo: leerTipo(titulo || cabecera),
    operacion: alquiler ? 'alquiler' : 'venta',
    direccion: lugar.direccion,
    localidad: lugar.localidad,
    ...(precio.cents !== undefined ? { precioCents: precio.cents } : {}),
    ...(m2 ? { m2: num(m2[1].replace('.', ',')) } : {}),
    ...(hab ? { habitaciones: Number(hab[1]) } : {}),
    ...(banos ? { banos: Number(banos[1]) } : {}),
    descripcion: leerDescripcion(lines),
    ...(text.match(PORTALES) ? { anuncio: text.match(PORTALES)![0].replace(/[.,;]+$/, '') } : {}),
    ...(ref ? { refAgencia: ref[1] } : {}),
  };
}

const TIPOS: PropertyType[] = ['Piso', 'Apartamento', 'Casa', 'Chalet', 'Ático', 'Local', 'Parcela', 'Otro'];
const opt = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined);
const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Comprueba y limpia un piso que viene de fuera (paquete). Devuelve null si no vale. */
export function validarPiso(raw: unknown): PisoImportado | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const titulo = txt(r.titulo, 120);
  const direccion = txt(r.direccion, 200);
  if (!titulo && !direccion) return null;
  const precio = opt(r.precioCents, 100_000_000_00);
  const m2 = opt(r.m2, 1_000_000);
  const hab = opt(r.habitaciones, 99);
  const banos = opt(r.banos, 99);
  const anuncio = txt(r.anuncio, 500);
  const ref = txt(r.refAgencia, 40);
  const fotos = Array.isArray(r.fotos) ? [...new Set(r.fotos.filter(esFotoDePortal))].slice(0, MAX_FOTOS_PISO) : [];
  return {
    titulo: titulo || direccion,
    tipo: TIPOS.includes(r.tipo as PropertyType) ? (r.tipo as PropertyType) : 'Otro',
    operacion: r.operacion === 'alquiler' ? 'alquiler' : 'venta',
    direccion,
    localidad: txt(r.localidad, 100),
    ...(precio !== undefined ? { precioCents: Math.round(precio) } : {}),
    ...(m2 !== undefined ? { m2 } : {}),
    ...(hab !== undefined ? { habitaciones: Math.round(hab) } : {}),
    ...(banos !== undefined ? { banos: Math.round(banos) } : {}),
    descripcion: txt(r.descripcion, 4000),
    ...(/^https:\/\//.test(anuncio) ? { anuncio } : {}),
    ...(ref ? { refAgencia: ref } : {}),
    ...(r.paraCaptar === true ? { paraCaptar: true } : {}),
    ...(fotos.length ? { fotos } : {}),
  };
}

function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Texto para copiar y pegar que lleva varios pisos de una vez. */
export function crearPaquete(pisos: PisoImportado[]): string {
  return PAQUETE + b64urlEncode(JSON.stringify(pisos));
}

export class ImportarError extends Error {}

/** Lee lo pegado: un paquete de InmoAgente con varios pisos, o el texto de un anuncio. */
export function leerImportacion(text: string): PisoImportado[] {
  const t = text.trim();
  if (!t) throw new ImportarError('Pega primero el texto del anuncio.');
  const i = t.indexOf(PAQUETE);
  if (i >= 0) {
    const cuerpo = t.slice(i + PAQUETE.length).split(/\s/)[0];
    let lista: unknown;
    try {
      lista = JSON.parse(b64urlDecode(cuerpo));
    } catch {
      throw new ImportarError('El paquete de pisos está incompleto. Cópialo entero otra vez.');
    }
    if (!Array.isArray(lista) || lista.length === 0) throw new ImportarError('El paquete no trae ningún piso.');
    if (lista.length > MAX_PAQUETE) throw new ImportarError(`Un paquete puede traer como mucho ${MAX_PAQUETE} pisos.`);
    const pisos = lista.map(validarPiso).filter((p): p is PisoImportado => p !== null);
    if (!pisos.length) throw new ImportarError('El paquete no trae ningún piso válido.');
    return pisos;
  }
  const p = parseAnuncio(t);
  if (!p.titulo && p.precioCents === undefined && p.m2 === undefined && !p.anuncio) {
    throw new ImportarError('No he reconocido un anuncio en ese texto. Copia el anuncio entero (título, precio y características) o rellena el piso a mano.');
  }
  return [{ ...p, titulo: p.titulo || [p.tipo, p.localidad].filter(Boolean).join(' en ') || 'Piso importado' }];
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Clave para avisar de duplicados: el enlace del anuncio si lo hay; si no, dirección y localidad. */
export function claveDuplicado(p: { anuncio?: string; direccion: string; localidad: string }): string[] {
  const claves: string[] = [];
  const id = p.anuncio?.match(/(?:inmueble|vivienda|\/)(\d{6,})/)?.[1];
  if (id) claves.push(`anuncio:${id}`);
  const dir = norm(`${p.direccion} ${p.localidad}`);
  if (dir.length >= 6) claves.push(`dir:${dir}`);
  return claves;
}
