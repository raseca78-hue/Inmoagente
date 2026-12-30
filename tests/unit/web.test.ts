import { beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { Web, type Env } from '../../webs/index';
import { exportAll, importAll } from '../../src/db/backup';
import { InmoDB } from '../../src/db/db';
import { addPhotos, deletePhoto, deleteProperty, EMPTY_SETTINGS, getSettings, listPhotos, saveProperty, saveSettings } from '../../src/db/repo';
import { borrarWeb, crearWeb, guardarTextosWeb, publicarPiso, quitarDeWeb, sincronizarWeb } from '../../src/db/web';
import { avisosWeb, enlacePiso, tituloWeb, WEBS_URL } from '../../src/lib/web';
import { slugValido } from '../../src/lib/web-tipos';
import type { AgentSettings, Property } from '../../src/lib/types';

vi.mock('../../src/lib/pro', async (orig) => ({ ...(await orig<object>()), comprobarPro: async () => ({ pro: true }) }));

let objetos: Map<string, { datos: Map<string, unknown>; o: Web }>;
let env: Env;
let red = true;
let llamadas: string[] = [];
let db: InmoDB;
let n = 0;

const agente: AgentSettings = { ...EMPTY_SETTINGS, nombreComercial: 'Casas Prueba', titular: 'Lucía Titular', nif: '12345678Z', direccion: 'Calle Mayor 1', localidad: 'Tarifa', telefono: '600 111 222', email: 'hola@ejemplo.es' };
const textos = { lema: 'Tu casa <aquí>', intro: 'Pisos', sobre: '', gastos: 'Gastos aparte.', color: 'verde' as const };
const piso = { titulo: 'Bajo con jardín', tipo: 'Piso' as const, direccion: 'Calle Atardecer 7, 2.º B', localidad: 'Facinas', precioCents: 19_700_000, m2: 61.5, habitaciones: 2, banos: 1, refCatastral: '9872023VH5797S0001WX', descripcion: 'Luminoso.\n<script>alert(1)</script>', propietario: { nombre: 'Manolo Dueño', dni: '00000000T', telefono: '655 444 333', email: 'dueno@ejemplo.es' } };
const jpg = (x: number, len = 300) => new Blob([Uint8Array.from({ length: len }, (_, i) => (i < 3 ? [0xff, 0xd8, 0xff][i] : (i * x) % 256))], { type: 'image/jpeg' });
const pub = { titulo: '', certificado: 'E' as const, estado: 'disponible' as const };
const ver = (ruta: string) => worker.fetch(new Request(`${WEBS_URL}${ruta}`) as never, env);
const html = async (ruta: string) => (await ver(ruta)).text();
const datosDe = (slug: string) => objetos.get(`web:${slug}`)!.datos;

beforeEach(async () => {
  objetos = new Map();
  red = true;
  llamadas = [];
  const abrir = (nombre: string) => {
    let x = objetos.get(nombre);
    if (!x) {
      const datos = new Map<string, unknown>();
      const storage = {
        get: async (k: string) => structuredClone(datos.get(k)),
        put: async (k: string | object, v?: unknown) => void (typeof k === 'string' ? datos.set(k, structuredClone(v)) : Object.entries(k).forEach(([a, b]) => datos.set(a, structuredClone(b)))),
        delete: async (k: string) => datos.delete(k), deleteAll: async () => datos.clear(), setAlarm: async () => undefined,
        list: async ({ prefix }: { prefix: string }) => new Map([...datos].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1))),
      };
      objetos.set(nombre, (x = { datos, o: new Web({ storage } as never) }));
    }
    return x;
  };
  env = { WEB: { idFromName: (s: string) => s, get: (s: string) => ({ fetch: (u: string, i?: RequestInit) => abrir(s).o.fetch(new Request(u, i) as never) }) } } as unknown as Env;
  vi.stubGlobal('fetch', async (u: string, init?: RequestInit) => {
    if (!red) throw new TypeError('sin red');
    llamadas.push(`${init?.method ?? 'GET'} ${new URL(u).pathname}`);
    return worker.fetch(new Request(u, init) as never, env);
  });
  db = new InmoDB(`web-${n++}`);
  await saveSettings(db, agente);
});

async function conPiso(): Promise<string> {
  await crearWeb(db, 'casas-prueba', textos);
  const id = await saveProperty(db, piso);
  await addPhotos(db, id, [jpg(3), jpg(5, 300_000)]);
  await publicarPiso(db, id, pub);
  return id;
}

