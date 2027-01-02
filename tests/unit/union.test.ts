import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { importAll, parseBackup } from '../../src/db/backup';
import { InmoDB, SCHEMA_VERSION } from '../../src/db/db';
import { addActividad } from '../../src/db/actividades';
import { saveCita } from '../../src/db/citas';
import { createContrato } from '../../src/db/contratos';
import { saveBuyer, saveProperty } from '../../src/db/repo';
import { mesDe } from '../../src/lib/agenda';
import { calcularAvisos } from '../../src/lib/avisos';
import { buildFicha } from '../../src/lib/ficha';
import { matchPropertyBuyer } from '../../src/lib/matching';
import { PUENTE_URL, rutaDeEnlace, WEB_URL } from '../../src/lib/nativo';
import type { Buyer, Property } from '../../src/lib/types';

const evento = { id: 'e1', titulo: 'Notaría', tipo: 'otro' as const, startsAt: '2026-12-20T09:00:00.000Z', notas: 'Llevar DNI', propertyId: 'p1', createdAt: '2026-12-02', updatedAt: '2026-12-02' };
const V3 = {
  settings: 'id', properties: 'id, updatedAt', photos: 'id, propertyId, [propertyId+orden]', buyers: 'id, nombre, updatedAt',
  documents: 'id, kind, propertyId, buyerId, signedAt, visitAt, solicitudId', attachments: 'id, propertyId, [propertyId+tipo]', solicitudes: 'id, propertyId, createdAt',
};
const V8 = { ...V3, contratos: 'id, kind, propertyId, estado, updatedAt', actividades: 'id, buyerId, propertyId, fecha, [hecho+recordarEl]', valoraciones: 'id, &propertyId, updatedAt', archivos: 'sha256', citas: 'id, inicio, propertyId, buyerId, updatedAt', meta: 'id' };

async function abrir(version: number, tablas: Record<string, string>, datos: Record<string, object[]>) {
  const name = `test-${crypto.randomUUID()}`;
  const vieja = new Dexie(name);
  vieja.version(version).stores(tablas);
  await vieja.open();
  for (const [t, filas] of Object.entries(datos)) await vieja.table(t).bulkAdd(filas);
  vieja.close();
  const db = new InmoDB(name);
  await db.open();
  return db;
}

describe('actualizar sin perder datos', () => {
  it('desde la primera app de iPhone (su versión 4): pisos, documentos y citas', async () => {
    const db = await abrir(4, { ...V3, eventos: 'id, startsAt, propertyId, buyerId' }, {
      properties: [{ id: 'p1', titulo: 'Casa', operacion: 'alquiler', updatedAt: '2026-12-02' }], documents: [{ id: 'd1', kind: 'encargo' }], eventos: [evento],
    });
    expect(db.verno).toBe(SCHEMA_VERSION);
    expect((await db.properties.get('p1'))?.operacion).toBe('alquiler');
    expect(await db.documents.count()).toBe(1);
    expect(await db.citas.toArray()).toEqual([expect.objectContaining({ id: 'e1', titulo: 'Notaría', tipo: 'otra', inicio: evento.startsAt, notas: 'Llevar DNI', hecha: 0 })]);
    expect(await db.contratos.where('estado').equals('firmando').count()).toBe(0); // las tablas nuevas existen
    expect(await db.meta.count()).toBe(0);
  });
  it('desde la web 0.10 (versión 8)', async () => {
    const db = await abrir(8, V8, { citas: [{ id: 'c1', titulo: 'Visita', inicio: '2026-12-20T09:00:00.000Z', updatedAt: '' }], contratos: [{ id: 'k', estado: 'firmado', firmas: [] }] });
    expect([await db.citas.count(), await db.contratos.count()]).toEqual([1, 1]);
  });
  it('restaura una copia hecha con la primera app de iPhone', async () => {
    const db = new InmoDB(`test-${crypto.randomUUID()}`);
    await importAll(db, parseBackup(JSON.stringify({ app: 'inmoagente', schema: 4, exportedAt: '2026-12-02T10:00:00Z', settings: null, properties: [], buyers: [], documents: [], photos: [], eventos: [evento] })));
    expect((await db.citas.get('e1'))?.titulo).toBe('Notaría');
  });
});

