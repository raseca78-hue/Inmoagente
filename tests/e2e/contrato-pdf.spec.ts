import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';

/**
 * Contrato en PDF ya redactado (v0.8): subir el PDF, preparar, firma por enlace (el PDF va cifrado al servidor)
 * y en persona, y PDF final con las páginas originales y la hoja de firmas. Datos ficticios.
 * El servidor de PDF de PresuFirma se simula aquí con las mismas respuestas.
 */

const SHOTS = 'capturas';
mkdirSync(SHOTS, { recursive: true });
const mobile = {
  baseURL: 'http://localhost:4173', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', acceptDownloads: true,
};
const noShare = () => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
const CLAVE = 'clave-de-pruebas-e2e-compartida-0123456789a';
const SERVER = 'https://presufirma.aulavia.workers.dev';

/** Servidor simulado: guarda lo que se sube (cifrado) y solo acepta la clave buena. */
const store = new Map<string, Buffer>();
const uploads: Buffer[] = [];
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS' };
async function mockServer(ctx: BrowserContext) {
  await ctx.route(`${SERVER}/**`, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const auth = req.headers()['authorization'] === `Bearer ${CLAVE}`;
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (path === '/estado') return route.fulfill({ status: 200, headers: cors, json: { ok: true, reclamado: true, tuyo: auth } });
    if (req.method() === 'POST' && path === '/pdf') {
      if (!auth) return route.fulfill({ status: 401, headers: cors, body: '' });
      const id = Array.from({ length: 40 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
      const body = req.postDataBuffer()!;
      store.set(id, body);
      uploads.push(body);
      return route.fulfill({ status: 200, headers: cors, json: { id } });
    }
    const m = /^\/pdf\/([a-f0-9]{40})$/.exec(path);
    if (m && req.method() === 'GET') {
      const b = store.get(m[1]);
      return b ? route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/octet-stream' }, body: b }) : route.fulfill({ status: 404, headers: cors, body: '' });
    }
    if (m && req.method() === 'DELETE') {
      if (!auth) return route.fulfill({ status: 401, headers: cors, body: '' });
      store.delete(m[1]);
      return route.fulfill({ status: 204, headers: cors });
    }
    return route.fulfill({ status: 404, headers: cors, body: '' });
  });
}

const consoleErrors: string[] = [];
function watch(p: Page, who: string) {
  p.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleErrors.push(`${who} ${m.type()}: ${m.text()}`);
  });
  p.on('pageerror', (e) => consoleErrors.push(`${who} pageerror: ${e.message}`));
  p.on('dialog', (d) => d.accept());
}
async function shot(p: Page, name: string) {
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `scroll horizontal en ${name}`).toBeLessThanOrEqual(0);
  await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
async function sign(p: Page) {
  const canvas = p.getByTestId('signature');
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const x0 = box.x + 30;
  const y0 = box.y + box.height / 2;
  await p.mouse.move(x0, y0);
  await p.mouse.down();
  for (let i = 1; i <= 24; i++) await p.mouse.move(x0 + i * 10, y0 + Math.sin(i / 2) * 30, { steps: 2 });
  await p.mouse.up();
}
async function linkFromWhatsApp(p: Page, name: RegExp) {
  const href = (await p.getByRole('link', { name }).getAttribute('href'))!;
  const u = new URL(href);
  const text = u.searchParams.get('text')!;
  const link = /(http\S+#\/\S+)/.exec(text)![1];
  return { phone: u.pathname.slice(1), text, link: link.replace('http://localhost:4173/', '/') };
}

const PDF_PATH = `${SHOTS}/contrato-prueba-original.pdf`;
let original: Buffer;

let ctx: BrowserContext;
let page: Page;
test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  // Un contrato de 2 páginas redactado «fuera» (ficticio).
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 2; i++) {
    const pg = doc.addPage([595, 842]);
    pg.drawText('CONTRATO DE ARRENDAMIENTO DE PRUEBA', { x: 60, y: 770, size: 16, font });
    pg.drawText(`Clausulas de ejemplo - pagina ${i} de 2`, { x: 60, y: 740, size: 12, font });
  }
  original = Buffer.from(await doc.save());
  writeFileSync(PDF_PATH, original);

  ctx = await browser.newContext(mobile);
  await ctx.addInitScript(noShare);
  await mockServer(ctx);
  page = await ctx.newPage();
  watch(page, '[agente]');
  await page.goto('/#/ajustes');
  await page.getByLabel('Nombre comercial *').fill('Inmobiliaria Ejemplo');
  await page.getByLabel('Titular (nombre y apellidos) *').fill('Rafael Prueba');
  await page.getByLabel('Localidad').fill('Tahivilla');
  await page.getByLabel('Teléfono').fill('600 111 222');
  await page.getByRole('button', { name: 'Guardar mis datos' }).click();
  await expect(page.getByText('Datos guardados.')).toBeVisible();
});

