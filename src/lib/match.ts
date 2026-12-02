import type { Buyer, Property } from './types';

export function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export interface Match {
  /** Cuántos criterios del comprador se han podido comprobar y se cumplen. */
  criterios: number;
  motivos: string[];
}

/**
 * Comprueba si un piso encaja con lo que busca un comprador. Devuelve null si no encaja.
 * Un criterio que el comprador o el piso no tienen apuntado no descarta, pero tampoco puntúa;
 * sin ningún criterio comprobable no se propone (si no, todo encajaría con todo).
 */
export function matchBuyerProperty(b: Buyer, p: Property): Match | null {
  if ((b.operacion ?? 'venta') !== (p.operacion ?? 'venta')) return null;
  const motivos: string[] = [];

  if (b.presupuestoMaxCents !== undefined && p.precioCents !== undefined) {
    if (p.precioCents > b.presupuestoMaxCents) return null;
    motivos.push('dentro del presupuesto');
  }
  if (b.habMin !== undefined && p.habitaciones !== undefined) {
    if (p.habitaciones < b.habMin) return null;
    motivos.push('habitaciones suficientes');
  }
  const zonas = b.zonas.split(/[,;/]|\sy\s/).map(norm).filter(Boolean);
  const lugar = norm(`${p.localidad} ${p.direccion}`);
  if (zonas.length > 0 && lugar) {
    if (!zonas.some((z) => lugar.includes(z))) return null;
    motivos.push('en la zona');
  }
  return motivos.length > 0 ? { criterios: motivos.length, motivos } : null;
}

export function buyersForProperty(buyers: Buyer[], p: Property): { buyer: Buyer; match: Match }[] {
  return buyers
    .map((buyer) => ({ buyer, match: matchBuyerProperty(buyer, p) }))
    .filter((x): x is { buyer: Buyer; match: Match } => x.match !== null)
    .sort((a, b) => b.match.criterios - a.match.criterios);
}

export function propertiesForBuyer(props: Property[], b: Buyer): { property: Property; match: Match }[] {
  return props
    .map((property) => ({ property, match: matchBuyerProperty(b, property) }))
    .filter((x): x is { property: Property; match: Match } => x.match !== null)
    .sort((a, b2) => b2.match.criterios - a.match.criterios);
}

/** Enlace de WhatsApp con mensaje; null si el teléfono no sirve. */
export function whatsappUrl(phone: string, text: string): string | null {
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 9) d = `34${d}`;
  if (d.length < 10 || d.length > 15) return null;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}
