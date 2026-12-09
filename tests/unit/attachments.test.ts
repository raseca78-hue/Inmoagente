import { describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { InmoDB, SCHEMA_VERSION } from '../../src/db/db';
import { addAttachment, checkAttachmentFile, deleteAttachment, deleteProperty, listAttachments, missingRequired, RepoError, saveProperty } from '../../src/db/repo';
import { exportAll, importAll, parseBackup } from '../../src/db/backup';
import { REQUIRED_ATTACHMENTS } from '../../src/lib/types';

const prop = {
  titulo: 'Piso', tipo: 'Piso' as const, direccion: 'Calle 1', localidad: '', descripcion: '',
  propietario: { nombre: '', dni: '', telefono: '', email: '' },
};
const pdf = () => new Blob(['%PDF-1.4 prueba'], { type: 'application/pdf' });
const newDb = () => new InmoDB(`t-${crypto.randomUUID()}`);

describe('validación de adjuntos', () => {
  it('acepta PDF y fotos, rechaza otros, vacíos y enormes', () => {
    expect(checkAttachmentFile({ type: 'application/pdf', size: 10, name: 'a.pdf' })).toBeNull();
    expect(checkAttachmentFile({ type: 'image/jpeg', size: 10, name: 'a.jpg' })).toBeNull();
    expect(checkAttachmentFile({ type: '', size: 10, name: 'nota.HEIC' })).toBeNull();
    expect(checkAttachmentFile({ type: 'text/plain', size: 10, name: 'a.txt' })).toMatch(/no es un PDF/);
    expect(checkAttachmentFile({ type: 'application/pdf', size: 0, name: 'a.pdf' })).toMatch(/vacío/);
    expect(checkAttachmentFile({ type: 'application/pdf', size: 16 * 1024 * 1024, name: 'a.pdf' })).toMatch(/15 MB/);
  });

  it('lista de imprescindibles que faltan', () => {
    expect(missingRequired([], REQUIRED_ATTACHMENTS)).toEqual(REQUIRED_ATTACHMENTS);
    expect(missingRequired([{ tipo: 'Nota simple' }, { tipo: 'Otro' }], REQUIRED_ATTACHMENTS)).toEqual(['Certificado energético', 'Recibo de IBI', 'Escritura']);
  });
});

describe('adjuntos en la base de datos', () => {
  it('añade, lista (más recientes primero) y borra', async () => {
    const db = newDb();
    const pid = await saveProperty(db, prop);
    await addAttachment(db, { propertyId: pid, tipo: 'Nota simple', nombre: 'nota.pdf', blob: pdf() });
    await new Promise((r) => setTimeout(r, 5));
    const id2 = await addAttachment(db, { propertyId: pid, tipo: 'Escritura', nombre: '  ', blob: pdf() });
    const list = await listAttachments(db, pid);
    expect(list.map((a) => a.tipo)).toEqual(['Escritura', 'Nota simple']);
    expect(list[0].nombre).toBe('Escritura');
    await deleteAttachment(db, id2);
    expect(await listAttachments(db, pid)).toHaveLength(1);
  });

  it('rechaza adjuntos de un piso inexistente o de tipo no válido', async () => {
    const db = newDb();
    await expect(addAttachment(db, { propertyId: 'x', tipo: 'Otro', nombre: 'a.pdf', blob: pdf() })).rejects.toThrow(/ya no existe/);
    const pid = await saveProperty(db, prop);
    await expect(addAttachment(db, { propertyId: pid, tipo: 'Otro', nombre: 'a.txt', blob: new Blob(['x'], { type: 'text/plain' }) })).rejects.toBeInstanceOf(RepoError);
  });

  it('al borrar el piso se borran sus adjuntos', async () => {
    const db = newDb();
    const pid = await saveProperty(db, prop);
    await addAttachment(db, { propertyId: pid, tipo: 'Nota simple', nombre: 'n.pdf', blob: pdf() });
    await deleteProperty(db, pid);
    expect(await db.attachments.count()).toBe(0);
  });

  it('la copia de seguridad incluye los adjuntos y acepta copias antiguas sin ellos', async () => {
    const db = newDb();
    const pid = await saveProperty(db, prop);
    await addAttachment(db, { propertyId: pid, tipo: 'Nota simple', nombre: 'n.pdf', blob: pdf() });
    const backup = await exportAll(db);
    expect(backup.schema).toBe(SCHEMA_VERSION);
    const db2 = newDb();
    await importAll(db2, parseBackup(JSON.stringify(backup)));
    const [a] = await db2.attachments.toArray();
    expect(await a.blob.text()).toBe('%PDF-1.4 prueba');
    expect(a.blob.type).toBe('application/pdf');

    const old = { ...backup, schema: 1 } as Record<string, unknown>;
    delete old.attachments;
    const db3 = newDb();
    await importAll(db3, parseBackup(JSON.stringify(old)));
    expect(await db3.properties.count()).toBe(1);
    expect(await db3.attachments.count()).toBe(0);
  });

  it('migración: una base de datos de la versión 1 se abre en la actual sin perder nada', async () => {
    const name = `mig-${crypto.randomUUID()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({
      settings: 'id', properties: 'id, updatedAt', photos: 'id, propertyId, [propertyId+orden]',
      buyers: 'id, nombre, updatedAt', documents: 'id, kind, propertyId, buyerId, signedAt, visitAt',
    });
    await v1.table('properties').add({ ...prop, id: 'p1', createdAt: 'x', updatedAt: 'x' });
    v1.close();
    const v2 = new InmoDB(name);
    expect((await v2.properties.get('p1'))?.titulo).toBe('Piso');
    await addAttachment(v2, { propertyId: 'p1', tipo: 'Nota simple', nombre: 'n.pdf', blob: pdf() });
    expect(await v2.attachments.count()).toBe(1);
    expect(v2.verno).toBe(SCHEMA_VERSION);
  });
});
