import { beforeEach, describe, expect, it } from 'vitest';
import { InmoDB } from '../../src/db/db';
import { avisoCopia, posponerAvisoCopia, registrarCopia } from '../../src/db/copia';
import { exportAll, importAll, parseBackup } from '../../src/db/backup';
import { createRemoteRequest, createSignedDocument, importRemoteSignature, saveBuyer, saveProperty, type NewDocument } from '../../src/db/repo';
import { buildEncargo } from '../../src/lib/documents';
import { textHash } from '../../src/lib/remote';
import { unirDictado, errorDictado } from '../../src/lib/dictado';
import { buildPdf } from '../../src/lib/pdf';
import type { AgentSnapshot, SignedDocument } from '../../src/lib/types';

const DAY = 86_400_000;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const agente: AgentSnapshot = { nombreComercial: 'RSC Inmobiliaria', titular: 'Rafael Prueba', nif: '12345678Z', direccion: '', localidad: 'Tahivilla', telefono: '600000000', email: '' };
const doc = (propertyId: string, signedAt = new Date().toISOString()): NewDocument => ({
  kind: 'encargo', propertyId, titulo: 'Nota', parrafos: ['Texto'], firmante: { nombre: 'Ana', dni: '' }, agente, borrador: true, firmaPng: PNG, consentimiento: true, signedAt,
});

let db: InmoDB;
let p: string;
beforeEach(async () => {
  db = new InmoDB(`test-${crypto.randomUUID()}`);
  await db.open();
});
const piso = () => saveProperty(db, { titulo: 'Casa', tipo: 'Casa', direccion: 'Luna 6', localidad: 'Facinas', descripcion: '', propietario: { nombre: 'Ana', dni: '', telefono: '', email: '' } });

describe('aviso de copia de seguridad', () => {
  it('vacía no avisa; con un piso, a los 7 días', async () => {
    expect(await avisoCopia(db)).toBeNull();
    await piso();
    expect(await avisoCopia(db)).toBeNull();
    expect(await avisoCopia(db, Date.now() + 8 * DAY)).toEqual({ firmasSinCopia: 0, ultima: undefined });
  });
  it('una firma avisa enseguida; la copia lo quita; «mañana» lo aplaza un día', async () => {
    p = await piso();
    await createSignedDocument(db, doc(p));
    expect((await avisoCopia(db))?.firmasSinCopia).toBe(1);
    await posponerAvisoCopia(db);
    expect(await avisoCopia(db)).toBeNull();
    expect((await avisoCopia(db, Date.now() + DAY + 1000))?.firmasSinCopia).toBe(1);
    await registrarCopia(db, await exportAll(db));
    expect(await avisoCopia(db, Date.now() + 30 * DAY)).toBeNull(); // sin cambios no molesta
  });
  it('cuenta una firma a distancia hecha antes de la copia pero recibida después', async () => {
    p = await piso();
    await registrarCopia(db, await exportAll(db));
    await createSignedDocument(db, doc(p, '2020-01-01T00:00:00.000Z'));
    expect((await avisoCopia(db))?.firmasSinCopia).toBe(1);
  });
  it('un cambio en un piso ya copiado avisa a los 7 días', async () => {
    p = await piso();
    await registrarCopia(db, { ...(await exportAll(db)), exportedAt: new Date(Date.now() - 8 * DAY).toISOString() });
    expect(await avisoCopia(db)).not.toBeNull();
    await registrarCopia(db, await exportAll(db));
    await new Promise((r) => setTimeout(r, 5));
    const b = (await db.properties.get(p))!;
    await saveProperty(db, { ...b, titulo: 'Casa nueva' }, p);
    expect(await avisoCopia(db)).toBeNull();
    expect(await avisoCopia(db, Date.now() + 8 * DAY)).not.toBeNull();
  });
});

