import { beforeEach, describe, expect, it } from 'vitest';
import { InmoDB } from '../../src/db/db';
import { actividadesDe, addActividad, marcarHecho, posponer, proximosRecordatorios, recordatoriosPendientes } from '../../src/db/actividades';
import { deleteBuyer, saveBuyer, saveProperty } from '../../src/db/repo';
import { exportAll, importAll, parseBackup } from '../../src/db/backup';
import { addDays, diaText, todayMadrid } from '../../src/lib/dates';

let db: InmoDB;
let buyerId: string;
let propertyId: string;
beforeEach(async () => {
  db = new InmoDB(`test-${crypto.randomUUID()}`);
  await db.open();
  buyerId = await saveBuyer(db, { nombre: 'Lucía Gómez Ruiz', dni: '', telefono: '611222333', email: '', zonas: '', notas: '' });
  propertyId = await saveProperty(db, { titulo: 'Casa', tipo: 'Casa', direccion: 'Calle Luna 6', localidad: 'Facinas', descripcion: '', propietario: { nombre: 'Pedro', dni: '', telefono: '622333444', email: '' } });
});

describe('fechas', () => {
  it('hoy en Madrid y días relativos', () => {
    expect(todayMadrid(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01'); // ya es año nuevo en Madrid
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28'); // cambio de hora
    expect(diaText('2026-12-10', '2026-12-10')).toBe('hoy');
    expect(diaText('2026-12-11', '2026-12-10')).toBe('mañana');
    expect(diaText('2026-12-09', '2026-12-10')).toBe('ayer');
  });
});

describe('seguimiento', () => {
  it('apunta, lista del más nuevo al más antiguo y valida', async () => {
    await addActividad(db, { tipo: 'llamada', texto: 'Primera llamada', buyerId, fecha: '2026-12-01T10:00:00Z' });
    await addActividad(db, { tipo: 'visita', texto: 'Visita a la casa', buyerId, fecha: '2026-12-05T10:00:00Z' });
    expect((await actividadesDe(db, { buyerId })).map((a) => a.texto)).toEqual(['Visita a la casa', 'Primera llamada']);
    await expect(addActividad(db, { tipo: 'nota', texto: '  ' })).rejects.toThrow(/cliente o de un piso/);
    await expect(addActividad(db, { tipo: 'nota', texto: '', buyerId })).rejects.toThrow(/qué ha pasado/);
    await expect(addActividad(db, { tipo: 'nota', texto: 'x', buyerId: 'no-existe' })).rejects.toThrow(/ya no existe/);
  });
  it('recordatorios de hoy y atrasados; hecho y posponer', async () => {
    const hoy = '2026-12-10';
    const a = await addActividad(db, { tipo: 'llamada', texto: 'x', buyerId, recordarEl: '2026-12-08', siguiente: 'Llamar otra vez' });
    const b = await addActividad(db, { tipo: 'nota', texto: 'y', propertyId, recordarEl: hoy });
    await addActividad(db, { tipo: 'nota', texto: 'z', propertyId, recordarEl: '2026-12-15' });
    await addActividad(db, { tipo: 'nota', texto: 'sin recordatorio', propertyId });
    expect((await recordatoriosPendientes(db, hoy)).map((x) => x.id).sort()).toEqual([a, b].sort());
    expect((await proximosRecordatorios(db, hoy)).map((x) => x.texto)).toEqual(['z']);
    await marcarHecho(db, a);
    await posponer(db, b, 1, hoy);
    expect(await recordatoriosPendientes(db, hoy)).toEqual([]);
    expect((await recordatoriosPendientes(db, '2026-12-11')).map((x) => x.id)).toEqual([b]);
  });
  it('al borrar el cliente se borra su historial; la copia de seguridad lo incluye', async () => {
    await addActividad(db, { tipo: 'oferta', texto: 'Ofrece 170.000', buyerId });
    await addActividad(db, { tipo: 'nota', texto: 'Del piso', propertyId });
    const backup = parseBackup(JSON.stringify(await exportAll(db)));
    expect(backup.actividades).toHaveLength(2);
    await deleteBuyer(db, buyerId);
    expect(await db.actividades.count()).toBe(1);
    const db2 = new InmoDB(`test-${crypto.randomUUID()}`);
    await importAll(db2, backup);
    expect(await db2.actividades.count()).toBe(2);
  });
});
