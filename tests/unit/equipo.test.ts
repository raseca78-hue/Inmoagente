import { beforeEach, describe, expect, it } from 'vitest';
import worker, { Agencia, type Env } from '../../worker/index';
import { Buzon } from '../../worker/index';
import { InmoDB } from '../../src/db/db';
import {
  borrarAgencia, cambiarRol, conexion, crearAgencia, EquipoError, invitar, leerInvitacion, quitarMiembro, resumen, salir, sincronizar, unirse, usarRed,
} from '../../src/db/equipo';
import { cabe } from '../../src/db/limites';
import { addPhotos, saveProperty } from '../../src/db/repo';

const SRV = 'https://inmoagente.test';
const APP = 'https://inmoagente.test/';

/** Almacenamiento de objeto en memoria, con lo que usan Agencia y Buzon. */
function almacen() {
  const d = new Map<string, unknown>();
  const copia = <T>(v: T): T => (v instanceof ArrayBuffer ? (v.slice(0) as T) : structuredClone(v));
  return {
    d,
    get: async (k: string | string[]) => (Array.isArray(k) ? new Map(k.filter((x) => d.has(x)).map((x) => [x, copia(d.get(x))])) : copia(d.get(k))),
    put: async (k: string | Record<string, unknown>, v?: unknown) => {
      if (typeof k === 'string') d.set(k, copia(v));
      else for (const [a, b] of Object.entries(k)) d.set(a, copia(b));
    },
    delete: async (k: string | string[]) => {
      for (const x of Array.isArray(k) ? k : [k]) d.delete(x);
    },
    deleteAll: async () => d.clear(),
    list: async (o: { prefix: string; start?: string; limit?: number }) => {
      const ks = [...d.keys()].filter((k) => k.startsWith(o.prefix) && (!o.start || k >= o.start)).sort();
      return new Map(ks.slice(0, o.limit ?? Infinity).map((k) => [k, copia(d.get(k))]));
    },
    setAlarm: async () => undefined, deleteAlarm: async () => undefined,
  };
}

let agencias: Map<string, { s: ReturnType<typeof almacen>; o: Agencia }>;
let env: Env;
beforeEach(() => {
  agencias = new Map();
  const buzones = new Map<string, Buzon>();
  const ns = <T>(m: Map<string, T>, crear: () => T) => ({
    idFromName: (n: string) => n,
    get: (n: string) => ({
      fetch: (u: string, i?: RequestInit) => {
        if (!m.has(n)) m.set(n, crear());
        const x = m.get(n) as { o: { fetch(r: Request): Promise<Response> } } | Buzon;
        return ('o' in x ? x.o : x).fetch(new Request(u, i) as never);
      },
    }),
  });
  env = {
    APP_ID: 'X.app',
    ASSETS: { fetch: async () => new Response('web') },
    DATOS: {} as never,
    BUZON: ns(buzones, () => new Buzon({ storage: almacen() } as never)),
    AGENCIA: ns(agencias, () => {
      const s = almacen();
      return { s, o: new Agencia({ storage: s } as never) };
    }),
  } as unknown as Env;
  usarRed(async (u, init) => worker.fetch(new Request(u as string, init) as never, env));
});

let n = 0;
const movil = () => new InmoDB(`equipo-${++n}-${Math.random()}`);
const piso = (titulo: string) => ({
  titulo, tipo: 'Piso' as const, operacion: 'venta' as const, direccion: `${titulo} 1`, localidad: 'Tarifa', descripcion: '',
});
const titulos = async (db: InmoDB) => (await db.properties.toArray()).map((p) => p.titulo).sort();

async function agenciaCon(personas: number) {
  const director = movil();
  await saveProperty(director, piso('Piso del director'));
  await crearAgencia(director, 'RSC Inmobiliaria', 'Rafa', SRV);
  await sincronizar(director);
  const agentes: InmoDB[] = [];
  for (let i = 1; i < personas; i++) {
    const db = movil();
    const { enlace } = await invitar(director, 'agente', APP);
    const inv = leerInvitacion(enlace.split('?d=')[1]);
    await unirse(db, inv, `Agente ${i}`, false);
    await sincronizar(db);
    agentes.push(db);
  }
  return { director, agentes };
}

