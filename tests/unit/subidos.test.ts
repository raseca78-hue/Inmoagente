import { beforeEach, describe, expect, it } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { exportAll, importAll, parseBackup } from '../../src/db/backup';
import { avisoCopia, registrarCopia } from '../../src/db/copia';
import { createContrato, firmarEnPersona, prepararParaFirmar, regenerarTexto, saveContrato } from '../../src/db/contratos';
import { InmoDB } from '../../src/db/db';
import { createSignedDocument, deleteBuyer, deleteProperty, getSettings, saveBuyer, saveProperty, saveSettings } from '../../src/db/repo';
import { cambiarSubido, comprobarArchivo, encargosFirmados, guardarSubido, subidosDeCliente, subidosDePiso, validarSubido, venceElDe, type DatosSubido } from '../../src/db/subidos';
import { buildContratoPdf } from '../../src/lib/contrato-pdf';
import { buildEncargo, buildVisita } from '../../src/lib/documents';
import { buildPdf } from '../../src/lib/pdf';
import { enLineas, type Trozo } from '../../src/lib/pdf-texto';
import { buscarCliente, buscarPiso, leerFecha, reconocer } from '../../src/lib/reconocer';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const agente = { nombreComercial: 'RSC Inmobiliaria', titular: 'Rafa Prueba', nif: '11111111H', direccion: '', localidad: 'Tahivilla', telefono: '600000000', email: '' };
const HOY = '2026-12-17';
const pdf = (t: string) => new TextEncoder().encode(t) as Uint8Array<ArrayBuffer>;

async function lineas(ab: ArrayBuffer): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(ab) }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) out.push(...enLineas((await (await doc.getPage(i)).getTextContent()).items as Trozo[]));
  return out;
}

let db: InmoDB;
beforeEach(async () => {
  db = new InmoDB(`test-${crypto.randomUUID()}`);
  await saveSettings(db, { ...(await getSettings(db)), ...agente });
});
const owner = { nombre: 'Ana Pérez Núñez', dni: '87654321X', telefono: '', email: '' };
const piso = (d: InmoDB) => saveProperty(d, { titulo: 'Casa de la Luna', tipo: 'Casa', direccion: 'Calle Luna 6', localidad: 'Facinas', descripcion: '', propietario: owner });

