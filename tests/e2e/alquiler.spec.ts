import { expect, test } from '@playwright/test';

/** Funciones que venían de la primera app de iPhone: alquiler, consultas de portales, Catastro y mes en la agenda. */
test('alquiler de principio a fin', async ({ page }) => {
  const errores: string[] = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errores.push(m.text()); });
  page.on('pageerror', (e) => errores.push(e.message));
  const foto = async (n: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `capturas/${n}.png`, fullPage: true });
  };
  await page.goto('/#/ajustes');
  await expect(page.getByText(/PresuFirma/)).toHaveCount(0);
  await page.getByLabel('Nombre comercial *').fill('Inmobiliaria Ejemplo');
  await page.getByLabel('Titular (nombre y apellidos) *').fill('Rafael Prueba');
  await page.getByRole('button', { name: 'Guardar mis datos' }).click();
  await expect(page.getByText('Datos guardados.')).toBeVisible();

  await page.goto('/#/pisos/nuevo');
  await page.getByRole('button', { name: 'Alquiler', exact: true }).click();
  await page.getByLabel('Título *').fill('Ático en Zahara');
  await page.getByLabel('Dirección *').fill('Calle Mar 1');
  await page.getByLabel('Localidad').fill('Zahara');
  await page.getByLabel('Renta mensual (€)').fill('900');
  await page.getByLabel('Fianza (€)').fill('900');
  await page.getByLabel('Amueblado').check();
  await page.getByLabel('Referencia catastral').fill('123');
  await page.getByLabel('Nombre y apellidos', { exact: false }).first().fill('Pedro Martín');
  await page.getByRole('button', { name: 'Guardar piso' }).click();
  await expect(page.getByText('La referencia catastral tiene 14 o 20 letras y números.')).toBeVisible();
  await page.getByLabel('Referencia catastral').fill('9872023 VH5797S 0001 WX');
  await foto('80-piso-alquiler-form');
  await page.getByRole('button', { name: 'Guardar piso' }).click();
  await expect(page.getByText('900 €/mes')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Catastro' })).toHaveAttribute('href', /rc1=9872023&rc2=VH5797S/);
  await foto('81-piso-alquiler');

  // Consulta de un portal pegada tal cual
  await page.goto('/#/compradores/importar');
  await page.getByLabel('Texto de la consulta').fill('Nuevo mensaje de idealista\nNombre: Lucía Gómez\nTeléfono: +34 611 222 333\nEmail: lucia@ejemplo.es\nhttps://www.idealista.com/inmueble/123/\nMensaje: Busco alquilar para enero');
  await page.getByRole('button', { name: 'Leer', exact: true }).click();
  await expect(page.getByLabel('Nombre *')).toHaveValue('Lucía Gómez');
  await expect(page.getByLabel('Teléfono')).toHaveValue('611 222 333');
  await page.getByRole('button', { name: 'Guardar el cliente' }).click();
  await expect(page.getByRole('heading', { name: 'Lucía Gómez' })).toBeVisible();
  await page.getByRole('link', { name: 'Editar comprador' }).click();
  await page.getByLabel('Zonas').fill('Zahara');
  await page.getByRole('button', { name: 'Guardar comprador' }).click();
  await expect(page.getByRole('heading', { name: 'Pisos que le encajan (1)' })).toBeVisible();
  await foto('82-cliente-alquiler');

  await page.getByRole('link', { name: 'Nueva hoja de visita' }).click();
  await page.getByLabel('Piso *').selectOption({ index: 1 });
  await expect(page.getByText(/el visitante no paga honorarios/)).toBeVisible();
  await page.getByRole('button', { name: 'Ver documento para firmar' }).click();
  await expect(page.getByRole('heading', { name: 'Hoja de visita de alquiler' })).toBeVisible();

  await page.goto('/#/agenda');
  await page.getByRole('button', { name: 'Ver el mes' }).click();
  const n = await page.locator('.semana button').count();
  expect([28, 35, 42]).toContain(n);
  const mes = await page.getByRole('region', { name: 'Semana' }).locator('strong').innerText();
  await page.getByRole('button', { name: 'Mes siguiente' }).click();
  await expect(page.getByRole('region', { name: 'Semana' }).locator('strong')).not.toHaveText(mes);
  await page.getByRole('button', { name: 'Mes anterior' }).click();
  await expect(page.getByRole('region', { name: 'Semana' }).locator('strong')).toHaveText(mes);
  await foto('83-agenda-mes');
  expect(errores).toEqual([]);
});
