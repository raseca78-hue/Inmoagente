import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/** Web propia (v1.6): crearla, publicar un piso, verla como un comprador y que se actualice sola. Datos ficticios. */
const SHOTS = 'capturas';
mkdirSync(SHOTS, { recursive: true });
const WEB = 'http://localhost:4174';

async function foto(page: Page, color: string): Promise<Buffer> {
  const b64 = await page.evaluate((c) => {
    const k = document.createElement('canvas');
    k.width = 1200;
    k.height = 900;
    const x = k.getContext('2d')!;
    x.fillStyle = c;
    x.fillRect(0, 0, 1200, 900);
    return k.toDataURL('image/jpeg').split(',')[1];
  }, color);
  return Buffer.from(b64, 'base64');
}

test('crear la web, publicar un piso y que se actualice sola', async ({ page, context }) => {
  const errores: string[] = [];
  const vigilar = (p: Page) => {
    p.on('console', (m) => ['error', 'warning'].includes(m.type()) && errores.push(m.text()));
    p.on('pageerror', (e) => errores.push(e.message));
  };
  vigilar(page);
  page.on('dialog', (d) => d.accept());
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);

  await page.goto('/#/web');
  await expect(page.getByText('Antes, completa tus datos')).toBeVisible();
  await page.getByRole('link', { name: 'Ir a Ajustes' }).click();
  for (const [k, v] of [['Nombre comercial *', 'Costa Prueba'], ['Titular (nombre y apellidos) *', 'Lucía Titular'], ['NIF', '12345678Z'], ['Dirección', 'Calle Mayor 1'], ['Localidad', 'Tarifa'], ['Teléfono', '600111222'], ['Email', 'hola@ejemplo.es']])
    await page.getByLabel(k, { exact: true }).fill(v);
  await page.getByRole('button', { name: 'Guardar mis datos' }).click();
  await expect(page.getByText('Datos guardados.')).toBeVisible();

  await page.getByRole('link', { name: 'Crear mi web' }).click();
  await expect(page.getByLabel('Dirección de la web')).toHaveValue('costa-prueba');
  await page.getByLabel('Frase de la portada').fill('Tu casa junto al mar');
  await page.screenshot({ path: `${SHOTS}/95-web-crear.png`, fullPage: true });
  await page.getByRole('button', { name: 'Crear mi web' }).click();
  await expect(page.getByLabel('Enlace', { exact: true })).toHaveValue(`${WEB}/costa-prueba`);

  await page.goto('/#/pisos/nuevo');
  await page.getByLabel('Título *').fill('Ático en calle Atardecer');
  await page.getByLabel('Dirección *').fill('Calle Atardecer 7');
  await page.getByLabel('Localidad').fill('Tarifa');
  await page.getByLabel(/^Precio/).fill('250000');
  await page.getByRole('button', { name: 'Guardar piso' }).click();
  await expect(page.getByRole('heading', { name: 'Ático en calle Atardecer' })).toBeVisible();
  await page.getByTestId('photo-input').setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await foto(page, '#7ab') },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: await foto(page, '#c96') },
  ]);
  await expect(page.getByText('Fotos (2)')).toBeVisible();

  const mia = page.getByRole('region', { name: 'Mi web' });
  await mia.getByRole('button', { name: 'Publicar en mi web' }).click();
  await expect(mia.getByLabel('Título en la web')).toHaveValue('Piso en Tarifa');
  await mia.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(mia.getByText('la ley pide')).toBeVisible();
  await mia.getByLabel('Certificado energético').selectOption('D');
  await mia.getByLabel('Título en la web').fill('Ático con terraza');
  await mia.screenshot({ path: `${SHOTS}/96-web-publicar.png` });
  await mia.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(mia.getByText('Publicado', { exact: true })).toBeVisible();
  await mia.getByRole('button', { name: 'Copiar enlace' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toMatch(/\/costa-prueba\/atico-con-terraza-[a-f0-9]{8}$/);
  await mia.screenshot({ path: `${SHOTS}/97-web-publicado.png` });

  const publica = await context.newPage();
  vigilar(publica);
  await publica.goto(url);
  await expect(publica.getByRole('heading', { name: 'Ático con terraza' })).toBeVisible();
  await expect(publica.getByText('250.000 €')).toBeVisible();
  expect(await publica.content()).not.toContain('Atardecer');
  await publica.getByRole('button', { name: 'Foto siguiente' }).click();
  await expect(publica.getByText('2 de 2')).toBeVisible();
  expect(await publica.evaluate(() => [...document.images].every((i) => i.naturalWidth > 0))).toBe(true);
  expect(await publica.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await publica.getByRole('link', { name: 'Volver a las viviendas' }).click();
  await expect(publica.getByRole('heading', { name: 'Tu casa junto al mar' })).toBeVisible();

  // Baja el precio en la app: la web cambia sin tocar nada más.
  await page.bringToFront();
  await page.getByRole('link', { name: 'Editar piso' }).click();
  await page.getByLabel(/^Precio/).fill('230000');
  await page.getByRole('button', { name: /Guardar/ }).click();
  await expect(async () => {
    await publica.goto(url);
    await expect(publica.getByText('230.000 €')).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 15_000 });

  await page.getByRole('region', { name: 'Mi web' }).getByRole('button', { name: 'Quitar' }).click();
  await expect(page.getByRole('button', { name: 'Publicar en mi web' })).toBeVisible();
  expect(errores).toEqual([]);
  // La app lo quita al momento; el servidor, un instante después.
  await expect(async () => expect((await publica.goto(url))!.status()).toBe(404)).toPass({ timeout: 10_000 });
});
