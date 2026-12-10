/**
 * Contratos inmobiliarios: tipos, datos de cada plantilla, validación y texto.
 * Los textos son BORRADORES: deben revisarlos un abogado antes de usarlos con clientes reales.
 * Lógica pura (sin base de datos ni interfaz) para poder probarla.
 */
import { formatCents } from './money';
import { isValidNif } from './nif';
import type { AgentSnapshot } from './types';

export type ContractKind = 'alquiler-vivienda' | 'alquiler-temporada' | 'alquiler-local' | 'arras' | 'reserva' | 'pdf';

export interface ContractKindInfo {
  kind: ContractKind;
  nombre: string;
  descripcion: string;
  /** Las dos partes del contrato, en el orden en que se suelen nombrar. */
  roles: [string, string];
  /** Nombre corto de cada parte en el texto («LA PARTE ARRENDADORA»…). */
  etiquetas: [string, string];
}

export const CONTRACT_KINDS: ContractKindInfo[] = [
  { kind: 'alquiler-vivienda', nombre: 'Alquiler de vivienda', descripcion: 'Vivienda habitual del inquilino (Ley de Arrendamientos Urbanos).', roles: ['Arrendador', 'Arrendatario'], etiquetas: ['LA PARTE ARRENDADORA', 'LA PARTE ARRENDATARIA'] },
  { kind: 'alquiler-temporada', nombre: 'Alquiler de temporada', descripcion: 'Por trabajo, estudios, vacaciones u otra causa temporal.', roles: ['Arrendador', 'Arrendatario'], etiquetas: ['LA PARTE ARRENDADORA', 'LA PARTE ARRENDATARIA'] },
  { kind: 'alquiler-local', nombre: 'Alquiler de local', descripcion: 'Local para un negocio o actividad.', roles: ['Arrendador', 'Arrendatario'], etiquetas: ['LA PARTE ARRENDADORA', 'LA PARTE ARRENDATARIA'] },
  { kind: 'arras', nombre: 'Arras penitenciales', descripcion: 'Compraventa con señal: quien se echa atrás pierde las arras o las devuelve dobladas.', roles: ['Vendedor', 'Comprador'], etiquetas: ['LA PARTE VENDEDORA', 'LA PARTE COMPRADORA'] },
  { kind: 'reserva', nombre: 'Reserva / oferta de compra', descripcion: 'El comprador ofrece un precio con un depósito y el vendedor lo acepta.', roles: ['Vendedor', 'Comprador'], etiquetas: ['LA PARTE VENDEDORA', 'LA PARTE COMPRADORA'] },
  { kind: 'pdf', nombre: 'Contrato en PDF ya redactado', descripcion: 'Subes un contrato hecho fuera de la app (Word, PDF…) y lo firman todas las partes.', roles: ['Arrendador', 'Arrendatario'], etiquetas: ['', ''] },
];

/** Parejas de papeles para un contrato en PDF. */
export const ROLES_PDF: [string, string][] = [['Arrendador', 'Arrendatario'], ['Vendedor', 'Comprador'], ['Propietario', 'Agente'], ['Parte 1', 'Parte 2']];

/** «Arrendatario» → «Arrendatarios», «Vendedor» → «Vendedores»; «Parte 1» se queda igual. */
export function pluralRol(rol: string): string {
  if (/[aeiouáéó]$/i.test(rol)) return `${rol}s`;
  if (/[a-zñ]$/i.test(rol)) return `${rol}es`;
  return rol;
}

/** Papel de cada lado: el del tipo, o el elegido si es un contrato en PDF. */
export function rolesDe(kind: ContractKind, d: Pick<DatosContrato, 'rolA' | 'rolB'>): [string, string] {
  if (kind !== 'pdf') return kindInfo(kind).roles;
  return [d.rolA?.trim() || 'Parte 1', d.rolB?.trim() || 'Parte 2'];
}

export function kindInfo(kind: ContractKind): ContractKindInfo {
  const k = CONTRACT_KINDS.find((x) => x.kind === kind);
  if (!k) throw new Error(`Tipo de contrato desconocido: ${kind}`);
  return k;
}

export const isAlquiler = (k: ContractKind) => k.startsWith('alquiler');

/** Una persona que firma el contrato. `lado` 0 = arrendador/vendedor, 1 = arrendatario/comprador. */
export interface Parte {
  id: string;
  lado: 0 | 1;
  nombre: string;
  dni: string;
  domicilio: string;
  telefono: string;
  email: string;
}

