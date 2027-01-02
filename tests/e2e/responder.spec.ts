import { expect, test } from '@playwright/test';

test('preparar la respuesta a un cliente con IA, revisarla y apuntarla', async ({ page, request }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(e.message));
  await page.goto('/#/pisos/importar');
  await page.getByLabel('Texto del anuncio').fill('Piso en venta en Calle Prueba, 1\nFacinas\n305.000 €\n82 m²\n3 hab.\nReferencia del anuncio\n23\nhttps://www.idealista.com/inmueble/99887766/');
  await page.getByRole('button', { name: 'Leer', exact: true }).click();
  await page.getByRole('button', { name: 'Dar de alta el piso' }).click();
  await page.waitForURL(/#\/pisos\/(?!importar)/);
  await page.goto('/#/compradores/importar');
  await page.getByLabel('Texto de la consulta').fill('Tienes un nuevo mensaje\nque espera tu respuesta\nAna Prueba\n600 11 22 33\nHola, soy Ana.\n¿Tiene cargas? Llámame al 600112233\nResponder desde idealista/tools\nPiso en Calle Prueba\nRef. 23\nCódigo del anuncio 99887766\n305.000 €\n');
  await page.getByRole('button', { name: 'Leer', exact: true }).click();
  await page.getByRole('button', { name: 'Guardar el cliente' }).click();
  await expect(page.getByRole('heading', { name: 'Ana Prueba' })).toBeVisible();

  await page.goto('/#/');
  await page.getByTestId('para-hoy').getByRole('link', { name: 'Preparar respuesta' }).click();
  // La primera vez hay que aceptar qué se manda.
  await expect(page.getByText('IA de Meta', { exact: false })).toBeVisible();
  await page.screenshot({ path: 'test-results/ia-1.png', fullPage: true });
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await expect(page.getByRole('textbox', { name: 'Qué ha dicho el cliente' })).toHaveValue(/¿Tiene cargas\?/);
  await expect(page.getByLabel('Inmueble').locator('option:checked')).toContainText('Prueba');
  await page.getByRole('button', { name: 'Ver lo que se manda a la IA' }).click();
  await expect(page.getByTestId('se-manda')).toContainText('[teléfono]');
  await page.getByRole('button', { name: 'Preparar respuesta' }).click();
  const r = page.getByLabel('Respuesta (revísala antes de enviarla)');
  await expect(r).toHaveValue(/^Hola Ana, soy /);
  const mandado = await (await request.get('http://localhost:4175/ultimo')).text();
  for (const x of ['Ana', '600112233', '600 11 22 33']) expect(mandado).not.toContain(x);
  expect(mandado).toContain('305.000');
  await page.screenshot({ path: 'test-results/ia-2.png', fullPage: true });
  await r.fill('Hola Ana, no tiene cargas. ¿Te viene bien el sábado?');
  await expect(page.getByRole('link', { name: 'Abrir en WhatsApp' })).toHaveAttribute('href', /wa\.me\/34600112233\?text=Hola%20Ana%2C%20no%20tiene%20cargas/);
  await page.getByRole('button', { name: 'Ya la he enviado: apuntarlo' }).click();
  await page.waitForURL(/#\/$/);
  await expect(page.getByTestId('para-hoy')).toHaveCount(0);
  await page.goto('/#/compradores');
  await page.getByRole('link', { name: /Ana Prueba/ }).click();
  await expect(page.getByText('Le he contestado:', { exact: false })).toBeVisible();
  expect(errores).toEqual([]);
});

test('si la conexión se queda colgada, avisa y se puede cancelar', async ({ page }) => {
  await page.goto('/#/compradores/nuevo');
  await page.getByLabel('Nombre y apellidos *').fill('Luis Prueba');
  await page.getByRole('button', { name: /Guardar/ }).click();
  await page.getByRole('link', { name: 'Preparar respuesta' }).click();
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await page.getByRole('textbox', { name: 'Qué ha dicho el cliente' }).fill('¿Sigue libre?');
  await page.route('**/estado', () => undefined); // nunca contesta
  await page.getByRole('button', { name: 'Preparar respuesta' }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('button', { name: 'Preparar respuesta' })).toBeEnabled();
  await page.getByRole('button', { name: 'Preparar respuesta' }).click();
  await expect(page.getByText('No se puede llegar al servidor', { exact: false })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Preparar respuesta' })).toBeEnabled();
});
