import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/** Firma a distancia (v1.1): no estar de acuerdo, recordar, firmar después y enlaces caducados. Datos ficticios. */

const SHOTS = 'capturas';
mkdirSync(SHOTS, { recursive: true });
const movil = {
  baseURL: 'http://localhost:4173', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid',
};
const DIA = 86_400_000;
const errores: string[] = [];
function vigilar(p: Page) {
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errores.push(m.text()));
  p.on('pageerror', (e) => errores.push(e.message));
  p.on('dialog', (d) => d.accept());
}
async function foto(p: Page, name: string) {
  expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
async function mensaje(p: Page, name: RegExp) {
  const text = new URL((await p.getByRole('link', { name }).getAttribute('href'))!).searchParams.get('text')!;
  return { text, link: /(http\S+#\/\S+)/.exec(text)?.[1].replace('http://localhost:4173/', '/') ?? '' };
}
async function firmar(p: Page) {
  const c = p.getByTestId('signature');
  await c.scrollIntoViewIfNeeded();
  const b = (await c.boundingBox())!;
  await p.mouse.move(b.x + 30, b.y + 90);
  await p.mouse.down();
  for (let i = 1; i <= 24; i++) await p.mouse.move(b.x + 30 + i * 10, b.y + 90 + Math.sin(i / 2) * 30, { steps: 2 });
  await p.mouse.up();
}

let ctx: BrowserContext;
let page: Page;
let enlace: string;
test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  ctx = await browser.newContext(movil);
  page = await ctx.newPage();
  vigilar(page);
  await page.goto('/#/ajustes');
  await page.getByLabel('Nombre comercial *').fill('Inmobiliaria Ejemplo');
  await page.getByLabel('Titular (nombre y apellidos) *').fill('Rafael Prueba');
  await page.getByLabel('Teléfono').fill('600111222');
  await page.getByLabel('Los enlaces de firma valen').selectOption('7');
  await page.getByRole('button', { name: 'Guardar mis datos' }).click();
  await expect(page.getByText('Datos guardados.')).toBeVisible();
  await expect(page.getByLabel('Los enlaces de firma valen')).toHaveValue('7');
});
test.afterAll(async () => {
  expect(errores).toEqual([]);
  await ctx.close();
});

test('la propietaria no está de acuerdo: el motivo le llega solo al agente', async ({ browser }) => {
  await page.goto('/#/pisos/nuevo');
  await page.getByLabel('Título *').fill('Casa en Facinas');
  await page.getByLabel('Dirección').fill('Calle Luna 6');
  await page.getByLabel('Localidad').fill('Facinas');
  await page.getByLabel(/^Precio/).fill('120000');
  await page.getByLabel(/^Nombre/).fill('Ana Pérez Núñez');
  await page.getByLabel(/DNI/).first().fill('12345678Z');
  await page.getByRole('button', { name: /^Guardar/ }).click();
  await page.getByRole('link', { name: /nota de encargo/i }).click();
  await page.getByLabel('Porcentaje (%) + IVA').fill('5');
  await page.getByRole('button', { name: 'Enviar por WhatsApp para que firme a distancia' }).click();
  await expect(page.getByText(/El enlace vale hasta el/)).toBeVisible();
  const m = await mensaje(page, /Abrir WhatsApp/);
  expect(m.text).toContain('Hola Ana, te envío la nota de encargo');
  expect(m.text).toMatch(/Puedes firmarla hasta el \d+ de/);
  enlace = m.link;

  const otro = await browser.newContext(movil);
  const ana = await otro.newPage();
  vigilar(ana);
  await ana.goto(enlace);
  await expect(ana.getByText(/Puede firmarla hasta el/)).toBeVisible();
  await ana.getByRole('button', { name: 'No estoy de acuerdo' }).click();
  await ana.getByRole('button', { name: 'Enviar sin firmar' }).click();
  await expect(ana.getByText('Escriba qué habría que cambiar.')).toBeVisible();
  await ana.getByLabel('¿Qué habría que cambiar?').fill('Los honorarios que hablamos eran del 3 %.');
  await foto(ana, '70-no-de-acuerdo');
  await ana.getByRole('button', { name: 'Enviar sin firmar' }).click();
  await expect(ana.getByText('Su respuesta ya le ha llegado a Inmobiliaria Ejemplo')).toBeVisible();
  await expect(ana.getByTestId('signature')).toHaveCount(0);
  await foto(ana, '71-no-de-acuerdo-enviado');
  await otro.close();

  await page.goto('/#/');
  await page.reload();
  await expect(page.getByText('Ana Pérez Núñez no está de acuerdo y no ha firmado.')).toBeVisible();
  const tarjeta = page.getByRole('region', { name: 'Esperando firma' });
  await expect(tarjeta.getByText('«Los honorarios que hablamos eran del 3 %.»')).toBeVisible();
  await foto(page, '72-agente-motivo');
});

test('se le vuelve a mandar, cambia de opinión y firma con el mismo enlace', async ({ browser }) => {
  const tarjeta = page.getByRole('region', { name: 'Esperando firma' });
  await tarjeta.getByRole('button', { name: 'Recordárselo' }).click();
  expect((await mensaje(page, /Abrir WhatsApp/)).text).toContain('te recuerdo que tienes pendiente de firmar');
  // Preparar el mensaje no borra el motivo; enviarlo sí
  await expect(tarjeta.getByText('No está de acuerdo', { exact: true })).toBeVisible();
  await ctx.route('https://wa.me/**', (r) => r.fulfill({ body: 'WhatsApp' }));
  const [wa] = await Promise.all([ctx.waitForEvent('page'), tarjeta.getByRole('link', { name: /Abrir WhatsApp/ }).click()]);
  await wa.close();
  await expect(tarjeta.getByText('Sin firmar', { exact: true })).toBeVisible();

  const otro = await browser.newContext(movil);
  const ana = await otro.newPage();
  vigilar(ana);
  await ana.goto(enlace);
  await ana.getByText('He leído el documento').click();
  await firmar(ana);
  await ana.getByRole('button', { name: 'Firmar', exact: true }).click();
  await expect(ana.getByText('Su firma ya le ha llegado a Inmobiliaria Ejemplo')).toBeVisible();
  await otro.close();

  await page.reload();
  await expect(page.getByText('Ha llegado la firma de Ana Pérez Núñez.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Esperando firma' })).toHaveCount(0);
});

