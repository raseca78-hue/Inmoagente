import { describe, expect, it } from 'vitest';
import { addMonths, documentHash, expiringEncargos, formatHash, verifyDocument } from '../../src/lib/audit';
import type { SignedDocument } from '../../src/lib/types';

/** Huella de `base` calculada con la versión anterior del código (0.3). */
const HASH_V02 = 'afaeea9821f225726f1d522af169c78e66499a395f5fd20d07076d56e3de0c38';

const base: SignedDocument = {
  id: 'd1', kind: 'encargo', propertyId: 'p1', titulo: 'Nota de encargo', parrafos: ['Uno', 'Dos'],
  firmante: { nombre: 'Ana', dni: 'X1234567L' },
  agente: { nombreComercial: 'RSC', titular: 'Rafa', nif: '', direccion: '', localidad: '', telefono: '', email: '' },
  borrador: true, firmaPng: 'data:image/png;base64,AAAA', consentimiento: true, signedAt: '2026-11-28T10:00:00.000Z', notaPrivada: '',
};

describe('huella de integridad', () => {
  it('es estable y de 64 caracteres hex', async () => {
    const h = await documentHash(base);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await documentHash({ ...base })).toBe(h);
  });

  it('detecta cualquier cambio en texto, firma, firmante o fecha', async () => {
    const h = await documentHash(base);
    const doc = { ...base, huella: h };
    expect(await verifyDocument(doc)).toBe(true);
    expect(await verifyDocument({ ...doc, parrafos: ['Uno', 'Dos.'] })).toBe(false);
    expect(await verifyDocument({ ...doc, firmaPng: 'data:image/png;base64,AAAB' })).toBe(false);
    expect(await verifyDocument({ ...doc, firmante: { nombre: 'Ana', dni: 'X1234567M' } })).toBe(false);
    expect(await verifyDocument({ ...doc, signedAt: '2026-11-28T10:00:01.000Z' })).toBe(false);
    expect(await verifyDocument({ ...doc, firmaAgentePng: 'data:image/png;base64,ZZZZ' })).toBe(false);
  });

  it('los documentos sin datos de envío conservan su huella de siempre', async () => {
    const h = await documentHash(base);
    expect(await documentHash({ ...base, enviadoA: undefined, enviadoAt: undefined })).toBe(h);
    // Huella calculada con la versión 0.3 para este mismo documento: no debe cambiar nunca.
    expect(h).toBe(HASH_V02);
    expect(await documentHash({ ...base, enviadoA: '611222333', enviadoAt: base.signedAt })).not.toBe(h);
  });

  it('la nota privada no afecta a la huella', async () => {
    const doc = { ...base, huella: await documentHash(base) };
    expect(await verifyDocument({ ...doc, notaPrivada: 'Le gusta' })).toBe(true);
  });

  it('documentos sin huella devuelven null', async () => {
    expect(await verifyDocument(base)).toBeNull();
  });

  it('formato legible', () => {
    expect(formatHash('abcdef1234')).toBe('abcd ef12 34');
  });
});

describe('meses y vencimientos', () => {
  it('suma meses respetando fin de mes y años', () => {
    expect(addMonths('2026-01-31T10:00:00.000Z', 1)).toBe('2026-02-28T10:00:00.000Z');
    expect(addMonths('2028-01-31T10:00:00.000Z', 1)).toBe('2028-02-29T10:00:00.000Z');
    expect(addMonths('2026-11-28T10:00:00.000Z', 6)).toBe('2027-05-28T10:00:00.000Z');
    expect(addMonths('2026-08-15T10:00:00.000Z', 12)).toBe('2027-08-15T10:00:00.000Z');
  });

  it('solo el último encargo de cada piso, dentro de la ventana, ordenado por urgencia', () => {
    const now = '2026-11-28T10:00:00.000Z';
    const mk = (id: string, propertyId: string, signedAt: string, venceAt: string): SignedDocument => ({ ...base, id, propertyId, signedAt, venceAt });
    const docs = [
      mk('viejo', 'p1', '2026-05-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
      mk('renovado', 'p1', '2026-11-20T00:00:00.000Z', '2027-05-20T00:00:00.000Z'),
      mk('pronto', 'p2', '2026-06-10T00:00:00.000Z', '2026-12-10T10:00:00.000Z'),
      mk('vencido', 'p3', '2026-05-01T00:00:00.000Z', '2026-11-20T10:00:00.000Z'),
      mk('muy-vencido', 'p4', '2025-01-01T00:00:00.000Z', '2025-07-01T00:00:00.000Z'),
      { ...mk('visita', 'p5', '2026-11-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'), kind: 'visita' as const },
    ];
    const r = expiringEncargos(docs, now);
    expect(r.map((e) => [e.doc.id, e.diasRestantes])).toEqual([['vencido', -8], ['pronto', 12]]);
  });
});
