import { describe, expect, it } from 'vitest';
import { buyersForProperty, matchPropertyBuyer, normalize, offerMessage, propertiesForBuyer, splitZones } from '../../src/lib/matching';
import type { Buyer, Property } from '../../src/lib/types';

const piso = (o: Partial<Property> = {}): Property => ({
  id: 'p1', titulo: 'Apartamento con terraza', tipo: 'Apartamento', direccion: 'Urb. Mar de Plata, Atlanterra', localidad: 'Zahara de los Atunes',
  precioCents: 25_000_000, m2: 75, habitaciones: 2, banos: 1, descripcion: '',
  propietario: { nombre: '', dni: '', telefono: '', email: '' }, createdAt: '', updatedAt: '', ...o,
});
const comprador = (o: Partial<Buyer> = {}): Buyer => ({
  id: 'b1', nombre: 'Juan Comprador', dni: '', telefono: '600111222', email: '', zonas: '', notas: '', createdAt: '', updatedAt: '', ...o,
});

describe('zonas', () => {
  it('normaliza acentos y separa por comas, «y» y «o»', () => {
    expect(normalize('Tarifa  (Cádiz)')).toBe('tarifa cadiz');
    expect(splitZones('Zahara, Atlanterra y Bolonia o Tarifa')).toEqual(['zahara', 'atlanterra', 'bolonia', 'tarifa']);
    expect(splitZones('  ,  ')).toEqual([]);
  });
});

describe('coincidencias', () => {
  it('encaja por zona (localidad o dirección), habitaciones y precio', () => {
    const m = matchPropertyBuyer(piso(), comprador({ zonas: 'Atlanterra', habMin: 2, presupuestoMaxCents: 30_000_000 }));
    expect(m?.motivos).toEqual(['Zona: Zahara de los Atunes', '2 hab (busca 2+)', 'Precio dentro de presupuesto (300.000 €)']);
    expect(m?.avisos).toEqual([]);
    expect(matchPropertyBuyer(piso(), comprador({ zonas: 'zahara' }))).not.toBeNull();
  });

  it('no encaja si falla cualquier criterio indicado', () => {
    expect(matchPropertyBuyer(piso(), comprador({ zonas: 'Tarifa' }))).toBeNull();
    expect(matchPropertyBuyer(piso(), comprador({ habMin: 3 }))).toBeNull();
    expect(matchPropertyBuyer(piso(), comprador({ presupuestoMaxCents: 20_000_000 }))).toBeNull();
  });

  it('hasta un 10 % por encima del presupuesto se ofrece con aviso', () => {
    const m = matchPropertyBuyer(piso({ precioCents: 26_400_000 }), comprador({ presupuestoMaxCents: 24_000_000 }));
    expect(m?.avisos).toEqual(['Un 10 % por encima de su presupuesto (240.000 €)']);
    expect(matchPropertyBuyer(piso({ precioCents: 26_500_000 }), comprador({ presupuestoMaxCents: 24_000_000 }))).toBeNull();
  });

  it('comprador sin preferencias, o datos del piso sin rellenar, no generan coincidencias falsas', () => {
    expect(matchPropertyBuyer(piso(), comprador())).toBeNull();
    expect(matchPropertyBuyer(piso({ precioCents: undefined }), comprador({ presupuestoMaxCents: 1 }))).toBeNull();
    const m = matchPropertyBuyer(piso({ habitaciones: undefined }), comprador({ zonas: 'Zahara', habMin: 3 }));
    expect(m?.avisos).toEqual(['El piso no tiene apuntadas las habitaciones']);
  });

  it('una zona corta no encaja dentro de otra palabra', () => {
    expect(matchPropertyBuyer(piso({ localidad: 'Vejer', direccion: 'Calle Real' }), comprador({ zonas: 'Ver' }))).toBeNull();
  });

  it('ordena: primero sin visitar y sin avisos', () => {
    const bs = [
      comprador({ id: 'a', nombre: 'Ana', zonas: 'Zahara' }),
      comprador({ id: 'b', nombre: 'Bea', zonas: 'Zahara', presupuestoMaxCents: 24_000_000 }),
      comprador({ id: 'c', nombre: 'Carlos', zonas: 'Zahara' }),
      comprador({ id: 'd', nombre: 'Dani', zonas: 'Bolonia' }),
    ];
    const r = buyersForProperty(piso(), bs, new Set(['a']));
    expect(r.map((m) => [m.buyer.nombre, m.yaVisitado])).toEqual([['Carlos', false], ['Bea', false], ['Ana', true]]);
    expect(propertiesForBuyer(bs[0], [piso(), piso({ id: 'p2', localidad: 'Tarifa', direccion: '' })]).map((m) => m.property.id)).toEqual(['p1']);
  });

  it('mensaje de WhatsApp natural', () => {
    expect(offerMessage(piso(), comprador(), 'RSC Inmobiliaria')).toBe(
      'Hola Juan, soy RSC Inmobiliaria. Tengo un apartamento en Zahara de los Atunes que encaja con lo que buscas: 2 habitaciones, 1 baño, 75 m², 250.000 €. ¿Te mando la ficha con fotos o te viene bien verlo?',
    );
    expect(offerMessage(piso({ tipo: 'Casa', localidad: '', habitaciones: undefined, banos: undefined, m2: undefined, precioCents: undefined }), comprador(), 'Rafa'))
      .toBe('Hola Juan, soy Rafa. Tengo una casa que encaja con lo que buscas. ¿Te mando la ficha con fotos o te viene bien verlo?');
  });
});
