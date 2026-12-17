/**
 * Reconoce un documento por su texto: qué es, quién lo firma, cuándo y de qué inmueble.
 * Todo son propuestas: quien lo sube las ve y las corrige antes de guardar. Lógica pura, sin navegador.
 */
import { isValidNif, normalizeNif } from './nif';
import type { AttachmentType, ClaseSubido, PersonaSubida } from './types';

export interface Reconocido {
  /** Documento firmado (contrato, encargo, visita) o documentación del piso. */
  tipo?: ClaseSubido | AttachmentType;
  titulo: string;
  personas: PersonaSubida[];
  /** AAAA-MM-DD */
  fecha?: string;
  /** Nota de encargo: meses que dura. */
  meses?: number;
  inmueble: { titulo: string; direccion: string; localidad: string; refCatastral: string };
  alquiler: boolean;
  /** El PDF lo hizo InmoAgente y tiene firmas. */
  deInmoAgente: boolean;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Para comparar: sin tildes, sin signos y en minúsculas. */
export const normalizar = (t: string) => sinTildes(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const ymd = (y: number, m: number, d: number): string | undefined => {
  const f = new Date(Date.UTC(y, m - 1, d));
  return y >= 1990 && y <= 2100 && f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? f.toISOString().slice(0, 10) : undefined;
};

/** «17 de diciembre de 2026», «a 17 de diciembre del 2026», «17/12/2026» → 2026-12-17 */
export function leerFecha(t: string): string | undefined {
  const a = /\b(\d{1,2})\s+de\s+([a-záéíóú]+)\s+del?\s+(\d{4})\b/i.exec(t);
  if (a) {
    const m = MESES.indexOf(sinTildes(a[2]).toLowerCase().replace('setiembre', 'septiembre'));
    if (m >= 0) return ymd(Number(a[3]), m + 1, Number(a[1]));
  }
  const b = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/.exec(t);
  return b ? ymd(Number(b[3]), Number(b[2]), Number(b[1])) : undefined;
}

const TIPOS: { tipo: ClaseSubido | AttachmentType; re: RegExp }[] = [
  { tipo: 'encargo', re: /(nota|hoja|contrato) de encargo|encargo de (venta|alquiler)|mandato de (venta|alquiler)|contrato de mediacion|en exclusiva de venta/ },
  { tipo: 'visita', re: /(hoja|parte|documento) de visita/ },
  { tipo: 'Nota simple', re: /nota simple|informacion registral/ },
  { tipo: 'Certificado energético', re: /certificado de eficiencia energetica|calificacion energetica|certificado energetico/ },
  { tipo: 'Certificado de deuda con la comunidad', re: /certificado de (deuda|estar al corriente)|al corriente de pago (con|de) la comunidad/ },
  { tipo: 'Recibo de comunidad', re: /recibo.{0,40}comunidad|cuota de comunidad/ },
  { tipo: 'Cédula de habitabilidad / primera ocupación', re: /cedula de habitabilidad|(licencia|declaracion responsable) de (primera )?(ocupacion|utilizacion)/ },
  { tipo: 'contrato', re: /contrato|arras|arrendamiento|oferta de compra|documento de reserva|compromiso de compra/ },
  { tipo: 'Recibo de IBI', re: /impuesto sobre bienes inmuebles|\bibi\b/ },
  { tipo: 'Escritura', re: /escritura (publica )?de|protocolo.{0,60}notari/ },
];

/** El título está al principio: gana el tipo que antes aparece; si no hay ninguno cerca, el primero de la lista que salga. */
function leerTipo(plano: string): Reconocido['tipo'] {
  let mejor: Reconocido['tipo'];
  let pos = 700;
  for (const { tipo, re } of TIPOS) {
    const i = plano.slice(0, 900).search(re);
    if (i >= 0 && i < pos) {
      pos = i;
      mejor = tipo;
    }
  }
  return mejor ?? TIPOS.find(({ re }) => re.test(plano))?.tipo;
}

const NOMBRE = String.raw`[A-ZÁÉÍÓÚÜÑÇ][A-Za-zÁÉÍÓÚÜÑÇáéíóúüñç'’-]+(?:\s+(?:(?:de|del|la|las|los|y|i|e|da|do|san|santa)\s+){0,3}[A-ZÁÉÍÓÚÜÑÇ][A-Za-zÁÉÍÓÚÜÑÇáéíóúüñç'’-]+){1,5}`;
const DOCUMENTO = /\b(?:[XYZ][\s.-]?\d{7}[\s.-]?[A-Z]|\d{2}\.?\d{3}\.?\d{3}[\s.-]?[A-Z]|[ABCDEFGHJNPQRSUVW][\s.-]?\d{7}[\s.-]?[0-9A-J])\b/g;

/** Nombre que acompaña a un DNI: tras «D./Dña.» o, si no, el último nombre propio antes de «con DNI» o «mayor de edad». */
function nombreAntes(t: string): string {
  const trato = [...t.matchAll(new RegExp(String.raw`(?:D\.?\s?[ªa]\.?|D[ªº]\.?|D\.|Dña\.?|DÑA\.?|Don|DON|Doña|DOÑA|Sra?\.)\s*(${NOMBRE})`, 'g'))].pop();
  if (trato) return trato[1];
  return new RegExp(String.raw`(${NOMBRE})\s*,?\s*(?:\(?\s*(?:mayor|con|provist|titular|DNI|D\.N\.I|NIE|NIF|CIF|de nacionalidad|\.?$))`).exec(t)?.[1] ?? '';
}

const bonito = (n: string) => {
  const t = n.replace(/\s+/g, ' ').trim();
  return t === t.toUpperCase() && /[A-Z]{3}/.test(t) ? t.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/ (De|Del|La|Las|Los|Y) /g, (x) => x.toLowerCase()) : t;
};
const rolBonito = (r: string) => {
  const t = r.trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Personas que aparecen con su DNI, sin repetir y sin contar al agente. */
function personasPorDni(t: string, nifAgente: string): { nombre: string; dni: string }[] {
  const out: { nombre: string; dni: string }[] = [];
  let desde = 0;
  for (const m of t.matchAll(DOCUMENTO)) {
    const dni = normalizeNif(m[0]);
    if (!isValidNif(dni)) continue;
    const antes = t.slice(Math.max(desde, m.index - 170), m.index);
    desde = m.index + m[0].length;
    if (dni === nifAgente || out.some((p) => p.dni === dni)) continue;
    out.push({ nombre: bonito(nombreAntes(antes)), dni });
  }
  return out;
}

/** Cuadro de firmas de un contrato de InmoAgente: papel, nombre, documento y fecha, en líneas seguidas. */
function firmasInmoAgente(lineas: string[]): { personas: PersonaSubida[]; fechas: string[] } {
  const personas: PersonaSubida[] = [];
  const fechas: string[] = [];
  lineas.forEach((l, i) => {
    const f = /^Firmado el (\d{1,2} de \S+ de \d{4})$/.exec(l);
    if (!f) return;
    const doc = /^DNI\/NIE\/CIF (.+)$/.exec(lineas[i - 1] ?? '');
    const nombre = lineas[i - (doc ? 2 : 1)] ?? '';
    const rol = lineas[i - (doc ? 3 : 2)] ?? '';
    const fecha = leerFecha(f[1]);
    if (!nombre || !fecha) return;
    personas.push({ rol: rolBonito(rol), nombre, dni: doc ? normalizeNif(doc[1]) : '' });
    fechas.push(fecha);
  });
  return { personas, fechas };
}

function leerInmueble(t: string): Reconocido['inmueble'] {
  const out = { titulo: /inmueble «([^»]{2,120})»/.exec(t)?.[1].trim() ?? '', direccion: '', localidad: '', refCatastral: '' };
  const ref = /referencia\s+catastral\W{0,12}(?:n[úu]mero|n[ºo°.]+)?\W{0,4}([0-9A-Z](?:\s?[0-9A-Z]){19})\b/i.exec(t);
  if (ref) out.refCatastral = ref[1].replace(/\s/g, '').toUpperCase();
  const d = /(?:situad[oa]|sit[oa]|ubicad[oa]|que se encuentra)\s+en\s+(?:la\s+|el\s+)?(.{5,140}?)(?=,?\s+(?:con\s+(?:una\s+)?(?:referencia|renta|superficie|ref)|por\s+un\s+precio|para\s+su|acompañad|inscrit|de\s+\d+[\d,.]*\s*m|que\s+consta|cuya|cuyo|propiedad|y\s+(?:lo|la)\s)|\.\s|\.$|;|$)/i.exec(t);
  if (!d) return out;
  const partes = d[1].replace(/\s*\([^)]*\)\s*$/, '').split(',').map((s) => s.trim()).filter(Boolean);
  const ultima = partes.length > 1 ? partes[partes.length - 1].replace(/^(?:CP\s*)?\d{5}\s*/i, '').replace(/^de\s+/i, '') : '';
  if (ultima && !/\d/.test(ultima) && ultima.length > 2) {
    out.localidad = bonito(ultima);
    partes.pop();
  }
  out.direccion = partes.join(', ');
  return out;
}

const ROLES: Record<ClaseSubido, (alquiler: boolean) => string[]> = {
  contrato: (a) => (a ? ['Arrendador', 'Arrendatario'] : ['Vendedor', 'Comprador']),
  encargo: () => ['Propietario'],
  visita: () => ['Visitante'],
};

export const esClase = (t: unknown): t is ClaseSubido => t === 'contrato' || t === 'encargo' || t === 'visita';

/** Primera línea que parece un título («CONTRATO DE ARRAS PENITENCIALES»). */
function leerTitulo(lineas: string[], tipo: Reconocido['tipo'], alquiler: boolean): string {
  const re = /contrato|arras|encargo|visita|reserva|oferta|mandato/i;
  const l = lineas.slice(0, 25).find((x) => re.test(x) && x.length >= 8 && x.length <= 90 && !/[.;:]$/.test(x) && !/\bD\.|Página/.test(x));
  if (l) {
    const t = l.replace(/\s+/g, ' ').trim();
    return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
  }
  if (tipo === 'encargo') return `Nota de encargo de ${alquiler ? 'alquiler' : 'venta'}`;
  if (tipo === 'visita') return 'Hoja de visita';
  return tipo === 'contrato' ? (alquiler ? 'Contrato de arrendamiento' : 'Contrato') : '';
}

/**
 * @param lineas texto del PDF, línea a línea
 * @param nifAgente para no tomar al agente por una de las partes
 */
export function reconocer(lineas: string[], nifAgente = ''): Reconocido {
  const ls = lineas.map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l && !/Página \d+ de \d+/.test(l));
  const texto = ls.join(' ');
  const plano = sinTildes(texto).toLowerCase();
  const agente = normalizeNif(nifAgente);
  const tipo = leerTipo(plano);
  const registro = /Registro de firma/.test(texto);
  const firmas = firmasInmoAgente(ls);
  const deInmoAgente = registro && (firmas.personas.length > 0 || /Identificador del documento|Huella SHA-256/.test(texto));
  const cabecera = plano.slice(0, 2500);
  const alquiler = /alquiler|arrenda/.test(cabecera) && !/compraventa|arras/.test(cabecera);

