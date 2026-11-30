import { describe, expect, it } from 'vitest';
import { buildFicha, fichaFileName, fichaLocation, fichaSpecs } from '../../src/lib/ficha';
import type { Property } from '../../src/lib/types';

const p: Property = {
  id: 'abcdef12-3456', titulo: 'Ático con vistas al mar', tipo: 'Ático', direccion: 'Calle Sol 3', localidad: 'Tarifa',
  precioCents: 32_000_000, m2: 90.5, habitaciones: 3, banos: 2, descripcion: 'Luminoso.\nReformado en 2024.',
  propietario: { nombre: 'Ana', dni: 'X1234567L', telefono: '611', email: '' }, createdAt: '', updatedAt: '',
};
const agente = { nombreComercial: 'RSC Inmobiliaria', titular: 'Rafa', nif: '', direccion: '', localidad: '', telefono: '600 000 000', email: 'a@b.es' };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('ficha comercial', () => {
  it('características solo con los datos que hay', () => {
    expect(fichaSpecs(p)).toEqual([['Tipo', 'Ático'], ['Superficie', '90,5 m²'], ['Habitaciones', '3'], ['Baños', '2']]);
    expect(fichaSpecs({ ...p, m2: undefined, banos: undefined })).toEqual([['Tipo', 'Ático'], ['Habitaciones', '3']]);
  });

  it('la dirección exacta solo sale si se pide', () => {
    expect(fichaLocation(p, false)).toBe('Tarifa');
    expect(fichaLocation(p, true)).toBe('Calle Sol 3, Tarifa');
  });

  it('nombre de archivo limpio', () => {
    expect(fichaFileName(p)).toBe('ficha-atico-con-vistas-al-mar.pdf');
  });

  it('PDF con y sin fotos; sin la dirección exacta no aparece en el PDF', () => {
    const sin = buildFicha({ ...p, precioCents: undefined, descripcion: '' }, [], agente, { direccionExacta: false, fecha: '2026-11-30T10:00:00Z' });
    expect(sin.getNumberOfPages()).toBe(1);
    const con = buildFicha(p, Array(7).fill({ dataUrl: PNG }), agente, { direccionExacta: false, fecha: '2026-11-30T10:00:00Z' });
    const raw = con.output();
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(raw).not.toContain('Calle Sol');
    expect(buildFicha(p, [], agente, { direccionExacta: true, fecha: '2026-11-30T10:00:00Z' }).output()).toContain('Calle Sol');
  });
});