describe('modo equipo', () => {
  it('cinco móviles comparten los pisos y el servidor no puede leerlos', async () => {
    const { director, agentes } = await agenciaCon(5);
    await saveProperty(agentes[0], piso('Piso de Jessica'));
    await sincronizar(agentes[0]);
    for (const db of [director, ...agentes]) await sincronizar(db);
    for (const db of [director, ...agentes]) expect(await titulos(db)).toEqual(['Piso de Jessica', 'Piso del director']);
    // En el servidor todo está cifrado.
    const guardado = JSON.stringify([...[...agencias.values()][0].s.d.entries()]);
    expect(guardado).not.toContain('Jessica');
    expect(guardado).not.toContain('Tarifa');
    expect(guardado).not.toContain('RSC');
    expect(guardado).not.toContain('Agente 1');
    expect((await resumen(director)).miembros).toHaveLength(5);
  });

  it('las fotos llegan a los demás móviles y se suben una sola vez', async () => {
    const { director, agentes } = await agenciaCon(2);
    const id = (await director.properties.toArray())[0].id;
    const jpg = new Blob([new Uint8Array(300_000).map((_, i) => i % 251)], { type: 'image/jpeg' });
    await addPhotos(director, id, [jpg]);
    await sincronizar(director);
    await sincronizar(agentes[0]);
    const f = await agentes[0].photos.where('propertyId').equals(id).toArray();
    expect(f).toHaveLength(1);
    expect(f[0].blob.size).toBe(300_000);
    expect(f[0].blob.type).toBe('image/jpeg');
    expect(new Uint8Array(await f[0].blob.arrayBuffer())).toEqual(new Uint8Array(await jpg.arrayBuffer()));
    const s = [...agencias.values()][0].s.d;
    expect([...s.keys()].filter((k) => k.startsWith('b:'))).toHaveLength(1);
    // Sincronizar otra vez no vuelve a subir nada.
    expect(await sincronizar(director)).toEqual({ subidos: 0, bajados: 0 });
    expect(await sincronizar(agentes[0])).toEqual({ subidos: 0, bajados: 0 });
  });

  it('cambios y borrados llegan a todos; el último cambio gana', async () => {
    const { director, agentes } = await agenciaCon(3);
    const p = (await director.properties.toArray())[0];
    await director.properties.update(p.id, { titulo: 'Cambio del director' });
    await agentes[0].properties.update(p.id, { titulo: 'Cambio de Agente 1' });
    await sincronizar(director);
    await sincronizar(agentes[0]);
    await sincronizar(director);
    await sincronizar(agentes[1]);
    for (const db of [director, ...agentes]) expect(await titulos(db)).toEqual(['Cambio de Agente 1']);
    await agentes[1].properties.delete(p.id);
    await sincronizar(agentes[1]);
    for (const db of [director, agentes[0]]) {
      await sincronizar(db);
      expect(await db.properties.count()).toBe(0);
    }
  });

  it('quien entra puede empezar vacío o juntar lo suyo', async () => {
    const director = movil();
    await crearAgencia(director, 'RSC', 'Rafa', SRV);
    await saveProperty(director, piso('De la agencia'));
    await sincronizar(director);
    const a = movil();
    await saveProperty(a, piso('Mío de antes'));
    await unirse(a, leerInvitacion((await invitar(director, 'agente', APP)).enlace.split('?d=')[1]), 'Ana', true);
    await sincronizar(a);
    expect(await titulos(a)).toEqual(['De la agencia']);
    const b = movil();
    await saveProperty(b, piso('Mío de antes'));
    await unirse(b, leerInvitacion((await invitar(director, 'agente', APP)).enlace.split('?d=')[1]), 'Bea', false);
    await sincronizar(b);
    await sincronizar(director);
    expect(await titulos(director)).toEqual(['De la agencia', 'Mío de antes']);
  });

  it('una invitación sirve una sola vez y el enlace no lleva nada que el servidor vea', async () => {
    const director = movil();
    await crearAgencia(director, 'RSC', 'Rafa', SRV);
    const { enlace } = await invitar(director, 'agente', APP);
    expect(enlace.startsWith(`${APP}#/equipo/unirse?d=`)).toBe(true);
    const inv = leerInvitacion(enlace.split('?d=')[1]);
    await unirse(movil(), inv, 'Ana', false);
    await expect(unirse(movil(), inv, 'Otra', false)).rejects.toThrow(/ya se ha usado/);
    expect(() => leerInvitacion('basura')).toThrow(EquipoError);
  });

  it('el director quita a alguien: ese móvil deja de sincronizar; solo el director gestiona', async () => {
    const { director, agentes } = await agenciaCon(3);
    const yo = await resumen(agentes[0]);
    await expect(quitarMiembro(agentes[0], (await resumen(director)).yo.id)).rejects.toThrow(/Solo el director/);
    await expect(invitar(agentes[0], 'agente', APP)).rejects.toThrow(/Solo el director/);
    await quitarMiembro(director, yo.yo.id);
    await expect(sincronizar(agentes[0])).rejects.toThrow(/ya no forma parte/);
    expect((await conexion(agentes[0]))?.estado).toBe('fuera');
    expect(await titulos(agentes[0])).toEqual(['Piso del director']);
    // Sigue funcionando para los demás.
    await sincronizar(agentes[1]);
  });

  it('el último director no puede irse dejando a los demás; puede nombrar otro', async () => {
    const { director, agentes } = await agenciaCon(2);
    await expect(salir(director, false)).rejects.toThrow(/nombra director/);
    const otro = (await resumen(director)).miembros.find((m) => m.nombre === 'Agente 1')!;
    await cambiarRol(director, otro.id, 'director');
    await salir(director, true);
    expect(await conexion(director)).toBeUndefined();
    expect(await director.properties.count()).toBe(0);
    expect((await resumen(agentes[0])).yo.rol).toBe('director');
  });

  it('borrar la agencia borra todo del servidor', async () => {
    const { director, agentes } = await agenciaCon(2);
    await borrarAgencia(director);
    expect([...agencias.values()][0].s.d.size).toBe(0);
    await expect(sincronizar(agentes[0])).rejects.toThrow(/ya no existe/);
    expect(await titulos(agentes[0])).toEqual(['Piso del director']);
  });

  it('en una agencia no hay límites de la versión gratis', async () => {
    const db = movil();
    await saveProperty(db, piso('Uno'));
    await saveProperty(db, piso('Dos'));
    expect(await cabe(db, 'piso')).toBe(false);
    await crearAgencia(db, 'RSC', 'Rafa', SRV);
    expect(await cabe(db, 'piso')).toBe(true);
  });

  it('sin conexión no se pierde nada: se sube la próxima vez', async () => {
    const { director, agentes } = await agenciaCon(2);
    usarRed(async () => {
      throw new TypeError('sin red');
    });
    await saveProperty(director, piso('Sin cobertura'));
    await expect(sincronizar(director)).rejects.toThrow(/Sin conexión/);
    expect((await conexion(director))?.estado).toBe('activa');
    usarRed(async (u, init) => worker.fetch(new Request(u as string, init) as never, env));
    await sincronizar(director);
    await sincronizar(agentes[0]);
    expect(await titulos(agentes[0])).toEqual(['Piso del director', 'Sin cobertura']);
  });
});
