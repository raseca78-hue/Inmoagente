import { expect, test, type Page } from '@playwright/test';
import { jsPDF } from 'jspdf';
import { mkdirSync } from 'node:fs';

/** Subir documentos ya firmados a una app vacía (v1.2). Datos ficticios. */
const SHOTS = 'capturas';
mkdirSync(SHOTS, { recursive: true });
async function foto(p: Page, name: string) {
  expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
function pdf(lineas: string[]): Buffer {
  const d = new jsPDF();
  d.setFontSize(11);
  let y = 20;
  for (const l of lineas) for (const t of d.splitTextToSize(l, 170) as string[]) d.text(t, 20, (y += 7));
  return Buffer.from(d.output('arraybuffer'));
}

test('un contrato firmado va a Contratos, a su piso y a su cliente; y una nota simple, a la documentación', async ({ page }) => {
  const errores: string[] = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errores.push(m.text()));
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('dialog', (d) => d.accept());

  const contrato = { name: 'Contrato Luna.pdf', mimeType: 'application/pdf', buffer: pdf([
    'CONTRATO DE ARRENDAMIENTO DE VIVIENDA', 'En Tarifa, a 3 de noviembre de 2026.',
    'De una parte, D. Manuel Ruiz León, mayor de edad, con DNI 87654321X, como arrendador.', 'De otra parte, Dña. Carmen Soto Vega, mayor de edad, con DNI 12345678Z, como arrendataria.',
    'Que el arrendador es propietario de la vivienda situada en Calle Luna 6, Facinas, con referencia catastral 1234567AB1234C0001DE.',
  ]) };
  await page.goto('/#/');
  await page.getByRole('link', { name: 'Subir documento ya firmado' }).click();
  await foto(page, '80-subir');
  await page.getByTestId('subir-input').setInputFiles({ name: 'roto.pdf', mimeType: 'application/pdf', buffer: Buffer.from('no soy un pdf') });
  await expect(page.getByText('El archivo no es un PDF.')).toBeVisible();
  await page.getByTestId('subir-input').setInputFiles(contrato);
  await expect(page.getByText(/He leído el documento/)).toBeVisible();
  await expect(page.getByLabel('Título')).toHaveValue('Contrato de arrendamiento de vivienda');
  await expect(page.getByLabel('Fecha de la firma')).toHaveValue('2026-11-03');
  await expect(page.getByRole('group', { name: 'Firmante 1' }).getByLabel('Nombre')).toHaveValue('Manuel Ruiz León');
  await expect(page.getByRole('group', { name: 'Firmante 2' }).getByLabel('DNI/NIE')).toHaveValue('12345678Z');
  await expect(page.getByLabel('Piso', { exact: true }).locator('option:checked')).toHaveText('Crear «Calle Luna 6»');
  await expect(page.getByLabel('Cliente', { exact: true }).locator('option:checked')).toHaveText('Crear a Carmen Soto Vega');
  await foto(page, '81-subir-reconocido');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Guardado en Contratos, el piso «Calle Luna 6» y la ficha de Carmen Soto Vega.')).toBeVisible();
  await page.getByRole('button', { name: /Ver el PDF/ }).click();
  await expect(page.getByTestId('pdf-page')).toHaveCount(1);
  await foto(page, '82-subido');

  // Está en los tres sitios
  await page.getByRole('link', { name: 'Calle Luna 6' }).click();
  await expect(page.getByRole('region', { name: 'Contratos' }).getByTestId('subido-item')).toHaveCount(1);
  await page.goto('/#/compradores');
  await page.getByRole('link', { name: /Carmen Soto Vega/ }).click();
  await expect(page.getByRole('region', { name: 'Contratos' }).getByTestId('subido-item')).toHaveCount(1);
  await page.goto('/#/contratos');
  await page.getByText('Borradores').click();
  await expect(page.getByTestId('subido-item')).toHaveCount(0);
  await page.getByText('Firmados', { exact: true }).click();
  await expect(page.getByTestId('subido-item')).toHaveCount(1);
  await foto(page, '83-contratos-con-subido');

  // El mismo archivo no entra dos veces
  await page.goto('/#/subir');
  await page.getByTestId('subir-input').setInputFiles(contrato);
  await expect(page.getByText('Ese mismo archivo ya está guardado.')).toBeVisible();
  await page.getByRole('link', { name: 'Ver el que está guardado' }).click();
  await page.getByRole('button', { name: 'Corregir datos' }).click();
  await page.getByLabel('Título').fill('Alquiler de la calle Luna');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('heading', { name: 'Alquiler de la calle Luna' })).toBeVisible();

  // Documentación del piso: reconoce la nota simple y el piso por su referencia catastral
  await page.goto('/#/subir');
  await page.getByTestId('subir-input').setInputFiles({ name: 'nota.pdf', mimeType: 'application/pdf', buffer: pdf(['NOTA SIMPLE INFORMATIVA', 'Finca con referencia catastral 1234567AB1234C0001DE.']) });
  await expect(page.getByLabel('Qué es')).toHaveValue('Nota simple');
  await expect(page.getByLabel('Piso', { exact: true }).locator('option:checked')).toHaveText('Calle Luna 6');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Documentación' }).getByText(/nota\.pdf/)).toBeVisible();

  // Sin texto: se rellena a mano, y avisa de lo que falta
  await page.goto('/#/subir');
  await page.getByTestId('subir-input').setInputFiles({ name: 'escaneo.pdf', mimeType: 'application/pdf', buffer: pdf([]) });
  await expect(page.getByText(/No he podido leer el texto/)).toBeVisible();
  await page.getByLabel('Qué es').selectOption('encargo');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Escribe quién lo firma.')).toBeVisible();
  await page.getByLabel('Fecha de la firma').fill('2026-11-01');
  await page.getByLabel('Nombre').fill('Manuel Ruiz León');
  await page.getByLabel('Piso', { exact: true }).selectOption({ label: 'Calle Luna 6' });
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText(/Guardado en Documentos firmados/)).toBeVisible();
  await page.goto('/#/pisos');
  await expect(page.getByText('Encargo firmado')).toBeVisible();
  await foto(page, '84-piso-con-encargo-subido');

  // Borrar
  await page.goto('/#/contratos');
  await page.getByTestId('subido-item').click();
  await page.getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByTestId('subido-item')).toHaveCount(0);
  expect(errores).toEqual([]);
});
