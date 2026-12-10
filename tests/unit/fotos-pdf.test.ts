import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { A4, encajar, FotosError, jpegsAPdf, MAX_FOTOS, paginaPara } from '../../src/lib/fotos-pdf';

// JPEG real de 2×1 píxeles (blanco), para no depender de un lienzo en las pruebas.
const JPEG_2x1 = Uint8Array.from(atob(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKAH/9k=',
), (c) => c.charCodeAt(0));

describe('encajar', () => {
  it('reduce sin deformar', () => {
    expect(encajar(4000, 3000, 2000, 2000)).toEqual({ w: 2000, h: 1500 });
    expect(encajar(3000, 4000, 2000, 2000)).toEqual({ w: 1500, h: 2000 });
  });
  it('no amplía las fotos pequeñas', () => {
    expect(encajar(800, 600, 2000, 2000)).toEqual({ w: 800, h: 600 });
  });
  it('rechaza imágenes vacías', () => {
    expect(() => encajar(0, 100, 10, 10)).toThrow(FotosError);
  });
});

describe('paginaPara', () => {
  it('vertical para fotos verticales o cuadradas, apaisada para las anchas', () => {
    expect(paginaPara(600, 800)).toEqual([A4.w, A4.h]);
    expect(paginaPara(500, 500)).toEqual([A4.w, A4.h]);
    expect(paginaPara(800, 600)).toEqual([A4.h, A4.w]);
  });
});

describe('jpegsAPdf', () => {
  it('una página por foto, en orden, y con título', async () => {
    const bytes = await jpegsAPdf([JPEG_2x1, JPEG_2x1, JPEG_2x1], 'Arras');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getTitle()).toBe('Arras');
    // 2×1 es más ancha que alta: página apaisada
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBeGreaterThan(height);
  });
  it('sin fotos o con demasiadas, avisa', async () => {
    await expect(jpegsAPdf([])).rejects.toThrow('Elige al menos una foto.');
    await expect(jpegsAPdf(Array(MAX_FOTOS + 1).fill(JPEG_2x1))).rejects.toThrow(`Como mucho ${MAX_FOTOS}`);
  });
});
