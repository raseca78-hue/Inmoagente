import { expect, test } from '@playwright/test';

const correo = (nombre: string, tel: string, ref: string) => `Tienes un nuevo mensaje\nque espera tu respuesta\n${nombre}\n${tel}\nHola,\nme interesa este piso.\n¿Tiene cargas?\nResponder desde idealista/tools\nTambién puedes responderle contestando a este email\nPiso en Calle Prueba\nRef. ${ref}\nCódigo del anuncio 99887766\n305.000 €\n`;

test('pegar varios correos de Idealista, revisar y guardar con su piso', async ({ page }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  await page.goto('/#/pisos/importar');
  await page.getByLabel('Texto del anuncio').fill('Piso en venta en Calle Prueba, 1\nFacinas\n305.000 €\n82 m²\n3 hab.\nReferencia del anuncio\n23\nhttps://www.idealista.com/inmueble/99887766/');
  await page.getByRole('button', { name: 'Leer', exact: true }).click();
  await page.getByRole('button', { name: 'Dar de alta el piso' }).click();
  await page.waitForURL(/#\/pisos\/(?!importar)/);

  await page.goto('/#/compradores/importar');
  await page.getByLabel('Texto de la consulta').fill(correo('Ana Prueba', '600 11 22 33', '23') + correo('John Test', '+44 7700 900123', '99').replace('99887766', '11111111').replace('305.000', '99.000'));
  await page.getByRole('button', { name: 'Leer', exact: true }).click();
  const filas = page.getByTestId('consulta');
  await expect(filas).toHaveCount(2);
  await expect(filas.nth(0).getByLabel('Nombre *')).toHaveValue('Ana Prueba');
  await expect(filas.nth(0).getByLabel('Teléfono')).toHaveValue('600 112 233');
  await expect(filas.nth(0).getByLabel('Pregunta por').locator('option:checked')).toContainText('Prueba');
  await expect(filas.nth(1).getByLabel('Pregunta por').locator('option:checked')).toContainText('No está en la app');
  await page.getByRole('button', { name: 'Guardar 2 clientes' }).click();
  await expect(page.getByRole('link', { name: /John Test/ })).toBeVisible();
  await page.goto('/#/');
  const hoy = page.getByTestId('para-hoy').filter({ hasText: 'Ana Prueba' });
  await expect(hoy.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', /wa\.me\/34600112233\?text=Hola%20Ana/);

  // El mismo correo otra vez no duplica nada.
  await page.goto('/#/compradores/importar');
  await page.getByLabel('Texto de la consulta').fill(correo('Ana Prueba', '600 11 22 33', '23'));
  await page.getByRole('button', { name: 'Leer', exact: true }).click();
  await expect(page.getByText('Ya tienes a Ana Prueba')).toBeVisible();
  await page.getByRole('button', { name: 'Guardar el cliente' }).click();
  await expect(page.getByRole('heading', { name: 'Ana Prueba' })).toBeVisible();
  await expect(page.getByTestId('actividad')).toHaveCount(1);
  expect(errores).toEqual([]);
});
