import { beforeEach, describe, expect, it } from 'vitest';
import { InmoDB } from '../../src/db/db';
import { saveCita, marcarCita } from '../../src/db/citas';
import { deleteBuyer, deleteProperty, saveBuyer, saveProperty } from '../../src/db/repo';
import { citaIcs, diaDe, horaDe, inicioDia, mensajeCita, semanaDe, solapadas, tituloCita } from '../../src/lib/agenda';
import { exportAll, importAll, parseBackup } from '../../src/db/backup';
import type { Cita } from '../../src/lib/types';

let db: InmoDB;
let propertyId: string;
let buyerId: string;
const base = { tipo: 'visita' as const, titulo: '', inicio: '2026-12-18T16:30:00.000Z', duracionMin: 30, lugar: 'Calle Luna 6, Facinas', notas: '' };
const cita: Cita = { ...base, id: 'c1', hecha: 0, createdAt: '', updatedAt: '' };
beforeEach(async () => {
  db = new InmoDB(`test-${crypto.randomUUID()}`);
  await db.open();
  buyerId = await saveBuyer(db, { nombre: 'Lucía Gómez', dni: '', telefono: '611222333', email: '', zonas: '', notas: '' });
  propertyId = await saveProperty(db, { titulo: 'Casa en Facinas', tipo: 'Casa', direccion: 'Calle Luna 6', localidad: 'Facinas', descripcion: '', propietario: { nombre: 'Pedro', dni: '', telefono: '', email: '' } });
});

describe('agenda: fechas en hora de Madrid', () => {
  it('día y hora, también en el cambio de hora y en Nochevieja', () => {
    expect([diaDe(base.inicio), horaDe(base.inicio)]).toEqual(['2026-12-18', '17:30']);
    expect(diaDe('2026-12-31T23:30:00Z')).toBe('2027-01-01');
    expect(inicioDia('2026-12-18')).toBe('2026-12-17T23:00:00.000Z');
    expect(inicioDia('2026-07-01')).toBe('2026-06-30T22:00:00.000Z');
    expect(inicioDia('2027-03-29')).toBe('2027-03-28T22:00:00.000Z'); // día siguiente al cambio a horario de verano
  });
  it('semana de lunes a domingo, también a caballo de dos años', () => {
    expect(semanaDe('2026-12-20')).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
    expect(semanaDe('2027-01-01')[0]).toBe('2026-12-28');
    expect(semanaDe('2026-12-14')[0]).toBe('2026-12-14');
  });
});

describe('agenda: títulos, solapes y mensaje', () => {
  it('título escrito o compuesto', () => {
    expect(tituloCita(base, { titulo: 'Casa' }, { nombre: 'Lucía' })).toBe('Visita: Casa · Lucía');
    expect(tituloCita({ tipo: 'captacion', titulo: '' })).toBe('Captación');
    expect(tituloCita({ tipo: 'otra', titulo: ' Notaría ' }, { titulo: 'Casa' })).toBe('Notaría');
  });
  it('solapes: las seguidas no se pisan, las hechas no cuentan, ni ella misma', () => {
    const a = { id: 'a', inicio: '2026-12-18T16:45:00Z', duracionMin: 30, hecha: 0 as const };
    const b = { id: 'b', inicio: '2026-12-18T17:00:00Z', duracionMin: 30, hecha: 0 as const };
    const c = { id: 'c', inicio: '2026-12-18T16:30:00Z', duracionMin: 60, hecha: 1 as const };
    expect(solapadas(base, [a, b, c]).map((x) => x.id)).toEqual(['a']);
    expect(solapadas({ ...a }, [a])).toEqual([]);
  });
  it('mensaje de WhatsApp: la dirección solo si se pide', () => {
    const o = { nombre: 'Lucía Gómez', agente: 'RSC Inmobiliaria', piso: 'Casa en Facinas' };
    expect(mensajeCita(cita, { ...o, conLugar: false })).toBe('Hola Lucía, soy RSC Inmobiliaria. Le confirmo la visita a «Casa en Facinas» el viernes, 18 de diciembre a las 17:30. ¿Le viene bien?');
    expect(mensajeCita(cita, { ...o, conLugar: true })).toContain('a las 17:30, en Calle Luna 6, Facinas.');
  });
});

describe('archivo de calendario', () => {
  it('formato correcto, con escapes, aviso y líneas cortas', () => {
    const ics = citaIcs({ ...cita, notas: 'Llevar llaves; preguntar por Ana, la vecina\nÁtico ñoño '.repeat(4) }, 'Visita: Casa, Facinas', '2026-12-17T10:00:00.000Z');
    const lines = ics.split('\r\n');
    expect(lines).toContain('DTSTART:20261218T163000Z');
    expect(lines).toContain('DTEND:20261218T170000Z');
    expect(lines).toContain('SUMMARY:Visita: Casa\\, Facinas');
    expect(lines).toContain('TRIGGER:-PT60M');
    expect(Math.max(...lines.map((l) => new TextEncoder().encode(l).length))).toBeLessThanOrEqual(75);
    expect(ics.replace(/\r\n /g, '')).toContain('Llevar llaves\\; preguntar por Ana\\, la vecina\\nÁtico ñoño');
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
  });
});

describe('agenda: base de datos', () => {
  it('valida, guarda y cambia sin perder «hecha»', async () => {
    await expect(saveCita(db, base)).rejects.toThrow(/piso o un cliente/);
    await expect(saveCita(db, { ...base, titulo: 'x', inicio: 'nada' })).rejects.toThrow(/día y la hora/);
    await expect(saveCita(db, { ...base, propertyId: 'no' })).rejects.toThrow(/ya no existe/);
    const id = await saveCita(db, { ...base, propertyId, buyerId });
    await marcarCita(db, id, true);
    await saveCita(db, { ...base, titulo: 'Otra cosa' }, id);
    const c = (await db.citas.get(id))!;
    expect(c).toMatchObject({ titulo: 'Otra cosa', hecha: 1 });
    expect(c.propertyId).toBeUndefined();
  });
  it('borrar el piso o el cliente deja la cita con sus nombres', async () => {
    const id = await saveCita(db, { ...base, propertyId, buyerId });
    await deleteProperty(db, propertyId);
    await deleteBuyer(db, buyerId);
    const c = (await db.citas.get(id))!;
    expect(c.titulo).toBe('Casa en Facinas · Lucía Gómez');
    expect(c.propertyId ?? c.buyerId).toBeUndefined();
  });
  it('va en la copia de seguridad', async () => {
    await saveCita(db, { ...base, propertyId });
    const b = parseBackup(JSON.stringify(await exportAll(db)));
    const otra = new InmoDB(`test-${crypto.randomUUID()}`);
    await importAll(otra, b);
    expect(await otra.citas.toArray()).toEqual(await db.citas.toArray());
    expect(() => parseBackup(JSON.stringify({ ...b, citas: [{ id: 'x', inicio: 'mal' }] }))).toThrow(/dañada/);
  });
});