export type FormaPago = 'transferencia' | 'metalico' | 'domiciliacion';

/** Datos que rellenan la plantilla. Cada tipo usa los suyos; el resto se ignoran. */
export interface DatosContrato {
  /** Localidad donde se firma. */
  lugar: string;
  direccion: string;
  localidad: string;
  refCatastral: string;
  /** Descripción del inmueble (dependencias, garaje, trastero…). */
  descripcion: string;
  // ---- alquileres ----
  rentaCents?: number;
  diaPago?: number;
  formaPago?: FormaPago;
  iban?: string;
  /** AAAA-MM-DD */
  fechaInicio?: string;
  duracionMeses?: number;
  /** Fin de un alquiler de temporada (AAAA-MM-DD). */
  fechaFin?: string;
  garantiaMeses?: number;
  actualizacion?: boolean;
  amueblada?: boolean;
  /** Suministros incluidos en la renta (texto libre, vacío = ninguno). */
  suministrosIncluidos?: string;
  mascotas?: boolean;
  necesidadArrendador?: boolean;
  causaTemporada?: string;
  actividad?: string;
  carenciaMeses?: number;
  // ---- compraventa ----
  precioCents?: number;
  arrasCents?: number;
  /** Fecha límite para firmar la escritura / las arras (AAAA-MM-DD). */
  fechaLimite?: string;
  cargas?: string;
  depositoCents?: number;
  diasAceptacion?: number;
  financiacion?: boolean;
  // ---- contrato en PDF ----
  rolA?: string;
  rolB?: string;
  // ---- todos ----
  otrasCondiciones?: string;
}

const isDate = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Datos por defecto de un contrato nuevo de este tipo. */
export function defaultDatos(kind: ContractKind, base: Partial<DatosContrato> = {}): DatosContrato {
  const common: DatosContrato = { lugar: '', direccion: '', localidad: '', refCatastral: '', descripcion: '', otrasCondiciones: '', ...base };
  switch (kind) {
    case 'alquiler-vivienda':
      return { diaPago: 5, formaPago: 'transferencia', iban: '', duracionMeses: 12, garantiaMeses: 0, actualizacion: true, amueblada: false, suministrosIncluidos: '', mascotas: false, necesidadArrendador: true, ...common };
    case 'alquiler-temporada':
      return { diaPago: 5, formaPago: 'transferencia', iban: '', causaTemporada: '', amueblada: true, suministrosIncluidos: '', mascotas: false, ...common };
    case 'alquiler-local':
      return { diaPago: 5, formaPago: 'transferencia', iban: '', duracionMeses: 60, garantiaMeses: 0, actualizacion: true, actividad: '', carenciaMeses: 0, ...common };
    case 'arras':
      return { cargas: '', ...common };
    case 'reserva':
      return { diasAceptacion: 3, financiacion: false, ...common };
    case 'pdf':
      return { rolA: 'Arrendador', rolB: 'Arrendatario', ...common };
  }
}

export type Errors = Record<string, string>;