describe('reconocer los PDF de InmoAgente', () => {
  it.each(['alquiler-vivienda', 'arras'] as const)('contrato firmado: %s', async (kind) => {
    const id = await createContrato(db, kind, { propertyId: await piso(db) });
    const b = (await db.contratos.get(id))!;
    const partes = [b.partes[0], { ...b.partes[1], nombre: 'Lucía Gómez de la Torre', dni: '12345678Z' }];
    const datos = { ...b.datos, lugar: 'Tarifa', rentaCents: 50_000, fechaInicio: HOY, precioCents: 9_000_000, arrasCents: 900_000, fechaLimite: '2027-03-01' };
    await saveContrato(db, id, { datos, partes, ...(await regenerarTexto(db, { kind, datos, partes })), textoEditado: false });
    await prepararParaFirmar(db, id);
    for (const p of (await db.contratos.get(id))!.final!.partes) await firmarEnPersona(db, id, p.id, { firmaPng: PNG, dispositivo: 'iPhone', consentimiento: true });
    const r = reconocer(await lineas(buildContratoPdf((await db.contratos.get(id))!).output('arraybuffer')), agente.nif);
    expect(r.tipo).toBe('contrato');
    expect(r.deInmoAgente).toBe(true);
    expect(r.alquiler).toBe(kind !== 'arras');
    expect(r.titulo).toBe(kind === 'arras' ? 'Contrato de arras penitenciales' : 'Contrato de arrendamiento de vivienda');
    expect(r.personas).toEqual([
      { rol: kind === 'arras' ? 'Vendedor' : 'Arrendador', nombre: 'Ana Pérez Núñez', dni: '87654321X' },
      { rol: kind === 'arras' ? 'Comprador' : 'Arrendatario', nombre: 'Lucía Gómez de la Torre', dni: '12345678Z' },
    ]);
    // La fecha del PDF es la de España (entre las 0:00 y la 1:00 no coincide con la UTC).
    expect(r.fecha).toBe(new Date((await db.contratos.get(id))!.firmas[0].signedAt).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }));
    expect(r.inmueble).toMatchObject({ direccion: 'Calle Luna 6', localidad: 'Facinas' });
  });
  it('nota de encargo y hoja de visita', async () => {
    const p = (await db.properties.get(await piso(db)))!;
    const base = { propertyId: p.id, agente, borrador: false, firmaPng: PNG, consentimiento: true, signedAt: '2026-12-10T10:00:00Z' };
    const e = buildEncargo(agente, p, { precioSalidaCents: 12_000_000, honorarios: { tipo: 'porcentaje', porcentaje: 3 }, exclusiva: true, meses: 6 }, base.signedAt);
    const r = reconocer(await lineas(buildPdf((await db.documents.get(await createSignedDocument(db, { ...base, kind: 'encargo', ...e })))!).output('arraybuffer')), agente.nif);
    expect(r).toMatchObject({ tipo: 'encargo', titulo: 'Nota de encargo de venta en exclusiva', fecha: '2026-12-10', meses: 6, inmueble: { titulo: 'Casa de la Luna', direccion: 'Calle Luna 6', localidad: 'Facinas' } });
    expect(r.personas).toEqual([{ rol: 'Propietario', nombre: 'Ana Pérez Núñez', dni: '87654321X' }]);

    const c = (await db.buyers.get(await saveBuyer(db, { nombre: 'Luis Gil Mora', dni: '12345678Z', telefono: '', email: '', zonas: '', notas: '' })))!;
    const v = buildVisita(agente, p, c, { visitAt: '2026-12-11T16:00:00Z', honorariosComprador: { tipo: 'ninguno' }, mesesProteccion: 12 });
    const rv = reconocer(await lineas(buildPdf((await db.documents.get(await createSignedDocument(db, { ...base, kind: 'visita', ...v })))!).output('arraybuffer')), agente.nif);
    expect(rv).toMatchObject({ tipo: 'visita', titulo: 'Hoja de visita', personas: [{ rol: 'Visitante', nombre: 'Luis Gil Mora', dni: '12345678Z' }], inmueble: { direccion: 'Calle Luna 6' } });
  });
});

