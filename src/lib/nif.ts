/** Validación de DNI, NIE y CIF españoles (formato y letra/dígito de control). */
const LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';

export function normalizeNif(input: string): string {
  return input.toUpperCase().replace(/[\s.-]/g, '');
}

function validDni(v: string): boolean {
  const m = /^(\d{8})([A-Z])$/.exec(v);
  return !!m && LETTERS[Number(m[1]) % 23] === m[2];
}

function validNie(v: string): boolean {
  const m = /^([XYZ])(\d{7})([A-Z])$/.exec(v);
  if (!m) return false;
  const prefix = { X: '0', Y: '1', Z: '2' }[m[1] as 'X' | 'Y' | 'Z'];
  return LETTERS[Number(prefix + m[2]) % 23] === m[3];
}

function validCif(v: string): boolean {
  const m = /^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/.exec(v);
  if (!m) return false;
  const digits = m[2];
  let sumEven = 0;
  let sumOdd = 0;
  for (let i = 0; i < 7; i++) {
    const d = Number(digits[i]);
    if (i % 2 === 1) sumEven += d;
    else {
      const x = d * 2;
      sumOdd += Math.floor(x / 10) + (x % 10);
    }
  }
  const control = (10 - ((sumEven + sumOdd) % 10)) % 10;
  const letter = 'JABCDEFGHI'[control];
  const c = m[3];
  const first = m[1];
  if ('PQRSNW'.includes(first)) return c === letter;
  if ('ABEH'.includes(first)) return c === String(control);
  return c === String(control) || c === letter;
}

export type NifKind = 'DNI' | 'NIE' | 'CIF';

export function nifKind(input: string): NifKind | null {
  const v = normalizeNif(input);
  if (validDni(v)) return 'DNI';
  if (validNie(v)) return 'NIE';
  if (validCif(v)) return 'CIF';
  return null;
}

export function isValidNif(input: string): boolean {
  return nifKind(input) !== null;
}
