import { isValidNif } from './nif';

export type FieldErrors = Record<string, string>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[\d\s()-]{9,20}$/;

export function checkEmail(v: string): string | undefined {
  return v.trim() && !EMAIL_RE.test(v.trim()) ? 'Email no válido.' : undefined;
}

export function checkPhone(v: string): string | undefined {
  return v.trim() && !PHONE_RE.test(v.trim()) ? 'Teléfono no válido.' : undefined;
}

export function checkNif(v: string, required = false): string | undefined {
  if (!v.trim()) return required ? 'Indica el DNI, NIE o CIF.' : undefined;
  return isValidNif(v) ? undefined : 'DNI, NIE o CIF no válido: revisa números y letra.';
}

export function clean(errors: Record<string, string | undefined>): FieldErrors {
  const out: FieldErrors = {};
  for (const [k, v] of Object.entries(errors)) if (v) out[k] = v;
  return out;
}