  let personas: PersonaSubida[] = [];
  let fecha: string | undefined;
  if (firmas.personas.length) {
    personas = firmas.personas;
    fecha = [...firmas.fechas].sort().pop();
  } else if (esClase(tipo)) {
    const roles = ROLES[tipo](alquiler);
    personas = personasPorDni(texto, agente).slice(0, tipo === 'contrato' ? 8 : 1).map((p, i) => ({ ...p, rol: roles[Math.min(i, roles.length - 1)] }));
    const suelto = /(?:De una parte, |^.{0,400}?)([^,«»]{4,80}), (?:con documento de identidad [^,]+, )?en adelante EL (?:PROPIETARIO|VISITANTE)/.exec(texto);
    if (!personas.length && suelto && tipo !== 'contrato') personas = [{ rol: roles[0], nombre: suelto[1].trim(), dni: '' }];
  }
  fecha ??= leerFecha(/Firmado el (\d{1,2} de \S+ de \d{4})/.exec(texto)?.[1] ?? '')
    ?? leerFecha(/\b[Ee]n [^.;]{2,60}?,? a (\d{1,2} de [a-záéíóú]+ del? \d{4})/i.exec(texto)?.[1] ?? '')
    ?? (esClase(tipo) ? leerFecha(/fecha\W{1,4}(.{8,40})/i.exec(texto)?.[1] ?? '') : undefined);

