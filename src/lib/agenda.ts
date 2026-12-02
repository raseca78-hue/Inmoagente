import type { AgendaEvent, EventKind, SignedDocument } from './types';

export interface AgendaItem {
  key: string;
  at: string;
  titulo: string;
  tipo: EventKind | 'vencimiento';
  /** Enlace a la pantalla donde se ve o se edita. */
  to: string;
  detalle?: string;
}

export const EVENT_LABELS: Record<EventKind | 'vencimiento', string> = {
  visita: 'Visita',
  llamada: 'Llamada',
  firma: 'Firma',
  otro: 'Otro',
  vencimiento: 'Vence encargo',
};

/** Une las citas propias con las visitas firmadas y los vencimientos de encargo, ordenado por fecha. */
export function buildAgenda(
  eventos: AgendaEvent[],
  docs: Pick<SignedDocument, 'id' | 'kind' | 'visitAt' | 'venceAt' | 'firmante' | 'propertyId'>[],
  titles: Map<string, string>,
): AgendaItem[] {
  const items: AgendaItem[] = eventos.map((e) => ({
    key: `e-${e.id}`,
    at: e.startsAt,
    titulo: e.titulo,
    tipo: e.tipo,
    to: `/agenda/${e.id}/editar`,
    detalle: e.propertyId ? titles.get(e.propertyId) : undefined,
  }));
  for (const d of docs) {
    if (d.kind === 'visita' && d.visitAt) {
      items.push({
        key: `v-${d.id}`,
        at: d.visitAt,
        titulo: `Visita con ${d.firmante.nombre}`,
        tipo: 'visita',
        to: `/documentos/${d.id}`,
        detalle: titles.get(d.propertyId),
      });
    }
    if (d.kind === 'encargo' && d.venceAt) {
      items.push({
        key: `x-${d.id}`,
        at: d.venceAt,
        titulo: 'Vence la nota de encargo',
        tipo: 'vencimiento',
        to: `/documentos/${d.id}`,
        detalle: titles.get(d.propertyId),
      });
    }
  }
  return items.sort((a, b) => a.at.localeCompare(b.at));
}

/** Día (aaaa-mm-dd) en hora de Madrid, para agrupar. */
export function madridDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date(iso));
}

/** Casillas de un mes empezando en lunes: `aaaa-mm-dd` o null para los huecos. `month` va de 1 a 12. */
export function monthGrid(year: number, month: number): (string | null)[] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: days }, (_, i) => `${year}-${mm}-${String(i + 1).padStart(2, '0')}`),
  ];
}