describe('reconocer documentos hechos fuera', () => {
  it('contrato de alquiler típico, en mayúsculas y con puntos en el DNI', () => {
    const r = reconocer([
      'CONTRATO DE ARRENDAMIENTO DE VIVIENDA', 'En Barbate, a 3 de noviembre de 2026.', 'REUNIDOS',
      'De una parte, D. MANUEL RUIZ LEÓN, mayor de edad, con D.N.I. número 87.654.321-X, como arrendador.',
      'De otra parte, Dña. María del Carmen Soto Vega, con NIE X1234567L, como arrendataria.', 'Interviene D. Rafa Prueba, con NIF 11111111H.',
      'EXPONEN', 'Que el arrendador es dueño de la vivienda sita en C/ Real nº 12, 2º B, 11160 Barbate (Cádiz), con referencia catastral 1234567AB1234C0001DE.',
    ], agente.nif);
    expect(r).toMatchObject({ tipo: 'contrato', alquiler: true, fecha: '2026-11-03', deInmoAgente: false, titulo: 'Contrato de arrendamiento de vivienda' });
    expect(r.personas).toEqual([{ rol: 'Arrendador', nombre: 'Manuel Ruiz León', dni: '87654321X' }, { rol: 'Arrendatario', nombre: 'María del Carmen Soto Vega', dni: 'X1234567L' }]);
    expect(r.inmueble).toEqual({ titulo: '', direccion: 'C/ Real nº 12, 2º B', localidad: 'Barbate', refCatastral: '1234567AB1234C0001DE' });
  });
  it('documentación del piso, aunque nombre otros documentos', () => {
    expect(reconocer(['NOTA SIMPLE INFORMATIVA', 'Registro de la Propiedad. Título: escritura pública de compraventa.']).tipo).toBe('Nota simple');
    expect(reconocer(['CERTIFICADO DE EFICIENCIA ENERGÉTICA DE EDIFICIOS']).tipo).toBe('Certificado energético');
    expect(reconocer(['Ayuntamiento de Tarifa', 'Impuesto sobre Bienes Inmuebles de naturaleza urbana']).tipo).toBe('Recibo de IBI');
  });
  it('un escaneo sin texto o un texto cualquiera no inventa nada', () => {
    expect(reconocer([])).toEqual({ titulo: '', personas: [], inmueble: { titulo: '', direccion: '', localidad: '', refCatastral: '' }, alquiler: false, deInmoAgente: false });
    expect(reconocer(['Lista de la compra', 'Pan, leche y huevos']).tipo).toBeUndefined();
  });
  it('fechas', () => {
    expect(['17 de diciembre de 2026', '1 de setiembre del 2025', '03/02/2026', '31 de febrero de 2026', '45/13/2026', 'ayer'].map(leerFecha)).toEqual(['2026-12-17', '2025-09-01', '2026-02-03', undefined, undefined, undefined]);
  });
});

describe('encajar con lo que ya hay', () => {
  const p = { id: 'p1', titulo: 'Casa de la Luna', direccion: 'C/ Luna, 6', localidad: 'Facinas', propietario: { nombre: 'Ana Pérez', dni: '87654321X' } };
  const inm = { titulo: '', direccion: '', localidad: '', refCatastral: '' };
  it('piso por dirección, título o dueño; nunca por el dueño si la dirección es otra', () => {
    expect(buscarPiso({ inmueble: { ...inm, direccion: 'C/ LUNA 6' }, personas: [] }, [p])).toBe('p1');
    expect(buscarPiso({ inmueble: { ...inm, titulo: 'casa de la luna' }, personas: [] }, [p])).toBe('p1');
    const ana = [{ rol: 'Propietario', nombre: 'Ana P.', dni: '87654321X' }];
    expect(buscarPiso({ inmueble: inm, personas: ana }, [p])).toBe('p1');
    expect(buscarPiso({ inmueble: inm, personas: ana }, [p, { ...p, id: 'p2' }])).toBeUndefined();
    expect(buscarPiso({ inmueble: { ...inm, direccion: 'Calle Sol 1' }, personas: ana }, [p])).toBeUndefined();
  });
  it('cliente por DNI o nombre; el dueño no es cliente', () => {
    const c = [{ id: 'c1', nombre: 'Lucía Gómez', dni: '' }, { id: 'c2', nombre: 'Ana', dni: '87654321X' }];
    expect(buscarCliente([{ rol: 'Vendedor', nombre: 'Ana', dni: '87654321X' }, { rol: 'Comprador', nombre: 'LUCIA GOMEZ', dni: '12345678Z' }], c)).toBe('c1');
  });
});

const datos = (c: Partial<DatosSubido> = {}): DatosSubido => ({
  clase: 'contrato', titulo: 'Contrato de alquiler', firmadoEl: '2026-12-10',
  personas: [{ rol: 'Arrendador', nombre: 'Ana Pérez', dni: '87654321x' }, { rol: 'Arrendatario', nombre: 'Lucía Gómez', dni: '12.345.678-Z' }, { rol: 'Otro', nombre: ' ', dni: '' }], ...c,
});
const archivo = (t = 'a') => ({ nombre: 'c.pdf', blob: new Blob([pdf(t)], { type: 'application/pdf' }), sha256: t.repeat(64), paginas: 2 });