  const dur = /duraci[óo]n de (\d{1,2}) mes/i.exec(texto) ?? /(?:plazo|vigencia) de (\d{1,2}) mes/i.exec(texto);
  return {
    ...(tipo ? { tipo } : {}), titulo: leerTitulo(ls, tipo, alquiler), personas, ...(fecha ? { fecha } : {}),
    ...(tipo === 'encargo' && dur ? { meses: Number(dur[1]) } : {}), inmueble: leerInmueble(texto), alquiler, deInmoAgente,
  };
}

// ---------- con qué piso y qué cliente encaja ----------

interface PisoMin { id: string; titulo: string; direccion: string; localidad: string; refCatastral?: string; propietario: { nombre: string; dni: string } }
interface ClienteMin { id: string; nombre: string; dni: string }

const mismaPersona = (a: { nombre: string; dni: string }, b: { nombre: string; dni: string }) => {
  const [x, y] = [normalizeNif(a.dni), normalizeNif(b.dni)];
  if (x && y) return x === y;
  return !!normalizar(a.nombre) && normalizar(a.nombre) === normalizar(b.nombre);
};

/** Primera persona de «su lado»: el dueño (arrendador, vendedor, propietario) o el cliente (arrendatario, comprador, visitante). */
export const ladoDe = (rol: string): 0 | 1 | null => {
  const r = normalizar(rol);
  if (/^(arrendador|vendedor|propietari|cedente|parte 1)/.test(r)) return 0;
  if (/^(arrendatari|inquilin|comprador|visitante|cesionari|parte 2)/.test(r)) return 1;
  return null;
};