describe('notas pendientes de firma en la copia', () => {
  it('se restauran en otro móvil y la firma que llega después se guarda', async () => {
    p = await piso();
    const sol = await createRemoteRequest(db, {
      kind: 'encargo', propertyId: p, agente, inmueble: { titulo: 'Casa', direccion: 'Luna 6', localidad: 'Facinas', propietario: { nombre: 'Ana', dni: '' } },
      condiciones: { precioSalidaCents: 10_000_000, honorarios: { tipo: 'porcentaje', porcentaje: 3 }, exclusiva: true, meses: 6 }, borrador: true, telefono: '600111222',
    });
    const copia = parseBackup(JSON.stringify(await exportAll(db)));
    const movil2 = new InmoDB(`test-${crypto.randomUUID()}`);
    await importAll(movil2, copia);
    const signedAt = '2026-12-17T10:00:00.000Z';
    const hash = await textHash(buildEncargo(sol.agente, sol.inmueble, sol.condiciones, signedAt));
    const id = await importRemoteSignature(movil2, { id: sol.id, signedAt, hash, dispositivo: 'x' }, PNG);
    expect((await movil2.documents.get(id))?.remota).toBe(true);
  });
  it('una copia antigua, sin notas pendientes, no borra las del móvil', async () => {
    p = await piso();
    const { solicitudes: _s, citas: _c, ...vieja } = { ...(await exportAll(db)), schema: 7 };
    await db.solicitudes.add({ id: 's1', kind: 'encargo', propertyId: p, createdAt: '' } as never);
    await importAll(db, parseBackup(JSON.stringify(vieja)));
    expect(await db.solicitudes.count()).toBe(1);
    expect(await db.citas.count()).toBe(0);
  });
});

describe('actualización desde la 0.9', () => {
  it('conserva los datos al pasar de la versión 7 a la 8', async () => {
    const { default: Dexie } = await import('dexie');
    const name = `test-${crypto.randomUUID()}`;
    const v7 = new Dexie(name);
    v7.version(7).stores({ settings: 'id', properties: 'id, updatedAt', buyers: 'id, nombre, updatedAt', documents: 'id, kind, propertyId, buyerId, signedAt, visitAt, solicitudId', solicitudes: 'id, propertyId, createdAt', contratos: 'id, kind, propertyId, estado, updatedAt', photos: 'id, propertyId, [propertyId+orden]', attachments: 'id, propertyId, [propertyId+tipo]', actividades: 'id, buyerId, propertyId, fecha, [hecho+recordarEl]', valoraciones: 'id, &propertyId, updatedAt', archivos: 'sha256' });
    await v7.open();
    await v7.table('buyers').add({ id: 'b1', nombre: 'Ana', updatedAt: '2026-12-01' });
    v7.close();
    const v8 = new InmoDB(name);
    await v8.open();
    expect((await v8.buyers.get('b1'))?.nombre).toBe('Ana');
    expect(await v8.citas.count()).toBe(0);
    await saveBuyer(v8, { nombre: 'Luis', dni: '', telefono: '', email: '', zonas: '', notas: '' });
  });
});

describe('dictado', () => {
  it('une lo dictado con espacio y mayúscula', () => {
    expect(unirDictado('', 'le ha gustado')).toBe('Le ha gustado');
    expect(unirDictado('Le ha gustado', 'pero es caro')).toBe('Le ha gustado pero es caro');
    expect(unirDictado('Le ha gustado.', 'ático precioso')).toBe('Le ha gustado. Ático precioso');
    expect(unirDictado('Hola ', '  ')).toBe('Hola ');
  });
  it('mensajes claros', () => {
    expect(errorDictado('aborted')).toBeNull();
    expect(errorDictado('service-not-allowed')).toMatch(/micrófono del teclado/);
  });
});

describe('logo en los PDF', () => {
  const d = { ...doc('p'), id: 'doc1', notaPrivada: '', consentimiento: true } as SignedDocument;
  const n = (logo?: string) => (buildPdf(d, logo).output().match(/\/Subtype \/Image/g) ?? []).length;
  it('añade la imagen y un logo estropeado no rompe el PDF', () => {
    expect(n(PNG)).toBeGreaterThan(n());
    expect(n('basura')).toBe(n());
  });
});
