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
