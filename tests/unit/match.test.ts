import { describe, expect, it } from 'vitest';
import { buyersForProperty, matchBuyerProperty, whatsappUrl } from '../../src/lib/match';
import { parseLead } from '../../src/lib/idealista';
import type { Buyer, Property } from '../../src/lib/types';

const prop = (o: Partial<Property> = {}): Property => ({
  id: 'p', titulo: 'Ático', tipo: 'Ático', direccion: 'Calle Mar 1', localidad: 'Zahara de los Atunes',
  precioCents: 300_000_00, habitaciones: 3, descripcion: '', propietario: { nombre: '', dni: '', telefono: '', email: '' },
  createdAt: '', updatedAt: '', ...o,
});
const buyer = (o: Partial<Buyer> = {}): Buyer => ({
  id: 'b', nombre: 'Ana', dni: '', telefono: '', email: '', zonas: '', notas: '', createdAt: '', updatedAt: '', ...o,
});

describe('cruce comprador–piso', () => {
  it('encaja por presupuesto, habitaciones y zona (sin acentos ni mayúsculas)', () => {
    const m = matchBuyerProperty(buyer({ presupuestoMaxCents: 350_000_00, habMin: 2, zonas: 'Atlanterra, ZAHARA' }), prop());
    expect(m?.criterios).toBe(3);
  });
  it('descarta por precio, habitaciones, zona u operación', () => {
    expect(matchBuyerProperty(buyer({ presupuestoMaxCents: 200_000_00 }), prop())).toBeNull();
    expect(matchBuyerProperty(buyer({ habMin: 4 }), prop())).toBeNull();
    expect(matchBuyerProperty(buyer({ zonas: 'Conil' }), prop())).toBeNull();
    expect(matchBuyerProperty(buyer({ habMin: 1, operacion: 'alquiler' }), prop())).toBeNull();
  });
  it('sin criterios comprobables no propone nada', () => {
    expect(matchBuyerProperty(buyer(), prop())).toBeNull();
    expect(matchBuyerProperty(buyer({ habMin: 2 }), prop({ habitaciones: undefined }))).toBeNull();
  });
  it('alquiler con alquiler', () => {
    const p = prop({ operacion: 'alquiler', precioCents: 900_00 });
    expect(matchBuyerProperty(buyer({ operacion: 'alquiler', presupuestoMaxCents: 1000_00 }), p)).not.toBeNull();
    expect(matchBuyerProperty(buyer({ presupuestoMaxCents: 1000_00 }), p)).toBeNull();
  });
  it('ordena por número de criterios', () => {
    const r = buyersForProperty([buyer({ id: '1', habMin: 1 }), buyer({ id: '2', habMin: 1, zonas: 'Zahara' })], prop());
    expect(r.map((x) => x.buyer.id)).toEqual(['2', '1']);
  });
  it('enlace de WhatsApp', () => {
    expect(whatsappUrl('612 345 678', 'Hola')).toBe('https://wa.me/34612345678?text=Hola');
    expect(whatsappUrl('abc', 'x')).toBeNull();
  });
});

describe('lectura de consultas', () => {
  it('saca nombre, teléfono, email, anuncio y operación', () => {
    const l = parseLead(`Nueva consulta sobre tu anuncio de alquiler
https://www.idealista.com/inmueble/12345678/
Nombre: María López
Teléfono: +34 612 345 678
Email: maria@example.com
Mensaje: Hola, ¿sigue disponible?
Me gustaría verlo el sábado.`);
    expect(l).toMatchObject({ nombre: 'María López', telefono: '612 345 678', email: 'maria@example.com', operacion: 'alquiler' });
    expect(l.anuncio).toContain('idealista.com/inmueble/12345678');
    expect(l.notas).toContain('sigue disponible');
  });
  it('lo que falta queda vacío', () => {
    const l = parseLead('Hola');
    expect(l).toMatchObject({ nombre: '', telefono: '', email: '', anuncio: '', operacion: 'venta' });
  });
});