/** Errores por campo. Vacío = se puede preparar para firmar. */
export function validateContrato(kind: ContractKind, d: DatosContrato, partes: Parte[]): Errors {
  const e: Errors = {};
  const roles = rolesDe(kind, d);
  if (kind === 'pdf') {
    if (!d.rolA?.trim()) e.rolA = 'Indica en calidad de qué firma.';
    else if (d.rolA.trim().length > 40) e.rolA = 'Máximo 40 caracteres.';
    if (!d.rolB?.trim()) e.rolB = 'Indica en calidad de qué firma.';
    else if (d.rolB.trim().length > 40) e.rolB = 'Máximo 40 caracteres.';
  } else {
    if (!d.direccion.trim()) e.direccion = 'Indica la dirección del inmueble.';
    if (!d.localidad.trim()) e.localidad = 'Indica la localidad del inmueble.';
    if (!d.lugar.trim()) e.lugar = 'Indica dónde se firma.';
  }
  for (const lado of [0, 1] as const) {
    if (!partes.some((p) => p.lado === lado)) e[`partes${lado}`] = `Falta ${roles[lado].toLowerCase()}.`;
  }
  for (const p of partes) {
    if (!p.nombre.trim()) e[`parte-${p.id}-nombre`] = 'Indica el nombre.';
    if (!p.dni.trim()) e[`parte-${p.id}-dni`] = 'Indica el DNI, NIE o CIF.';
    else if (!isValidNif(p.dni)) e[`parte-${p.id}-dni`] = 'DNI, NIE o CIF no válido.';
    if (p.telefono.trim() && !/^\+?[\d\s()-]{9,20}$/.test(p.telefono.trim())) e[`parte-${p.id}-telefono`] = 'Teléfono no válido.';
    if (p.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) e[`parte-${p.id}-email`] = 'Email no válido.';
  }
  if (partes.length > 8) e.partes0 = 'Máximo 8 personas por contrato.';
  const money = (k: keyof DatosContrato, label: string) => {
    const v = d[k] as number | undefined;
    if (v === undefined || !Number.isSafeInteger(v) || v <= 0) e[k] = `Indica ${label}.`;
    else if (v > 100_000_000_00) e[k] = 'Importe demasiado grande.';
  };
  const intIn = (k: keyof DatosContrato, min: number, max: number, msg: string) => {
    const v = d[k] as number | undefined;
    if (v === undefined || !Number.isInteger(v) || v < min || v > max) e[k] = msg;
  };
  if (isAlquiler(kind)) {
    money('rentaCents', 'la renta mensual');
    intIn('diaPago', 1, 28, 'Día de pago entre 1 y 28.');
    if (!isDate(d.fechaInicio)) e.fechaInicio = 'Indica la fecha de inicio.';
    if (d.formaPago === 'transferencia' && d.iban?.trim() && !/^ES\d{22}$/.test(d.iban.replace(/\s/g, '').toUpperCase())) e.iban = 'IBAN español no válido (ES + 22 números).';
  }
  if (kind === 'alquiler-vivienda') {
    intIn('duracionMeses', 1, 360, 'Duración entre 1 y 360 meses.');
    intIn('garantiaMeses', 0, 2, 'La garantía adicional no puede pasar de 2 meses de renta.');
  }
  if (kind === 'alquiler-temporada') {
    if (!isDate(d.fechaFin)) e.fechaFin = 'Indica la fecha de fin.';
    else if (isDate(d.fechaInicio) && d.fechaFin <= d.fechaInicio) e.fechaFin = 'La fecha de fin debe ser posterior a la de inicio.';
    if (!d.causaTemporada?.trim()) e.causaTemporada = 'Indica la causa de la temporalidad (trabajo, estudios, vacaciones…). Sin ella, podría considerarse alquiler de vivienda.';
  }
  if (kind === 'alquiler-local') {
    intIn('duracionMeses', 1, 600, 'Duración entre 1 y 600 meses.');
    intIn('garantiaMeses', 0, 12, 'Entre 0 y 12 meses.');
    intIn('carenciaMeses', 0, 24, 'Entre 0 y 24 meses.');
    if (!d.actividad?.trim()) e.actividad = 'Indica la actividad del local.';
  }
  if (kind === 'arras') {
    money('precioCents', 'el precio de venta');
    money('arrasCents', 'el importe de las arras');
    if (!e.precioCents && !e.arrasCents && d.arrasCents! >= d.precioCents!) e.arrasCents = 'Las arras deben ser menores que el precio.';
    if (!isDate(d.fechaLimite)) e.fechaLimite = 'Indica la fecha límite para firmar la escritura.';
  }
  if (kind === 'reserva') {
    money('precioCents', 'el precio ofrecido');
    money('depositoCents', 'el depósito');
    if (!e.precioCents && !e.depositoCents && d.depositoCents! >= d.precioCents!) e.depositoCents = 'El depósito debe ser menor que el precio.';
    intIn('diasAceptacion', 1, 30, 'Entre 1 y 30 días.');
    if (!isDate(d.fechaLimite)) e.fechaLimite = 'Indica la fecha límite para firmar las arras.';
  }
  if ((d.otrasCondiciones ?? '').length > 5000) e.otrasCondiciones = 'Máximo 5.000 caracteres.';
  return e;
}

// ---------- texto ----------

const fmtDay = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** «2026-12-12» → «12 de diciembre de 2026». */
export function dayText(ymd: string): string {
  return fmtDay.format(new Date(`${ymd}T00:00:00Z`));
}

/** Añade meses a una fecha AAAA-MM-DD y resta un día (fin de un plazo): 12/12/2026 + 12 meses → 11/12/2027. */
export function endOfTerm(ymd: string, months: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  target.setUTCDate(target.getUTCDate() - 1);
  return target.toISOString().slice(0, 10);
}

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

