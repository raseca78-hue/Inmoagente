import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { crearPaquete } from '../../src/lib/importar';

/** Importar pisos de portales (v1.4). Datos ficticios. */
const SHOTS = 'capturas';
mkdirSync(SHOTS, { recursive: true });

const ANUNCIO = `Piso en venta en Calle Sol, 3
Facinas  Ver mapa
185.000 €
82 m²
3 hab.
Comentario del anunciante
Piso luminoso con patio en el centro del pueblo.
Características básicas
1 baño
Referencia del anuncio: 41
https://www.idealista.com/inmueble/900000001/`;

test('importar un anuncio, un paquete de varios y avisar de duplicados', async ({ page }) => {
  const errores: string[] = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errores.push(m.text()));
  page.on('pageerror', (e) => errores.push(e.message));

  await page.goto('/#/pisos');
  await page.getByRole('link', { name: 'Importar de Idealista o Fotocasa' }).click();
  await page.getByRole('button', { name: 'Leer' }).click();
  await expect(page.getByText('Pega primero el texto del anuncio.')).toBeVisible();
  await page.getByLabel('Texto del anuncio').fill(ANUNCIO);
  await page.getByRole('button', { name: 'Leer' }).click();
  await expect(page.getByRole('heading', { name: 'Piso encontrado' })).toBeVisible();
  await expect(page.getByTestId('importar-fila')).toContainText('Piso · Venta · Facinas · 185.000');
  await expect(page.getByTestId('importar-fila')).toContainText('3 hab · 1 baño · 82 m²');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${SHOTS}/95-importar.png`, fullPage: true });
  await page.getByRole('button', { name: 'Dar de alta el piso' }).click();
  await expect(page.getByRole('heading', { name: 'Piso en venta en Calle Sol, 3' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver el anuncio en Idealista' })).toHaveAttribute('href', 'https://www.idealista.com/inmueble/900000001/');
  await expect(page.getByText('Ref. en el portal')).toBeVisible();

  // Un paquete con el mismo piso y otro nuevo de un particular
  const paquete = crearPaquete([
    { titulo: 'Otro título', tipo: 'Piso', operacion: 'venta', direccion: 'Calle Sol, 3', localidad: 'Facinas', descripcion: '', anuncio: 'https://www.idealista.com/inmueble/900000001/' },
    { titulo: 'Casa de particular en Tahivilla', tipo: 'Casa', operacion: 'venta', direccion: 'Calle Tarifa, 9', localidad: 'Tahivilla', precioCents: 21_000_000, descripcion: 'Casa de pueblo.', paraCaptar: true },
  ]);
  await page.goto('/#/pisos/importar');
  await page.getByTestId('importar-archivo').setInputFiles({ name: 'pisos.txt', mimeType: 'text/plain', buffer: Buffer.from(paquete) });
  await expect(page.getByLabel('Texto del anuncio')).toHaveValue(paquete);
  await page.getByRole('button', { name: 'Leer' }).click();
  await expect(page.getByRole('heading', { name: '2 pisos encontrados' })).toBeVisible();
  await expect(page.getByTestId('importar-fila').first()).toContainText('Ya tienes «Piso en venta en Calle Sol, 3».');
  await expect(page.getByTestId('importar-fila').first().getByRole('checkbox')).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Dar de alta el piso' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/96-importar-paquete.png`, fullPage: true });
  await page.getByRole('button', { name: 'Dar de alta el piso' }).click();
  await expect(page.getByRole('heading', { name: 'Casa de particular en Tahivilla' })).toBeVisible();
  await expect(page.getByText('Para captar')).toBeVisible();

  // En la lista sale marcado
  await page.goto('/#/pisos');
  await expect(page.getByRole('link', { name: /Casa de particular en Tahivilla/ })).toContainText('Para captar');

  // Y se puede quitar la marca desde la ficha
  await page.getByRole('link', { name: /Casa de particular en Tahivilla/ }).click();
  await page.getByRole('link', { name: 'Editar piso' }).click();
  await page.getByLabel('Piso de un particular para captar').uncheck();
  await page.getByRole('button', { name: 'Guardar' }).first().click();
  await expect(page.getByText('Para captar')).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('con la versión gratis importa hasta el límite y avisa del resto', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('inmoagente-simular-gratis', '1'));
  const pisos = [1, 2, 3].map((n) => ({ titulo: `Piso ${n}`, tipo: 'Piso' as const, operacion: 'venta' as const, direccion: `Calle Luna ${n}`, localidad: 'Tarifa', descripcion: '' }));
  await page.goto('/#/pisos/importar');
  await page.getByLabel('Texto del anuncio').fill(crearPaquete(pisos));
  await page.getByRole('button', { name: 'Leer' }).click();
  await page.getByRole('button', { name: 'Dar de alta 3 pisos' }).click();
  await expect(page.getByText('Se han dado de alta 2 de 3. Para el resto necesitas InmoAgente Pro.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dar de alta el piso' })).toBeVisible();
  await page.goto('/#/pisos');
  await expect(page.getByRole('link', { name: /Piso [12]/ })).toHaveCount(2);
});