describe('web del agente', () => {
  it('publica el piso con sus fotos y no enseña dirección, catastro ni propietario', async () => {
    const id = await conPiso();
    const p = (await db.properties.get(id))!;
    const portada = await html('/casas-prueba');
    expect(portada).toContain('Bajo con jardín');
    expect(portada).toContain('197.000 €');
    const r = await ver(new URL(enlacePiso(p)).pathname);
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    const h = await r.text();
    expect(h).toContain('61,5 m²');
    expect(h).toContain('og:image');
    const todo = portada + h + JSON.stringify([...datosDe('casas-prueba')].filter(([k]) => !k.startsWith('t:')));
    for (const secreto of ['Atardecer', '9872023VH', 'Manolo', '655', 'dueno@', '00000000T']) expect(todo).not.toContain(secreto);
    // El titular solo sale en los textos legales.
    expect(portada + h).not.toContain('Lucía Titular');
    expect(await html('/casas-prueba/aviso-legal')).toContain('Lucía Titular');
    const foto = await ver(/\/casas-prueba\/foto\/[a-f0-9]{64}/.exec(h)![0]);
    expect(foto.headers.get('Content-Type')).toBe('image/jpeg');
    const grande = [...h.matchAll(/<img src="([^"]+)"/g)][1][1];
    expect((await (await ver(grande)).arrayBuffer()).byteLength).toBe(300_000);
  });

  it('lo que escribe el agente no puede meter código', async () => {
    const id = await conPiso();
    const h = (await html(new URL(enlacePiso((await db.properties.get(id))!)).pathname)) + (await html('/casas-prueba'));
    expect(h).not.toContain('<script>alert');
    expect(h).not.toContain('<aquí>');
  });

  it('solo manda lo que cambia, y el enlace sigue valiendo si cambia el título', async () => {
    const id = await conPiso();
    const antes = new URL(enlacePiso((await db.properties.get(id))!)).pathname;
    llamadas = [];
    await sincronizarWeb(db);
    expect(llamadas).toEqual(['GET /api/casas-prueba']);
    await saveProperty(db, { ...piso, titulo: 'Rebajado', precioCents: 18_000_000 }, id);
    llamadas = [];
    await sincronizarWeb(db);
    expect(llamadas).toEqual(['GET /api/casas-prueba', `PUT /api/casas-prueba/pisos/${id}`]);
    expect(await html(antes)).toContain('180.000 €');
    await publicarPiso(db, id, { ...pub, estado: 'cerrado' });
    expect(await html(antes)).toContain('Vendido');
  });

  it('borra del servidor las fotos quitadas, los pisos quitados y los borrados', async () => {
    const id = await conPiso();
    const fotos = () => [...datosDe('casas-prueba').keys()].filter((k) => k.startsWith('f:')).length;
    expect(fotos()).toBe(2);
    await deletePhoto(db, (await listPhotos(db, id))[0].id);
    await sincronizarWeb(db);
    expect(fotos()).toBe(1);
    const ruta = new URL(enlacePiso((await db.properties.get(id))!)).pathname;
    await quitarDeWeb(db, id);
    expect((await ver(ruta)).status).toBe(404);
    expect([...datosDe('casas-prueba').keys()].filter((k) => /^[ftp]:/.test(k))).toEqual([]);
    await publicarPiso(db, id, pub);
    await deleteProperty(db, id);
    await sincronizarWeb(db);
    expect((await ver(ruta)).status).toBe(404);
  });

  it('sin conexión avisa y lo manda después', async () => {
    const id = await conPiso();
    red = false;
    await saveProperty(db, { ...piso, precioCents: 15_000_000 }, id);
    await expect(sincronizarWeb(db)).rejects.toThrow('No hay conexión');
    red = true;
    await sincronizarWeb(db);
    expect(await html('/casas-prueba')).toContain('150.000 €');
  });

  it('nadie más puede cambiar la web ni quedarse con su dirección, tampoco después de borrarla', async () => {
    await conPiso();
    const otro = new InmoDB(`web-otro-${n++}`);
    await saveSettings(otro, agente);
    await expect(crearWeb(otro, 'casas-prueba', textos)).rejects.toThrow('otra inmobiliaria');
    const r = await fetch(`${WEBS_URL}/api/casas-prueba`, { method: 'DELETE', headers: { Authorization: `Bearer ${'x'.repeat(43)}` } });
    expect(r.status).toBe(403);
    expect((await fetch(`${WEBS_URL}/api/casas-prueba`, { method: 'DELETE' })).status).toBe(401);
    await borrarWeb(db);
    expect((await ver('/casas-prueba')).status).toBe(404);
    expect((await db.properties.toArray()).every((p) => !p.web)).toBe(true);
    await expect(crearWeb(otro, 'casas-prueba', textos)).rejects.toThrow('otra inmobiliaria');
    await crearWeb(db, 'casas-prueba', textos);
    expect((await ver('/casas-prueba')).status).toBe(200);
  });

  it('sube el logo y los textos nuevos', async () => {
    await conPiso();
    await saveSettings(db, { ...(await getSettings(db)), logoPng: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==' });
    await guardarTextosWeb(db, { ...textos, lema: 'Otra frase', color: 'azul' });
    await sincronizarWeb(db);
    const h = await html('/casas-prueba');
    expect(h).toContain('Otra frase');
    expect(h).toContain('c-azul');
    expect(h).toMatch(/<img src="\/casas-prueba\/foto\/[a-f0-9]{64}" alt="Casas Prueba">/);
  });

  it('no publica pisos para captar, sin fotos ni sin datos legales', async () => {
    await saveSettings(db, { ...agente, nif: '' });
    await expect(crearWeb(db, 'casas-prueba', textos)).rejects.toThrow('NIF');
    await saveSettings(db, agente);
    await crearWeb(db, 'casas-prueba', textos);
    const id = await saveProperty(db, { ...piso, paraCaptar: true });
    await expect(publicarPiso(db, id, pub)).rejects.toThrow('particular');
    const id2 = await saveProperty(db, piso);
    await expect(publicarPiso(db, id2, pub)).rejects.toThrow('foto');
  });

  it('restaurar una copia sin web conserva la clave de la web', async () => {
    const vieja = await exportAll(db);
    await conPiso();
    const { web } = await getSettings(db);
    await importAll(db, vieja);
    expect((await getSettings(db)).web).toEqual(web);
  });

  it('el servidor rechaza lo que no es una foto y funciona con dominio propio', async () => {
    await conPiso();
    const { web } = await getSettings(db);
    const r = await fetch(`${WEBS_URL}/api/casas-prueba/fotos/${'a'.repeat(64)}`, { method: 'PUT', body: '<svg onload=alert(1)>', headers: { Authorization: `Bearer ${web!.clave}` } });
    expect(r.status).toBe(400);
    env.DOMINIOS = '{"casasprueba.es":"casas-prueba"}';
    const h = await (await worker.fetch(new Request('https://www.casasprueba.es/') as never, env)).text();
    expect(h).toMatch(/href="\/bajo-con-jardin-/);
  });
});

describe('portada propia de RSC', () => {
  it('sale en su dirección con los pisos de la app, sin datos privados ni código, y no en las demás', async () => {
    await crearWeb(db, 'rsc-inmobiliaria', textos);
    let h = await html('/rsc-inmobiliaria');
    expect(h).toContain('Estamos preparando los primeros anuncios');
    const id = await saveProperty(db, piso);
    await addPhotos(db, id, [jpg(3), jpg(5)]);
    await publicarPiso(db, id, pub);
    h = await html('/rsc-inmobiliaria');
    expect(h).toContain('¿Cuánto vale tu casa hoy?');
    expect(h).toContain('data-zona="interior" data-tipo="piso" data-precio="197000" data-n="2"');
    expect(h).toContain('Certificado energético: <b>E</b>');
    for (const x of ['Atardecer', '9872023VH', 'Manolo', '655', 'dueno@', 'Lucía Titular', '<script>alert', '<aquí>', ' style=']) expect(h).not.toContain(x);
    const interior = await html(new URL(enlacePiso((await db.properties.get(id))!)).pathname);
    expect(interior).toContain('/estatico/rsc/interior.css');
    await crearWeb(new InmoDB(`web-x-${n++}`), 'otra-casa', textos).catch(() => undefined);
    expect(await html('/otra-casa')).not.toContain('/estatico/rsc/');
  });
});

describe('avisos antes de publicar', () => {
  const p = { ...piso, id: 'x', createdAt: '', updatedAt: '' } as Property;
  it('detecta la calle y el teléfono del propietario', () => {
    expect(tituloWeb({ ...p, titulo: 'Piso calle Atardecer' })).toBe('Piso en Facinas');
    expect(tituloWeb(p)).toBe('Bajo con jardín');
    const a = avisosWeb({ ...p, descripcion: 'En C/ Atardecer. Llamar al 655-444-333', anuncio: 'https://www.idealista.com/x' }, 'Bajo');
    expect(a).toHaveLength(3);
    expect(avisosWeb(p, 'Bajo')).toEqual([]);
  });
  it('direcciones válidas', () => {
    expect(['rsc-inmobiliaria', 'abc'].every(slugValido)).toBe(true);
    expect(['api', '-ab', 'ab', 'Á b', 'a'.repeat(41)].some(slugValido)).toBe(false);
  });
});