export function buscarPiso(r: Pick<Reconocido, 'inmueble' | 'personas'>, pisos: PisoMin[]): string | undefined {
  const { titulo, direccion, refCatastral } = r.inmueble;
  const ref = pisos.find((p) => refCatastral && p.refCatastral?.replace(/\s/g, '').toUpperCase().slice(0, 20) === refCatastral);
  if (ref) return ref.id;
  const dir = normalizar(direccion);
  const porDir = dir.length >= 5 ? pisos.filter((p) => normalizar(p.direccion) === dir) : [];
  if (porDir.length === 1) return porDir[0].id;
  const porTitulo = titulo ? pisos.filter((p) => normalizar(p.titulo) === normalizar(titulo)) : [];
  if (porTitulo.length === 1) return porTitulo[0].id;
  if (dir || titulo) return undefined;
  // Sin dirección: solo si esa persona es dueña de un único piso.
  const suyos = pisos.filter((p) => r.personas.some((x) => ladoDe(x.rol) !== 1 && mismaPersona(x, p.propietario)));
  return suyos.length === 1 ? suyos[0].id : undefined;
}

export function buscarCliente(personas: PersonaSubida[], clientes: ClienteMin[]): string | undefined {
  for (const p of personas) {
    if (ladoDe(p.rol) === 0) continue;
    const c = clientes.find((x) => mismaPersona(p, x));
    if (c) return c.id;
  }
  return undefined;
}
