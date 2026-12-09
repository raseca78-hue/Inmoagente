/**
 * Valoración orientativa por comparación (método de testigos): precio por m² de inmuebles parecidos,
 * ajustado por cómo son frente al que se valora y por lo que suele bajar el precio al negociar.
 * No es una tasación oficial (Orden ECO/805/2003). Lógica pura, en céntimos.
 */
import type { Testigo } from './types';

/** Ajuste de cada testigo según cómo es frente al piso que se valora. */
export const AJUSTE: Record<Testigo['comparado'], number> = { peor: 0.1, similar: 0, mejor: -0.1 };

export const MIN_TESTIGOS = 3;

export interface TestigoCalculado {
  testigo: Testigo;
  /** € (céntimos) por m² después de ajustes. */
  eurM2Cents: number;
  /** Se aparta más de un 35 % de la mediana: probablemente no es comparable. */
  atipico: boolean;
}

export interface ResultadoValoracion {
  testigos: TestigoCalculado[];
  /** Testigos usados (sin los atípicos, si quedan al menos 3). */
  usados: number;
  eurM2Cents: number;
  valorCents: number;
  minCents: number;
  maxCents: number;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Percentil con interpolación lineal (p entre 0 y 1). */
function percentile(xs: number[], p: number): number {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 1) return s[0];
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

/** Redondea a 1.000 € (venta) o 10 € (alquiler), en céntimos. */
export function redondear(cents: number, operacion: 'venta' | 'alquiler'): number {
  const step = operacion === 'venta' ? 100_000 : 1_000;
  return Math.round(cents / step) * step;
}

export function validateTestigo(t: Pick<Testigo, 'precioCents' | 'm2'>): string | null {
  if (!Number.isSafeInteger(t.precioCents) || t.precioCents <= 0) return 'Indica el precio del testigo.';
  if (!(t.m2 > 0) || t.m2 > 100_000) return 'Indica los metros del testigo.';
  return null;
}

/**
 * Calcula el valor. Devuelve null si hay menos de 3 testigos válidos o faltan los metros del piso.
 * Valor = mediana del €/m² ajustado × m² del piso; rango = percentiles 25 y 75 (mín. y máx. con menos de 5 testigos).
 */
export function calcularValoracion(
  v: { operacion: 'venta' | 'alquiler'; m2: number; testigos: Testigo[]; descuentoPct: number },
): ResultadoValoracion | null {
  if (!(v.m2 > 0)) return null;
  const validos = v.testigos.filter((t) => !validateTestigo(t));
  if (validos.length < MIN_TESTIGOS) return null;
  const desc = Math.min(Math.max(v.descuentoPct, 0), 50) / 100;
  const raw = validos.map((t) => ({ testigo: t, eurM2: (t.precioCents / t.m2) * (1 + AJUSTE[t.comparado]) * (1 - desc) }));
  const med = median(raw.map((r) => r.eurM2));
  const testigos: TestigoCalculado[] = raw.map((r) => ({ testigo: r.testigo, eurM2Cents: Math.round(r.eurM2), atipico: Math.abs(r.eurM2 - med) / med > 0.35 }));
  const buenos = testigos.filter((t) => !t.atipico);
  const base = (buenos.length >= MIN_TESTIGOS ? buenos : testigos).map((t) => t.eurM2Cents);
  const eurM2 = median(base);
  const lo = base.length >= 5 ? percentile(base, 0.25) : Math.min(...base);
  const hi = base.length >= 5 ? percentile(base, 0.75) : Math.max(...base);
  return {
    testigos, usados: base.length, eurM2Cents: Math.round(eurM2),
    valorCents: redondear(eurM2 * v.m2, v.operacion), minCents: redondear(lo * v.m2, v.operacion), maxCents: redondear(hi * v.m2, v.operacion),
  };
}

/** Búsquedas en los portales ya filtradas por tipo, operación, localidad, habitaciones y metros. */
export function busquedasPortales(p: { operacion: 'venta' | 'alquiler'; tipo: string; localidad: string; habitaciones?: number; m2?: number }): { portal: string; url: string }[] {
  const partes = [
    p.operacion === 'venta' ? 'venta' : 'alquiler', p.tipo.toLowerCase(), p.localidad.trim(),
    p.habitaciones ? `${p.habitaciones} habitaciones` : '', p.m2 ? `${Math.round(p.m2)} m²` : '',
  ].filter(Boolean).join(' ');
  return [
    { portal: 'Idealista', site: 'idealista.com' },
    { portal: 'Fotocasa', site: 'fotocasa.es' },
    { portal: 'pisos.com', site: 'pisos.com' },
    { portal: 'Habitaclia', site: 'habitaclia.com' },
  ].map(({ portal, site }) => ({ portal, url: `https://www.google.com/search?q=${encodeURIComponent(`site:${site} ${partes}`)}` }));
}
