import { beforeEach, describe, expect, it } from 'vitest';
import { InmoDB } from '../../src/db/db';
import { verifyDocument } from '../../src/lib/audit';
import { createRemoteRequest, importRemoteSignature, RepoError, saveProperty, type PropertyInput } from '../../src/db/repo';
import { buildEncargo } from '../../src/lib/documents';
import {
  decodeStrokes, encodeStrokes, extractLinkData, makeReturnLink, makeSignLink, readReturnLink, readSignLink, RemoteError,
  textHash, waPhone, waUrl,
} from '../../src/lib/remote';
import type { AgentSnapshot } from '../../src/lib/types';

const agente: AgentSnapshot = {
  nombreComercial: 'RSC Inmobiliaria', titular: 'Rafael Prueba', nif: '12345678Z',
  direccion: 'Calle Ejemplo 1', localidad: 'Tahivilla', telefono: '600 000 000', email: 'agente@ejemplo.es',
};
const propInput: PropertyInput = {
  titulo: 'Apartamento con terraza', tipo: 'Apartamento', direccion: 'Urb. Ejemplo, bloque 2', localidad: 'Zahara de los Atunes',
  precioCents: 25_000_000, descripcion: '', propietario: { nombre: 'Ana Pérez Núñez', dni: 'X1234567L', telefono: '611222333', email: '' },
};
const condiciones = { precioSalidaCents: 25_000_000, honorarios: { tipo: 'porcentaje' as const, porcentaje: 3 }, exclusiva: true, meses: 6 };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const BASE = 'https://ejemplo.github.io/Inmoagente/';

let db: InmoDB;
beforeEach(async () => {
  db = new InmoDB(`test-${crypto.randomUUID()}`);
  await db.open();
});

async function newRequest() {
  const propertyId = await saveProperty(db, propInput);
  return createRemoteRequest(db, {
    kind: 'encargo', propertyId, agente,
    inmueble: { titulo: propInput.titulo, direccion: propInput.direccion, localidad: propInput.localidad, propietario: { nombre: 'Ana Pérez Núñez', dni: 'X1234567L' } },
    condiciones, borrador: true, telefono: '611222333',
  });
}

describe('textos sin arras', () => {
  it('los honorarios se cobran a la firma de la compraventa', () => {
    const t = buildEncargo(agente, { ...propInput }, condiciones, '2026-11-30T10:00:00Z');
    const texto = t.parrafos.join(' ');
    expect(texto).toContain('en el momento de la firma de la compraventa');
    expect(texto).not.toMatch(/arras/i);
  });
});

describe('trazos', () => {
  it('ida y vuelta con precisión de medio píxel', () => {
    const strokes = [[{ x: 10, y: 20 }, { x: 15.5, y: 22 }, { x: 40, y: 30.5 }], [{ x: 5, y: 5 }]];
    expect(decodeStrokes(encodeStrokes(strokes))).toEqual(strokes);
  });
  it('quita puntos casi repetidos pero conserva el último', () => {
    const s = [[{ x: 0, y: 0 }, { x: 0.2, y: 0.2 }, { x: 0.4, y: 0.4 }, { x: 0.5, y: 0.5 }]];
    expect(decodeStrokes(encodeStrokes(s))[0]).toEqual([{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }]);
  });
  it('rechaza datos dañados', () => {
    expect(() => decodeStrokes([[1, 2, 3]])).toThrow(RemoteError);
    expect(() => decodeStrokes('x')).toThrow(RemoteError);
  });
});

describe('WhatsApp', () => {
  it('normaliza teléfonos', () => {
    expect(waPhone('600 000 000')).toBe('34600000000');
    expect(waPhone('+34 611-222-333')).toBe('34611222333');
    expect(waPhone('0044 7700 900123')).toBe('447700900123');
    expect(waPhone('')).toBe('');
  });
  it('arma el enlace con el texto codificado', () => {
    expect(waUrl('611222333', 'Hola & adiós')).toBe('https://wa.me/34611222333?text=Hola%20%26%20adi%C3%B3s');
  });
});

