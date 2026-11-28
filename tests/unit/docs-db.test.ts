import { beforeEach, describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { InmoDB } from '../../src/db/db';
import {
  addPhotos, createSignedDocument, deleteBuyer, deleteProperty, listPhotos, RepoError,
  saveBuyer, saveProperty, updateNotaPrivada, type NewDocument, type PropertyInput,
} from '../../src/db/repo';
import { exportAll, importAll, parseBackup, BackupError } from '../../src/db/backup';
import { buildEncargo, buildVisita, feesText, validateEncargoConditions, validateVisitaConditions } from '../../src/lib/documents';
import { buildPdf, pdfFileName } from '../../src/lib/pdf';
import type { AgentSnapshot, Buyer, Property } from '../../src/lib/types';

const agente: AgentSnapshot = {
  nombreComercial: 'RSC Inmobiliaria', titular: 'Rafael Prueba', nif: '12345678Z',
  direccion: 'Calle Ejemplo 1', localidad: 'Tahivilla', telefono: '600000000', email: 'agente@ejemplo.es',
};

const propInput: PropertyInput = {
  titulo: 'Apartamento con terraza', tipo: 'Apartamento', direccion: 'Urb. Ejemplo, bloque 2', localidad: 'Zahara de los Atunes',
  precioCents: 25_000_000, m2: 75, habitaciones: 2, banos: 1, descripcion: 'Vistas al mar',
  propietario: { nombre: 'Ana Pérez Núñez', dni: 'x1234567l', telefono: '', email: '' },
};

const buyerInput = { nombre: 'Juan Comprador', dni: '', telefono: '', email: '', zonas: 'Zahara', notas: '' };

// PNG 1×1 transparente
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

let db: InmoDB;
beforeEach(async () => {
  db = new InmoDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

describe('textos legales', () => {
  const p: Property = { ...propInput, id: 'p1', createdAt: '', updatedAt: '' };
  it('nota de encargo con exclusiva y porcentaje', () => {
    const t = buildEncargo(agente, p, { precioSalidaCents: 25_000_000, honorarios: { tipo: 'porcentaje', porcentaje: 3.5 }, exclusiva: true, meses: 6 }, '2026-11-28T10:00:00Z');
    expect(t.titulo).toBe('Nota de encargo de venta en exclusiva');
    expect(t.firmante).toEqual({ nombre: 'Ana Pérez Núñez', dni: 'X1234567L' });
    const all = t.parrafos.join('\n');
    expect(all).toContain('En Tahivilla, a 28 de noviembre de 2026.');
    expect(all).toContain('Ana Pérez Núñez, con documento de identidad X1234567L');
    expect(all).toContain('precio de salida de 250.000 €');
    expect(all).toContain('el 3,5 % del precio final de venta, más el IVA');
    expect(all).toContain('6 meses');
    expect(all).toContain('nombre comercial RSC Inmobiliaria');
    expect(all).toContain('agente@ejemplo.es');
  });
  it('sin exclusiva, fijo, 1 mes', () => {
    const t = buildEncargo(agente, p, { precioSalidaCents: 1, honorarios: { tipo: 'fijo', importeCents: 300_000 }, exclusiva: false, meses: 1 }, '2026-11-28T10:00:00Z');
    expect(t.titulo).toBe('Nota de encargo de venta');
    expect(t.parrafos.join(' ')).toContain('1 mes desde');
    expect(t.parrafos.join(' ')).toContain('3.000 €, más el IVA');
  });
  it('hoja de visita sin honorarios del comprador ni DNI', () => {
    const b: Buyer = { ...buyerInput, id: 'b1', createdAt: '', updatedAt: '' };
    const t = buildVisita(agente, p, b, { visitAt: '2026-07-15T15:00:00Z', honorariosComprador: { tipo: 'ninguno' }, mesesProteccion: 12 });
    const all = t.parrafos.join('\n');
    expect(all).toContain('Juan Comprador, en adelante EL VISITANTE');
    expect(all).toContain('15 de julio de 2026 a las 17:00');
    expect(all).toContain('12 meses');
    expect(all).not.toContain('honorarios');
  });
  it('hoja de visita con honorarios del comprador', () => {
    const b: Buyer = { ...buyerInput, dni: '12345678z', id: 'b1', createdAt: '', updatedAt: '' };
    const t = buildVisita(agente, p, b, { visitAt: '2026-07-15T15:00:00Z', honorariosComprador: { tipo: 'porcentaje', porcentaje: 2 }, mesesProteccion: 6 });
    expect(t.parrafos.join(' ')).toContain('el 2 % del precio final de venta');
    expect(t.firmante.dni).toBe('12345678Z');
  });
  it('validación de condiciones', () => {
    expect(validateEncargoConditions({ precioSalidaCents: 0, meses: 0 })).toHaveLength(3);
    expect(validateEncargoConditions({ precioSalidaCents: 1, honorarios: { tipo: 'porcentaje', porcentaje: 25 }, meses: 6 })).toHaveLength(1);
    expect(validateEncargoConditions({ precioSalidaCents: 1, honorarios: { tipo: 'fijo', importeCents: 100 }, meses: 6.5 })).toHaveLength(1);
    expect(validateEncargoConditions({ precioSalidaCents: 1, honorarios: { tipo: 'fijo', importeCents: 100 }, meses: 6 })).toHaveLength(0);
    expect(validateVisitaConditions({ visitAt: 'x', honorariosComprador: { tipo: 'ninguno' }, mesesProteccion: 12 })).toHaveLength(1);
    expect(validateVisitaConditions({ visitAt: '2026-01-01T00:00:00Z', honorariosComprador: { tipo: 'ninguno' }, mesesProteccion: 12 })).toHaveLength(0);
    expect(feesText({ tipo: 'ninguno' })).toBe('ningún importe');
  });
});

describe('repositorio', () => {
  it('crea, edita y lista fotos en orden', async () => {
    const id = await saveProperty(db, propInput);
    await saveProperty(db, { ...propInput, titulo: 'Nuevo título' }, id);
    const p = await db.properties.get(id);
    expect(p?.titulo).toBe('Nuevo título');
    await addPhotos(db, id, [new Blob(['a'], { type: 'image/jpeg' }), new Blob(['b'], { type: 'image/jpeg' })]);
    await addPhotos(db, id, [new Blob(['c'], { type: 'image/jpeg' })]);
    const photos = await listPhotos(db, id);
    expect(photos.map((f) => f.orden)).toEqual([0, 1, 2]);
  });

  it('editar un piso que ya no existe da error', async () => {
    await expect(saveProperty(db, propInput, 'nope')).rejects.toBeInstanceOf(RepoError);
  });

  it('no deja borrar pisos ni compradores con documentos firmados', async () => {
    const pid = await saveProperty(db, propInput);
    const bid = await saveBuyer(db, buyerInput);
    const doc: NewDocument = {
      kind: 'visita', propertyId: pid, buyerId: bid, titulo: 'Hoja de visita', parrafos: ['x'],
      firmante: { nombre: 'Juan', dni: '' }, agente, borrador: true, firmaPng: PNG, consentimiento: true,
      signedAt: new Date().toISOString(), visitAt: new Date().toISOString(),
    };
    const did = await createSignedDocument(db, doc);
    await expect(deleteProperty(db, pid)).rejects.toThrow(/no se puede borrar/);
    await expect(deleteBuyer(db, bid)).rejects.toThrow(/no se puede borrar/);
    await updateNotaPrivada(db, did, 'Le gusta');
    expect((await db.documents.get(did))?.notaPrivada).toBe('Le gusta');
  });

  it('borra piso sin documentos junto con sus fotos', async () => {
    const pid = await saveProperty(db, propInput);
    await addPhotos(db, pid, [new Blob(['a'], { type: 'image/jpeg' })]);
    await deleteProperty(db, pid);
    expect(await db.properties.count()).toBe(0);
    expect(await db.photos.count()).toBe(0);
  });

  it('rechaza documentos sin consentimiento o sin firma', async () => {
    const base: NewDocument = {
      kind: 'encargo', propertyId: 'p', titulo: 't', parrafos: [], firmante: { nombre: 'A', dni: '' }, agente,
      borrador: true, firmaPng: PNG, consentimiento: false, signedAt: new Date().toISOString(),
    };
    await expect(createSignedDocument(db, base)).rejects.toThrow(/tratamiento de datos/);
    await expect(createSignedDocument(db, { ...base, consentimiento: true, firmaPng: '' })).rejects.toThrow(/firma/);
  });
});

describe('copia de seguridad', () => {
  it('exporta e importa todo, fotos incluidas', async () => {
    const pid = await saveProperty(db, propInput);
    await addPhotos(db, pid, [new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/jpeg' })]);
    await saveBuyer(db, buyerInput);
    const json = JSON.stringify(await exportAll(db));

    const db2 = new InmoDB(`test-${crypto.randomUUID()}`);
    await saveBuyer(db2, { ...buyerInput, nombre: 'Se borrará' });
    await importAll(db2, parseBackup(json));
    expect(await db2.properties.count()).toBe(1);
    expect((await db2.buyers.toArray()).map((b) => b.nombre)).toEqual(['Juan Comprador']);
    const [photo] = await db2.photos.toArray();
    expect(Array.from(new Uint8Array(await photo.blob.arrayBuffer()))).toEqual([1, 2, 3, 250]);
    expect(photo.blob.type).toBe('image/jpeg');
  });

  it('rechaza archivos ajenos, dañados o de versión futura', () => {
    expect(() => parseBackup('no json')).toThrow(BackupError);
    expect(() => parseBackup('{"app":"otra"}')).toThrow(/no es una copia/);
    expect(() => parseBackup('{"app":"inmoagente","schema":99}')).toThrow(/más nueva/);
    expect(() => parseBackup('{"app":"inmoagente","schema":1,"properties":[]}')).toThrow(/incompleta/);
  });
});

describe('PDF', () => {
  it('genera un PDF con texto largo en varias páginas y nombre de archivo limpio', () => {
    const p: Property = { ...propInput, id: 'p1', createdAt: '', updatedAt: '' };
    const t = buildEncargo(agente, p, { precioSalidaCents: 25_000_000, honorarios: { tipo: 'porcentaje', porcentaje: 3 }, exclusiva: true, meses: 6 }, '2026-11-28T10:00:00Z');
    const d = {
      id: 'abcdef12-0000', kind: 'encargo' as const, propertyId: 'p1', titulo: t.titulo,
      parrafos: [...t.parrafos, ...Array(12).fill(t.parrafos[3])], firmante: t.firmante, agente, borrador: true,
      firmaPng: PNG, consentimiento: true as const, signedAt: '2026-11-28T10:00:00Z', notaPrivada: '',
    };
    const pdf = buildPdf(d);
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    const bytes = pdf.output('arraybuffer');
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    writeFileSync('/tmp/inmo-test.pdf', Buffer.from(bytes));
    expect(pdfFileName(d)).toBe('nota-encargo-ana-perez-nunez-2026-11-28.pdf');
  });
});