test.afterAll(async () => {
  await ctx.close();
  expect(consoleErrors).toEqual([]);
});

test('subir un contrato en PDF y mandarlo a firmar', async ({ browser }) => {
  await page.goto('/#/contratos/nuevo');
  await page.getByLabel('Contrato en PDF ya redactado').check();
  await page.getByRole('button', { name: 'Crear y rellenar' }).click();
  await expect(page.getByRole('heading', { name: 'Contrato en PDF' })).toBeVisible();
  // Sin datos de inmueble ni texto: solo el PDF y quién firma
  await expect(page.getByRole('region', { name: 'Inmueble' })).toHaveCount(0);

  // Validación: falta el PDF
  await page.getByTestId('parte-0').getByLabel('Nombre y apellidos o razón social').fill('Pedro Martín Gil');
  await page.getByTestId('parte-0').getByLabel('DNI / NIE / CIF').fill('87654321X');
  await page.getByTestId('parte-1').getByLabel('Nombre y apellidos o razón social').fill('Lucía Gómez Ruiz');
  await page.getByTestId('parte-1').getByLabel('DNI / NIE / CIF').fill('12345678Z');
  await page.getByTestId('parte-1').getByLabel('Teléfono').fill('611 222 333');
  await page.getByRole('button', { name: 'Preparar para firmar' }).click();
  await expect(page.getByText('Sube el PDF del contrato.')).toBeVisible();

  // Un archivo que no es PDF
  await page.getByTestId('pdf-input').setInputFiles({ name: 'notas.pdf', mimeType: 'application/pdf', buffer: Buffer.from('hola') });
  await expect(page.getByText('El archivo no es un PDF.')).toBeVisible();

  await page.getByTestId('pdf-input').setInputFiles(PDF_PATH);
  await expect(page.getByText('contrato-prueba-original.pdf')).toBeVisible();
  await expect(page.getByText(/^2 páginas · \d+ KB$/)).toBeVisible();
  await expect(page.getByLabel('Título')).toHaveValue('contrato prueba original');
  await page.getByLabel('Título').fill('Contrato de arrendamiento de vivienda');
  await page.getByRole('button', { name: 'Ver el PDF (2 páginas)' }).click();
  await expect(page.getByTestId('pdf-page')).toHaveCount(2);
  // Papeles
  await expect(page.getByRole('heading', { name: 'Arrendador', exact: true })).toBeVisible();
  await page.getByLabel('Quién firma').selectOption({ label: 'Vendedor y comprador' });
  await expect(page.getByRole('heading', { name: 'Comprador', exact: true })).toBeVisible();
  await page.getByLabel('Quién firma').selectOption({ label: 'Arrendador y arrendatario' });
  await shot(page, '60-contrato-pdf-editor');
  await page.getByRole('button', { name: 'Preparar para firmar' }).click();

  await expect(page.getByText('Contrato listo para firmar.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Contrato de arrendamiento de vivienda' })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Texto del contrato' })).toContainText('contenido en el archivo «contrato-prueba-original.pdf» (2 páginas)');
  await shot(page, '61-contrato-pdf-listo');

  // Sin clave del servidor no se puede mandar por enlace
  const pendLucia = page.getByTestId('firma-pendiente').filter({ hasText: 'Lucía Gómez Ruiz' });
  await pendLucia.getByRole('button', { name: 'Enviar enlace a Lucía por WhatsApp' }).click();
  await pendLucia.getByRole('button', { name: 'Preparar enlace' }).click();
  await expect(pendLucia.getByText(/pega en Ajustes la clave de PresuFirma/)).toBeVisible();
  const detalle = page.url();

  // Clave en Ajustes (mala y luego buena)
  await page.goto('/#/ajustes');
  await page.getByLabel('Clave de PresuFirma').fill('corta');
  await page.getByRole('button', { name: 'Guardar clave' }).click();
  await expect(page.getByText('La clave no es válida', { exact: false })).toBeVisible();
  await page.getByLabel('Clave de PresuFirma').fill(CLAVE);
  await page.getByRole('button', { name: 'Guardar clave' }).click();
  await expect(page.getByText('Clave guardada:', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Comprobar' }).click();
  await expect(page.getByText('Conectado: la clave es correcta.')).toBeVisible();
  await shot(page, '62-ajustes-clave-pdf');

  await page.goto(detalle);
  await page.getByTestId('firma-pendiente').filter({ hasText: 'Lucía Gómez Ruiz' }).getByRole('button', { name: 'Enviar enlace a Lucía por WhatsApp' }).click();
  await page.getByRole('button', { name: 'Preparar enlace' }).click();
  const out = await linkFromWhatsApp(page, /Abrir WhatsApp/);
  expect(out.phone).toBe('34611222333');
  expect(out.text).toContain('te envío el contrato de arrendamiento de vivienda para que lo leas y lo firmes desde el móvil como arrendatario');
  expect(uploads).toHaveLength(1);
  // Lo que llega al servidor va cifrado: no es el PDF
  expect(uploads[0].subarray(0, 5).toString()).not.toBe('%PDF-');
  expect(uploads[0].includes(Buffer.from('CONTRATO DE ARRENDAMIENTO'))).toBe(false);

  // La arrendataria abre el enlace en su móvil, lee el PDF y firma
  const cctx = await browser.newContext(mobile);
  await cctx.addInitScript(noShare);
  await mockServer(cctx);
  const cli = await cctx.newPage();
  watch(cli, '[arrendataria]');
  await cli.goto(out.link);
  await expect(cli.getByText('Inmobiliaria Ejemplo le envía este contrato')).toBeVisible();
  await expect(cli.getByTestId('pdf-page')).toHaveCount(2);
  await sign(cli);
  await cli.getByRole('checkbox').check();
  await shot(cli, '63-contrato-pdf-arrendataria-movil');
  await cli.getByRole('button', { name: 'Firmar', exact: true }).click();
  await expect(cli.getByText('Contrato firmado.')).toBeVisible();
  const back = await linkFromWhatsApp(cli, /Enviar firma por WhatsApp/);
  const [copy] = await Promise.all([cli.waitForEvent('download'), cli.getByRole('button', { name: 'Descargar mi copia en PDF' }).click()]);
  const copyPath = `${SHOTS}/contrato-pdf-copia-arrendataria.pdf`;
  await copy.saveAs(copyPath);
  expect(readFileSync(copyPath).subarray(0, 5).toString()).toBe('%PDF-');
  await cctx.close();

  await page.goto(back.link);
  await expect(page.getByText('Firma de Lucía Gómez Ruiz guardada y comprobada.')).toBeVisible();

  // El arrendador firma en persona, viendo el PDF
  await page.getByTestId('firma-pendiente').getByRole('link', { name: 'Firmar aquí, en persona' }).click();
  await expect(page.getByTestId('pdf-page')).toHaveCount(2);
  await sign(page);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Firmar y guardar' }).click();
  await expect(page.getByText('¡Contrato firmado por todos!')).toBeVisible();
  await expect(page.getByText('Comprobado: el contrato y las firmas no han cambiado.')).toBeVisible();
  // La copia cifrada se borra del servidor al estar todo firmado
  await expect.poll(() => store.size).toBe(0);
  await shot(page, '64-contrato-pdf-firmado');

  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar' }).click()]);
  expect(dl.suggestedFilename()).toBe('contrato-de-arrendamiento-de-vivienda-lucia-gomez-ruiz-firmado.pdf');
  const path = `${SHOTS}/contrato-pdf-firmado.pdf`;
  await dl.saveAs(path);
  const signed = await PDFDocument.load(readFileSync(path));
  expect(signed.getPageCount()).toBeGreaterThanOrEqual(3);
  try {
    const txt = execFileSync('pdftotext', [path, '-']).toString();
    expect(txt).toContain('CONTRATO DE ARRENDAMIENTO DE PRUEBA');
    expect(txt).toContain('HOJA DE FIRMAS');
    expect(txt).toContain('Lucía Gómez Ruiz (Arrendatario): firmado el');
    expect(txt).toContain('Pedro Martín Gil (Arrendador): firmado el');
    const pages = signed.getPageCount();
    execFileSync('pdftoppm', ['-r', '60', '-f', '3', '-l', String(pages), '-png', path, `${SHOTS}/65-contrato-pdf-hoja`]);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
});

test('contrato en papel: fotos de las hojas que se unen en un PDF', async () => {
  // Dos «fotos» de hojas de papel (una vertical y otra apaisada), hechas aquí como imágenes PNG.
  const hoja = async (w: number, h: number, texto: string) => {
    const p = await ctx.newPage();
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<body style="margin:0;background:#fff;font:24px serif;padding:40px">${texto}</body>`);
    const buf = await p.screenshot();
    await p.close();
    return buf;
  };
  const h1 = await hoja(600, 850, 'CONTRATO DE ARRAS - hoja 1');
  const h2 = await hoja(850, 600, 'CONTRATO DE ARRAS - hoja 2 (apaisada)');

  await page.goto('/#/contratos/nuevo');
  await page.getByLabel('Contrato en PDF ya redactado').check();
  await page.getByRole('button', { name: 'Crear y rellenar' }).click();
  await expect(page.getByRole('heading', { name: 'Contrato en PDF' })).toBeVisible();
  await page.getByLabel('Título').fill('Arras calle Real 3');

  // Un archivo que no es una imagen se ignora
  await page.getByTestId('fotos-input').setInputFiles({ name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
  await expect(page.getByRole('button', { name: /Unir/ })).toHaveCount(0);

  await page.getByTestId('fotos-input').setInputFiles([
    { name: 'hoja1.png', mimeType: 'image/png', buffer: h1 },
    { name: 'hoja2.png', mimeType: 'image/png', buffer: h2 },
  ]);
  await expect(page.getByText('2 hojas, en este orden:')).toBeVisible();
  // Se puede añadir otra y quitarla
  await page.getByTestId('fotos-input').setInputFiles({ name: 'hoja3.png', mimeType: 'image/png', buffer: h1 });
  await expect(page.getByText('3 hojas, en este orden:')).toBeVisible();
  await page.getByRole('button', { name: 'Quitar la hoja 3' }).click();
  await expect(page.getByText('2 hojas, en este orden:')).toBeVisible();
  await shot(page, '64-contrato-fotos-elegidas');

  await page.getByRole('button', { name: 'Unir las 2 fotos en un PDF' }).click();
  await expect(page.getByText('Arras calle Real 3 (fotos).pdf')).toBeVisible();
  await expect(page.getByText(/^2 páginas · \d+ KB$/)).toBeVisible();
  await page.getByRole('button', { name: 'Ver el PDF (2 páginas)' }).click();
  await expect(page.getByTestId('pdf-page')).toHaveCount(2);
  await shot(page, '65-contrato-fotos-pdf');

  await page.getByTestId('parte-0').getByLabel('Nombre y apellidos o razón social').fill('Pedro Martín Gil');
  await page.getByTestId('parte-0').getByLabel('DNI / NIE / CIF').fill('87654321X');
  await page.getByTestId('parte-1').getByLabel('Nombre y apellidos o razón social').fill('Lucía Gómez Ruiz');
  await page.getByTestId('parte-1').getByLabel('DNI / NIE / CIF').fill('12345678Z');
  await page.getByRole('button', { name: 'Preparar para firmar' }).click();
  await expect(page.getByText('Contrato listo para firmar.')).toBeVisible();
  await expect(page.getByRole('article', { name: 'Texto del contrato' })).toContainText('«Arras calle Real 3 (fotos).pdf» (2 páginas)');
});