// JPEG de 1×1 píxel (válido).
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');

test('las fotos de los anuncios se descargan y se guardan, también en pisos que ya estaban', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  let pedidas = 0;
  await page.route('https://img4.idealista.com/**', (r) => {
    pedidas++;
    return r.request().url().includes('/rota/') ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ status: 200, contentType: 'image/jpeg', body: Buffer.concat([JPEG, Buffer.alloc(400)]), headers: { 'access-control-allow-origin': '*' } });
  });
  const foto = (n: number) => `https://img4.idealista.com/blur/WEB_DETAIL-L-L/0/id.pro.es.image.master/aa/bb/cc/${n}.jpg`;
  // Primero, un piso sin fotos (como los que se importaron antes de la 1.4.1).
  const viejo = { titulo: 'Piso en venta en Calle Mar, 1', tipo: 'Piso' as const, operacion: 'venta' as const, direccion: 'Calle Mar, 1', localidad: 'Tarifa', descripcion: '', anuncio: 'https://www.idealista.com/inmueble/900000010/' };
  await page.goto('/#/pisos/importar');
  await page.getByLabel('Texto del anuncio').fill(crearPaquete([viejo]));
  await page.getByRole('button', { name: 'Leer' }).click();
  await page.getByRole('button', { name: 'Dar de alta el piso' }).click();
  await expect(page.getByRole('heading', { name: 'Fotos (0)' })).toBeVisible();

  // Ahora el paquete con fotos: el viejo trae 3 y uno nuevo trae 2 (una rota).
  const nuevo = { titulo: 'Casa en venta en Calle Luz, 2', tipo: 'Casa' as const, operacion: 'venta' as const, direccion: 'Calle Luz, 2', localidad: 'Facinas', descripcion: '', anuncio: 'https://www.idealista.com/inmueble/900000011/', fotos: [foto(4), 'https://img4.idealista.com/rota/5.jpg'] };
  await page.goto('/#/pisos/importar');
  await page.getByLabel('Texto del anuncio').fill(crearPaquete([{ ...viejo, fotos: [foto(1), foto(2), foto(3)] }, nuevo]));
  await page.getByRole('button', { name: 'Leer' }).click();
  await expect(page.getByTestId('importar-fila').first()).toContainText('3 fotos');
  const soloFotos = page.getByLabel('Añadir sus 3 fotos al piso que ya tienes');
  await expect(soloFotos).toBeChecked();
  await page.screenshot({ path: `${SHOTS}/97-importar-fotos.png`, fullPage: true });
  await page.getByRole('button', { name: 'Dar de alta el piso' }).click();
  await expect(page.getByText('Piso dado de alta. 4 fotos guardadas. 1 foto no se ha podido descargar: añádelas desde el móvil.')).toBeVisible();
  expect(pedidas).toBe(5);
  await page.getByRole('link', { name: /Calle Mar, 1/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Fotos (3)' })).toBeVisible();
  await page.goto('/#/pisos');
  await page.getByRole('link', { name: /Calle Luz, 2/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Fotos (1)' })).toBeVisible();

  // Volver a importar: ya tienen fotos, así que no se ofrece repetirlas.
  await page.goto('/#/pisos/importar');
  await page.getByLabel('Texto del anuncio').fill(crearPaquete([{ ...viejo, fotos: [foto(1)] }]));
  await page.getByRole('button', { name: 'Leer' }).click();
  await expect(page.getByLabel(/Añadir sus/)).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Elige algún piso' })).toBeDisabled();
  expect(errores).toEqual([]);
});