test('a los 8 días el enlace ha caducado: no se firma y se pide otro', async ({ browser }) => {
  const otro = await browser.newContext(movil);
  const ana = await otro.newPage();
  vigilar(ana);
  await ana.clock.setFixedTime(new Date(Date.now() + 8 * DIA));
  await ana.goto(enlace);
  await expect(ana.getByText(/Este enlace caducó el/)).toBeVisible();
  await expect(ana.getByTestId('signature')).toHaveCount(0);
  expect((await mensaje(ana, /Pedir otro enlace/)).text).toContain('ha caducado');
  await foto(ana, '73-enlace-caducado');
  await otro.close();
});

test('escanear un documento en papel y guardarlo en el piso', async () => {
  const p = await ctx.newPage();
  await p.setContent('<body style="margin:0;background:#4a5a52;height:100vh;display:grid;place-items:center"><div style="width:72%;height:70%;background:#fff;font:22px serif;padding:24px;box-sizing:border-box;transform:rotate(-5deg)">NOTA SIMPLE de prueba</div></body>');
  const buffer = await p.screenshot();
  await p.close();
  await page.goto('/#/pisos');
  await page.getByRole('link', { name: /Casa en Facinas/ }).click();
  const doc = page.getByRole('region', { name: 'Documentación' });
  await doc.getByLabel('Tipo de documento').selectOption('Nota simple');
  await page.getByTestId('camara-input').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer });
  const dlg = page.getByRole('dialog', { name: 'Ajustar la hoja' });
  await expect(dlg.getByText('Si el borde no coincide')).toBeVisible();
  await dlg.getByRole('button', { name: 'Usar esta hoja' }).click();
  await doc.getByRole('button', { name: 'Guardar como «Nota simple» (1 hoja)' }).click();
  await expect(doc.getByText(/Nota simple \d{4}-\d\d-\d\d\.pdf/)).toBeVisible();
  await foto(page, '74-documento-escaneado');
});
