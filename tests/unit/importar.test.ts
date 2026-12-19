import { describe, expect, it } from 'vitest';
import { claveDuplicado, crearPaquete, ImportarError, leerImportacion, parseAnuncio, PAQUETE, validarPiso, MAX_FOTOS_PISO } from '../../src/lib/importar';

const IDEALISTA = `Piso en venta en Calle Labradores, 24
Facinas  Ver mapa
197.000 €
80 m²
2 hab.
Planta baja exterior
Comentario del anunciante
Piso reformado en el centro de Facinas, con patio y mucha luz. A cinco minutos de la playa de Bolonia en coche.
Características básicas
80 m² construidos, 70 m² útiles
2 habitaciones
1 baño
Referencia del anuncio: 23
https://www.idealista.com/inmueble/110253231/`;

const FOTOCASA = `Se alquila Oficina en Calle Comadronas, Facinas
600 €/mes
47 m²
1 baño
Descripción
Oficina a pie de calle, ideal para despacho profesional.
Características
https://www.fotocasa.es/es/alquiler/oficina/tarifa/calle-comadronas/187654321/d`;

describe('parseAnuncio', () => {
  it('lee un anuncio de Idealista copiado entero', () => {
    const p = parseAnuncio(IDEALISTA);
    expect(p).toMatchObject({
      titulo: 'Piso en venta en Calle Labradores, 24', tipo: 'Piso', operacion: 'venta',
      direccion: 'Calle Labradores, 24', localidad: 'Facinas', precioCents: 19_700_000, m2: 80, habitaciones: 2, banos: 1,
      refAgencia: '23', anuncio: 'https://www.idealista.com/inmueble/110253231/',
    });
    expect(p.descripcion).toMatch(/^Piso reformado/);
    expect(p.descripcion).not.toMatch(/Características/);
  });
  it('lee un alquiler de Fotocasa con «€/mes»', () => {
    const p = parseAnuncio(FOTOCASA);
    expect(p).toMatchObject({ tipo: 'Local', operacion: 'alquiler', precioCents: 60_000, m2: 47, banos: 1, localidad: 'Facinas' });
    expect(p.anuncio).toMatch(/^https:\/\/www\.fotocasa\.es\//);
    expect(p.descripcion).toBe('Oficina a pie de calle, ideal para despacho profesional.');
  });
  it('entiende precios en millones y tipos de casa', () => {
    expect(parseAnuncio('Casa o chalet independiente en venta en Calle Cánovas del Castillo, 9, Tarifa\n1,3 millones €')).toMatchObject({ tipo: 'Chalet', precioCents: 130_000_000 });
    expect(parseAnuncio('Casa rústica en venta en El Lentiscal, Tarifa\n735.000 €\n308 m²\n7 hab.')).toMatchObject({ tipo: 'Casa', habitaciones: 7, m2: 308, precioCents: 73_500_000 });
  });
  it('no confunde el precio por metro ni la comunidad con el precio', () => {
    expect(parseAnuncio('Ático en venta en Zahara\n3.245 €/m²\n305.000 €\nComunidad 60 €').precioCents).toBe(30_500_000);
  });
});

describe('paquetes de varios pisos', () => {
  it('ida y vuelta con tildes y eñes', () => {
    const pisos = [
      { titulo: 'Piso en Atlanterra', tipo: 'Piso' as const, operacion: 'venta' as const, direccion: 'Atlanterra B', localidad: 'Zahara de los Atunes', precioCents: 30_500_000, m2: 94, habitaciones: 2, descripcion: 'Con terraza y piscina. Año 2005, señorial.', anuncio: 'https://www.idealista.com/inmueble/113207810/', refAgencia: '23' },
      { titulo: 'Oficina en Facinas', tipo: 'Local' as const, operacion: 'alquiler' as const, direccion: 'Calle Comadronas, 26', localidad: 'Facinas', precioCents: 60_000, m2: 47, descripcion: '' },
    ];
    const txt = crearPaquete(pisos);
    expect(txt.startsWith(PAQUETE)).toBe(true);
    expect(leerImportacion(`Hola Rafa, aquí va:\n${txt}\nUn saludo`)).toEqual(pisos);
  });
  it('rechaza paquetes rotos o vacíos con un mensaje claro', () => {
    expect(() => leerImportacion(PAQUETE + 'xxx')).toThrow(ImportarError);
    expect(() => leerImportacion(crearPaquete([]))).toThrow('no trae ningún piso');
    expect(() => leerImportacion('')).toThrow('Pega primero');
    expect(() => leerImportacion('hola qué tal')).toThrow('No he reconocido');
  });
  it('limpia lo que viene de fuera', () => {
    expect(validarPiso({ titulo: '', direccion: '' })).toBeNull();
    expect(validarPiso({ titulo: 'X', tipo: 'Castillo', precioCents: -5, anuncio: 'javascript:alert(1)', paraCaptar: 'sí' })).toEqual({
      titulo: 'X', tipo: 'Otro', operacion: 'venta', direccion: '', localidad: '', descripcion: '',
    });
  });
});

describe('fotos del anuncio', () => {
  it('solo acepta fotos de Idealista o Fotocasa, sin repetidas y con tope', () => {
    const buena = 'https://img4.idealista.com/blur/WEB_DETAIL-L-L/0/id.pro.es.image.master/35/80/ec/1496797168.jpg';
    const p = validarPiso({ titulo: 'X', fotos: [buena, buena, 'http://img4.idealista.com/a.jpg', 'https://evil.com/a.jpg', 'https://img4.idealista.com.evil.com/a.jpg', 5, 'https://static.fotocasa.es/images/ads/1.jpg'] });
    expect(p?.fotos).toEqual([buena, 'https://static.fotocasa.es/images/ads/1.jpg']);
    const muchas = Array.from({ length: 60 }, (_, i) => `https://img4.idealista.com/f/${i}.jpg`);
    expect(validarPiso({ titulo: 'X', fotos: muchas })?.fotos).toHaveLength(MAX_FOTOS_PISO);
    expect(validarPiso({ titulo: 'X', fotos: 'no' })).not.toHaveProperty('fotos');
  });
});

describe('duplicados', () => {
  it('reconoce el mismo anuncio y la misma dirección escrita distinto', () => {
    expect(claveDuplicado({ anuncio: 'https://www.idealista.com/inmueble/113207810/', direccion: 'Atlanterra B', localidad: 'Zahara' })).toContain('anuncio:113207810');
    expect(claveDuplicado({ direccion: 'Calle Merced, 24', localidad: 'Facinas' })).toEqual(claveDuplicado({ direccion: 'calle merced 24', localidad: 'FACINAS' }));
  });
});

describe('anuncio de Idealista tal como se copia de la página', () => {
  const PAGINA = `1/28
Piso

305.000 €

Guardar
Descartar
Piso en venta en Atlanterra b s/n
Atlanterra, Zahara de los Atunes  Ver mapa
305.000 € 3.245 €/m²
94 m²
2 hab.
Bajo exterior con ascensor
Garaje incluido
Comentario del anunciante
Disponible en: Español Otros idiomas

BAJO CON JARDÍN PRIVADO Y GARAJE EN URBANIZACIÓN CON ACCESO DIRECTO A LA PLAYA.
Honorarios inmobiliarios no incluidos en el precio.

 Leer comentario completo
Características básicas
94 m² construidos, 60 m² útiles
2 habitaciones
1 baño
Ubicación
Atlanterra b s/n
Zahara de los Atunes
La Janda, Cádiz
Referencia del anuncio

23

Profesional`;
  it('saca todo lo importante', () => {
    expect(parseAnuncio(PAGINA)).toMatchObject({
      titulo: 'Piso en venta en Atlanterra b s/n', tipo: 'Piso', operacion: 'venta', direccion: 'Atlanterra b s/n', localidad: 'Zahara de los Atunes',
      precioCents: 30_500_000, m2: 94, habitaciones: 2, banos: 1, refAgencia: '23',
      descripcion: 'BAJO CON JARDÍN PRIVADO Y GARAJE EN URBANIZACIÓN CON ACCESO DIRECTO A LA PLAYA.\nHonorarios inmobiliarios no incluidos en el precio.',
    });
  });
  it('alquiler de oficina', () => {
    expect(parseAnuncio('Alquiler de oficina en Calle Comadronas, 26\nFacinas  Ver mapa\n600 €/mes\n47 m²')).toMatchObject({
      tipo: 'Local', operacion: 'alquiler', direccion: 'Calle Comadronas, 26', localidad: 'Facinas', precioCents: 60_000, m2: 47,
    });
  });
});
