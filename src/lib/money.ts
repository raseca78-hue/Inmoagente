/**
 * Dinero en céntimos enteros. Acepta formato español ("250.000", "1.250,50")
 * y también punto decimal ("1250.50").
 */
export type ParseResult =
  | { ok: true; cents: number | undefined }
  | { ok: false; error: string };

const MAX_CENTS = 100_000_000_000_00; // 100.000 millones de euros

export function parseEurosToCents(input: string, opts: { required?: boolean } = {}): ParseResult {
  const raw = input.trim().replace(/\s|€/g, '');
  if (raw === '') {
    return opts.required ? { ok: false, error: 'Indica un importe.' } : { ok: true, cents: undefined };
  }
  if (raw.startsWith('-')) return { ok: false, error: 'El importe no puede ser negativo.' };

  let normalized: string;
  if (raw.includes(',')) {
    // Formato español: puntos = miles, coma = decimales
    if ((raw.match(/,/g) ?? []).length > 1) return { ok: false, error: 'Importe no válido.' };
    normalized = raw.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) {
    // "250.000" → miles
    normalized = raw.replace(/\./g, '');
  } else {
    normalized = raw;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return { ok: false, error: 'Importe no válido.' };

  const [ints, decs = ''] = normalized.split('.');
  const cents = Number(ints) * 100 + Number((decs + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) return { ok: false, error: 'Importe demasiado grande.' };
  return { ok: true, cents };
}

const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' } as Intl.NumberFormatOptions);
const eurNoDecimals = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
  useGrouping: 'always',
} as Intl.NumberFormatOptions);

/** "250.000 €" si no hay céntimos, "1.250,50 €" si los hay. Espacios normales para que el PDF los muestre bien. */
export function formatCents(cents: number): string {
  const text = cents % 100 === 0 ? eurNoDecimals.format(cents / 100) : eur.format(cents / 100);
  return text.replace(/ | /g, ' ');
}

/** Para rellenar campos de formulario: 250000 → "250000", 125050 → "1250,50". */
export function centsToInput(cents: number | undefined): string {
  if (cents === undefined) return '';
  const euros = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? String(euros) : `${euros},${String(rest).padStart(2, '0')}`;
}

/** Número positivo opcional con decimales (m², %). */
export function parsePositiveNumber(
  input: string,
  opts: { required?: boolean; max?: number; integer?: boolean; label?: string } = {},
): { ok: true; value: number | undefined } | { ok: false; error: string } {
  const label = opts.label ?? 'El valor';
  const raw = input.trim().replace(',', '.');
  if (raw === '') return opts.required ? { ok: false, error: `${label} es obligatorio.` } : { ok: true, value: undefined };
  if (raw.startsWith('-')) return { ok: false, error: `${label} no puede ser negativo.` };
  const re = opts.integer ? /^\d+$/ : /^\d+(\.\d+)?$/;
  if (!re.test(raw)) return { ok: false, error: `${label} no es un número válido.` };
  const value = Number(raw);
  if (opts.max !== undefined && value > opts.max) return { ok: false, error: `${label} es demasiado grande.` };
  return { ok: true, value };
}

/** Precio de un piso tal como se enseña: «250.000 €» o «900 €/mes» si es de alquiler. */
export function precioPiso(p: { precioCents?: number; operacion?: 'venta' | 'alquiler' }): string {
  return p.precioCents === undefined ? '' : `${formatCents(p.precioCents)}${p.operacion === 'alquiler' ? '/mes' : ''}`;
}
