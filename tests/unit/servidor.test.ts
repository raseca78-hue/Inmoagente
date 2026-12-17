import { beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { Buzon, type Env } from '../../worker/index';
import { InmoDB } from '../../src/db/db';
import { buzonesPendientes, recogerFirmas } from '../../src/db/recibir';
import { cancelRemoteRequest, createRemoteRequest, getClaveMovil, getSettings, saveProperty } from '../../src/db/repo';
import { crearBuzon, dejarEnBuzon, mirarBuzon } from '../../src/lib/buzon';
import { deleteRemote, downloadPdf, SERVIDOR, SERVIDOR_ANTIGUO, uploadPdf } from '../../src/lib/cloud';
import { buildEncargo } from '../../src/lib/documents';
import { makeReturnLink, makeSignLink, readSignLink, textHash } from '../../src/lib/remote';
import type { AgentSnapshot } from '../../src/lib/types';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const agente: AgentSnapshot = { nombreComercial: 'RSC', titular: 'Rafa Prueba', nif: '12345678Z', direccion: '', localidad: 'Tahivilla', telefono: '600000000', email: '' };
const condiciones = { precioSalidaCents: 10_000_000, honorarios: { tipo: 'porcentaje' as const, porcentaje: 3 }, exclusiva: true, meses: 6 };
const trazo = [Array.from({ length: 12 }, (_, i) => ({ x: i * 10, y: (i % 2) * 20 }))];

/** KV en memoria con lo que usa el servidor. */
let kv: Map<string, { v: ArrayBuffer | string; m?: unknown }>;
/** Lo guardado en cada objeto (buzones y contadores), por nombre. */
let objetos: Map<string, { datos: Map<string, unknown>; alarma: number | null; o: Buzon }>;
let env: Env;
let red = true;
beforeEach(() => {
  kv = new Map();
  objetos = new Map();
  const abrir = (nombre: string) => {
    let x = objetos.get(nombre);
    if (!x) {
      const datos = new Map<string, unknown>();
      const nuevo = { datos, alarma: null as number | null, o: null as unknown as Buzon };
      const storage = {
        get: async (k: string) => datos.get(k), put: async (k: string, v: unknown) => void datos.set(k, v), deleteAll: async () => datos.clear(),
        setAlarm: async (t: number) => void (nuevo.alarma = t), deleteAlarm: async () => void (nuevo.alarma = null),
      };
      nuevo.o = new Buzon({ storage } as never);
      objetos.set(nombre, (x = nuevo));
    }
    return x;
  };
  red = true;
  const get = async (k: string, t?: string) => {
    const x = kv.get(k)?.v;
    return x === undefined ? null : t ? x : String(x);
  };
  env = {
    APP_ID: 'EQUIPO.app',
    ASSETS: { fetch: async () => new Response('web') },
    BUZON: { idFromName: (n: string) => n, get: (n: string) => ({ fetch: (u: string, i?: RequestInit) => abrir(n).o.fetch(new Request(u, i) as never) }) },
    DATOS: {
      get, delete: async (k: string) => void kv.delete(k),
      put: async (k: string, v: ArrayBuffer | string, o?: { metadata?: unknown }) => void kv.set(k, { v, m: o?.metadata }),
      getWithMetadata: async (k: string) => ({ value: kv.get(k)?.v ?? null, metadata: kv.get(k)?.m ?? null }),
    },
  } as unknown as Env;
  vi.stubGlobal('fetch', async (u: string, init?: RequestInit) => {
    if (!red) throw new TypeError('sin red');
    return worker.fetch(new Request(u, init) as never, env);
  });
});

const clave = (c: string) => c.repeat(43);

describe('servidor: PDF cifrados', () => {
  it('sube, baja y solo lo borra el móvil que lo subió', async () => {
    const pdf = new TextEncoder().encode('%PDF-1.7 contrato secreto de Lucía') as Uint8Array<ArrayBuffer>;
    const r = await uploadPdf(SERVIDOR, clave('a'), pdf);
    const guardado = [...kv.entries()].find(([k]) => k.startsWith('pdf:'))![1];
    expect(new TextDecoder().decode(guardado.v as ArrayBuffer)).not.toContain('PDF');
    expect(JSON.stringify(guardado.m)).not.toContain(clave('a'));
    expect(await downloadPdf(r)).toEqual(pdf);
    await deleteRemote(r, { claveMovil: clave('b') });
    expect(await downloadPdf(r)).toEqual(pdf);
    await deleteRemote(r, { claveMovil: clave('a') });
    await expect(downloadPdf(r)).rejects.toThrow(/ya no está/);
  });
  it('dos agentes distintos pueden usarlo a la vez', async () => {
    const d = new Uint8Array(50);
    await uploadPdf(SERVIDOR, clave('a'), d);
    await uploadPdf(SERVIDOR, clave('b'), d);
    expect([...kv.keys()].filter((k) => k.startsWith('pdf:'))).toHaveLength(2);
  });
  it('rechaza sin clave, demasiado grande y demasiados envíos en un día', async () => {
    const post = (body: BodyInit, auth?: string) => fetch(`${SERVIDOR}/pdf`, { method: 'POST', body, headers: auth ? { Authorization: `Bearer ${auth}` } : {} });
    expect((await post('x'.repeat(50))).status).toBe(401);
    expect((await post(new Uint8Array(20 * 1024 * 1024 + 1), clave('a'))).status).toBe(413);
    for (let i = 0; i < 40; i++) expect((await post('x'.repeat(50), clave('a'))).status).toBe(201);
    await expect(uploadPdf(SERVIDOR, clave('a'), new Uint8Array(50))).rejects.toThrow(/máximo de envíos/);
  });
  it('los PDF antiguos se borran en PresuFirma con su clave', async () => {
    const f = vi.fn(async () => new Response(null));
    vi.stubGlobal('fetch', f);
    await deleteRemote({ server: SERVIDOR_ANTIGUO, fileId: 'f', key: 'k' }, { claveMovil: 'nueva', clavePdf: 'vieja' });
    expect(f).toHaveBeenCalledWith(`${SERVIDOR_ANTIGUO}/pdf/f`, expect.objectContaining({ headers: { Authorization: 'Bearer vieja' } }));
  });
  it('sirve la web y la asociación con la app de iPhone', async () => {
    expect(await (await fetch(`${SERVIDOR}/`)).text()).toBe('web');
    const a = (await (await fetch(`${SERVIDOR}/.well-known/apple-app-site-association`)).json()) as { applinks: { details: { appIDs: string[] }[] } };
    expect(a.applinks.details[0].appIDs).toEqual(['EQUIPO.app']);
    expect((await fetch(`${SERVIDOR}/pdf/../secreto`)).status).toBe(200); // es la web, no datos
    expect((await fetch(`${SERVIDOR}/buzon/corto`)).status).toBe(404);
  });
});

describe('buzón de firmas', () => {
  it('una firma por buzón, cifrada, y no se puede pisar', async () => {
    const b = crearBuzon();
    expect(await mirarBuzon(b)).toBeNull();
    expect(await dejarEnBuzon(b, 'mi-firma')).toBe(true);
    expect(await dejarEnBuzon(b, 'otra')).toBe(false);
    expect(await mirarBuzon(b)).toBe('mi-firma');
    await expect(mirarBuzon({ ...b, key: crearBuzon().key })).rejects.toThrow();
    // Caduca a los 120 días y no queda nada
    const x = objetos.get(`buzon:${b.id}`)!;
    expect(Math.round((x.alarma! - Date.now()) / 86_400_000)).toBe(120);
    await x.o.alarm();
    expect(await mirarBuzon(b)).toBeNull();
  });
  it('la nota de encargo firmada llega sola a la app del agente', async () => {
    const db = new InmoDB(`test-${crypto.randomUUID()}`);
    const propertyId = await saveProperty(db, { titulo: 'Casa', tipo: 'Casa', direccion: 'Luna 6', localidad: 'Facinas', descripcion: '', propietario: { nombre: 'Ana', dni: '', telefono: '', email: '' } });
    const sol = await createRemoteRequest(db, { kind: 'encargo', propertyId, agente, inmueble: { titulo: 'Casa', direccion: 'Luna 6', localidad: 'Facinas', propietario: { nombre: 'Ana', dni: '' } }, condiciones, borrador: false, telefono: '' });
    // En el móvil de la propietaria
    const recibido = await readSignLink(new URL(await makeSignLink(sol, 'https://x/')).hash.split('d=')[1]);
    expect(recibido.buzon).toEqual(sol.buzon);
    const signedAt = new Date().toISOString();
    const vuelta = await makeReturnLink({ id: recibido.id, signedAt, hash: await textHash(buildEncargo(recibido.agente, recibido.inmueble, recibido.condiciones, signedAt)), strokes: trazo, dispositivo: 'iPhone' }, 'https://x/');
    expect(await dejarEnBuzon(recibido.buzon!, vuelta.split('d=')[1])).toBe(true);
    // En el del agente: sin conexión no pasa nada; con ella, se guarda y se vacía el buzón
    red = false;
    expect(await recogerFirmas(db, () => PNG)).toEqual({ firmas: [], errores: [] });
    red = true;
    const r = await recogerFirmas(db, () => PNG);
    expect(r.errores).toEqual([]);
    expect(r.firmas).toEqual([{ ruta: expect.stringMatching(/^\/documentos\//), nombre: 'Ana' }]);
    expect(await db.documents.count()).toBe(1);
    for (const [k, x] of objetos) if (k.startsWith('buzon:')) expect([x.datos.size, x.alarma]).toEqual([0, null]);
    expect(await buzonesPendientes(db)).toEqual([]);
  });
  it('una firma falsa no se guarda: se avisa y sigue esperando la buena', async () => {
    const db = new InmoDB(`test-${crypto.randomUUID()}`);
    const propertyId = await saveProperty(db, { titulo: 'Casa', tipo: 'Casa', direccion: 'L', localidad: '', descripcion: '', propietario: { nombre: 'Ana', dni: '', telefono: '', email: '' } });
    const sol = await createRemoteRequest(db, { kind: 'encargo', propertyId, agente, inmueble: { titulo: 'Casa', direccion: 'L', localidad: '', propietario: { nombre: 'Ana', dni: '' } }, condiciones, borrador: false, telefono: '' });
    const vuelta = await makeReturnLink({ id: sol.id, signedAt: new Date().toISOString(), hash: 'f'.repeat(64), strokes: trazo, dispositivo: '' }, 'https://x/');
    await dejarEnBuzon(sol.buzon!, vuelta.split('d=')[1]);
    expect((await recogerFirmas(db, () => PNG)).errores[0]).toMatch(/no coincide/);
    expect(await db.documents.count()).toBe(0);
    expect(await db.solicitudes.count()).toBe(1);
    await cancelRemoteRequest(db, sol.id);
    expect(await db.solicitudes.count()).toBe(0);
  });
  it('la clave del móvil se crea una vez y no toca los demás ajustes', async () => {
    const db = new InmoDB(`test-${crypto.randomUUID()}`);
    const k = await getClaveMovil(db);
    expect(k).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await getClaveMovil(db)).toBe(k);
    expect((await getSettings(db)).titular).toBe('');
  });
});
