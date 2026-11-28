import { parseEurosToCents, parsePositiveNumber } from './money';
import type { Fees } from './types';

export type FeesMode = Fees['tipo'];

/** Convierte lo escrito en el formulario en honorarios, o un mensaje de error. */
export function parseFees(mode: FeesMode, value: string): { ok: true; fees: Fees } | { ok: false; error: string } {
  if (mode === 'ninguno') return { ok: true, fees: { tipo: 'ninguno' } };
  if (mode === 'porcentaje') {
    const r = parsePositiveNumber(value, { required: true, max: 20, label: 'El porcentaje' });
    if (!r.ok) return r;
    if (!r.value) return { ok: false, error: 'El porcentaje debe ser mayor que 0.' };
    return { ok: true, fees: { tipo: 'porcentaje', porcentaje: r.value } };
  }
  const r = parseEurosToCents(value, { required: true });
  if (!r.ok) return r;
  if (!r.cents) return { ok: false, error: 'El importe debe ser mayor que 0.' };
  return { ok: true, fees: { tipo: 'fijo', importeCents: r.cents } };
}
