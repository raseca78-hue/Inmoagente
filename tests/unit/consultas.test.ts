import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { guardarConsulta, pisoDeConsulta, respuestaConsulta } from '../../src/db/consultas';
import { InmoDB } from '../../src/db/db';
import { saveProperty } from '../../src/db/repo';
import { limpiarTelefono, parseLead, parseLeads } from '../../src/lib/idealista';

// Datos inventados con la forma del correo real de Idealista (dic 2026).
const CORREO = `Tienes un nuevo mensaje
que espera tu respuesta

Ana Prueba

600 11 22 33

Hola,
me interesa este piso.
¿Tiene cargas la vivienda?

Un saludo

Responder desde idealista/tools
También puedes responderle\tcontestando a este email

Piso en Atlanterra b s/n, Zahara
Ref. 23
Código del anuncio 113207810
305.000 €
idealista, Madrid. Teléfono 911 22 33 44`;

const VACIO = { nombre: '', dni: '', telefono: '', email: '' };
let db: InmoDB;
beforeEach(() => { db = new InmoDB(`c-${crypto.randomUUID()}`); });
const piso = (o: object) => saveProperty(db, { titulo: 'Piso', tipo: 'Piso', operacion: 'venta', direccion: 'C/ X', localidad: 'Y', descripcion: '', propietario: VACIO, ...o } as never);

describe('correo de Idealista', () => {
  it('saca nombre, teléfono, mensaje y anuncio sin etiquetas', () => {
    expect(parseLead(CORREO)).toMatchObject({
      nombre: 'Ana Prueba', telefono: '600 112 233', email: '', ref: '23', codigo: '113207810', precioCents: 30500000, operacion: 'venta',
      titulo: 'Piso en Atlanterra b s/n, Zahara', notas: 'Hola,\nme interesa este piso.\n¿Tiene cargas la vivienda?\nUn saludo',
    });
  });
  it('vale con email, sin teléfono y con teléfono extranjero', () => {
    expect(parseLead(CORREO.replace('600 11 22 33', '600 11 22 33\nana@ejemplo.es'))).toMatchObject({ nombre: 'Ana Prueba', email: 'ana@ejemplo.es', telefono: '600 112 233' });
    const sin = parseLead(CORREO.replace('600 11 22 33', ''));
    expect(sin).toMatchObject({ nombre: 'Ana Prueba', telefono: '' });
    expect(sin.notas).toMatch(/^Hola,/);
    expect(parseLead(CORREO.replace('600 11 22 33', '+49 151 234 56789')).telefono).toBe('+4915123456789');
  });
  it('alquiler por el precio al mes, aunque el mensaje hable de comprar', () => {
    expect(parseLead(CORREO.replace('305.000 €', '600 €/mes').replace('me interesa', 'quiero comprar')).operacion).toBe('alquiler');
  });
  it('separa varios correos pegados', () => {
    const r = parseLeads(`${CORREO}\n\n${CORREO.replace('Ana Prueba', 'Luis Test').replace('600 11 22 33', '+34 611 22 33 44').replace('Ref. 23', 'Ref. 3').replace('113207810', '107660904')}`);
    expect(r.map((l) => [l.nombre, l.telefono, l.ref])).toEqual([['Ana Prueba', '600 112 233', '23'], ['Luis Test', '611 223 344', '3']]);
  });
  it('sigue leyendo el formato con etiquetas', () => {
    expect(parseLead('Nombre: Lucía\nTeléfono: +34 611 222 333\nEmail: l@ejemplo.es\nhttps://www.idealista.com/inmueble/123/\nMensaje: Busco alquilar'))
      .toMatchObject({ nombre: 'Lucía', telefono: '611 222 333', email: 'l@ejemplo.es', operacion: 'alquiler', notas: 'Busco alquilar' });
  });
  it('teléfonos', () => {
    expect(['0034 600-112-233', '600112233', '+44 7700 900123', '123'].map(limpiarTelefono)).toEqual(['600 112 233', '600 112 233', '+447700900123', '']);
  });
});

describe('guardar consultas', () => {
  it('une el cliente a su piso, no lo duplica y deja aviso para hoy', async () => {
    const id = await piso({ titulo: 'Apartamento', refAgencia: '23', precioCents: 30500000 });
    const otro = await piso({ titulo: 'Casa', refAgencia: '3', anuncio: 'https://www.idealista.com/inmueble/107660904/' });
    const pisos = await db.properties.toArray();
    const l = parseLead(CORREO);
    expect(pisoDeConsulta(l, pisos)?.id).toBe(id);
    const a = await guardarConsulta(db, l, id);
    expect(a).toMatchObject({ nuevo: true, repetida: false });
    expect(await guardarConsulta(db, l, id)).toMatchObject({ id: a.id, nuevo: false, repetida: true });
    const b = await guardarConsulta(db, { ...l, telefono: '+34 600112233', email: 'ana@ejemplo.es', notas: '¿Y esta?' }, otro);
    expect(b).toMatchObject({ id: a.id, nuevo: false, repetida: false });
    expect(await db.buyers.toArray()).toMatchObject([{ nombre: 'Ana Prueba', email: 'ana@ejemplo.es' }]);
    const acts = await db.actividades.where('buyerId').equals(a.id).toArray();
    expect(acts).toHaveLength(2);
    expect(acts[0]).toMatchObject({ hecho: 0, siguiente: 'Responder a su consulta' });
    expect(respuestaConsulta(acts[0], 'Ana Prueba', 'Rafa', 'Apartamento')).toBe('Hola Ana, soy Rafa. Gracias por tu interés en «Apartamento». ');
    expect(respuestaConsulta({ texto: 'Llamada' }, 'Ana', 'Rafa')).toBe('');
  });
  it('no adivina el piso si hay dos con el mismo precio', async () => {
    await piso({ precioCents: 30500000 }); await piso({ precioCents: 30500000 });
    expect(pisoDeConsulta(parseLead(CORREO.replace('Ref. 23', '').replace(/Código.*/, '')), await db.properties.toArray())).toBeUndefined();
  });
});