describe('firma a distancia', () => {
  it('el enlace de firma lleva la nota y se lee igual', async () => {
    const r = await newRequest();
    const link = await makeSignLink(r, BASE);
    expect(link.startsWith(`${BASE}#/firmar?d=`)).toBe(true);
    const parsed = extractLinkData(`Mira esto:\n${link}\nGracias`);
    expect(parsed?.route).toBe('firmar');
    const data = await readSignLink(parsed!.d);
    expect(data).toEqual({ id: r.id, buzon: r.buzon, caducaAt: r.caducaAt, kind: 'encargo', agente, inmueble: r.inmueble, condiciones, borrador: true });
  });

  it('enlace dañado → error claro', async () => {
    await expect(readSignLink('abc')).rejects.toThrow(RemoteError);
    await expect(readReturnLink('abc')).rejects.toThrow(RemoteError);
  });

  async function clientSigns(r: Awaited<ReturnType<typeof newRequest>>, signedAt: string) {
    const data = await readSignLink(extractLinkData(await makeSignLink(r, BASE))!.d);
    const text = buildEncargo(data.agente, data.inmueble, data.condiciones, signedAt);
    const strokes = [Array.from({ length: 40 }, (_, i) => ({ x: i * 5, y: 30 + Math.sin(i) * 10 }))];
    const link = await makeReturnLink({ id: data.id, signedAt, hash: await textHash(text), strokes, dispositivo: 'iPhone de Ana' }, BASE);
    return { link, text };
  }

  it('la firma vuelve, se comprueba y se guarda una sola vez', async () => {
    const r = await newRequest();
    const signedAt = new Date(Date.now() + 60_000).toISOString();
    const { link, text } = await clientSigns(r, signedAt);
    expect(link.length).toBeLessThan(4000);
    const ret = await readReturnLink(extractLinkData(link)!.d);
    expect(ret.strokes[0]).toHaveLength(40);

    const id = await importRemoteSignature(db, ret, PNG, undefined);
    const doc = (await db.documents.get(id))!;
    expect(doc.parrafos).toEqual(text.parrafos);
    expect(doc.remota).toBe(true);
    expect(doc.dispositivo).toBe('iPhone de Ana');
    expect(doc.enviadoA).toBe('611222333');
    expect(doc.enviadoAt).toBe(r.createdAt);
    expect(await verifyDocument(doc)).toBe(true);
    expect(await verifyDocument({ ...doc, enviadoA: '699999999' })).toBe(false);
    expect(doc.venceAt?.slice(0, 7)).toBe(new Date(Date.parse(signedAt) + 182 * 86_400_000).toISOString().slice(0, 7));
    expect(await db.solicitudes.count()).toBe(0);

    // Abrir el mismo enlace otra vez no duplica
    expect(await importRemoteSignature(db, ret, PNG, undefined)).toBe(id);
    expect(await db.documents.count()).toBe(1);
  });

  it('rechaza una firma sobre un texto distinto al enviado', async () => {
    const r = await newRequest();
    const signedAt = new Date().toISOString();
    const otro = buildEncargo(agente, r.inmueble, { ...condiciones, honorarios: { tipo: 'porcentaje', porcentaje: 1 } }, signedAt);
    const link = await makeReturnLink({ id: r.id, signedAt, hash: await textHash(otro), strokes: [[{ x: 0, y: 0 }, { x: 100, y: 0 }]], dispositivo: '' }, BASE);
    const ret = await readReturnLink(extractLinkData(link)!.d);
    await expect(importRemoteSignature(db, ret, PNG)).rejects.toThrow(/no coincide/);
    expect(await db.documents.count()).toBe(0);
    expect(await db.solicitudes.count()).toBe(1);
  });

  it('sin la solicitud guardada no se importa', async () => {
    const r = await newRequest();
    const { link } = await clientSigns(r, new Date().toISOString());
    await db.solicitudes.clear();
    const ret = await readReturnLink(extractLinkData(link)!.d);
    await expect(importRemoteSignature(db, ret, PNG)).rejects.toThrow(new RepoError('NO_REQUEST'));
  });
});
