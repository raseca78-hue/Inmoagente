import { describe, expect, it } from 'vitest';
import { centsToInput, formatCents, parseEurosToCents, parsePositiveNumber } from '../../src/lib/money';
import { isValidNif, nifKind } from '../../src/lib/nif';
import { formatDateTime, isoToLocalInput, localInputToIso } from '../../src/lib/dates';
import { SignatureModel } from '../../src/lib/signature';
import { checkEmail, checkNif, checkPhone } from '../../src/lib/validation';

describe('money', () => {
  it.each([
    ['250000', 25_000_000],
    ['250.000', 25_000_000],
    ['1.250,50', 125_050],
    ['1250,5', 125_050],
    ['1250.50', 125_050],
    ['  300 000 € ', 30_000_000],
    ['0', 0],
  ])('parse %s', (input, cents) => {
    expect(parseEurosToCents(input)).toEqual({ ok: true, cents });
  });

  it('rechaza negativos, texto y formatos raros', () => {
    expect(parseEurosToCents('-5').ok).toBe(false);
    expect(parseEurosToCents('abc').ok).toBe(false);
    expect(parseEurosToCents('1,2,3').ok).toBe(false);
    expect(parseEurosToCents('12.5.6').ok).toBe(false);
    expect(parseEurosToCents('1,234').ok).toBe(false);
    expect(parseEurosToCents('99999999999999999').ok).toBe(false);
  });

  it('vacío: opcional u obligatorio', () => {
    expect(parseEurosToCents('')).toEqual({ ok: true, cents: undefined });
    expect(parseEurosToCents('', { required: true }).ok).toBe(false);
  });

  it('formatea en español', () => {
    expect(formatCents(25_000_000)).toBe('250.000 €');
    expect(formatCents(125_050)).toBe('1.250,50 €');
    expect(formatCents(150_000)).toBe('1.500 €');
    expect(formatCents(0)).toBe('0 €');
  });

  it('ida y vuelta con el formulario', () => {
    for (const c of [0, 5, 125_050, 25_000_000]) {
      const r = parseEurosToCents(centsToInput(c));
      expect(r).toEqual({ ok: true, cents: c });
    }
  });

  it('números positivos', () => {
    expect(parsePositiveNumber('75,5')).toEqual({ ok: true, value: 75.5 });
    expect(parsePositiveNumber('3', { integer: true })).toEqual({ ok: true, value: 3 });
    expect(parsePositiveNumber('3.5', { integer: true }).ok).toBe(false);
    expect(parsePositiveNumber('-1').ok).toBe(false);
    expect(parsePositiveNumber('100', { max: 50 }).ok).toBe(false);
    expect(parsePositiveNumber('', { required: true }).ok).toBe(false);
  });
});

describe('NIF', () => {
  it('DNI con letra correcta', () => {
    expect(nifKind('12345678Z')).toBe('DNI');
    expect(nifKind('12.345.678-z')).toBe('DNI');
    expect(isValidNif('12345678A')).toBe(false);
  });
  it('NIE', () => {
    expect(nifKind('X1234567L')).toBe('NIE');
    expect(nifKind('Y1234567X')).toBe('NIE');
    expect(isValidNif('X1234567A')).toBe(false);
  });
  it('CIF', () => {
    expect(nifKind('B12345674')).toBe('CIF');
    expect(nifKind('A58818501')).toBe('CIF');
    expect(isValidNif('B12345670')).toBe(false);
  });
  it('basura', () => {
    expect(isValidNif('')).toBe(false);
    expect(isValidNif('1234')).toBe(false);
    expect(isValidNif('ñ<script>')).toBe(false);
  });
});

describe('validación', () => {
  it('email, teléfono y NIF', () => {
    expect(checkEmail('')).toBeUndefined();
    expect(checkEmail('a@b.es')).toBeUndefined();
    expect(checkEmail('a@b')).toBeDefined();
    expect(checkPhone('+34 600 123 456')).toBeUndefined();
    expect(checkPhone('123')).toBeDefined();
    expect(checkNif('', true)).toBeDefined();
    expect(checkNif('')).toBeUndefined();
    expect(checkNif('12345678Z')).toBeUndefined();
  });
});

describe('fechas en Europe/Madrid', () => {
  it('invierno (UTC+1) y verano (UTC+2)', () => {
    expect(localInputToIso('2026-11-28T17:00')).toBe('2026-11-28T16:00:00.000Z');
    expect(localInputToIso('2026-07-15T17:00')).toBe('2026-07-15T15:00:00.000Z');
  });
  it('ida y vuelta, incluido cambio de hora y fin de año', () => {
    for (const v of ['2026-03-29T03:30', '2026-10-25T01:30', '2026-12-31T23:59', '2027-01-01T00:00']) {
      expect(isoToLocalInput(localInputToIso(v)!)).toBe(v);
    }
  });
  it('rechaza valores mal formados', () => {
    expect(localInputToIso('ayer')).toBeNull();
  });
  it('formato legible', () => {
    expect(formatDateTime('2026-11-28T16:00:00.000Z')).toBe('28 de noviembre de 2026 a las 17:00');
  });
});

describe('firma', () => {
  it('un toque no es una firma', () => {
    const s = new SignatureModel();
    s.begin({ x: 10, y: 10 });
    s.extend({ x: 12, y: 11 });
    expect(s.isValid()).toBe(false);
  });
  it('un trazo largo sí', () => {
    const s = new SignatureModel();
    s.begin({ x: 0, y: 0 });
    s.extend({ x: 50, y: 0 });
    s.begin({ x: 0, y: 10 });
    s.extend({ x: 40, y: 40 });
    expect(s.inkLength()).toBeCloseTo(100);
    expect(s.isValid()).toBe(true);
    expect(s.bounds()).toEqual({ minX: 0, minY: 0, maxX: 50, maxY: 40 });
    s.clear();
    expect(s.isValid()).toBe(false);
    expect(s.bounds()).toBeNull();
  });
  it('ignora puntos repetidos y extend sin begin', () => {
    const s = new SignatureModel();
    s.extend({ x: 1, y: 1 });
    expect(s.strokes).toHaveLength(0);
    s.begin({ x: 1, y: 1 });
    s.extend({ x: 1, y: 1 });
    expect(s.strokes[0]).toHaveLength(1);
  });
});