describe('guardar', () => {
  it('crea el piso y el cliente que faltan y lo enseña en los dos', async () => {
    const id = await guardarSubido(db, datos(), archivo(), { piso: { titulo: '', direccion: 'Calle Luna 6', localidad: 'Facinas', refCatastral: '', alquiler: true }, cliente: true });
    const s = (await db.subidos.get(id))!;
    expect(s.personas).toHaveLength(2);
    expect(s.personas[1].dni).toBe('12345678Z');
    const p = (await db.properties.get(s.propertyId!))!;
    expect(p).toMatchObject({ titulo: 'Calle Luna 6', operacion: 'alquiler', propietario: { nombre: 'Ana Pérez', dni: '87654321X' } });
    const b = (await db.buyers.get(s.buyerId!))!;
    expect(b).toMatchObject({ nombre: 'Lucía Gómez', dni: '12345678Z', operacion: 'alquiler' });
    expect((await subidosDePiso(db, p.id)).map((x) => x.id)).toEqual([id]);
    expect((await subidosDeCliente(db, b)).map((x) => x.id)).toEqual([id]);
    await expect(deleteProperty(db, p.id)).rejects.toThrow(/documentos firmados/);
    await expect(deleteBuyer(db, b.id)).rejects.toThrow(/documentos firmados/);
  });
  it('el mismo archivo no se guarda dos veces ni deja pisos a medias', async () => {
    await guardarSubido(db, datos(), archivo());
    await expect(guardarSubido(db, datos(), archivo(), { piso: { titulo: 'X', direccion: 'X', localidad: '', refCatastral: '', alquiler: false } })).rejects.toThrow(/ya está guardado/);
    expect(await db.properties.count()).toBe(0);
  });
  it('validación y corrección', async () => {
    expect(validarSubido(datos(), HOY)).toEqual({});
    expect(Object.keys(validarSubido(datos({ titulo: ' ', firmadoEl: '', personas: [] }), HOY)).sort()).toEqual(['firmadoEl', 'personas', 'titulo']);
    expect(validarSubido(datos({ firmadoEl: '2026-12-18' }), HOY).firmadoEl).toMatch(/posterior/);
    expect(validarSubido(datos({ clase: 'encargo' }), HOY).piso).toBeTruthy();
    const id = await guardarSubido(db, datos(), archivo());
    await cambiarSubido(db, id, datos({ titulo: 'Otro', propertyId: await piso(db) }));
    expect(await db.subidos.get(id)).toMatchObject({ titulo: 'Otro', sha256: 'a'.repeat(64), nombre: 'c.pdf' });
  });
  it('solo acepta un PDF que se pueda abrir', async () => {
    await expect(comprobarArchivo(pdf('hola'), 'application/pdf')).rejects.toThrow(/no es un PDF/);
  });
  it('un encargo subido cuenta como encargo del piso, con su vencimiento', async () => {
    const propertyId = await piso(db);
    expect(venceElDe('2026-08-31', 6)).toBe('2027-02-28');
    await guardarSubido(db, datos({ clase: 'encargo', propertyId, venceEl: '2027-01-10', personas: [{ rol: 'Propietario', nombre: 'Ana', dni: '' }] }), archivo());
    expect(await encargosFirmados(db)).toEqual([expect.objectContaining({ kind: 'encargo', propertyId, venceAt: '2027-01-10T10:00:00.000Z' })]);
  });
  it('va en la copia de seguridad, y avisa si falta copiarlo', async () => {
    await registrarCopia(db, await exportAll(db));
    const id = await guardarSubido(db, datos(), archivo());
    expect((await avisoCopia(db))?.firmasSinCopia).toBe(1);
    const otro = new InmoDB(`test-${crypto.randomUUID()}`);
    await importAll(otro, parseBackup(JSON.stringify(await exportAll(db))));
    const s = (await otro.subidos.get(id))!;
    expect(s.titulo).toBe('Contrato de alquiler');
    expect(s.blob.size).toBe(1);
  });
});
