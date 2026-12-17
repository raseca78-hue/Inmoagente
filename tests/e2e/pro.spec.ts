import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/** Límite de la versión gratis (v1.3): 2 pisos y 3 documentos. Datos ficticios. */
const SHOTS = 'capturas';
mkdirSync(SHOTS, { recursive: true });
async function piso(page: Page, n: number) {
  await page.goto('/#/pisos/nuevo');
  await page.getByLabel('Título *').fill(`Piso ${n}`);
  await page.getByLabel('Dirección *').fill(`Calle Sol ${n}`);
  await page.getByRole('button', { name: 'Guardar piso' }).click();
  await expect(page.getByRole('heading', { name: `Piso ${n}` })).toBeVisible();
  return page.url();
}

test('gratis: dos pisos, tres documentos, y lo guardado se sigue viendo', async ({ page }) => {
  const errores: string[] = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errores.push(m.text()));
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(() => localStorage.setItem('inmoagente-simular-gratis', '1'));

  const url = await piso(page, 1);
  await page.goto('/#/');
  await expect(page.getByText('Versión gratis: 1 de 2 pisos y 0 de 3 documentos.')).toBeVisible();
  await piso(page, 2);
  await page.goto('/#/pisos/nuevo');
  await expect(page.getByRole('heading', { name: 'Has llegado al límite gratis' })).toBeVisible();
  await expect(page.getByLabel('Título *')).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/90-limite.png`, fullPage: true });

  // Ver y editar lo que ya hay no tiene límite
  await page.goto(`${url}/editar`);
  await page.getByLabel('Título *').fill('Piso uno');
  await page.getByRole('button', { name: 'Guardar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Piso uno' })).toBeVisible();

  // Un piso nuevo que llega dentro de un documento tampoco cabe, pero el documento sí
  const { jsPDF } = await import('jspdf');
  const d = new jsPDF();
  d.text(['CONTRATO DE ARRENDAMIENTO DE VIVIENDA', 'En Tarifa, a 3 de noviembre de 2026.', 'De una parte, D. Manuel Ruiz León, con DNI 87654321X, como arrendador.', 'De otra parte, Dña. Carmen Soto Vega, con DNI 12345678Z, como arrendataria.', 'Vivienda situada en Calle Luna 6, Facinas.'], 20, 20);
  await page.goto('/#/subir');
  await page.getByTestId('subir-input').setInputFiles({ name: 'c.pdf', mimeType: 'application/pdf', buffer: Buffer.from(d.output('arraybuffer')) });
  await expect(page.getByLabel('Piso', { exact: true }).locator('option:checked')).toHaveText(/Crear/);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText(/Gratis puedes tener 2 pisos/)).toBeVisible();
  await page.getByLabel('Piso', { exact: true }).selectOption({ label: 'Piso uno' });
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText(/^Guardado en/)).toBeVisible();

  // Tres documentos (como si ya se hubieran firmado): el cuarto no
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, ko) => { const r = indexedDB.open('inmoagente'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
    const tx = db.transaction('documents', 'readwrite');
    for (let i = 0; i < 3; i++) tx.objectStore('documents').put({ id: `d${i}`, kind: 'encargo', propertyId: 'x', signedAt: new Date().toISOString(), firmante: { nombre: 'Prueba' }, condiciones: {} });
    await new Promise((ok) => { tx.oncomplete = ok; });
    db.close();
  });
  await page.goto('/#/visitas/nueva');
  await page.reload();
  await expect(page.getByText(/Gratis puedes tener 3 documentos para firmar/)).toBeVisible();
  await page.goto(`${url}/encargo`);
  await expect(page.getByText(/Gratis puedes tener 3 documentos para firmar/)).toBeVisible();

  // Pro quita los límites
  await page.addInitScript(() => localStorage.removeItem('inmoagente-simular-gratis'));
  await page.goto('/#/pisos/nuevo');
  await page.reload();
  await expect(page.getByLabel('Título *')).toBeVisible();
  expect(errores).toEqual([]);
});

test('páginas de ayuda y privacidad, enlazadas desde Ajustes', async ({ page }) => {
  await page.goto('/#/ajustes');
  const card = page.getByRole('region', { name: 'Ayuda y privacidad' });
  await expect(card.getByRole('link', { name: 'Política de privacidad' })).toHaveAttribute('href', 'https://inmoagente.aulavia.workers.dev/privacidad');
  for (const [ruta, titulo] of [['/privacidad', 'Política de privacidad'], ['/soporte', 'Ayuda de InmoAgente']]) {
    await page.goto(ruta);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(titulo);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOTS}/91-${ruta.slice(1)}.png`, fullPage: true });
  }
});