describe('venta y alquiler', () => {
  const p = { titulo: 'Casa', localidad: 'Zahara', direccion: '', precioCents: 90_000, operacion: 'alquiler' } as Property;
  const b = { zonas: 'Zahara', nombre: 'Ana' } as Buyer;
  it('no mezcla a quien compra con quien alquila', () => {
    expect(matchPropertyBuyer(p, b)).toBeNull();
    expect(matchPropertyBuyer(p, { ...b, operacion: 'alquiler' })).not.toBeNull();
    expect(matchPropertyBuyer({ ...p, operacion: undefined }, b)).not.toBeNull(); // pisos antiguos: venta
  });
  it('la ficha dice «/mes» y el contrato de alquiler se rellena con la renta', async () => {
    const db = new InmoDB(`test-${crypto.randomUUID()}`);
    const id = await saveProperty(db, { ...p, tipo: 'Casa', descripcion: '', refCatastral: '9872023VH5797S0001WX', propietario: { nombre: '', dni: '', telefono: '', email: '' } });
    const pdf = buildFicha((await db.properties.get(id))!, [], { nombreComercial: 'R', titular: 'R', nif: '', direccion: '', localidad: '', telefono: '', email: '' }, { direccionExacta: false, fecha: '2026-12-17T10:00:00Z' }).output();
    expect(pdf).toContain('/mes');
    expect(pdf).not.toContain('compraventa');
    const c = (await db.contratos.get(await createContrato(db, 'alquiler-vivienda', { propertyId: id })))!;
    expect(c.datos).toMatchObject({ rentaCents: 90_000, refCatastral: '9872023VH5797S0001WX' });
    expect((await db.contratos.get(await createContrato(db, 'arras', { propertyId: id })))!.datos.precioCents).toBeUndefined();
  });
});

describe('avisos del iPhone', () => {
  it('citas una hora antes y recordatorios a las 9; sin lo hecho ni lo pasado', async () => {
    const db = new InmoDB(`test-${crypto.randomUUID()}`);
    const buyerId = await saveBuyer(db, { nombre: 'Lucía', dni: '', telefono: '', email: '', zonas: '', notas: '' });
    const base = { tipo: 'visita' as const, titulo: '', duracionMin: 30, lugar: 'Calle Luna 6', notas: '', buyerId };
    await saveCita(db, { ...base, inicio: '2026-12-18T16:30:00Z' });
    await saveCita(db, { ...base, inicio: '2026-12-16T16:30:00Z' });
    await db.citas.update(await saveCita(db, { ...base, inicio: '2026-12-19T16:30:00Z' }), { hecha: 1 });
    await addActividad(db, { tipo: 'llamada', texto: 'x', buyerId, recordarEl: '2026-12-18', siguiente: 'Llamar' });
    const a = await calcularAvisos(db, Date.parse('2026-12-17T10:00:00Z'));
    expect(a.map((x) => [x.title, x.body, x.at.toISOString()])).toEqual([
      ['Hoy: Lucía', 'Llamar', '2026-12-18T08:00:00.000Z'],
      ['A las 17:30: Visita: Lucía', 'Calle Luna 6', '2026-12-18T15:30:00.000Z'],
    ]);
  });
});

describe('enlaces que abren la app', () => {
  it('solo los de recibir y solo de nuestra dirección', () => {
    expect(rutaDeEnlace(`${WEB_URL}/#/recibir?d=abc_-1`)).toBe('/recibir?d=abc_-1');
    expect(rutaDeEnlace(`${PUENTE_URL}/#/recibir?d=abc_-1`)).toBe('/recibir?d=abc_-1');
    expect(rutaDeEnlace('inmoagente://abrir#/recibir-piso?d=abc')).toBe('/recibir-piso?d=abc');
    expect(rutaDeEnlace('https://malo.com/#/recibir?d=abc')).toBeNull();
    expect(rutaDeEnlace(`${WEB_URL}.malo.com/#/recibir?d=abc`)).toBeNull();
    expect(rutaDeEnlace(`${WEB_URL}/#/ajustes`)).toBeNull();
  });
  it('el mes completo, de lunes a domingo', () => {
    const m = mesDe('2026-12-17');
    expect([m[0], m[m.length - 1], m.length % 7]).toEqual(['2026-11-30', '2027-01-03', 0]);
    expect(mesDe('2027-02-10')).toHaveLength(28);
  });
});
