import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { Buzon, type Env } from '../../worker/index';
import { TOPE_DIARIO } from '../../worker/ia';
import { completar, datosInmueble, nombreDePila, pedirRespuesta, peticionIA, sinDatos, textoDeConsulta, ultimaConsulta } from '../../src/lib/ia';
import { olvidarServidor, pedir, servidorVivo, SIN_SERVIDOR } from '../../src/lib/servidores';
import { PUENTE_URL, WEB_URL } from '../../src/lib/nativo';
import { sinContactos } from '../../src/lib/ia-tipos';
import type { Actividad, Buyer, Property } from '../../src/lib/types';

const piso = {
  id: 'p', operacion: 'venta', titulo: 'Bajo con jardín', tipo: 'Piso', direccion: 'Calle Secreta 7', localidad: 'Atlanterra', precioCents: 30500000, m2: 61.51, habitaciones: 2,
  descripcion: 'Con jardín y garaje. Llamar a Benita Propietaria, 699 88 77 66. Comunidad 80 €.', propietario: { nombre: 'Benita Propietaria', dni: '12345678Z', telefono: '699887766', email: 'b@x.es' }, refCatastral: '9872023VH5797S0001WX', createdAt: '', updatedAt: '',
} as Property;
const cliente = { id: 'c', nombre: 'Manuel Prueba', dni: '', telefono: '600112233', email: 'm@x.es', zonas: '', notas: '', createdAt: '', updatedAt: '' } as Buyer;

describe('lo que se manda a la IA', () => {
  it('no lleva nombres, teléfonos, emails, DNI ni dirección', () => {
    const p = peticionIA({ cliente, piso, mensaje: 'Soy Manuel Prueba, mi tlf es 600 11 22 33 (o +34600112233), m@x.es, 12345678Z. ¿Aceptáis 260.000 €? Referencia 2468', indicaciones: 'Dile a Manuel que lo hablo con Benita' });
    const t = JSON.stringify(p);
    for (const x of ['Manuel', 'Prueba', 'Benita', 'Propietaria', '600', '699', '@', '12345678', 'Secreta', '9872023']) expect(t).not.toContain(x);
    for (const x of ['260.000 €', '2468', '305.000', '61,51 m²', 'Atlanterra', 'Comunidad 80 €']) expect(t).toContain(x);
  });
  it('no confunde precios ni fechas con teléfonos', () => {
    for (const s of ['1.300.000 €', '305.000 € y 60 m²', 'el 14/12/2026 a las 18:49', 'del 2026 al 2028', '30.000 € de entrada y 2.000 € al mes', '110.300.000 €']) expect(sinContactos(s)).toBe(s);
    for (const s of ['665904638', '665 90 46 38', '665-904-638', '+49 163 6338000', '0033 7 66 96 68 47', '+596 696 27 21 98']) expect(sinContactos(`Mi tlf es ${s}.`)).toBe('Mi tlf es [teléfono].');
  });
  it('solo quita nombres con mayúscula', () => {
    expect(sinDatos('Mar quiere ver el mar. MAR insiste. Maravilla.', ['Mar López'])).toBe('[nombre] quiere ver el mar. [nombre] insiste. Maravilla.');
    expect(sinDatos('hola', ['daniel'])).toBe('hola');
  });
  it('tampoco la calle, aunque salga en el título o la descripción', () => {
    const t = datosInmueble({ ...piso, titulo: 'Piso en venta en Calle Algodón, 24', direccion: 'Calle Algodón, 24', descripcion: 'En la calle ALGODON 24, junto a la plaza. Suelo de 24 m².' });
    expect(t).not.toMatch(/algod/i);
    expect(t).toContain('En la [calle], junto a la plaza. Suelo de 24 m².');
    // Si la dirección es la propia localidad, la localidad se queda.
    expect(datosInmueble({ ...piso, direccion: 'Atlanterra B s/n' })).toContain('Localidad: Atlanterra');
  });
  it('datos del alquiler', () => {
    expect(datosInmueble({ ...piso, operacion: 'alquiler', precioCents: 40000, fianzaCents: 80000, amueblado: false })).toMatch(/Precio: 400 €\/mes\nFianza: 800 €[\s\S]*Amueblado: no/);
  });
});

describe('la respuesta', () => {
  it('pone los nombres en el móvil', () => {
    expect(nombreDePila('daniel')).toBe('Daniel');
    expect(nombreDePila('La Barqueña')).toBe('La Barqueña');
    expect(nombreDePila('Manuel (Atlanterra)')).toBe('Manuel');
    expect(['Sin nombre', '_', '600 11 22 33', ''].map(nombreDePila)).toEqual(['', '', '', '']);
    expect(completar('Hola {nombre}, soy {agente}. ¿Qué día?', 'Manuel Prueba', 'Rafa')).toBe('Hola Manuel, soy Rafa. ¿Qué día?');
    expect(completar('Hola {nombre}, gracias.', 'Sin nombre', '')).toBe('Hola, gracias.');
  });
  it('parte de la última consulta del piso', () => {
    const a = (id: string, fecha: string, texto: string, propertyId?: string) => ({ id, fecha, texto, propertyId }) as Actividad;
    const l = [a('1', '2026-12-01', 'Chat de Idealista. Bajo.\nPide visita', 'p'), a('2', '2026-12-20', 'Le he llamado', 'p'), a('3', '2026-12-25', 'Consulta de Idealista:\n¿Y la casa?', 'q')];
    expect(textoDeConsulta(ultimaConsulta(l, 'p'))).toBe('Pide visita');
    expect(textoDeConsulta(ultimaConsulta(l))).toBe('¿Y la casa?');
    expect(ultimaConsulta([])).toBeUndefined();
  });
});

