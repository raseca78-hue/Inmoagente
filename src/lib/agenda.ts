/** Lógica de la agenda: días en hora de Madrid, títulos, solapes, mensaje de confirmación y archivo para el calendario. */
import { addDays, isoToLocalInput, localInputToIso } from './dates';
import { TIPOS_CITA, type AgendaEvent, type Buyer, type Cita, type Property, type TipoCita } from './types';

export const DURACIONES = [15, 30, 45, 60, 90, 120] as const;

export const nombreTipoCita = (t: TipoCita) => TIPOS_CITA.find((x) => x.tipo === t)?.nombre ?? 'Cita';

/** Día de Madrid (AAAA-MM-DD) y hora (HH:MM) de un instante. */
export const diaDe = (iso: string) => isoToLocalInput(iso).slice(0, 10);
export const horaDe = (iso: string) => isoToLocalInput(iso).slice(11);

/** Convierte una cita de la primera app de iPhone. */
export function citaDeEvento(e: AgendaEvent): Cita {
  return {
    id: e.id, tipo: e.tipo === 'otro' ? 'otra' : e.tipo, titulo: e.titulo, inicio: e.startsAt, duracionMin: 30, lugar: '', notas: e.notas ?? '',
    ...(e.propertyId ? { propertyId: e.propertyId } : {}), ...(e.buyerId ? { buyerId: e.buyerId } : {}),
    hecha: 0, createdAt: e.createdAt, updatedAt: e.updatedAt,
  };
}

/** Días del mes de una fecha, con los que faltan para completar las semanas de lunes a domingo. */
export function mesDe(ymd: string): string[] {
  const primero = `${ymd.slice(0, 7)}-01`;
  const dias = semanaDe(primero);
  while (addDays(dias[dias.length - 1], 1).slice(0, 7) === ymd.slice(0, 7)) dias.push(...semanaDe(addDays(dias[dias.length - 1], 1)));
  return dias;
}

/** Instante en que empieza un día en Madrid. */
export const inicioDia = (ymd: string): string => localInputToIso(`${ymd}T00:00`)!;

export const finCita = (c: Pick<Cita, 'inicio' | 'duracionMin'>) => new Date(Date.parse(c.inicio) + c.duracionMin * 60_000).toISOString();

/** Los siete días (de lunes a domingo) de la semana de una fecha. */
export function semanaDe(ymd: string): string[] {
  const dow = (new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => addDays(ymd, i - dow));
}

const fmtLargo = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
/** «lunes, 14 de diciembre». */
export const diaLargo = (ymd: string) => fmtLargo.format(new Date(`${ymd}T12:00:00Z`));

export function tituloCita(c: Pick<Cita, 'tipo' | 'titulo'>, p?: Pick<Property, 'titulo'>, b?: Pick<Buyer, 'nombre'>): string {
  const quien = [p?.titulo, b?.nombre].filter(Boolean).join(' · ');
  return c.titulo.trim() || (quien ? `${nombreTipoCita(c.tipo)}: ${quien}` : nombreTipoCita(c.tipo));
}

/** Citas sin hacer que se pisan con la indicada (que una acabe justo cuando empieza otra no cuenta). */
export function solapadas<T extends Pick<Cita, 'id' | 'inicio' | 'duracionMin' | 'hecha'>>(c: Pick<Cita, 'inicio' | 'duracionMin'> & { id?: string }, otras: T[]): T[] {
  const a = Date.parse(c.inicio);
  const b = a + c.duracionMin * 60_000;
  return otras.filter((o) => {
    if (o.id === c.id || o.hecha) return false;
    const x = Date.parse(o.inicio);
    return x < b && x + o.duracionMin * 60_000 > a;
  });
}

/** Mensaje para confirmar la cita. La dirección solo va si el agente lo pide: muchas veces no conviene darla antes. */
export function mensajeCita(c: Cita, o: { nombre: string; agente: string; piso?: string; conLugar: boolean }): string {
  const que = { visita: 'la visita', captacion: 'la cita para ver su inmueble', firma: 'la cita para firmar', llamada: 'la llamada', otra: 'la cita' }[c.tipo];
  const piso = c.tipo === 'visita' && o.piso ? ` a «${o.piso}»` : '';
  const lugar = o.conLugar && c.lugar.trim() ? `, en ${c.lugar.trim()}` : '';
  const nombre = o.nombre.trim().split(/\s+/)[0];
  return `Hola${nombre ? ` ${nombre}` : ''}${o.agente ? `, soy ${o.agente}` : ''}. Le confirmo ${que}${piso} el ${diaLargo(diaDe(c.inicio))} a las ${horaDe(c.inicio)}${lugar}. ¿Le viene bien?`;
}

// ---------- calendario (.ics, RFC 5545) ----------

const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** Parte las líneas de más de 75 bytes, como pide el formato, sin cortar ninguna letra. */
function fold(line: string): string {
  const enc = new TextEncoder();
  let out = '';
  let n = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > 74) {
      out += '\r\n ';
      n = 1;
    }
    out += ch;
    n += b;
  }
  return out;
}

/** Archivo para añadir la cita al calendario del móvil, con aviso una hora antes. */
export function citaIcs(c: Cita, titulo: string, now = new Date().toISOString()): string {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//InmoAgente//Agenda//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${c.id}@inmoagente`, `DTSTAMP:${utc(now)}`, `DTSTART:${utc(c.inicio)}`, `DTEND:${utc(finCita(c))}`,
    `SUMMARY:${esc(titulo)}`, ...(c.lugar.trim() ? [`LOCATION:${esc(c.lugar.trim())}`] : []), ...(c.notas.trim() ? [`DESCRIPTION:${esc(c.notas.trim())}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(titulo)}`, 'TRIGGER:-PT60M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n';
}