function personaLine(p: Parte): string {
  const parts = [p.nombre.trim(), `mayor de edad`, `con DNI/NIE/CIF ${p.dni.trim().toUpperCase()}`];
  if (p.domicilio.trim()) parts.push(`y domicilio en ${p.domicilio.trim()}`);
  return parts.join(', ');
}

function agentLine(a: AgentSnapshot): string {
  const nif = a.nif.trim() ? `, con NIF ${a.nif.trim().toUpperCase()}` : '';
  const marca = a.nombreComercial.trim() && a.nombreComercial.trim() !== a.titular.trim() ? ` (${a.nombreComercial.trim()})` : '';
  return `${a.titular.trim()}${marca}${nif}`;
}

function formaPagoText(d: DatosContrato, etiquetaReceptor: string): string {
  switch (d.formaPago) {
    case 'metalico':
      return `en metálico, entregándola a ${etiquetaReceptor}, que dará recibo firmado de cada pago`;
    case 'domiciliacion':
      return 'mediante domiciliación bancaria en la cuenta que indique LA PARTE ARRENDATARIA';
    default:
      return `mediante transferencia a la cuenta de ${etiquetaReceptor}${d.iban?.trim() ? ` con IBAN ${d.iban.replace(/\s/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim()}` : ''}; el justificante bancario servirá de recibo`;
  }
}

export interface TextoContrato {
  titulo: string;
  parrafos: string[];
}

/**
 * Texto del contrato a partir de los datos. Lo que devuelve se puede retocar a mano antes de firmar.
 * `agente`: interviene como intermediario si se indica.
 */
export function buildContrato(kind: ContractKind, d: DatosContrato, partes: Parte[], agente?: AgentSnapshot): TextoContrato {
  if (kind === 'pdf') return { titulo: 'Contrato', parrafos: [] };
  const info = kindInfo(kind);
  const [A, B] = info.etiquetas;
  const ladoA = partes.filter((p) => p.lado === 0);
  const ladoB = partes.filter((p) => p.lado === 1);
  const inmueble = `el inmueble situado en ${d.direccion.trim()}, ${d.localidad.trim()}${d.refCatastral.trim() ? `, con referencia catastral ${d.refCatastral.trim().toUpperCase()}` : ''}`;
  const p: string[] = [];
  p.push(`En ${d.lugar.trim() || '…'}, en la fecha de la última firma de este documento.`);
  p.push('REUNIDOS');
  p.push(`De una parte, como ${A}: ${ladoA.map(personaLine).join('; ') || '…'}.`);
  p.push(`De otra parte, como ${B}: ${ladoB.map(personaLine).join('; ') || '…'}.`);
  if (agente?.titular.trim()) p.push(`Interviene como intermediario inmobiliario ${agentLine(agente)}.`);
  p.push('Las partes intervienen en su propio nombre y se reconocen capacidad legal suficiente para otorgar este contrato.');
  p.push('EXPONEN');

  if (kind === 'alquiler-vivienda' || kind === 'alquiler-temporada' || kind === 'alquiler-local') {
    const renta = formatCents(d.rentaCents ?? 0);
    const inicio = d.fechaInicio ? dayText(d.fechaInicio) : '…';
    p.push(`I. Que ${A} es propietaria de ${inmueble}${d.descripcion.trim() ? `, que consta de ${d.descripcion.trim()}` : ''}.`);
    if (kind === 'alquiler-vivienda') {
      p.push(`II. Que ${B} desea arrendarla para destinarla a su vivienda habitual y permanente, y la de su familia en su caso, por lo que ambas partes formalizan este contrato con arreglo a la Ley 29/1994, de Arrendamientos Urbanos (LAU), y a las siguientes cláusulas.`);
      p.push('CLÁUSULAS');
      const meses = d.duracionMeses ?? 12;
      p.push(`PRIMERA. Objeto. ${A} arrienda a ${B} el inmueble descrito${d.amueblada ? ', amueblado y con los enseres que tiene,' : ''} para su uso exclusivo como vivienda habitual. Queda prohibido cualquier otro uso, incluido el turístico o de temporada.`);
      p.push(`SEGUNDA. Duración. El contrato dura ${plural(meses, 'mes', 'meses')}, desde el ${inicio} hasta el ${d.fechaInicio ? dayText(endOfTerm(d.fechaInicio, meses)) : '…'}. Si esa duración es inferior a cinco años (siete si ${A} es una persona jurídica), al vencer se prorrogará por plazos anuales hasta alcanzar ese mínimo, salvo que ${B} comunique con al menos treinta días de antelación que no desea renovar (art. 9 LAU). Cumplido ese plazo, si ninguna parte avisa de que no quiere renovar (${A} con cuatro meses de antelación y ${B} con dos), se prorrogará por años hasta un máximo de tres años más (art. 10 LAU).`);
      if (d.necesidadArrendador) {
        p.push(`Necesidad de la vivienda. Conforme al art. 9.3 LAU, se hace constar expresamente que, cumplido el primer año, no procederá la prórroga obligatoria si ${A}, siendo persona física, necesita la vivienda como vivienda permanente para sí, sus familiares en primer grado de consanguinidad o por adopción, o su cónyuge en caso de sentencia firme de separación, divorcio o nulidad. Deberá comunicarlo por escrito, indicando la causa, con al menos dos meses de antelación. Si en los tres meses siguientes no ocupa la vivienda la persona indicada, ${B} podrá optar entre volver a ocuparla o ser indemnizada en los términos de ese artículo.`);
      }
      p.push(`TERCERA. Renta. La renta es de ${renta} al mes, que ${B} pagará por adelantado dentro de los ${d.diaPago ?? 5} primeros días de cada mes, ${formaPagoText(d, A)}. Si el contrato empieza o termina a mitad de mes, se pagará la parte proporcional de los días.`);
      p.push(d.actualizacion
        ? `CUARTA. Actualización. La renta se actualizará cada año, en la fecha en que se cumpla cada anualidad, aplicando la variación del índice que corresponda según el art. 18 LAU (para los contratos firmados desde el 26 de mayo de 2023, el Índice de Referencia para la Actualización de Arrendamientos de Vivienda, IRAV, del INE), a partir del mes siguiente a la notificación por escrito.`
        : 'CUARTA. Actualización. La renta no se actualizará durante la vigencia del contrato.');
      const garantia = d.garantiaMeses ? ` Además, como garantía adicional, entrega ${formatCents((d.rentaCents ?? 0) * d.garantiaMeses)} (${plural(d.garantiaMeses, 'mes', 'meses')} de renta).` : '';
      p.push(`QUINTA. Fianza. ${B} entrega a ${A} ${formatCents(d.rentaCents ?? 0)}, una mensualidad, como fianza legal (art. 36 LAU).${garantia} Se devolverán en el plazo de un mes desde la entrega de las llaves, descontando las cantidades que se deban por rentas, suministros o daños imputables a ${B}.`);
      p.push(`SEXTA. Gastos y suministros. ${d.suministrosIncluidos?.trim() ? `Están incluidos en la renta: ${d.suministrosIncluidos.trim()}. El resto de consumos` : 'Los consumos de agua, luz, gas, teléfono e internet'} serán por cuenta de ${B}. El Impuesto sobre Bienes Inmuebles, la tasa de basuras y los gastos de comunidad serán por cuenta de ${A}, así como los gastos de gestión inmobiliaria y de formalización del contrato (art. 20.1 LAU).`);
      p.push(`SÉPTIMA. Conservación y obras. ${A} hará las reparaciones necesarias para conservar la vivienda en condiciones de habitabilidad, salvo los daños causados por ${B} (art. 21 LAU). Las pequeñas reparaciones por el desgaste del uso ordinario serán por cuenta de ${B}, que no podrá hacer obras que modifiquen la configuración de la vivienda sin consentimiento escrito de ${A} (art. 23 LAU).`);
      p.push(`OCTAVA. Cesión y subarriendo. ${B} no podrá ceder el contrato ni subarrendar la vivienda, total o parcialmente, sin el consentimiento escrito de ${A} (art. 8 LAU).`);
      p.push(d.mascotas
        ? `NOVENA. Animales. Se permite tener animales de compañía, y ${B} responderá de los daños que causen.`
        : `NOVENA. Animales. No se permite tener animales en la vivienda.`);
      p.push(`DÉCIMA. Desistimiento. ${B} podrá desistir del contrato una vez transcurridos seis meses, avisando por escrito con al menos treinta días de antelación (art. 11 LAU).`);
      p.push(`UNDÉCIMA. Resolución. El incumplimiento de las obligaciones de este contrato, y en particular las causas del art. 27 LAU, dará derecho a la otra parte a resolverlo.`);
    } else if (kind === 'alquiler-temporada') {
      p.push(`II. Que ${B} necesita el inmueble de forma temporal por el siguiente motivo: ${d.causaTemporada?.trim() || '…'}; y no lo destinará a su vivienda habitual y permanente. Por ello, este contrato es un arrendamiento para uso distinto del de vivienda (arts. 3 y 4.3 de la Ley 29/1994, de Arrendamientos Urbanos), que se regirá por la voluntad de las partes expresada en las siguientes cláusulas, por el Título III de dicha Ley y, en su defecto, por el Código Civil.`);
      p.push('CLÁUSULAS');
      p.push(`PRIMERA. Objeto. ${A} arrienda a ${B} el inmueble descrito${d.amueblada ? ', amueblado y con los enseres que tiene,' : ''} para su uso temporal por el motivo indicado.`);
      p.push(`SEGUNDA. Duración. El contrato dura desde el ${inicio} hasta el ${d.fechaFin ? dayText(d.fechaFin) : '…'}, fecha en que terminará sin necesidad de aviso y sin prórroga. ${B} dejará el inmueble libre y entregará las llaves ese día.`);
      p.push(`TERCERA. Renta. La renta es de ${renta} al mes, que ${B} pagará por adelantado dentro de los ${d.diaPago ?? 5} primeros días de cada mes, ${formaPagoText(d, A)}. Los periodos inferiores al mes se pagarán en proporción a los días.`);
      p.push(`CUARTA. Fianza. ${B} entrega a ${A} ${formatCents((d.rentaCents ?? 0) * 2)}, dos mensualidades, como fianza legal (art. 36 LAU), que se devolverá en el plazo de un mes desde la entrega de las llaves, descontando lo que se deba por rentas, suministros o daños.`);
      p.push(`QUINTA. Gastos y suministros. ${d.suministrosIncluidos?.trim() ? `Están incluidos en la renta: ${d.suministrosIncluidos.trim()}. El resto de consumos serán por cuenta de ${B}.` : `Los consumos de agua, luz, gas e internet serán por cuenta de ${B}.`} Los impuestos y gastos de comunidad del inmueble serán por cuenta de ${A}.`);
      p.push(`SEXTA. Conservación. ${B} usará el inmueble con la diligencia debida y responderá de los daños que cause. No podrá hacer obras, ceder el contrato ni subarrendar sin consentimiento escrito de ${A}.`);
      p.push(d.mascotas ? 'SÉPTIMA. Animales. Se permiten animales de compañía.' : 'SÉPTIMA. Animales. No se permite tener animales en el inmueble.');
    } else {
      p.push(`II. Que ${B} desea arrendarlo para destinarlo a la siguiente actividad: ${d.actividad?.trim() || '…'}. Las partes formalizan este arrendamiento para uso distinto del de vivienda, que se regirá por las siguientes cláusulas, por el Título III de la Ley 29/1994, de Arrendamientos Urbanos, y, en su defecto, por el Código Civil.`);
      p.push('CLÁUSULAS');
      const meses = d.duracionMeses ?? 60;
      p.push(`PRIMERA. Objeto y destino. ${A} arrienda el local a ${B}, que lo destinará exclusivamente a la actividad indicada. Corresponde a ${B} obtener a su cargo las licencias y permisos necesarios para ejercerla.`);
      p.push(`SEGUNDA. Duración. El contrato dura ${plural(meses, 'mes', 'meses')}, desde el ${inicio} hasta el ${d.fechaInicio ? dayText(endOfTerm(d.fechaInicio, meses)) : '…'}. Al vencer, terminará salvo que las partes acuerden por escrito su renovación.`);
      p.push(`TERCERA. Renta. La renta es de ${renta} al mes, más el IVA correspondiente, que ${B} pagará por adelantado dentro de los ${d.diaPago ?? 5} primeros días de cada mes, ${formaPagoText(d, A)}. Si ${B} está obligada a practicar retención a cuenta del IRPF, la aplicará conforme a la normativa vigente.${d.carenciaMeses ? ` Para la adecuación del local, ${B} no pagará la renta de los primeros ${plural(d.carenciaMeses, 'mes', 'meses')}.` : ''}`);
      p.push(d.actualizacion
        ? 'CUARTA. Actualización. La renta se actualizará cada año, en la fecha en que se cumpla cada anualidad, conforme a la variación anual del Índice de Precios de Consumo (IPC) publicado por el INE.'
        : 'CUARTA. Actualización. La renta no se actualizará durante la vigencia del contrato.');
      const garantia = d.garantiaMeses ? ` Además, como garantía adicional, entrega ${formatCents((d.rentaCents ?? 0) * d.garantiaMeses)}.` : '';
      p.push(`QUINTA. Fianza. ${B} entrega ${formatCents((d.rentaCents ?? 0) * 2)}, dos mensualidades, como fianza legal (art. 36 LAU).${garantia} Se devolverán al terminar el contrato, descontando lo que se deba.`);
      p.push(`SEXTA. Gastos. Serán por cuenta de ${B} los suministros, la tasa de basuras y los tributos que graven la actividad. El Impuesto sobre Bienes Inmuebles y los gastos de comunidad serán por cuenta de ${A}.`);
      p.push(`SÉPTIMA. Obras. ${B} podrá hacer las obras de adecuación necesarias para su actividad, previa autorización escrita de ${A} y sin afectar a la estructura. Al terminar el contrato quedarán en beneficio del local, sin indemnización, salvo que ${A} pida reponerlo a su estado anterior.`);
      p.push(`OCTAVA. Cesión y subarriendo. ${B} solo podrá ceder el contrato o subarrendar el local con el consentimiento escrito de ${A}.`);
    }
    p.push(`Entrega de llaves. ${B} recibe el inmueble en buen estado y se obliga a devolverlo en el mismo estado al terminar el contrato, salvo el desgaste por el uso ordinario.`);
  } else if (kind === 'arras') {
    const precio = formatCents(d.precioCents ?? 0);
    const arras = formatCents(d.arrasCents ?? 0);
    const resto = formatCents((d.precioCents ?? 0) - (d.arrasCents ?? 0));
    p.push(`I. Que ${A} es propietaria en pleno dominio de ${inmueble}${d.descripcion.trim() ? `, que consta de ${d.descripcion.trim()}` : ''}.`);
    p.push(`II. Que ${A} desea venderlo y ${B} comprarlo, y formalizan este contrato de arras penitenciales con arreglo al art. 1454 del Código Civil y a las siguientes cláusulas.`);
    p.push('CLÁUSULAS');
    p.push(`PRIMERA. Precio. El precio de la compraventa es de ${precio}.`);
    p.push(`SEGUNDA. Arras. En este acto ${B} entrega a ${A} ${arras} en concepto de arras penitenciales, a cuenta del precio, y ${A} declara haberlas recibido. Este documento sirve como carta de pago de esa cantidad.`);
    p.push(`TERCERA. Escritura. La escritura pública de compraventa se firmará como muy tarde el ${d.fechaLimite ? dayText(d.fechaLimite) : '…'}, ante el notario que elija ${B}. En ese acto ${B} pagará el resto del precio, ${resto}, y ${A} le entregará la posesión y las llaves del inmueble.`);
    p.push(`CUARTA. Desistimiento. Si ${B} no comparece a firmar la escritura o desiste de la compra, perderá las arras entregadas. Si es ${A} quien no comparece o desiste, devolverá a ${B} las arras duplicadas (art. 1454 del Código Civil).`);
    p.push(`QUINTA. Estado del inmueble. ${A} declara que el inmueble se vende como cuerpo cierto, ${d.cargas?.trim() ? `con las siguientes cargas: ${d.cargas.trim()}` : 'libre de cargas, gravámenes y arrendatarios'}, y al corriente de pago del Impuesto sobre Bienes Inmuebles y de los gastos de comunidad. Si existiera alguna carga, ${A} la cancelará a su costa antes o en el momento de la escritura.`);
    p.push(`SEXTA. Gastos e impuestos. Se pagarán según la ley: los de notaría por la escritura matriz y el Impuesto sobre el Incremento de Valor de los Terrenos (plusvalía municipal) por ${A}; la primera copia, el registro y el impuesto que grave la compra por ${B}.`);
    p.push(`SÉPTIMA. Documentación. ${A} entregará a ${B}, antes de la escritura, el certificado de eficiencia energética, el certificado de estar al corriente con la comunidad de propietarios y el último recibo del Impuesto sobre Bienes Inmuebles.`);
  } else {
    const precio = formatCents(d.precioCents ?? 0);
    const deposito = formatCents(d.depositoCents ?? 0);
    p.push(`I. Que ${A} es propietaria de ${inmueble}${d.descripcion.trim() ? `, que consta de ${d.descripcion.trim()}` : ''}, y lo ofrece en venta.`);
    p.push(`II. Que ${B} está interesada en comprarlo y hace la oferta que se recoge en las siguientes cláusulas.`);
    p.push('CLÁUSULAS');
    p.push(`PRIMERA. Oferta. ${B} ofrece comprar el inmueble por ${precio}${d.financiacion ? ', condicionado a obtener la financiación hipotecaria necesaria antes de la fecha límite indicada en la cláusula cuarta' : ''}.`);
    p.push(`SEGUNDA. Depósito. Para garantizar su oferta, ${B} entrega ${deposito} en concepto de depósito${agente?.titular.trim() ? `, que custodiará ${agentLine(agente)} hasta que la oferta sea aceptada o rechazada` : ''}.`);
    p.push(`TERCERA. Aceptación. La oferta es válida durante ${plural(d.diasAceptacion ?? 3, 'día', 'días')} desde la firma de ${B}. ${A} la acepta firmando este documento dentro de ese plazo. Si no la acepta en plazo, el depósito se devolverá íntegro a ${B} en un máximo de cinco días.`);
    p.push(`CUARTA. Arras. Aceptada la oferta, las partes firmarán un contrato de arras como muy tarde el ${d.fechaLimite ? dayText(d.fechaLimite) : '…'}. El depósito se entregará a ${A} y se considerará parte de esas arras y a cuenta del precio.`);
    p.push(`QUINTA. Incumplimiento. Aceptada la oferta, si ${B} desiste${d.financiacion ? ' (salvo que no obtenga la financiación y lo acredite)' : ''}, perderá el depósito a favor de ${A}. Si es ${A} quien desiste, devolverá el depósito a ${B} y le abonará además una cantidad igual como indemnización.`);
  }
  if (d.otrasCondiciones?.trim()) {
    for (const par of d.otrasCondiciones.split(/\n\s*\n|\n/).map((s) => s.trim()).filter(Boolean)) p.push(par);
  }
  p.push('Protección de datos. Los datos personales de este contrato se tratarán para gestionarlo y cumplir las obligaciones legales, y no se cederán salvo obligación legal. Las partes pueden ejercer sus derechos de acceso, rectificación, supresión y demás ante quien los trate, y reclamar ante la Agencia Española de Protección de Datos.');
  p.push('Firma electrónica. Las partes aceptan firmar este contrato mediante firma electrónica en dispositivo móvil, con registro de fecha, hora y huella del contenido, con el mismo valor que la firma manuscrita.');
  p.push(`Jurisdicción. Para cualquier controversia, las partes se someten a los Juzgados y Tribunales del lugar donde se encuentra el inmueble. Y en prueba de conformidad, firman este contrato.`);
  return { titulo: `Contrato de ${titleOf(kind)}`, parrafos: p };
}

function titleOf(kind: ContractKind): string {
  switch (kind) {
    case 'alquiler-vivienda': return 'arrendamiento de vivienda';
    case 'alquiler-temporada': return 'arrendamiento de temporada';
    case 'alquiler-local': return 'arrendamiento de local';
    case 'arras': return 'arras penitenciales';
    case 'reserva': return 'reserva y oferta de compra';
    case 'pdf': return 'contrato';
  }
}

/** Texto que firman todas las partes de un contrato en PDF: identifica el archivo por su huella. */
export function textoContratoPdf(titulo: string, pdf: { sha256: string; nombre: string; paginas: number }, partes: { rol: string; nombre: string; dni: string }[]): string[] {
  const huella = pdf.sha256.replace(/(.{4})/g, '$1 ').trim();
  return [
    `Las personas abajo indicadas han leído íntegramente el documento «${titulo}», contenido en el archivo «${pdf.nombre}» (${pdf.paginas} ${pdf.paginas === 1 ? 'página' : 'páginas'}), cuya huella SHA-256 es ${huella}, y lo firman aceptando todo su contenido.`,
    ...partes.map((p) => `${p.rol}: ${p.nombre}${p.dni ? `, con DNI/NIE/CIF ${p.dni}` : ''}.`),
    'Firma electrónica. Las partes aceptan firmar este documento mediante firma electrónica en dispositivo móvil, con registro de fecha, hora y huella del contenido, con el mismo valor que la firma manuscrita.',
    'Protección de datos. Los datos personales se tratarán para gestionar este documento y cumplir las obligaciones legales, y no se cederán salvo obligación legal.',
  ];
}

/** Etiqueta de una parte para mostrar: «Arrendador», «Compradora 2»… */
export function rolDe(kind: ContractKind, p: Parte, partes: Parte[], d: Pick<DatosContrato, 'rolA' | 'rolB'> = {}): string {
  const base = rolesDe(kind, d)[p.lado];
  const mismos = partes.filter((x) => x.lado === p.lado);
  return mismos.length > 1 ? `${base} ${mismos.indexOf(p) + 1}` : base;
}
