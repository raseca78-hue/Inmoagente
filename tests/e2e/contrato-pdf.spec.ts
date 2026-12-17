import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';

/**
 * Contrato en PDF ya redactado (v0.8): subir el PDF, preparar, firma por enlace (el PDF va cifrado al servidor)
 * y en persona, y PDF final con las páginas originales y la hoja de firmas. Datos ficticios.
 * El servidor es el de InmoAgente (worker/index.ts) en local.
 */

const SHOTS = 'capturas';
mkdirSync(SHOTS, { recursive: true });
const mobile = {
  baseURL: 'http://localhost:4173', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', acceptDownloads: true,
};
const noShare = () => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
/** Lo que sube el agente, para comprobar que va cifrado. */
const uploads: Buffer[] = [];
const ids: string[] = [];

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
  page = await ctx.newPage();
  watch(page, '[agente]');
  page.on('response', async (r) => {
    if (r.request().method() !== 'POST' || !r.url().endsWith('/pdf')) return;
    uploads.push(r.request().postDataBuffer()!);
    ids.push(((await r.json()) as { id: string }).id);
  });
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

  // Enlace para la arrendataria: sin claves ni ajustes, el servidor es el de la propia app
  const detalle = page.url();
  await page.getByTestId('firma-pendiente').filter({ hasText: 'Lucía Gómez Ruiz' }).getByRole('button', { name: 'Enviar enlace a Lucía por WhatsApp' }).click();
  await page.getByRole('button', { name: 'Preparar enlace' }).click();
  const out = await linkFromWhatsApp(page, /Abrir WhatsApp/);
  expect(out.phone).toBe('34611222333');
  expect(out.text).toContain('te envío el contrato de arrendamiento de vivienda para que lo leas y lo firmes desde el móvil como arrendatario');
  await expect.poll(() => ids.length).toBe(1);
  // Lo que llega al servidor va cifrado: no es el PDF
  expect(uploads[0].subarray(0, 5).toString()).not.toBe('%PDF-');
  expect(uploads[0].includes(Buffer.from('CONTRATO DE ARRENDAMIENTO'))).toBe(false);

  // La arrendataria abre el enlace en su móvil, lee el PDF y firma
  const cctx = await browser.newContext(mobile);
  await cctx.addInitScript(noShare);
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
  // La firma se manda sola, sin WhatsApp
  await expect(cli.getByText('Su firma ya le ha llegado a Inmobiliaria Ejemplo')).toBeVisible();
  const [copy] = await Promise.all([cli.waitForEvent('download'), cli.getByRole('button', { name: 'Descargar mi copia en PDF' }).click()]);
  const copyPath = `${SHOTS}/contrato-pdf-copia-arrendataria.pdf`;
  await copy.saveAs(copyPath);
  expect(readFileSync(copyPath).subarray(0, 5).toString()).toBe('%PDF-');
  await cctx.close();

  // Al volver a la app, el agente la recibe sin abrir ningún enlace
  await page.goto('/#/pisos');
  await page.reload();
  await expect(page.getByText('Ha llegado la firma de Lucía Gómez Ruiz.')).toBeVisible();
  await shot(page, '62-firma-recibida-sola');
  await page.getByRole('link', { name: 'Ver', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(detalle.split('/').pop()!.split('?')[0]));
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
  await expect.poll(async () => (await page.request.get(`/pdf/${ids[0]}`)).status(), { timeout: 15_000 }).toBe(404);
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

test('contrato en papel: se escanean las hojas y se unen en un PDF', async () => {
  // Dos «fotos» de hojas de papel (una vertical y otra apaisada), hechas aquí como imágenes PNG.
  const hoja = async (w: number, h: number, texto: string) => {
    const p = await ctx.newPage();
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<body style="margin:0;background:#5d4632;height:100vh;display:grid;place-items:center"><div style="width:74%;height:78%;background:#fff;font:24px serif;padding:30px;box-sizing:border-box;transform:rotate(4deg)">${texto}</div></body>`);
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
  // La app marca el borde de la hoja en cada foto
  const dlg = page.getByRole('dialog', { name: 'Ajustar la hoja' });
  await expect(dlg.getByText('Hoja 1 de 2')).toBeVisible();
  await expect(dlg.getByText('Si el borde no coincide')).toBeVisible();
  await shot(page, '63-escaner-ajustar');
  // Una esquina se puede mover con el dedo
  const esq = dlg.getByRole('button', { name: 'Esquina superior izquierda' });
  const antes = (await esq.boundingBox())!;
  await page.mouse.move(antes.x + 22, antes.y + 22);
  await page.mouse.down();
  await page.mouse.move(antes.x + 52, antes.y + 62, { steps: 4 });
  await shot(page, '63-escaner-lupa');
  await page.mouse.up();
  const despues = (await esq.boundingBox())!;
  expect(Math.round(despues.x - antes.x)).toBeGreaterThan(25);
  await page.mouse.move(despues.x + 22, despues.y + 22);
  await page.mouse.down();
  await page.mouse.move(antes.x + 22, antes.y + 22, { steps: 4 });
  await page.mouse.up();
  await dlg.getByRole('button', { name: 'Girar' }).click();
  for (let i = 0; i < 3; i++) await dlg.getByRole('button', { name: 'Girar' }).click();
  await dlg.getByRole('button', { name: 'Usar esta hoja' }).click();
  await expect(dlg.getByText('Hoja 2 de 2')).toBeVisible();
  await dlg.getByRole('button', { name: 'Usar esta hoja' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText('2 hojas, en este orden:')).toBeVisible();
  // Se puede añadir otra y quitarla
  await page.getByTestId('fotos-input').setInputFiles({ name: 'hoja3.png', mimeType: 'image/png', buffer: h1 });
  await dlg.getByRole('button', { name: 'Usar esta hoja' }).click();
  await expect(page.getByText('3 hojas, en este orden:')).toBeVisible();
  await page.getByRole('button', { name: 'Quitar la hoja 3' }).click();
  await expect(page.getByText('2 hojas, en este orden:')).toBeVisible();
  await shot(page, '64-contrato-fotos-elegidas');

  await page.getByRole('button', { name: 'Unir las 2 hojas en un PDF' }).click();
  await expect(page.getByText('Arras calle Real 3 (escaneado).pdf')).toBeVisible();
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
  await expect(page.getByRole('article', { name: 'Texto del contrato' })).toContainText('«Arras calle Real 3 (escaneado).pdf» (2 páginas)');
});
