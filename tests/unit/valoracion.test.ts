import { describe, expect, it } from 'vitest';
import { InmoDB } from '../../src/db/db';
import { deleteProperty, saveProperty } from '../../src/db/repo';
import { getValoracion, saveValoracion } from '../../src/db/valoraciones';
import { exportAll, importAll, parseBackup } from '../../src/db/backup';
import { busquedasPortales, calcularValoracion, redondear } from '../../src/lib/valoracion';
import { buildValoracionPdf } from '../../src/lib/valoracion-pdf';
import type { Testigo } from '../../src/lib/types';

const T = (precio: number, m2: number, comparado: Testigo['comparado'] = 'similar'): Testigo => ({ id: `${precio}-${m2}`, origen: 'Idealista', precioCents: precio * 100, m2, comparado });

describe('cálculo', () => {
  it('mediana del €/m², redondeo y horquilla con 3 testigos', () => {
    // 2.000, 2.200 y 2.400 €/m² → mediana 2.200; 100 m² → 220.000
    const r = calcularValoracion({ operacion: 'venta', m2: 100, descuentoPct: 0, testigos: [T(200_000, 100), T(220_000, 100), T(240_000, 100)] })!;
    expect(r.eurM2Cents).toBe(220_000);
    expect(r.valorCents).toBe(22_000_000);
    expect([r.minCents, r.maxCents]).toEqual([20_000_000, 24_000_000]);
  });
  it('ajustes por mejor/peor y rebaja por negociar', () => {
    const r = calcularValoracion({ operacion: 'venta', m2: 100, descuentoPct: 5, testigos: [T(200_000, 100, 'mejor'), T(200_000, 100, 'peor'), T(200_000, 100)] })!;
    // 2.000 × (0,9 | 1,1 | 1) × 0,95 → 1.710 | 2.090 | 1.900 → mediana 1.900 → 190.000
    expect(r.valorCents).toBe(19_000_000);
    expect(r.minCents).toBe(17_100_000);
  });
  it('descarta testigos atípicos si quedan al menos 3, y usa percentiles con 5 o más', () => {
    const r = calcularValoracion({ operacion: 'venta', m2: 80, descuentoPct: 0, testigos: [T(160_000, 80), T(168_000, 80), T(176_000, 80), T(184_000, 80), T(400_000, 80)] })!;
    expect(r.testigos.find((t) => t.testigo.precioCents === 40_000_000)!.atipico).toBe(true);
    expect(r.usados).toBe(4);
    expect(r.valorCents).toBe(17_200_000);
  });
  it('alquiler: redondea a 10 €', () => {
    const r = calcularValoracion({ operacion: 'alquiler', m2: 90, descuentoPct: 0, testigos: [T(700, 100), T(650, 80), T(800, 95)] })!;
    expect(r.valorCents % 1000).toBe(0);
    expect(redondear(64_567, 'alquiler')).toBe(65_000);
  });
  it('sin datos suficientes no calcula', () => {
    expect(calcularValoracion({ operacion: 'venta', m2: 100, descuentoPct: 0, testigos: [T(1, 1), T(2, 2)] })).toBeNull();
    expect(calcularValoracion({ operacion: 'venta', m2: 0, descuentoPct: 0, testigos: [T(1, 1), T(2, 2), T(3, 3)] })).toBeNull();
    expect(calcularValoracion({ operacion: 'venta', m2: 50, descuentoPct: 0, testigos: [T(1, 1), T(2, 2), { ...T(3, 3), m2: 0 }] })).toBeNull();
  });
  it('búsquedas en portales filtradas', () => {
    const b = busquedasPortales({ operacion: 'alquiler', tipo: 'Casa', localidad: 'Facinas', habitaciones: 3, m2: 120 });
    expect(b.map((x) => x.portal)).toEqual(['Idealista', 'Fotocasa', 'pisos.com', 'Habitaclia']);
    expect(decodeURIComponent(b[0].url)).toContain('site:idealista.com alquiler casa Facinas 3 habitaciones 120 m²');
  });
});

describe('guardar y PDF', () => {
  it('una valoración por piso, se sustituye al guardar, entra en la copia y se borra con el piso', async () => {
    const db = new InmoDB(`test-${crypto.randomUUID()}`);
    await db.open();
    const id = await saveProperty(db, { titulo: 'Casa', tipo: 'Casa', direccion: 'Calle Luna 6', localidad: 'Facinas', descripcion: '', propietario: { nombre: '', dni: '', telefono: '', email: '' } });
    await saveValoracion(db, id, { operacion: 'venta', m2: 100, descuentoPct: 5, notas: '', testigos: [T(200_000, 100)] });
    await saveValoracion(db, id, { operacion: 'venta', m2: 100, descuentoPct: 5, notas: 'Reformada', testigos: [T(200_000, 100), T(210_000, 100), T(190_000, 100)] });
    expect(await db.valoraciones.count()).toBe(1);
    const v = (await getValoracion(db, id))!;
    expect(v.testigos).toHaveLength(3);
    await expect(saveValoracion(db, id, { operacion: 'venta', m2: 0, descuentoPct: 0, notas: '', testigos: [] })).rejects.toThrow(/metros/);
    const r = calcularValoracion(v)!;
    const p = (await db.properties.get(id))!;
    const pdf = buildValoracionPdf(p, v, r, { nombreComercial: 'Inmobiliaria Ejemplo', titular: 'Rafael Prueba', nif: '', direccion: '', localidad: '', telefono: '600111222', email: '' });
    expect(pdf.getNumberOfPages()).toBe(1);
    const backup = parseBackup(JSON.stringify(await exportAll(db)));
    expect(backup.valoraciones).toHaveLength(1);
    await deleteProperty(db, id);
    expect(await db.valoraciones.count()).toBe(0);
    const db2 = new InmoDB(`test-${crypto.randomUUID()}`);
    await importAll(db2, backup);
    expect(await db2.valoraciones.count()).toBe(1);
  });
});
