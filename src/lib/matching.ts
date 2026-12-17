/** Coincidencias entre pisos y compradores, a partir de lo que busca cada comprador. */
import { formatCents, precioPiso } from './money';
import type { Buyer, Property } from './types';

/** Margen sobre el presupuesto: un piso hasta un 10 % más caro aún se ofrece (hay negociación). */
export const BUDGET_MARGIN = 0.1;

export interface Match {
  /** Lo que encaja, para enseñarlo al agente. */
  motivos: string[];
  /** Encaja, pero con algo a tener en cuenta. */
  avisos: string[];
}

export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function splitZones(zonas: string): string[] {
  return zonas.split(/[,;/]|\by\b|\bo\b/).map(normalize).filter((z) => z.length >= 3);
}

/**
 * ¿Encaja el piso con el comprador? Devuelve null si no.
 * Cada criterio que el comprador haya indicado tiene que cumplirse; si no indicó ninguno, no se le ofrece nada
 * (no sabemos qué busca).
 */
export function matchPropertyBuyer(p: Property, b: Buyer): Match | null {
  if ((p.operacion ?? 'venta') !== (b.operacion ?? 'venta')) return null;
  const motivos: string[] = [];
  const avisos: string[] = [];
  let criterios = 0;

  const zonas = splitZones(b.zonas);
  if (zonas.length > 0) {
    criterios++;
    const donde = ` ${normalize(`${p.localidad} ${p.direccion} ${p.titulo}`)} `;
    const zona = zonas.find((z) => donde.includes(` ${z} `) || donde.includes(` ${z}`));
    if (!zona) return null;
    motivos.push(`Zona: ${p.localidad.trim() || zona}`);
  }

  if (b.habMin !== undefined) {
    criterios++;
    if (p.habitaciones === undefined) avisos.push('El piso no tiene apuntadas las habitaciones');
    else if (p.habitaciones < b.habMin) return null;
    else motivos.push(`${p.habitaciones} hab (busca ${b.habMin}+)`);
  }

  if (b.presupuestoMaxCents !== undefined) {
    criterios++;
    if (p.precioCents === undefined) avisos.push('El piso no tiene precio apuntado');
    else if (p.precioCents > b.presupuestoMaxCents * (1 + BUDGET_MARGIN)) return null;
    else if (p.precioCents > b.presupuestoMaxCents) {
      const pct = Math.round(((p.precioCents - b.presupuestoMaxCents) / b.presupuestoMaxCents) * 100);
      motivos.push('Precio cerca de su presupuesto');
      avisos.push(`Un ${pct} % por encima de su presupuesto (${formatCents(b.presupuestoMaxCents)})`);
    } else motivos.push(`Precio dentro de presupuesto (${formatCents(b.presupuestoMaxCents)})`);
  }

  if (criterios === 0 || motivos.length === 0) return null;
  return { motivos, avisos };
}

export interface BuyerMatch extends Match {
  buyer: Buyer;
  yaVisitado: boolean;
}

/** Compradores que encajan con un piso. Primero los que no lo han visitado y sin avisos. */
export function buyersForProperty(p: Property, buyers: Buyer[], visitados: Set<string> = new Set()): BuyerMatch[] {
  return buyers
    .map((buyer) => {
      const m = matchPropertyBuyer(p, buyer);
      return m ? { ...m, buyer, yaVisitado: visitados.has(buyer.id) } : null;
    })
    .filter((x): x is BuyerMatch => x !== null)
    .sort((a, b) => Number(a.yaVisitado) - Number(b.yaVisitado) || a.avisos.length - b.avisos.length || a.buyer.nombre.localeCompare(b.buyer.nombre, 'es'));
}

export interface PropertyMatch extends Match {
  property: Property;
  yaVisitado: boolean;
}

export function propertiesForBuyer(b: Buyer, properties: Property[], visitados: Set<string> = new Set()): PropertyMatch[] {
  return properties
    .map((property) => {
      const m = matchPropertyBuyer(property, b);
      return m ? { ...m, property, yaVisitado: visitados.has(property.id) } : null;
    })
    .filter((x): x is PropertyMatch => x !== null)
    .sort((a, c) => Number(a.yaVisitado) - Number(c.yaVisitado) || a.avisos.length - c.avisos.length);
}

/** Mensaje de WhatsApp para ofrecer el piso al comprador. */
export function offerMessage(p: Property, b: Buyer, agente: string): string {
  const nombre = b.nombre.trim().split(/\s+/)[0];
  const datos = [
    p.habitaciones !== undefined && `${p.habitaciones} ${p.habitaciones === 1 ? 'habitación' : 'habitaciones'}`,
    p.banos !== undefined && `${p.banos} ${p.banos === 1 ? 'baño' : 'baños'}`,
    p.m2 !== undefined && `${p.m2.toString().replace('.', ',')} m²`,
    p.precioCents !== undefined && precioPiso(p),
  ].filter(Boolean);
  const donde = p.localidad.trim() ? ` en ${p.localidad.trim()}` : '';
  return (
    `Hola ${nombre}, soy ${agente}. Tengo ${p.tipo === 'Otro' ? 'un inmueble' : `un${['Casa', 'Parcela'].includes(p.tipo) ? 'a' : ''} ${p.tipo.toLowerCase()}`}${donde} que encaja con lo que buscas` +
    (datos.length ? `: ${datos.join(', ')}` : '') +
    `. ¿Te mando la ficha con fotos o te viene bien verlo?`
  );
}
