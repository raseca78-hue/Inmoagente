import { describe, expect, it } from 'vitest';
import { makeCaptacionLink, makeFichaReturnLink, readCaptacionLink, readFichaReturnLink, tituloFicha, validateFicha, type FichaPropietario } from '../../src/lib/captacion';
import { extractLinkData, RemoteError } from '../../src/lib/remote';
import type { AgentSnapshot } from '../../src/lib/types';

const BASE = 'https://raseca78-hue.github.io/inmoagente/';
const agente: AgentSnapshot = { nombreComercial: 'Inmobiliaria Ejemplo', titular: 'Rafael Prueba', nif: '', direccion: '', localidad: 'Tahivilla', telefono: '600111222', email: '' };
const base: Omit<FichaPropietario, 'id' | 'enviadoAt'> = {
  operacion: 'venta', nombre: 'Pedro Martín Gil', telefono: '622 333 444', email: '', dni: '', tipo: 'Casa',
  direccion: 'Calle Luna 6', localidad: 'Facinas', m2: 120, habitaciones: 3, banos: 2, precioCents: 18_000_000, descripcion: 'Con patio', horario: 'Tardes',
};

describe('captación por enlace', () => {
  it('ida y vuelta: el enlace lleva al agente y la respuesta, la ficha del propietario', async () => {
    const link = await makeCaptacionLink(agente, BASE);
    const parsed = extractLinkData(`Déjame los datos aquí:\n${link}`)!;
    expect(parsed.route).toBe('captar');
    expect(await readCaptacionLink(parsed.d)).toEqual(agente);
    const ficha: FichaPropietario = { ...base, id: 'f1', enviadoAt: '2026-12-09T20:00:00Z' };
    const back = await makeFichaReturnLink(ficha, BASE);
    const p2 = extractLinkData(`Hola, aquí tienes mis datos:\n\n${back}`)!;
    expect(p2.route).toBe('recibir-piso');
    expect(await readFichaReturnLink(p2.d)).toEqual(ficha);
    expect(tituloFicha(ficha)).toBe('Casa en Facinas');
    expect(tituloFicha({ ...ficha, operacion: 'alquiler' })).toBe('Casa en Facinas (alquiler)');
  });
  it('sin teléfono del agente el enlace no sirve; enlaces dañados dan error claro', async () => {
    await expect(readCaptacionLink(extractLinkData(await makeCaptacionLink({ ...agente, telefono: '' }, BASE))!.d)).rejects.toThrow(/teléfono/);
    await expect(readFichaReturnLink('xxx')).rejects.toBeInstanceOf(RemoteError);
    const malo = await makeFichaReturnLink({ ...base, id: 'f', enviadoAt: '', tipo: 'Barco' as never }, BASE);
    await expect(readFichaReturnLink(extractLinkData(malo)!.d)).rejects.toThrow(/no es válido/);
  });
  it('validación', () => {
    expect(validateFicha(base, true)).toEqual({});
    const e = validateFicha({ ...base, nombre: '', telefono: '12', email: 'x', dni: '12345678A', direccion: '' }, false);
    expect(Object.keys(e).sort()).toEqual(['consentimiento', 'direccion', 'dni', 'email', 'nombre', 'telefono']);
  });
});
