import { describe, expect, it } from 'vitest';
import { catastroUrl, checkRefCatastral, normalizeRefCatastral } from '../../src/lib/enlaces';

describe('enlaces oficiales', () => {
  it('normaliza la referencia catastral', () => {
    expect(normalizeRefCatastral(' 9872023 vh5797s-0001 wx ')).toBe('9872023VH5797S0001WX');
  });
  it('valida longitud y caracteres', () => {
    expect(checkRefCatastral('')).toBeUndefined();
    expect(checkRefCatastral('9872023VH5797S')).toBeUndefined();
    expect(checkRefCatastral('9872023VH5797S0001WX')).toBeUndefined();
    expect(checkRefCatastral('123')).toBeDefined();
    expect(checkRefCatastral('9872023VH5797S0001W!')).toBeDefined();
  });
  it('abre la ficha con referencia y el buscador sin ella', () => {
    expect(catastroUrl('9872023VH5797S0001WX')).toContain('rc1=9872023&rc2=VH5797S');
    expect(catastroUrl('')).toContain('OVCBusqueda');
    expect(catastroUrl('mal')).toContain('OVCBusqueda');
  });
});
