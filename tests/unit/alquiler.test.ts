import { describe, expect, it } from 'vitest';
import { buildEncargo, buildVisita, validateEncargoConditions } from '../../src/lib/documents';
import type { AgentSnapshot, Buyer, Property } from '../../src/lib/types';

const agente: AgentSnapshot = { nombreComercial: 'RSC', titular: 'Rafa Prueba', nif: '12345678Z', direccion: 'Calle 1', localidad: 'Tahivilla', telefono: '600000000', email: 'a@b.es' };
const inmueble = { titulo: 'Piso playa', direccion: 'Calle Mar 1', localidad: 'Zahara', propietario: { nombre: 'Luis Gil', dni: '12345678Z' } };
const cond = { precioSalidaCents: 900_00, honorarios: { tipo: 'porcentaje', porcentaje: 8.33 } as const, exclusiva: true, meses: 3 };
const prop = { id: 'p', titulo: 'Piso playa', tipo: 'Piso', direccion: 'Calle Mar 1', localidad: 'Zahara', descripcion: '', operacion: 'alquiler', propietario: { nombre: '', dni: '', telefono: '', email: '' }, createdAt: '', updatedAt: '' } as Property;
const buyer = { id: 'b', nombre: 'Ana Ruiz', dni: '', telefono: '', email: '', zonas: '', notas: '', createdAt: '', updatedAt: '' } as Buyer;
const at = '2026-12-02T10:00:00Z';

describe('documentos de alquiler', () => {
  it('la nota de encargo de alquiler habla de arrendatario, renta mensual y honorarios del propietario', () => {
    const d = buildEncargo(agente, inmueble, { ...cond, operacion: 'alquiler' }, at);
    const t = d.parrafos.join('\n');
    expect(d.titulo).toBe('Nota de encargo de alquiler en exclusiva');
    expect(t).toContain('arrendatario');
    expect(t).toContain('renta mensual de salida');
    expect(t).toContain('renta de un año');
    expect(t).toContain('no cobrará honorarios al arrendatario');
    expect(t).not.toContain('comprador');
  });
  it('sin operación sigue siendo la nota de venta de siempre', () => {
    const d = buildEncargo(agente, inmueble, cond, at);
    expect(d.titulo).toBe('Nota de encargo de venta en exclusiva');
    expect(d.parrafos.join('\n')).toContain('un comprador');
  });
  it('la hoja de visita de alquiler no cobra honorarios al visitante', () => {
    const d = buildVisita(agente, prop, buyer, { visitAt: at, honorariosComprador: { tipo: 'ninguno' }, mesesProteccion: 3, operacion: 'alquiler' });
    const t = d.parrafos.join('\n');
    expect(d.titulo).toBe('Hoja de visita de alquiler');
    expect(t).toContain('no abonará');
    expect(t).not.toContain('compra el inmueble');
  });
  it('el mensaje de error pide la renta en alquiler', () => {
    expect(validateEncargoConditions({ honorarios: cond.honorarios, meses: 3, operacion: 'alquiler' })).toContain('Indica la renta mensual de salida.');
  });
});