describe('servidor', () => {
  const clave = 'a'.repeat(43);
  let pedidos: { url: string; clave: string | null; body: { model: string; messages: { role: string; content: string }[] } }[];
  let contesta: () => Response | Promise<Response>;
  let env: Env;
  const buena = { mensaje: '¿Tiene cargas?', indicaciones: '', inmueble: 'Precio: 1 €' };
  beforeEach(() => {
    olvidarServidor();
    pedidos = [];
    contesta = () => Response.json({ choices: [{ message: { content: '«Hola {nombre}, lo consulto.»' } }] });
    const objetos = new Map<string, Buzon>();
    const abrir = (n: string) => {
      if (!objetos.has(n)) {
        const d = new Map<string, unknown>();
        objetos.set(n, new Buzon({ storage: { get: async (k: string) => d.get(k), put: async (k: string, v: unknown) => void d.set(k, v), setAlarm: async () => undefined } } as never));
      }
      return objetos.get(n)!;
    };
    env = { IA_URL: 'https://ia.prueba/v1/chat/completions', IA_MODELO: 'modelo', IA_CLAVE: 'secreta', BUZON: { idFromName: (n: string) => n, get: (n: string) => ({ fetch: (u: string, i?: RequestInit) => abrir(n).fetch(new Request(u, i) as never) }) } } as unknown as Env;
    vi.stubGlobal('fetch', async (u: string, i?: RequestInit) => {
      if (String(u).startsWith('https://ia.prueba')) {
        pedidos.push({ url: String(u), clave: new Headers(i?.headers).get('Authorization'), body: JSON.parse(String(i?.body)) });
        return contesta();
      }
      return worker.fetch(new Request(u, i) as never, env);
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('pide la respuesta y limpia contactos que se hayan colado', async () => {
    expect(await pedirRespuesta(clave, { ...buena, mensaje: '¿Cargas? 600 11 22 33' })).toBe('Hola {nombre}, lo consulto.');
    expect(pedidos[0]).toMatchObject({ clave: 'Bearer secreta', body: { model: 'modelo', max_completion_tokens: 3000, reasoning_effort: 'low' } });
    expect(pedidos[0].body.messages[1].content).toContain('¿Cargas? [teléfono]');
  });
  it('sin activar, sin clave, vacío o con fallo de la IA, lo dice claro', async () => {
    await expect(pedirRespuesta('mala', buena)).rejects.toThrow(/clave del móvil/);
    await expect(pedirRespuesta(clave, { ...buena, mensaje: ' ' })).rejects.toThrow(/Escribe qué/);
    contesta = () => new Response('{"error":"repite la pregunta"}', { status: 500 });
    await expect(pedirRespuesta(clave, buena)).rejects.toThrow(/no ha podido contestar/);
    contesta = () => { throw new DOMException('x', 'TimeoutError'); };
    await expect(pedirRespuesta(clave, buena)).rejects.toThrow(/tarda demasiado/);
    contesta = () => Response.json({ choices: [] });
    await expect(pedirRespuesta(clave, buena)).rejects.toThrow(/no ha contestado nada/);
    env.IA_CLAVE = undefined;
    await expect(pedirRespuesta(clave, buena)).rejects.toThrow(/no están activadas/);
  });
  it('si una dirección se queda colgada, usa la otra; si se cuelgan todas, lo dice en segundos', async () => {
    const colgada = (i?: RequestInit) => new Promise<Response>((_, mal) => i!.signal!.addEventListener('abort', () => mal(new DOMException('x', 'AbortError'))));
    vi.stubGlobal('fetch', (u: string, i?: RequestInit) => (String(u).startsWith('https://b.') ? Promise.resolve(new Response('ok')) : colgada(i)));
    expect(await servidorVivo(['https://a.es', 'https://b.es'])).toBe('https://b.es');
    olvidarServidor();
    vi.useFakeTimers();
    const r = expect(servidorVivo(['https://a.es', 'https://c.es'])).rejects.toThrow(SIN_SERVIDOR);
    await vi.advanceTimersByTimeAsync(8300);
    await r;
    vi.useRealTimers();
  });
  it('con Cloudflare cortado, las peticiones van por el puente; lo que no cabe se avisa', async () => {
    const idas: string[] = [];
    vi.stubGlobal('fetch', (u: string, i?: RequestInit) => {
      if (String(u).startsWith(WEB_URL)) return new Promise((_, mal) => i!.signal!.addEventListener('abort', () => mal(new DOMException('x', 'AbortError'))));
      idas.push(String(u));
      return Promise.resolve(new Response('ok'));
    });
    expect((await pedir(`${WEB_URL}/pdf/abc`)).ok).toBe(true);
    expect(idas).toEqual([`${PUENTE_URL}/estado`, `${PUENTE_URL}/pdf/abc`]);
    await expect(pedir(`${WEB_URL}/pdf`, { method: 'POST', body: new Uint8Array(8_000_001) })).rejects.toThrow('muy grande');
  });
  it('tiene tope por conexión y tope total', async () => {
    const pide = (ip: string) => worker.fetch(new Request('https://x/ia/respuesta', { method: 'POST', headers: { Authorization: `Bearer ${clave}`, 'CF-Connecting-IP': ip }, body: JSON.stringify(buena) }) as never, env);
    for (let i = 0; i < 40; i++) expect((await pide('1.1.1.1')).status).toBe(200);
    expect((await pide('1.1.1.1')).status).toBe(429);
    for (let i = 40; i < TOPE_DIARIO; i++) expect((await pide(`2.2.${i}.1`)).status).toBe(200);
    expect((await pide('3.3.3.3')).status).toBe(429);
    expect(pedidos).toHaveLength(TOPE_DIARIO);
  });
});
